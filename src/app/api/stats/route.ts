import { NextResponse } from 'next/server';
import { createClient } from '@/lib/supabase/server';

export const revalidate = 60;

export async function GET() {
  try {
    const supabase = await createClient();

    const [
      { count: projectCount },
      { count: userCount },
      { count: templateCount },
      { count: deployCount },
    ] = await Promise.all([
      supabase.from('projects').select('*', { count: 'exact', head: true }),
      supabase.from('profiles').select('*', { count: 'exact', head: true }),
      supabase.from('community_templates').select('*', { count: 'exact', head: true }),
      supabase.from('deployments').select('*', { count: 'exact', head: true }),
    ]);

    return NextResponse.json({
      projects: projectCount ?? 0,
      users: userCount ?? 0,
      templates: templateCount ?? 0,
      deployments: deployCount ?? 0,
    });
  } catch {
    // Never invented numbers: a failed count says so.
    return NextResponse.json({ error: 'Counts are not available.' }, { status: 503 });
  }
}
