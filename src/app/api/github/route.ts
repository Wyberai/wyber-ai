import { getOctokit } from '@/lib/github/client';
import { rateLimitDb } from '@/lib/rate-limit-db';
import { CHEAP_MODEL, CHEAP_THINKING } from '@/lib/models';
import { createAnthropic } from '@/lib/ai-usage';
import { diffForReading, pullReviewPrompt, readFindings } from '@/lib/pull-review';
import { useToken } from '@/lib/github/token';
import { NextRequest, NextResponse } from 'next/server';
import { createAdminClient, createClient } from '@/lib/supabase/server';
import { githubMessage } from '@/lib/github/notice';
import { pushFilesToGitHub, listUserRepos, createRepo, getPushableRepo, isPrivateRepo } from '@/lib/github/client';
import { buildExpoProject, expoRunGuide } from '@/lib/expo-project';
import { changesSince, getBranchHead } from '@/lib/github/pull';
import { openPullRequest } from '@/lib/github/pull-request';
import { openPreview, previewSite, sendToPreview, promote, ShipError } from '@/lib/github/ship';
import { readyToHost } from '@/lib/github/ready-to-host';
import { filesAPushWouldReplace, replaceWarning } from '@/lib/github/first-push';
import { buildProjectFiles, atProjectPaths, codeOnly } from '@/lib/project-files/build';
import { loadProjectRecords } from '@/lib/project-files/records';
import { freshenDoc } from '@/lib/project-files/freshen';
import { stripPlaceholderFiles } from '@/lib/seo/placeholder-domains';
import { listBranches, createBranch, switchBranch, BranchError } from '@/lib/github/branches';
import { scanForExposedSecrets, secretBlockedMessage } from '@/lib/security-scan';
import { githubIsOwnerOnly, GITHUB_OWNER_ONLY_MESSAGE } from '@/lib/github-owner-only';

// Both handlers used to trust a client-supplied `userId` with no session check
// at all — anyone could pass any user's id and list/push to THEIR connected
// repo. Now scoped to the authenticated caller (Bearer-bridge aware, so the
// mobile app works the same as the web editor). Also fixed to read the
// connection the real "Connect GitHub" flow actually writes
// (`github_connections.access_token` via /api/auth/github/callback) — this
// route was still reading `profiles.github_token`, a column nothing writes
// to anymore, so every push here 401'd regardless of connection state.
async function requireUser() {
  const auth = await createClient();
  const { data: { user } } = await auth.auth.getUser();
  return user;
}

export async function GET(req: NextRequest) {
  const user = await requireUser();
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  const supabase = await createAdminClient();
  const projectId = req.nextUrl.searchParams.get('projectId');
  // Asked before the connection: someone who does not own the project must not be invited to connect GitHub for it.
  if (projectId && await githubIsOwnerOnly(supabase, user, projectId)) {
    return NextResponse.json({ ownerOnly: true, message: GITHUB_OWNER_ONLY_MESSAGE, connected: false, repos: null });
  }
  const { data: conn } = await supabase.from('github_connections').select('access_token').eq('user_id', user.id).maybeSingle();
  if (conn?.access_token) conn.access_token = await useToken(supabase, user.id, conn.access_token);
  // Not connected yet is the normal first state of the panel, not an auth failure: answer 200 so it is not logged as an error.
  if (!conn?.access_token) return NextResponse.json({ connected: false, repos: null });

  // The repo already linked to this project, so the panel remembers it after being closed and reopened.
  const { data: linked } = projectId
    ? await supabase.from('projects').select('github_repo,last_commit_sha').eq('id', projectId).eq('user_id', user.id).maybeSingle()
    : { data: null };

  try {
    const repos = await listUserRepos(conn.access_token);
    return NextResponse.json({ repos, linkedRepo: linked?.github_repo ?? null, lastCommitSha: linked?.last_commit_sha ?? null });
  } catch (err) {
    console.error('GitHub repo list failed:', err);
    return NextResponse.json({ repos: null, error: 'GitHub rejected the saved connection. Connect GitHub again.' }, { status: 502 });
  }
}

export async function POST(req: NextRequest) {
  const user = await requireUser();
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  const { action, projectId, repoName, files, commitMessage, headSha, force, branch } = await req.json();

  const supabase = await createAdminClient();
  if (projectId && await githubIsOwnerOnly(supabase, user, String(projectId))) {
    return NextResponse.json({ error: GITHUB_OWNER_ONLY_MESSAGE, ownerOnly: true }, { status: 403 });
  }
  const { data: conn } = await supabase.from('github_connections').select('access_token').eq('user_id', user.id).maybeSingle();
  if (conn?.access_token) conn.access_token = await useToken(supabase, user.id, conn.access_token);
  if (!conn?.access_token) return NextResponse.json({ error: 'GitHub not connected' }, { status: 401 });

  // Ownership check on every action — projectId is client-supplied.
  const { data: project } = await supabase.from('projects').select('user_id,github_repo,github_branch,last_commit_sha,name,project_type').eq('id', projectId).maybeSingle();
  if (!project || project.user_id !== user.id) return NextResponse.json({ error: 'Project not found' }, { status: 404 });

  // A GitHub failure throws; without this the panel got a non-JSON 500 and stayed on "Pushing..." for good.
  try {
    if (action === 'create_repo') {
      const repo = await createRepo(conn.access_token, repoName, true);
      await supabase.from('projects').update({ github_repo: repo.full_name, github_branch: repo.default_branch, last_commit_sha: null }).eq('id', projectId);
      return NextResponse.json({ repo });
    }

    // Choosing an existing repository has to be saved: push reads the repository from the project, not from the request.
    if (action === 'link_repo') {
      const repo = await getPushableRepo(conn.access_token, String(repoName ?? ''));
      if (!repo) return NextResponse.json({ error: 'You cannot push to that repository' }, { status: 400 });
      await supabase.from('projects').update({ github_repo: repo.full_name, github_branch: repo.default_branch, last_commit_sha: null }).eq('id', projectId);
      return NextResponse.json({ repo });
    }

    if (action === 'branches' || action === 'switch_branch' || action === 'create_branch') {
      if (!project.github_repo) return NextResponse.json({ error: 'No GitHub repo connected' }, { status: 400 });
      const [owner, repo] = project.github_repo.split('/');
      const current = project.github_branch ?? 'main';
      if (action === 'branches') return NextResponse.json({ current, ...(await listBranches(conn.access_token, owner, repo)) });
      const name = String(branch ?? '');
      const target = { token: conn.access_token, owner, repo, branch: name, since: project.last_commit_sha ?? null };
      const { lastCommitSha } = action === 'create_branch' ? await createBranch({ ...target, from: current }) : await switchBranch(target);
      // Saved together: the new branch must never be paired with the old branch's last commit.
      const { error } = await supabase.from('projects').update({ github_branch: name, last_commit_sha: lastCommitSha }).eq('id', projectId);
      if (error) return NextResponse.json({ error: 'Could not save the branch choice' }, { status: 500 });
      return NextResponse.json({ branch: name, lastCommitSha });
    }

    if (action === 'pull_preview') {
      if (!project.github_repo) return NextResponse.json({ error: 'No GitHub repo connected' }, { status: 400 });
      if (!project.last_commit_sha) return NextResponse.json({ error: 'Push once first. Changes made on GitHub after that can be brought back.' }, { status: 400 });
      const [owner, repo] = project.github_repo.split('/');
      return NextResponse.json(await changesSince(conn.access_token, owner, repo, project.github_branch ?? 'main', project.last_commit_sha));
    }

    // The editor has saved what the person chose; GitHub's commit is now the point the next comparison starts from.
    if (action === 'pull_done') {
      if (!/^[0-9a-f]{40}$/i.test(String(headSha ?? ''))) return NextResponse.json({ error: 'Missing commit' }, { status: 400 });
      const { error } = await supabase.from('projects').update({ last_commit_sha: headSha }).eq('id', projectId);
      if (error) return NextResponse.json({ error: 'Could not record the pull' }, { status: 500 });
      return NextResponse.json({ ok: true });
    }

    if (action === 'ship_status' || action === 'promote') {
      if (!project.github_repo) return NextResponse.json({ error: 'No GitHub repo connected' }, { status: 400 });
      const [owner, repo] = project.github_repo.split('/');
      const where = { token: conn.access_token, owner, repo, base: project.github_branch ?? 'main' };
      if (action === 'ship_status') {
        const waiting = await openPreview(where);
        return NextResponse.json({ preview: waiting ? { ...waiting, siteUrl: await previewSite(where, waiting.sha) } : null });
      }
      if (!/^[0-9a-f]{40}$/i.test(String(headSha ?? ''))) return NextResponse.json({ error: 'Missing commit' }, { status: 400 });
      const done = await promote({ ...where, since: project.last_commit_sha ?? null, seen: String(headSha) });
      // Only when GitHub held nothing the editor did not: otherwise those edits must still show up under "Get changes".
      if (done.current) await supabase.from('projects').update({ last_commit_sha: done.sha }).eq('id', projectId);
      return NextResponse.json({ promoted: done.sha, current: done.current });
    }

    // Reading a pull request for mistakes: our cost, so switched off unless asked for and limited per person. Nothing is posted.
    if (action === 'review_pull') {
      if (process.env.NEXT_PUBLIC_PULL_REVIEW !== 'on') return NextResponse.json({ error: 'Not found' }, { status: 404 });
      if (!project.github_repo) return NextResponse.json({ error: 'No GitHub repo connected' }, { status: 400 });
      const number = Number(headSha);
      if (!Number.isInteger(number) || number < 1) return NextResponse.json({ error: 'Which pull request? Give its number.' }, { status: 400 });
      if (!(await rateLimitDb(`pull-review:${user.id}`, 5, 86_400_000)).allowed) return NextResponse.json({ error: 'That is today’s limit of reviews. Try again tomorrow.' }, { status: 429 });
      const [owner, repo] = project.github_repo.split('/');
      const { data: diff } = await getOctokit(conn.access_token).pulls.get({ owner, repo, pull_number: number, mediaType: { format: 'diff' } });
      const read = diffForReading(String(diff));
      if (!read.text) return NextResponse.json({ error: 'There is no code in that change to read.' }, { status: 400 });
      const anthropic = createAnthropic('app/api/github/review', { apiKey: process.env.ANTHROPIC_API_KEY! });
      const answer = await anthropic.messages.create({ model: CHEAP_MODEL, thinking: CHEAP_THINKING, max_tokens: 1500, messages: [{ role: 'user', content: pullReviewPrompt(read.text) }] });
      const findings = readFindings(answer.content.map(b => (b.type === 'text' ? b.text : '')).join(''));
      return findings ? NextResponse.json({ findings, partial: read.cut }) : NextResponse.json({ error: 'The review did not finish. Try again.' }, { status: 502 });
    }

    if (action === 'push' || action === 'pull_request' || action === 'preview') {
      if (!project.github_repo) return NextResponse.json({ error: 'No GitHub repo connected' }, { status: 400 });

      // A push writes this project's files over whatever is on the branch, so edits made on GitHub would be replaced
      // without a word. Stop and say so unless the person chose to push anyway.
      // A pull request leaves the main branch alone, so it needs no such stop.
      if (action === 'push' && project.last_commit_sha && force !== true) {
        const [owner, repo] = project.github_repo.split('/');
        const head = await getBranchHead(conn.access_token, owner, repo, project.github_branch ?? 'main').catch((e: { status?: number }) => {
          if (e?.status === 404 || e?.status === 409) return null; // no such branch yet, or an empty repository
          throw e;
        });
        if (head && head !== project.last_commit_sha) {
          return NextResponse.json({ error: 'GitHub has changes made since your last push. Get them from the GitHub tab first, or push anyway to replace them.', behind: true }, { status: 409 });
        }
      }

      // A stored mobile app is source only; add what Expo needs to run it. Other project types are pushed as they are.
      let toPush = files;
      if (project.project_type === 'mobile') {
        const expo = buildExpoProject(files, { name: project.name ?? '' });
        toPush = { ...expo.files, 'RUNNING.md': { content: expoRunGuide(project.name ?? '', expo.unpinned) } };
      } else if (Object.keys(toPush ?? {}).length) {
        toPush = readyToHost(toPush);
      }
      // The project files travel with the code, in their own folder. A project's own file at the same path wins. Several of
      // them repeat what the person typed, so a repository that is not private gets only the ones written from the code.
      if (Object.keys(toPush ?? {}).length) {
        try {
          const { data: row } = await supabase.from('projects').select('*').eq('id', projectId).maybeSingle();
          if (row) {
            const built = buildProjectFiles(await loadProjectRecords(supabase, { ...row, files: toPush }));
            const guide = atProjectPaths(await isPrivateRepo(conn.access_token, String(project.github_repo)) ? built : codeOnly(built));
            const pushed = toPush as Record<string, { content?: string } | string>;
            const written = Object.entries(guide).map(([path, content]) => {
              const saved = pushed[path];
              return [path, { content: freshenDoc(typeof saved === 'string' ? saved : saved?.content, content) }];
            });
            toPush = { ...toPush, ...Object.fromEntries(written) };
          }
        } catch (e) { console.error('[github] project files left out of this push', projectId, e) }
      }
      toPush = stripPlaceholderFiles(toPush as Record<string, { content: string }>);
      // Nothing with a live key in it leaves for GitHub, whatever kind of project it is.
      const secrets = scanForExposedSecrets(toPush);
      if (!secrets.ok) return NextResponse.json({ error: secretBlockedMessage('Push', secrets.findings) }, { status: 400 });

      const [owner, repo] = project.github_repo.split('/');
      // Nothing pushed or pulled yet, so the check above could not run: look at what is on the branch instead.
      if (action !== 'pull_request' && !project.last_commit_sha && force !== true) {
        const replaced = await filesAPushWouldReplace(conn.access_token, owner, repo, project.github_branch ?? 'main', toPush);
        if (replaced === null || replaced.length) return NextResponse.json({ error: replaceWarning(replaced), behind: true }, { status: 409 });
      }
      const message = commitMessage || `wyber: update via AI — ${new Date().toISOString().slice(0, 16)}`;
      // With nothing on GitHub yet there is nothing to compare a preview with, so the first push goes to the main branch.
      if (action === 'preview' && project.last_commit_sha) {
        return NextResponse.json({ preview: await sendToPreview({ token: conn.access_token, owner, repo, base: project.github_branch ?? 'main', since: project.last_commit_sha, files: toPush, message }) });
      }
      if (action === 'pull_request') {
        // The last pushed commit is deliberately unchanged: nothing has reached the main branch yet.
        return NextResponse.json({ pullRequest: await openPullRequest({ token: conn.access_token, owner, repo, base: project.github_branch ?? 'main', since: project.last_commit_sha ?? null, files: toPush, message }) });
      }
      const result = await pushFilesToGitHub({
        token: conn.access_token,
        owner, repo,
        branch: project.github_branch ?? 'main',
        files: toPush,
        message,
      });

      await supabase.from('projects').update({ last_commit_sha: result.sha }).eq('id', projectId);
      return NextResponse.json({ sha: result.sha, url: result.url });
    }
  } catch (err) {
    if (err instanceof BranchError || err instanceof ShipError) return NextResponse.json({ error: err.message }, { status: 400 });
    console.error('GitHub request failed:', action, err);
    return NextResponse.json({ error: githubMessage(err) }, { status: 502 });
  }

  return NextResponse.json({ error: 'Unknown action' }, { status: 400 });
}
