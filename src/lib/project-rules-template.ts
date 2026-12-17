// Starter headings for a project's plan and guardrails. They live in project knowledge, which the builder reads on
// every build and edit.

const MARKER = '## Project rules'

export const PROJECT_RULES_TEMPLATE = `## What this app must do
- Who uses it:
- Main jobs it does:
- It is done when:

## Design and technology
-

${MARKER}
- Never change these files:
- Only add a new package if I ask for it
- Do one task at a time, and say what you did not do

## Decisions and known problems
- `

export const hasProjectRulesTemplate = (knowledge: string): boolean => knowledge.includes(MARKER)

/** Adds the headings after what is already written; never replaces it. */
export const withProjectRulesTemplate = (knowledge: string): string =>
  knowledge.trim() ? `${knowledge.trimEnd()}\n\n${PROJECT_RULES_TEMPLATE}` : PROJECT_RULES_TEMPLATE
