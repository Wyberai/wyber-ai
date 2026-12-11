'use client';
import { HostConnect } from './HostConnect';

// "Deploy to my Vercel account": connect with a token and deploy, inside the GitHub panel. See HostConnect.
export function OwnVercelDeploy({ projectId }: { projectId?: string }) {
  return <HostConnect host="vercel" projectId={projectId} />;
}
