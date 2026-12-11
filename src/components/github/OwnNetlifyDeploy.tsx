'use client';
import { HostConnect } from './HostConnect';

// "Send to my Netlify account": connect with a token and deploy, inside the GitHub panel. Hidden until Netlify is switched on. See HostConnect.
export function OwnNetlifyDeploy({ projectId }: { projectId?: string }) {
  return <HostConnect host="netlify" projectId={projectId} />;
}
