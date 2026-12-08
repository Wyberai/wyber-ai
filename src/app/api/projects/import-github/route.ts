import { openToken } from '@/lib/github/token';
import { NextRequest, NextResponse } from 'next/server';
import { createAdminClient, createClient } from '@/lib/supabase/server';
import { planImport, needsConfirmation, MAX_FILE_CHARS, type Entry } from '@/lib/import/collect';

// Optional token for private repos / higher GitHub API rate limits — same
// `github_connections` table the real "Connect GitHub" flow writes to
// (src/app/api/auth/github/callback/route.ts). This used to read
// `profiles.github_token`, a column nothing writes to anymore (see the fix
// in src/app/api/github/route.ts), so a connected account's private-repo
// imports always silently fell back to unauthenticated requests.
async function getGithubToken(admin: Awaited<ReturnType<typeof createAdminClient>>, userId: string): Promise<string | undefined> {
  const { data } = await admin.from('github_connections').select('access_token').eq('user_id', userId).maybeSingle();
  return data?.access_token ? openToken(data.access_token) : undefined;
}

const MAX_FILES = 120;

function parseGithubUrl(url: string): { owner: string; repo: string; branch: string } | null {
  try {
    const u = new URL(url.trim());
    if (!u.hostname.includes('github.com')) return null;
    const parts = u.pathname.replace(/^\//, '').split('/');
    const owner = parts[0];
    const repo = parts[1]?.replace(/\.git$/, '');
    const branch = parts[3] || 'main'; // /tree/<branch>
    if (!owner || !repo) return null;
    return { owner, repo, branch };
  } catch { return null; }
}

async function fetchWithFallback(url: string, token?: string): Promise<Response> {
  const headers: Record<string, string> = { Accept: 'application/vnd.github+json', 'X-GitHub-Api-Version': '2022-11-28' };
  if (token) headers['Authorization'] = `Bearer ${token}`;
  return fetch(url, { headers });
}

export async function POST(req: NextRequest) {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  const { url, name, type, confirm } = await req.json() as { url: string; name?: string; type?: string; confirm?: boolean };
  const parsed = parseGithubUrl(url);
  if (!parsed) return NextResponse.json({ error: 'Invalid GitHub URL' }, { status: 400 });

  const { owner, repo, branch } = parsed;

  const admin = await createAdminClient();
  const token = await getGithubToken(admin, user.id);

  // Try main, then master if branch not found
  const branchesToTry = branch === 'main' ? ['main', 'master'] : [branch];
  let treeData: { tree: { path: string; type: string; url: string; size: number }[]; truncated?: boolean } | null = null;
  let usedBranch = branch;

  for (const b of branchesToTry) {
    const treeRes = await fetchWithFallback(
      `https://api.github.com/repos/${owner}/${repo}/git/trees/${b}?recursive=1`,
      token,
    );
    if (treeRes.ok) {
      treeData = await treeRes.json();
      usedBranch = b;
      break;
    }
  }

  if (!treeData) return NextResponse.json({ error: `Could not access repo "${owner}/${repo}". Check the URL or make the repo public.` }, { status: 404 });

  // GitHub cuts very large file lists short; importing part of a project without knowing which part would mislead.
  if (treeData.truncated) return NextResponse.json({ error: 'This repository is too large to import completely, so it was not imported.' }, { status: 422 });

  const entries: Entry[] = (treeData.tree || []).filter(f => f.type === 'blob').map(blob => ({
    path: blob.path,
    read: async () => {
      if (blob.size > MAX_FILE_CHARS * 4) return 'x'.repeat(MAX_FILE_CHARS + 1); // reported as too large without downloading
      const headers: Record<string, string> = {};
      if (token) headers['Authorization'] = `Bearer ${token}`;
      const encoded = blob.path.split('/').map(encodeURIComponent).join('/');
      const res = await fetch(`https://raw.githubusercontent.com/${owner}/${repo}/${usedBranch}/${encoded}`, { headers });
      return res.ok ? res.text() : null;
    },
  }));

  // The type buttons on the import screen send 'app' for anything but mobile, so only 'mobile' forces a type.
  const plan = await planImport(entries, { source: 'github', maxFiles: MAX_FILES, forceType: type });
  if (!plan.ok) return NextResponse.json({ error: plan.error, report: plan.report }, { status: 422 });
  if (!confirm && needsConfirmation(plan.report)) return NextResponse.json({ needsConfirm: true, report: plan.report });

  const projectName = name || `${repo} (imported)`;
  const { data: project, error } = await admin
    .from('projects')
    .insert({ user_id: user.id, name: projectName, framework: plan.framework, files: plan.files, project_type: plan.projectType, is_public: false })
    .select('id, name')
    .single();

  if (error) return NextResponse.json({ error: error.message }, { status: 500 });

  return NextResponse.json({ project, fileCount: plan.report.kept, framework: plan.framework, project_type: plan.projectType, report: plan.report });
}
