import { NextRequest, NextResponse } from 'next/server';
import { isPhoneProject } from '@/lib/is-phone-project'
import { createClient, createServiceClient } from '@/lib/supabase/server';
import { holidayLockResponse } from '@/lib/offers/holiday-server'
import { sanitizeFiles } from '@/lib/sanitize-files';
import { paymentsExportNote } from '@/lib/app-functions/export-note';
import { scanForExposedSecrets } from '@/lib/security-scan';
import { rateLimit } from '@/lib/rate-limit';
import { buildStorePack } from '@/lib/mobile-store-pack';
import { buildExpoProject } from '@/lib/expo-project';
import { projectDocument, envNames, envExample } from '@/lib/project-docs';
import { hostingFiles, hostingGuide, viteConfigFiles } from '@/lib/hosting-files';
import { toNextProject, nextExportBlocker } from '@/lib/next-export';
import { buildProjectFiles, atProjectPaths } from '@/lib/project-files/build';
import { loadProjectRecords } from '@/lib/project-files/records';
import { freshenDoc } from '@/lib/project-files/freshen';
import { cleanSnapshot, ownerOf } from '@/lib/site-export/clean';
import { wordPressTheme } from '@/lib/site-export/wordpress-theme';
import { modelOf, vueApp, vueSite } from '@/lib/site-export/vue-project';
import { stripPlaceholderAddresses, stripPlaceholderFiles } from '@/lib/seo/placeholder-domains';
import { standaloneFileName, toStandaloneHtml } from '@/lib/standalone-html';
import { flutterExportEnabled, flutterFromProjectFiles } from '@/lib/flutter-app';

// GET — a plain clicked link (e.g. from the MCP export_code tool's response,
// which can only ever offer a URL for the user to click, not fire a POST)
// authenticated by the browser's own WyberAi session cookie, same as any
// other authenticated download link in the app.
export async function GET(req: NextRequest) {
  const { searchParams } = new URL(req.url)
  return handleExport(searchParams.get('project_id') ?? searchParams.get('projectId'), searchParams.get('format') ?? 'zip')
}

export async function POST(req: NextRequest) {
  const { projectId, format, snapshot } = await req.json();
  return handleExport(projectId, format, snapshot)
}

async function handleExport(projectId: string | null, format: string | null, snapshot?: unknown) {
  // Auth: only the project owner may export
  const auth = await createClient()
  const { data: { user } } = await auth.auth.getUser()
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  const { allowed } = rateLimit(`export:${user.id}`, 20, 600_000)
  if (!allowed) return NextResponse.json({ error: 'Too many exports in a short time. Please wait a few minutes.' }, { status: 429 })

  if (!projectId) return NextResponse.json({ error: 'projectId required' }, { status: 400 })

  const supabase = createServiceClient();
  const { data: project } = await supabase
    .from('projects')
    .select('*')
    .eq('id', projectId)
    .single();

  // Gate: the owner, or a workspace member / editor collaborator. The service client is used only after this check.
  const { canEditProject } = await import('@/lib/project-access')
  if (!project || !(await canEditProject(supabase, user.id, projectId))) return NextResponse.json({ error: 'Project not found' }, { status: 404 });

  const locked = await holidayLockResponse(supabase, project.user_id)
  if (locked) return locked

  if (format === 'json') {
    // Return all project data as JSON
    const { data: generations } = await supabase
      .from('generations')
      .select('prompt, files_changed, created_at, credits_used')
      .eq('project_id', projectId)
      .neq('status', 'turn-start')
      .order('created_at', { ascending: true });

    return NextResponse.json({
      project: {
        id: project.id,
        name: project.name,
        framework: project.framework,
        files: project.files,
        created_at: project.created_at,
        updated_at: project.updated_at,
        deployed_url: project.deployed_url,
        github_repo: project.github_repo,
      },
      generations: generations ?? [],
      exportedAt: new Date().toISOString(),
      note: 'This export contains all your project files and generation history. Your data belongs to you.',
    });
  }

  // One self-contained HTML file: the same page the editor's preview builds, without the editor's helper script. For people who want
  // a plain file to open, host anywhere, or send, rather than a project to run.
  if (format === 'html') {
    if (project.project_type === 'mobile') return NextResponse.json({ error: 'A mobile app cannot be downloaded as one HTML file. Use the project download, WyberAi Go or an APK build.' }, { status: 400 })
    const clean = sanitizeFiles((project.files ?? {}) as Record<string, { content: string }>)
    const leak = scanForExposedSecrets(clean as Record<string, { content: string } | string>)
    if (!leak.ok) {
      const summary = leak.findings.map(f => `${f.name} in ${f.file}`).join('; ')
      return NextResponse.json({ error: `Export blocked: exposed secret detected (${summary}). Move it to an env var before exporting.` }, { status: 400 })
    }
    // The handler is called directly (no network hop): it is the route the editor's own preview uses.
    const { POST: bundle } = await import('@/app/api/web-bundle/route')
    const built = await bundle(new NextRequest('http://internal.invalid/api/web-bundle', { method: 'POST', body: JSON.stringify({ files: clean, projectId }) }))
    const out = await built.json().catch(() => ({})) as { html?: string; error?: string }
    if (!out.html || out.error) return NextResponse.json({ error: `The page could not be built: ${out.error ?? 'no output'}` }, { status: 502 })
    return new Response(stripPlaceholderAddresses('index.html', toStandaloneHtml(out.html, String(project.name ?? ''))), {
      headers: { 'Content-Type': 'text/html; charset=utf-8', 'Content-Disposition': `attachment; filename="${standaloneFileName(project.name)}"` },
    })
  }

  // The same mobile app as a Flutter project. Off unless FLUTTER_EXPORT=on, and only for apps the structured mobile builder made.
  if (format === 'flutter') {
    if (!flutterExportEnabled()) return NextResponse.json({ error: 'Flutter download is not available yet.' }, { status: 404 })
    if (!isPhoneProject(project, {})) return NextResponse.json({ error: 'Flutter download is for mobile apps.' }, { status: 400 })
    const made = flutterFromProjectFiles((project.files ?? {}) as Record<string, { content: string }>)
    if (!made.ok) return NextResponse.json({ error: made.reason }, { status: 400 })
    const FlutterZip = (await import('jszip')).default
    const flutterZip = new FlutterZip()
    for (const [path, content] of Object.entries(made.files)) flutterZip.file(path, content)
    return new Response(new Uint8Array(await flutterZip.generateAsync({ type: 'uint8array' })), {
      headers: { 'Content-Type': 'application/zip', 'Content-Disposition': `attachment; filename="${made.package}-flutter.zip"` },
    })
  }

  // A WordPress theme, or the project in Vue. A website is copied as it looks, from a snapshot the person's own browser
  // took; nothing of theirs is run on this server. An app from our record templates becomes a working Vue app.
  if (format === 'wordpress' || format === 'vue') {
    if (isPhoneProject(project, {})) return NextResponse.json({ error: 'A phone app cannot be downloaded this way.' }, { status: 400 })
    const files = (project.files ?? {}) as Record<string, { content: string }>
    const leak = scanForExposedSecrets(files)
    if (!leak.ok) return NextResponse.json({ error: `Export blocked: exposed secret detected (${leak.findings.map(f => `${f.name} in ${f.file}`).join('; ')}).` }, { status: 400 })
    const records = modelOf(files)
    let made: Record<string, string>
    if (format === 'vue' && records) made = vueApp(records.model, records.currency)
    else {
      if (project.project_type !== 'website') return NextResponse.json({ error: format === 'vue' ? 'Vue is available for websites and for apps built from our templates.' : 'A WordPress theme is for websites. An app with records and sign-in is not something WordPress can run.' }, { status: 400 })
      const page = cleanSnapshot(snapshot)
      if (!page.body) return NextResponse.json({ error: 'The page could not be read. Open the preview and try again.' }, { status: 400 })
      made = format === 'wordpress' ? wordPressTheme(String(project.name ?? ''), page, ownerOf(files)) : vueSite(String(project.name ?? ''), page, ownerOf(files))
    }
    const Zip = (await import('jszip')).default
    const zip = new Zip()
    const folder = String(project.name ?? 'site').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '') || 'site'
    // WordPress wants the theme inside a folder of its own.
    for (const [path, content] of Object.entries(made)) zip.file(format === 'wordpress' ? `${folder}/${path}` : path, stripPlaceholderAddresses(path, content))
    return new Response(new Uint8Array(await zip.generateAsync({ type: 'uint8array' })), {
      headers: { 'Content-Type': 'application/zip', 'Content-Disposition': `attachment; filename="${folder}-${format === 'wordpress' ? 'wordpress-theme' : 'vue'}.zip"` },
    })
  }

  if (format === 'zip' || format === 'nextjs') {
    const asNext = format === 'nextjs';
    // Return files as a ZIP-compatible structure
    const JSZip = (await import('jszip')).default;
    const zip = new JSZip();

    // Sanitize before export: guarantees entry points, package.json toolchain,
    // and stubs missing imports so the exported project actually builds
    // (mirrors the same pass deploy/route.ts runs before pushing to Vercel).
    // A mobile project gets the Expo scaffold instead: sanitizeFiles is the web (Vite) repair pass, and a stored mobile
    // app has no package.json or entry file of its own, so without this the download cannot be started.
    const rawFiles = project.files as Record<string, { content: string }>;
    const expo = project.project_type === 'mobile' ? buildExpoProject(rawFiles, { name: String(project.name ?? '') }) : null;
    let files = expo ? expo.files : sanitizeFiles(rawFiles);
    if (asNext) {
      const blocker = expo ? 'Mobile apps cannot be downloaded as Next.js.' : nextExportBlocker(files as Record<string, { content: string }>);
      if (blocker) return NextResponse.json({ error: blocker }, { status: 400 });
      files = toNextProject(files as Record<string, { content: string }>, String(project.name ?? ''));
    }

    files = stripPlaceholderFiles(files as Record<string, { content: string }>);
    const secretScan = scanForExposedSecrets(files);
    if (!secretScan.ok) {
      const summary = secretScan.findings.map(f => `${f.name} in ${f.file}`).join('; ');
      return NextResponse.json({ error: `Export blocked: exposed secret detected (${summary}). Move it to an env var before exporting.` }, { status: 400 });
    }
    for (const [path, file] of Object.entries(files)) {
      const content = typeof file === 'string' ? file : file.content ?? '';
      zip.file(path, content);
    }

    // Extras for whoever receives the download. The project's own files are never replaced.
    const extras: Record<string, string> = { ...(expo ? {} : { ...viteConfigFiles(files), ...hostingFiles(files) }) };
    const settings = envNames(files);
    if (settings.length) extras['.env.example'] = envExample(settings);
    extras['docs/PROJECT.md'] = projectDocument(files, { name: String(project.name ?? ''), knowledge: String(project.knowledge ?? '') });
    // An app that takes payments through the WyberAi gateway depends on it after download: say so, and say how to run it on your own server.
    const payNote = paymentsExportNote(files as Record<string, { content?: string } | string>);
    if (payNote) extras['docs/PAYMENTS.md'] = payNote;
    // Project knowledge is free text, so the document is checked for keys like the code is.
    if (!scanForExposedSecrets({ 'docs/PROJECT.md': { content: extras['docs/PROJECT.md'] } }).ok) {
      extras['docs/PROJECT.md'] = projectDocument(files, { name: String(project.name ?? '') });
    }
    // The project files. The download still works if the history behind them cannot be read.
    // Written from the files as they leave, so the package list and run commands match the download.
    try {
      const fresh = atProjectPaths(buildProjectFiles(await loadProjectRecords(supabase, { ...project, files })))
      for (const [path, content] of Object.entries(fresh)) {
        const saved = (files as Record<string, { content?: string } | string>)[path]
        extras[path] = freshenDoc(typeof saved === 'string' ? saved : saved?.content, content)
      }
    } catch (e) { console.error('[export] project files failed', projectId, e) }
    // A README at the top, where a developer or GitHub looks first: the project's own README from the project files, unless one is already there.
    if (!('README.md' in files) && !('README.md' in extras)) {
      const own = extras['docs/wyber/README.md'] ?? (files as Record<string, { content?: string } | string>)['docs/wyber/README.md'];
      const body = typeof own === 'string' ? own : (own as { content?: string } | undefined)?.content;
      if (body) extras['README.md'] = body;
    }
    for (const [path, content] of Object.entries(extras)) if (!(path in files) || path.startsWith('docs/wyber/')) zip.file(path, content);

    const hasSupabaseEnv = Object.keys(files).some(p => /supabase/i.test(p));
    const looksMobile = project.project_type === 'mobile' || Object.keys(files).some(p => /^(src\/)?screens\//i.test(p));
    if (looksMobile) {
      // Store pack: plain-language drafts for the Play Console and App Store Connect forms, built from what the code does.
      for (const [path, text] of Object.entries(buildStorePack(files, String(project.name ?? '')))) zip.file(path, text);
    }
    // Mobile projects are stored with project_type='mobile' (framework is often
    // still 'react-vite'), so key off project_type — with a framework/App.tsx
    // fallback — to decide Expo vs web run instructions.
    const isMobile = project.project_type === 'mobile'
      || /react-native|expo/i.test(String(project.framework ?? ''))
      || Object.keys(files).some(p => /^(src\/)?screens\//i.test(p));

    // README — the run instructions differ by framework. A React Native / Expo
    // project uses the Expo CLI + EAS, not Vite, and reads EXPO_PUBLIC_* env
    // vars; a web project uses Vite + VITE_* vars. Shipping the wrong steps
    // (the old web-only README) sent mobile users down a dead end.
    const publicPrefix = asNext ? 'NEXT_PUBLIC_' : 'VITE_';
    const setupLine = hasSupabaseEnv
      ? (isMobile
          ? '- This project uses Supabase. Set `EXPO_PUBLIC_SUPABASE_URL` and `EXPO_PUBLIC_SUPABASE_ANON_KEY` (check `lib/supabase*` for values to move into a `.env` / app config) before running.'
          : `- This project uses Supabase. Set \`${publicPrefix}SUPABASE_URL\` and \`${publicPrefix}SUPABASE_ANON_KEY\`` + ' (or check `src/lib/supabase.ts` for hardcoded values to move into env vars) before running.')
      : '- No external services required.';

    const running = isMobile
      ? `\`\`\`bash
npm install
npx expo start        # opens Expo Dev Tools — scan the QR with Expo Go, or press i / a for a simulator
\`\`\`

## Building a production app (App Store / Play Store)
\`\`\`bash
npm install -g eas-cli
eas login
eas build:configure
eas build --platform ios      # or --platform android
eas submit --platform ios     # upload the build to the store
\`\`\`
Requires a free Expo account. See https://docs.expo.dev/build/introduction/ .`
      : `\`\`\`bash
npm install
npm run build   # verifies the project builds cleanly
npm run dev
\`\`\``;

    zip.file('WYBER_EXPORT.md', `# ${project.name}

Exported from WyberAi on ${new Date().toLocaleDateString()}

## Framework
${isMobile ? 'Expo / React Native' : asNext ? 'Next.js with TypeScript (see NEXTJS.md)' : project.framework}

## Files
${Object.keys(files).join('\n')}

## Required setup
${setupLine}${expo?.unpinned.length ? `\n- Check these package versions in package.json before installing (listed as "*"): ${expo.unpinned.join(', ')}` : ''}

## Running locally
${running}
${expo ? '' : hostingGuide(files)}
Your code belongs to you. No WyberAi dependency required to run this app.
`);

    const buffer = Buffer.from(await zip.generateAsync({ type: 'arraybuffer' }));

    return new Response(buffer, {
      headers: {
        'Content-Type': 'application/zip',
        'Content-Disposition': `attachment; filename="${project.name.replace(/[^a-z0-9]/gi, '-')}.zip"`,
      },
    });
  }

  return NextResponse.json({ error: 'Invalid format' }, { status: 400 });
}
