// The files a Vercel build needs around a project's own files (package.json, vite config, index.html, an entry file when one is missing).
// Copied unchanged from src/app/api/deploy/route.ts so a deploy into the person's own Vercel account builds exactly like ours; a test
// (own-hosting.test.ts) checks the two have not drifted apart.

// Build scaffold files needed for Vercel to build the app
export function getBuildScaffold(framework: string, projectName: string): Record<string, string> {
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
export function ensureEntryPoints(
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
