import { NextRequest, NextResponse } from 'next/server';
import { createAdminClient } from '@/lib/supabase/server';
import { createClient } from '@/lib/supabase/server';
import { planImport, needsConfirmation, MAX_FILE_CHARS, type Entry } from '@/lib/import/collect';

// What is kept and what is left out is decided in lib/import/collect.ts, shared with the GitHub importer. A project is
// only created once the person has seen that report (confirm=true), unless there is nothing to tell them.

const MAX_FILES = 150;

export async function POST(req: NextRequest) {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  const formData = await req.formData();
  const file = formData.get('file') as File | null;
  const projectName = (formData.get('name') as string) || 'Imported Project';
  const forceType = (formData.get('type') as string) || null; // 'app' | 'mobile' | null
  const confirmed = formData.get('confirm') === 'true';

  if (!file) return NextResponse.json({ error: 'No file provided' }, { status: 400 });
  if (file.size > 20 * 1024 * 1024) return NextResponse.json({ error: 'File too large (max 20 MB)' }, { status: 400 });

  try {
    const JSZip = (await import('jszip')).default;
    const zip = await JSZip.loadAsync(await file.arrayBuffer());

    // A small ZIP can unpack to something enormous, so a file is refused by its declared size before it is unpacked.
    const entries: Entry[] = Object.entries(zip.files)
      .filter(([, entry]) => !entry.dir)
      .map(([path, entry]) => ({
        path,
        read: async () => {
          const declared = (entry as unknown as { _data?: { uncompressedSize?: number } })._data?.uncompressedSize ?? 0;
          return declared > MAX_FILE_CHARS * 4 ? 'x'.repeat(MAX_FILE_CHARS + 1) : entry.async('string');
        },
      }));

    const plan = await planImport(entries, { source: 'zip', maxFiles: MAX_FILES, forceType });
    if (!plan.ok) return NextResponse.json({ error: plan.error, report: plan.report }, { status: 422 });
    if (!confirmed && needsConfirmation(plan.report)) return NextResponse.json({ needsConfirm: true, report: plan.report });

    const admin = await createAdminClient();
    const { data: project, error } = await admin
      .from('projects')
      .insert({ user_id: user.id, name: projectName, framework: plan.framework, files: plan.files, project_type: plan.projectType, is_public: false })
      .select('id, name')
      .single();

    if (error) return NextResponse.json({ error: error.message }, { status: 500 });

    return NextResponse.json({ project, fileCount: plan.report.kept, framework: plan.framework, project_type: plan.projectType, report: plan.report });
  } catch (err) {
    console.error('ZIP import failed:', err);
    return NextResponse.json({ error: 'That file could not be read as a ZIP.' }, { status: 400 });
  }
}
