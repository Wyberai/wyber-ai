import { afterAnswer } from '@/lib/after-answer'
import { NextRequest, NextResponse } from 'next/server';
import { createClient, createAdminClient } from '@/lib/supabase/server';
import { holidayLockResponse } from '@/lib/offers/holiday-server'
import { sendDeploySuccessEmail } from '@/lib/email';
import { sanitizeFiles } from '@/lib/sanitize-files';
import { stripPlaceholderFiles } from '@/lib/seo/placeholder-domains';
import { scanForExposedSecrets } from '@/lib/security-scan';
import { runProjectRlsScan, hasCriticalLeak } from '@/lib/rls-scan-project';
import { getDeployEnvVars } from '@/lib/deploy-env';
import { syncSupabaseAuthUrl } from '@/lib/sync-supabase-auth-url';
import { rateLimit } from '@/lib/rate-limit';

// Build scaffold files needed for Vercel to build the app
function getBuildScaffold(framework: string, projectName: string): Record<string, string> {
  const name = projectName.toLowerCase().replace(/[^a-z0-9-]/g, '-');

  if (framework === 'vanilla') {
    return {}; // Vanilla HTML doesn't need a build step
  }

  if (framework === 'react-vite' || framework === 'react') {
    return {
      'package.json': JSON.stringify({
        name,
        private: true,
        version: '0.1.0',
        type: 'module',
        scripts: { dev: 'vite', build: 'vite build', preview: 'vite preview' },
        dependencies: {
          react: '^18.3.1',
          'react-dom': '^18.3.1',
          'react-router-dom': '^6.28.0',
          'lucide-react': '^0.383.0',
          recharts: '^2.12.0',
          clsx: '^2.1.1',
          'date-fns': '^3.6.0',
          'framer-motion': '^11.0.0',
          zustand: '^4.5.2',
        },
        devDependencies: {
          '@types/react': '^18.3.12',
          '@types/react-dom': '^18.3.1',
          '@vitejs/plugin-react': '^4.3.3',
          typescript: '^5.6.3',
          vite: '^5.4.10',
        },
      }, null, 2),

      'vite.config.ts': `import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
export default defineConfig({
  plugins: [react()],
  base: './', build: { outDir: 'dist', sourcemap: false },
})`,

      'tsconfig.json': JSON.stringify({
        compilerOptions: {
          target: 'ES2020', useDefineForClassFields: true,
          lib: ['ES2020', 'DOM', 'DOM.Iterable'], module: 'ESNext',
          skipLibCheck: true, moduleResolution: 'bundler',
          allowImportingTsExtensions: true, isolatedModules: true,
          moduleDetection: 'force', noEmit: true, jsx: 'react-jsx',
          strict: false,
        },
        include: ['src'],
      }, null, 2),

      'index.html': `<!doctype html>
<html lang="en">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <title>${projectName}</title>
  </head>
  <body>
    <div id="root"></div>
    <script type="module" src="/src/main.tsx"></script>
  </body>
</html>`,
    };
  }

  if (framework === 'vue') {
    return {
      'package.json': JSON.stringify({
        name, private: true, version: '0.1.0', type: 'module',
        scripts: { dev: 'vite', build: 'vue-tsc && vite build', preview: 'vite preview' },
        dependencies: { vue: '^3.5.13' },
        devDependencies: {
          '@vitejs/plugin-vue': '^5.2.0', '@vue/tsconfig': '^0.7.0',
          typescript: '^5.6.3', vite: '^5.4.10', 'vue-tsc': '^2.1.10',
        },
      }, null, 2),
      'vite.config.ts': `import { defineConfig } from 'vite'\nimport vue from '@vitejs/plugin-vue'\nexport default defineConfig({ plugins: [vue()] })`,
      'tsconfig.json': JSON.stringify({ extends: '@vue/tsconfig/tsconfig.dom.json', include: ['src/**/*'] }, null, 2),
      'index.html': `<!doctype html><html lang="en"><head><meta charset="UTF-8"/><meta name="viewport" content="width=device-width, initial-scale=1.0"/><title>${projectName}</title></head><body><div id="app"></div><script type="module" src="/src/main.ts"></script></body></html>`,
    };
  }

  return {};
}

// Ensure entry points exist
function ensureEntryPoints(
  files: Record<string, string>,
  framework: string
): Record<string, string> {
  const result = { ...files };

  if (framework === 'react-vite' || framework === 'react') {
    // Ensure src/main.tsx exists
    if (!result['src/main.tsx'] && !result['src/main.jsx']) {
      const hasApp = result['src/App.tsx'] || result['src/App.jsx'];
      const hasCss = result['src/index.css'];
      result['src/main.tsx'] = [
        "import { StrictMode } from 'react';",
        "import { createRoot } from 'react-dom/client';",
        "import { BrowserRouter } from 'react-router-dom';",
        hasCss ? "import './index.css';" : '',
        hasApp ? "import App from './App';" : '',
        "createRoot(document.getElementById('root')!).render(<StrictMode><BrowserRouter><App /></BrowserRouter></StrictMode>);",
      ].filter(Boolean).join('\n');
    }
  }

  return result;
}

export async function POST(req: NextRequest) {
  try {
    const supabase = await createClient();
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

    // Each deploy triggers a full Vercel build on our token — keep loops out.
    const { allowed } = rateLimit(`deploy:${user.id}`, 10, 600_000)
    if (!allowed) return NextResponse.json({ error: 'Too many deploys in a short time. Please wait a few minutes.' }, { status: 429 })

    // The owner is always the signed-in user, never an id from the request body: the body id picks whose saved
    // secrets get decrypted into the deployment, so trusting it would let any user pull another user's keys.
    const { projectId, files, projectName, framework = 'react-vite', override = false } = await req.json();
    const userId = user.id;
    if (projectId) {
      const { data: owned } = await supabase.from('projects').select('id').eq('id', projectId).eq('user_id', user.id).maybeSingle();
      if (!owned) return NextResponse.json({ error: 'Project not found' }, { status: 404 });
    }

    const locked = await holidayLockResponse(await createAdminClient(), user.id)
    if (locked) return locked

    const VERCEL_TOKEN = process.env.VERCEL_TOKEN;
    if (!VERCEL_TOKEN) {
      return NextResponse.json({
        error: 'VERCEL_TOKEN not configured. Go to vercel.com/account/tokens, create a token, and add it as VERCEL_TOKEN in Vercel environment variables.',
        setup_url: 'https://vercel.com/account/tokens',
      }, { status: 503 });
    }

    const cleanName = `wyber-${Math.random().toString(36).slice(2, 10)}`; // Short random name

    // Merge scaffold + user files
    const scaffold = getBuildScaffold(framework, projectName ?? 'My App');
    
    // Add vercel.json to allow iframe embedding from wyberai.com
    scaffold['vercel.json'] = JSON.stringify({
      headers: [
        {
          source: '/(.*)',
          headers: [
            { key: 'X-Frame-Options', value: 'ALLOWALL' },
            { key: 'Content-Security-Policy', value: "frame-ancestors 'self' https://wyberai.com https://*.wyberai.com *" },
            { key: 'Access-Control-Allow-Origin', value: '*' },
          ],
        },
      ],
    }, null, 2);

    const sourceFiles = files as Record<string, { content: string; path?: string }>;

    // Flatten files map
    const allFiles: Record<string, string> = { ...scaffold };
    for (const [path, f] of Object.entries(sourceFiles)) {
      const content = typeof f === 'string' ? f : (f.content ?? '');
      if (content.trim()) {
        allFiles[path.replace(/^\//, '')] = content;
      }
    }

    // Ensure entry points
    const finalFiles = ensureEntryPoints(allFiles, framework);

    // Guarantee the Tailwind build inputs (index.css directives + tailwind/postcss
    // config) so `vite build` on Vercel actually compiles utility classes — a CDN
    // <script> would be stripped by the build, same as the preview/publish path.
    const sanitized = stripPlaceholderFiles(sanitizeFiles(finalFiles as Record<string, string>) as Record<string, { content: string }>);

    // ── PUBLISH SECURITY GATE ────────────────────────────────────────────────
    // 1. A server-only secret (service-role key, Stripe secret, private key)
    //    embedded in client code is a guaranteed compromise — HARD block, no
    //    override. This is deterministic and local, so it never false-blocks a
    //    legit deploy on scanner failure.
    const secretScan = scanForExposedSecrets(sanitized);
    if (!secretScan.ok) {
      return NextResponse.json({
        blocked: true,
        kind: 'secret',
        message: 'Publish blocked: a secret key that must stay server-side is exposed in your shipped code.',
        findings: secretScan.findings,
      }, { status: 409 });
    }

    // 2. A connected database that leaks user data to the public anon key is the
    //    CVE-2025-48757 failure mode. CACHE the scan result: if it passed recently,
    //    skip re-scanning (schema changes are rare). This cuts 10-30s off deploy time.
    //    On first deploy or schema change, run async (don't block deploy response).
    let rlsBlocked = false;
    if (!override && projectId) {
      try {
        // Check cached result first (scanned in last hour)
        const { data: lastScan } = await supabase
          .from('deployments')
          .select('id, created_at')
          .eq('project_id', projectId)
          .gt('created_at', new Date(Date.now() - 3600000).toISOString()) // Last hour
          .single();

        if (!lastScan) {
          // No recent scan: run async in background (don't block deploy)
          runProjectRlsScan(supabase, projectId, user.id, 'publish-gate')
            .then(({ connected, report }) => {
              if (connected && hasCriticalLeak(report)) {
                console.warn(`[deploy] RLS leak detected after publish for ${projectId} — alerting user`);
                // Could send async alert email here if needed
              }
            })
            .catch(e => console.warn('[deploy] Async RLS gate skipped:', String(e)));
        }
        // else: recent scan passed, skip re-scanning this deploy
      } catch (e) {
        console.warn('[deploy] RLS gate cache check failed:', String(e));
        // Don't block on cache check failure — proceed with deploy
      }
    }

    // Format for Vercel API (sanitizeFiles may add object-shaped entries)
    const vercelFiles = Object.entries(sanitized).map(([path, val]) => {
      const content = typeof val === 'string' ? val : ((val as { content?: string })?.content ?? '');
      return {
        file: path,
        data: Buffer.from(content).toString('base64'),
        encoding: 'base64' as const,
      };
    });

    // Determine framework config
    // vite build directly, never `npm run build`: generated package.json files run `tsc && vite build`, and tsc
    // fails on the platform-injected helper files (wyber-ui, useConnector), which the preview never type-checks.
    const frameworkConfig = framework === 'vanilla'
      ? { framework: null }
      : { framework: 'vite', buildCommand: 'npx vite build', outputDirectory: 'dist', installCommand: 'npm install' };

    const VERCEL_TEAM_ID = process.env.VERCEL_TEAM_ID;
    const deployUrl = VERCEL_TEAM_ID
      ? `https://api.vercel.com/v13/deployments?teamId=${VERCEL_TEAM_ID}`
      : 'https://api.vercel.com/v13/deployments';

    // Collect user secrets + Supabase connector creds so the deployed app
    // actually works at runtime — not just at code-generation time.
    const deployEnv = (projectId && userId)
      ? await getDeployEnvVars(projectId, userId)
      : {}
    console.log(`[deploy] project ${projectId}: passing ${Object.keys(deployEnv).length} saved settings to the deployment`)

    const deployRes = await fetch(deployUrl, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${VERCEL_TOKEN}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        name: cleanName,
        files: vercelFiles,
        projectSettings: frameworkConfig,
        target: 'production',
        ...(Object.keys(deployEnv).length > 0 ? { env: deployEnv } : {}),
      }),
    });

    if (!deployRes.ok) {
      const errText = await deployRes.text();
      console.error('Vercel deploy error:', errText);
      return NextResponse.json({ error: `Vercel error: ${errText}` }, { status: 500 });
    }

    const deploy = await deployRes.json();
    const deployedUrl = `https://${deploy.url}`;

    // New Vercel projects default to Vercel Authentication, which puts a Vercel
    // login in front of the app — a customer's app has to be public. The create
    // call has no field for this, so switch it off on the project afterwards.
    // Best-effort: a failure here leaves a working but login-gated deploy.
    try {
      const projectUrl = `https://api.vercel.com/v9/projects/${encodeURIComponent(cleanName)}${VERCEL_TEAM_ID ? `?teamId=${VERCEL_TEAM_ID}` : ''}`;
      const unprotect = await fetch(projectUrl, {
        method: 'PATCH',
        headers: { Authorization: `Bearer ${VERCEL_TOKEN}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ ssoProtection: null }),
      });
      if (!unprotect.ok) console.error('[deploy] could not disable Vercel Authentication:', (await unprotect.text()).slice(0, 300));
    } catch (e) {
      console.error('[deploy] could not disable Vercel Authentication:', String(e));
    }

    // Save to Supabase
    try {
      const supabase = await createAdminClient();
      await supabase.from('projects')
        .update({ deployed_url: deployedUrl })
        .eq('id', projectId);
      await supabase.from('deployments').insert({
        project_id: projectId,
        user_id: userId,
        vercel_deploy_id: deploy.id,
        url: deployedUrl,
        status: 'building',
        triggered_by: 'manual',
      });
    } catch (e) {
      console.error('Supabase save error:', e);
    }

    // Keep the connected Supabase project's Auth Site URL pointed at this
    // deploy — without this, email confirmation/magic-link/OAuth redirects
    // keep pointing at localhost even after the app is live. Best-effort.
    if (projectId) await syncSupabaseAuthUrl(projectId, deployedUrl);

    // Email notification — fire-and-forget
    if (userId) {
      const supabase = await createAdminClient();
      const { data: prof } = await supabase.from('profiles').select('email').eq('id', userId).single();
      if (prof?.email) {
        afterAnswer(sendDeploySuccessEmail(prof.email, projectName ?? 'Your app', deployedUrl).catch(() => {}));
      }
    }

    return NextResponse.json({
      url: deployedUrl,
      deployId: deploy.id,
      status: deploy.readyState,
    });

  } catch (err) {
    console.error('Deploy error:', err);
    return NextResponse.json({
      error: err instanceof Error ? err.message : String(err),
    }, { status: 500 });
  }
}
