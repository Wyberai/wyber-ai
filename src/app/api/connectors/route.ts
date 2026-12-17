import { NextRequest, NextResponse } from 'next/server';
import { FORMS_SERVICE } from '@/lib/app-connect/destinations';
import { createClient, createAdminClient } from '@/lib/supabase/server';
import { mayActOnProject } from '@/lib/project-access';
import { encrypt, decrypt } from '@/lib/secrets-crypto';
import { clearUntrustedConnector } from '@/lib/trusted-connector'
import { publicConnector, isPrivateSupabaseKey } from '@/lib/public-connector'

function safeDecrypt(val: string): string | null {
  if (!val) return val
  // Values encrypted with AES-256-GCM have format "iv:authTag:ciphertext" (3 colons min)
  if (val.split(':').length === 3) {
    try {
      return decrypt(val)
    } catch (e) {
      // This DID match the encrypted-value shape, so a throw here means the
      // encryption key was rotated or the ciphertext is corrupt — not "this
      // was actually a legacy plaintext value" (that's the branch below,
      // which never reaches decrypt() at all). The old code silently fell
      // through and returned the raw ciphertext as if it were a valid API
      // key — a connector would look mysteriously "broken" (or worse, the
      // ciphertext would get used as a real credential and fail elsewhere)
      // with zero signal anywhere about why. Log it and return null instead.
      console.error('[connectors] failed to decrypt stored api_key — key rotation or corruption:', String(e))
      return null
    }
  }
  return val // plaintext legacy value
}

export async function GET(req: NextRequest) {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  const { searchParams } = new URL(req.url);
  const projectId = searchParams.get('projectId');

  const { data } = await supabase
    .from('project_connectors')
    .select('*')
    .eq('project_id', projectId)
    .eq('user_id', user.id);

  // Saved keys stay on the server: see lib/public-connector.ts for the one public exception.
  const connectors = (data || []).map(c => publicConnector(c, () => safeDecrypt(c.api_key)))

  return NextResponse.json({ connectors });
}

export async function POST(req: NextRequest) {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  const { projectId, service, apiKey, config } = await req.json();
  if (typeof projectId !== 'string' || !projectId || typeof service !== 'string' || !service || typeof apiKey !== 'string' || !apiKey.trim()) {
    return NextResponse.json({ error: 'projectId, service and apiKey are required' }, { status: 400 });
  }
  // Where form entries go is the owner's choice alone and has its own checked address (/api/project-forms).
  if (service === FORMS_SERVICE) return NextResponse.json({ error: 'Use Business plugins to set this up.' }, { status: 400 });
  // This key is written into the app's own code, so a private one would be published to the world.
  if (service === 'supabase' && isPrivateSupabaseKey(apiKey.trim())) {
    return NextResponse.json({ error: 'That is your Supabase secret (service role) key. Use the anon or publishable key here, and replace the secret key in Supabase if you have shared it.' }, { status: 400 });
  }
  // Only on a project the caller may change. Otherwise a row could be planted on someone else's project, which then
  // blocks the owner from connecting that service.
  if (!(await mayActOnProject(await createAdminClient(), user.id, projectId))) return NextResponse.json({ error: 'Project not found' }, { status: 404 });
  await clearUntrustedConnector(await createAdminClient(), projectId, service, user.id);

  const { data, error } = await supabase
    .from('project_connectors')
    .upsert({
      project_id: projectId,
      user_id: user.id,
      service,
      api_key: encrypt(apiKey),
      config,
      connected_at: new Date().toISOString(),
    }, { onConflict: 'project_id,service' })
    .select()
    .single();

  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json({ connector: publicConnector(data, () => apiKey) });
}

export async function DELETE(req: NextRequest) {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  const { projectId, service } = await req.json();
  // Disconnecting Supabase also forgets the setup access given with it. Leaving that behind would let WyberAi go on
  // changing a project the owner believes is disconnected.
  const services = service === 'supabase' ? ['supabase', 'supabase-oauth'] : [service];
  for (const name of services) {
    const { error } = await supabase.from('project_connectors').delete().eq('project_id', projectId).eq('service', name).eq('user_id', user.id);
    if (error) return NextResponse.json({ error: 'Could not disconnect. Please try again.' }, { status: 500 });
  }
  return NextResponse.json({ success: true });
}