// The Tailwind 4 form of THEME_EXTEND in ../design-system.ts (same tokens, radii, fonts and animations). A test fails if the two drift.
// Generated; only used by projects on the new web stack (see ./index.ts).

export const TAILWIND4_THEME_CSS = String.raw`@custom-variant dark (&:where(.dark, .dark *));
@theme inline {
  --color-border: hsl(var(--border));
  --color-input: hsl(var(--input));
  --color-ring: hsl(var(--ring));
  --color-background: hsl(var(--background));
  --color-foreground: hsl(var(--foreground));
  --color-primary: hsl(var(--primary));
  --color-primary-foreground: hsl(var(--primary-foreground));
  --color-secondary: hsl(var(--secondary));
  --color-secondary-foreground: hsl(var(--secondary-foreground));
  --color-destructive: hsl(var(--destructive));
  --color-destructive-foreground: hsl(var(--destructive-foreground));
  --color-muted: hsl(var(--muted));
  --color-muted-foreground: hsl(var(--muted-foreground));
  --color-accent: hsl(var(--accent));
  --color-accent-foreground: hsl(var(--accent-foreground));
  --color-popover: hsl(var(--popover));
  --color-popover-foreground: hsl(var(--popover-foreground));
  --color-card: hsl(var(--card));
  --color-card-foreground: hsl(var(--card-foreground));
  --radius-lg: var(--radius);
  --radius-md: calc(var(--radius) - 2px);
  --radius-sm: calc(var(--radius) - 4px);
  --animate-fade-in: fade-in 0.5s ease-out both;
  --animate-scale-in: scale-in 0.2s ease-out both;
  --animate-accordion-down: accordion-down 0.2s ease-out;
  --animate-accordion-up: accordion-up 0.2s ease-out;
  --animate-marquee: marquee 30s linear infinite;
  --animate-aurora: aurora 16s ease-in-out infinite alternate;
  --animate-gradient-spin: gradient-spin 6s linear infinite;
  --animate-drift: drift 20s ease-in-out infinite;
  --animate-twinkle: twinkle 4s ease-in-out infinite;
  --animate-blob-morph: blob-morph 14s ease-in-out infinite;
  --animate-grid-pan: grid-pan 26s linear infinite;
  --animate-stripe-pan: stripe-pan 20s linear infinite;
  --animate-wave-drift: wave-drift 30s ease-in-out infinite;
  --animate-float-orb: float-orb 10s ease-in-out infinite;
  --animate-gradient-move: gradient-move 6s linear infinite;
  --animate-shimmer-sweep: shimmer-sweep 1.8s ease-in-out infinite;
}
@theme inline reference {
  --font-sans: var(--font-sans), Inter, ui-sans-serif, system-ui, sans-serif;
  --font-display: var(--font-display), var(--font-sans), Inter, sans-serif;
  --font-mono: var(--font-mono), JetBrains Mono, ui-monospace, monospace;
}
@keyframes fade-in { from { opacity: 0; transform: translateY(8px); } to { opacity: 1; transform: translateY(0); } }
@keyframes scale-in { from { opacity: 0; transform: scale(0.97); } to { opacity: 1; transform: scale(1); } }
@keyframes accordion-down { from { height: 0; } to { height: var(--radix-accordion-content-height); } }
@keyframes accordion-up { from { height: var(--radix-accordion-content-height); } to { height: 0; } }
@keyframes marquee { from { transform: translateX(0); } to { transform: translateX(-50%); } }
@keyframes aurora { 0% { transform: translate(0, 0) scale(1); } 50% { transform: translate(5%, -8%) scale(1.15); } 100% { transform: translate(-5%, 6%) scale(0.95); } }
@keyframes gradient-spin { to { transform: rotate(360deg); } }
@keyframes drift { 0% { transform: translate(0,0) scale(1); } 33% { transform: translate(3%,-4%) scale(1.08); } 66% { transform: translate(-4%,3%) scale(0.95); } 100% { transform: translate(0,0) scale(1); } }
@keyframes twinkle { 0%,100% { opacity: 0.15; } 50% { opacity: 1; } }
@keyframes blob-morph { 0% { border-radius: 42% 58% 65% 35% / 45% 45% 55% 55%; transform: rotate(0deg) scale(1); } 25% { border-radius: 60% 40% 30% 70% / 55% 65% 35% 45%; transform: rotate(8deg) scale(1.04); } 50% { border-radius: 35% 65% 55% 45% / 40% 30% 70% 60%; transform: rotate(-6deg) scale(0.97); } 75% { border-radius: 55% 45% 40% 60% / 65% 55% 45% 35%; transform: rotate(4deg) scale(1.02); } 100% { border-radius: 42% 58% 65% 35% / 45% 45% 55% 55%; transform: rotate(0deg) scale(1); } }
@keyframes grid-pan { 0% { background-position: 0px 0px; } 100% { background-position: 120px 120px; } }
@keyframes stripe-pan { 0% { background-position: 0px 0px; } 100% { background-position: 200px 0px; } }
@keyframes wave-drift { 0% { transform: translateX(0%); } 50% { transform: translateX(-3%); } 100% { transform: translateX(0%); } }
@keyframes float-orb { 0% { transform: translateY(0); } 50% { transform: translateY(calc(var(--float-distance, 16px) * -1)); } 100% { transform: translateY(0); } }
@keyframes gradient-move { 0% { background-position: 0% 50%; } 100% { background-position: 200% 50%; } }
@keyframes shimmer-sweep { 0% { transform: translateX(-120%); } 100% { transform: translateX(120%); } }
@utility container { margin-inline: auto; width: 100%; padding-inline: 1.5rem; @media (width >= 96rem) { max-width: 1400px; } }
@layer base {
  *, ::after, ::before, ::backdrop, ::file-selector-button { border-color: hsl(var(--border)); }
  button:not(:disabled), [role="button"]:not(:disabled) { cursor: pointer; }
}
/* As under Tailwind 3: "hidden" beats "inline-flex" and friends on the same element; "md:flex" and friends still show it. */
@layer utilities {
  .hidden:is(.block, .flex, .grid, .inline, .inline-block, .inline-flex, .inline-grid, .table, .contents, .flow-root) { display: none; }
  @media (width >= 40rem) { .hidden.sm\:block { display: block; } .hidden.sm\:flex { display: flex; } .hidden.sm\:grid { display: grid; } .hidden.sm\:inline { display: inline; } .hidden.sm\:inline-block { display: inline-block; } .hidden.sm\:inline-flex { display: inline-flex; } .hidden.sm\:inline-grid { display: inline-grid; } .hidden.sm\:table { display: table; } .hidden.sm\:contents { display: contents; } .hidden.sm\:flow-root { display: flow-root; } }
  @media (width >= 48rem) { .hidden.md\:block { display: block; } .hidden.md\:flex { display: flex; } .hidden.md\:grid { display: grid; } .hidden.md\:inline { display: inline; } .hidden.md\:inline-block { display: inline-block; } .hidden.md\:inline-flex { display: inline-flex; } .hidden.md\:inline-grid { display: inline-grid; } .hidden.md\:table { display: table; } .hidden.md\:contents { display: contents; } .hidden.md\:flow-root { display: flow-root; } }
  @media (width >= 64rem) { .hidden.lg\:block { display: block; } .hidden.lg\:flex { display: flex; } .hidden.lg\:grid { display: grid; } .hidden.lg\:inline { display: inline; } .hidden.lg\:inline-block { display: inline-block; } .hidden.lg\:inline-flex { display: inline-flex; } .hidden.lg\:inline-grid { display: inline-grid; } .hidden.lg\:table { display: table; } .hidden.lg\:contents { display: contents; } .hidden.lg\:flow-root { display: flow-root; } }
  @media (width >= 80rem) { .hidden.xl\:block { display: block; } .hidden.xl\:flex { display: flex; } .hidden.xl\:grid { display: grid; } .hidden.xl\:inline { display: inline; } .hidden.xl\:inline-block { display: inline-block; } .hidden.xl\:inline-flex { display: inline-flex; } .hidden.xl\:inline-grid { display: inline-grid; } .hidden.xl\:table { display: table; } .hidden.xl\:contents { display: contents; } .hidden.xl\:flow-root { display: flow-root; } }
  @media (width >= 96rem) { .hidden.\32 xl\:block { display: block; } .hidden.\32 xl\:flex { display: flex; } .hidden.\32 xl\:grid { display: grid; } .hidden.\32 xl\:inline { display: inline; } .hidden.\32 xl\:inline-block { display: inline-block; } .hidden.\32 xl\:inline-flex { display: inline-flex; } .hidden.\32 xl\:inline-grid { display: inline-grid; } .hidden.\32 xl\:table { display: table; } .hidden.\32 xl\:contents { display: contents; } .hidden.\32 xl\:flow-root { display: flow-root; } }
}`
