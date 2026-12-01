import { NextRequest, NextResponse } from 'next/server';
import { createAdminClient, createClient } from '@/lib/supabase/server';
import { pushFilesToGitHub, listUserRepos, createRepo, getPushableRepo } from '@/lib/github/client';
import { buildExpoProject, expoRunGuide } from '@/lib/expo-project';
import { changesSince, getBranchHead } from '@/lib/github/pull';
import { openPullRequest } from '@/lib/github/pull-request';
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

  const { action, projectId, repoName, files, commitMessage, headSha, force } = await req.json();

  const supabase = await createAdminClient();
  if (projectId && await githubIsOwnerOnly(supabase, user, String(projectId))) {
    return NextResponse.json({ error: GITHUB_OWNER_ONLY_MESSAGE, ownerOnly: true }, { status: 403 });
  }
  const { data: conn } = await supabase.from('github_connections').select('access_token').eq('user_id', user.id).maybeSingle();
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

    if (action === 'push' || action === 'pull_request') {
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
      }
      // Nothing with a live key in it leaves for GitHub, whatever kind of project it is.
      const secrets = scanForExposedSecrets(toPush);
      if (!secrets.ok) return NextResponse.json({ error: secretBlockedMessage('Push', secrets.findings) }, { status: 400 });

      const [owner, repo] = project.github_repo.split('/');
      const message = commitMessage || `wyber: update via AI — ${new Date().toISOString().slice(0, 16)}`;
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
    console.error('GitHub request failed:', action, err);
    const reason = err instanceof Error ? err.message.split(' - ')[0].slice(0, 200) : 'unknown error';
    return NextResponse.json({ error: `GitHub request failed: ${reason}` }, { status: 502 });
  }

  return NextResponse.json({ error: 'Unknown action' }, { status: 400 });
}
