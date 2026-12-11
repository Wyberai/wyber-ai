// Two different things are both called "GitHub" (and a few other names): the tools your AI agents use (Settings -> Integrations, run by
// Composio) and the sign-ins your own project uses (pushing code to GitHub, your database, payments). They are separate connections.
// These helpers let each screen say so plainly instead of leaving a person to wonder why "connected" in one place shows nothing in the other.

export interface AgentConnection { toolkit: string; status: string }

/** True when the person has an active connection for this service in Settings -> Integrations (the AI agent tools). */
export const agentHas = (connections: AgentConnection[] | null | undefined, toolkit: string): boolean =>
  !!connections?.some(c => c.toolkit.toLowerCase() === toolkit.toLowerCase() && c.status === 'ACTIVE')

/** Services whose Settings -> Integrations card needs a pointer to where the project's own sign-in lives. */
export const PROJECT_SIGNIN: Record<string, { where: string; tab?: string }> = {
  github: { where: 'Pushing your project’s code to GitHub is a separate sign-in: Settings → GitHub.', tab: 'github' },
}

export const INTEGRATIONS_NOTE = 'These connections are for your AI agents’ tools. Things your own app uses (pushing code to GitHub, your database, payments, email) are set up separately: in Settings → GitHub, or inside each project.'
export const GITHUB_PANEL_NOTE = 'GitHub is already connected for your AI agents in Settings → Integrations. That connection is separate from this one: pushing this project’s code to your repository needs its own sign-in, which you only do once for all your projects.'
