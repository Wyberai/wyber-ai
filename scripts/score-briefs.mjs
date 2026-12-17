// Runs the nightly build score for real (spends model credits): node scripts/score-briefs.mjs [website|webapp|saas|mobile]
// Needs ANTHROPIC_API_KEY in the environment. Writes verify-out/nightly-<date>.md. Nothing is stored anywhere else.
import { spawnSync } from 'node:child_process'
if (!process.env.ANTHROPIC_API_KEY) { console.error('Set ANTHROPIC_API_KEY first. This builds 20 projects with the real model and costs credits on that key.'); process.exit(1) }
const env = { ...process.env, SCORE_BRIEFS: '1', ...(process.argv[2] ? { SCORE_ONLY: process.argv[2] } : {}) }
const r = spawnSync('npx', ['vitest', 'run', 'src/lib/pipeline/nightly.live.test.ts'], { stdio: 'inherit', env, shell: true })
process.exit(r.status ?? 1)
