import { NextRequest, NextResponse } from 'next/server';
import { planPictures, storePictures, GENERATED_IMAGES_BUCKET } from '@/lib/import/pictures-store';
import { withPictures } from '@/lib/import/collect';
import { wrapperFolder } from '@/lib/import/collect';
import { createAdminClient } from '@/lib/supabase/server';
import { createClient } from '@/lib/supabase/server';
import { planImport, needsConfirmation, MAX_FILE_CHARS, type Entry } from '@/lib/import/collect';
import { readSkipped } from '@/lib/import/folder';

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
  // Set when the browser packed a chosen folder itself: the folder is the project's top, and some of it was never sent.
  const fromFolder = formData.get('source') === 'folder';

  if (!file) return NextResponse.json({ error: 'No file provided' }, { status: 400 });
  if (file.size > 20 * 1024 * 1024) return NextResponse.json({ error: 'File too large (max 20 MB)' }, { status: 400 });

  try {
    const JSZip = (await import('jszip')).default;
    const zip = await JSZip.loadAsync(await file.arrayBuffer());
    // Some Windows tools (PowerShell 5.1's Compress-Archive) write folder separators as backslashes. Read them as slashes.
    const zipEntries = Object.entries(zip.files).map(([p, e]) => {
      const path = p.replace(/\\/g, '/');
      return [path, e, e.dir || path.endsWith('/')] as const;
    });

    // A small ZIP can unpack to something enormous, so a file is refused by its declared size before it is unpacked.
    const entries: Entry[] = zipEntries
      .filter(([, , isDir]) => !isDir)
      .map(([path, entry]) => ({
        path,
        read: async () => {
          const declared = (entry as unknown as { _data?: { uncompressedSize?: number } })._data?.uncompressedSize ?? 0;
          return declared > MAX_FILE_CHARS * 4 ? 'x'.repeat(MAX_FILE_CHARS + 1) : entry.async('string');
        },
      }));

    const plan = await planImport(entries, { source: fromFolder ? 'folder' : 'zip', maxFiles: MAX_FILES, forceType, alreadySkipped: fromFolder ? readSkipped(formData.get('skipped')) : undefined });
    if (!plan.ok) return NextResponse.json({ error: plan.error, report: plan.report }, { status: 422 });
    // Pictures the code uses, for React web apps. Planned from names and sizes now; read and stored only after confirming.
    // The importer drops a ZIP's single wrapping folder, so a picture is also known by its path without that folder.
    const wrapper = fromFolder ? '' : wrapperFolder(zipEntries.filter(([p, , isDir]) => !isDir && !p.startsWith('__MACOSX/')).map(([p]) => p));
    const pictures = plan.kind === 'react' ? planPictures(plan.files as Record<string, { content?: string }>, zipEntries
      .filter(([path, , isDir]) => !isDir && !path.split('/').includes('..') && !path.startsWith('__MACOSX/'))
      .map(([path, entry]) => ({
        path: path.slice(wrapper.length),
        declaredSize: (entry as unknown as { _data?: { uncompressedSize?: number } })._data?.uncompressedSize ?? 0,
        bytes: () => entry.async('uint8array'),
      }))) : null;
    // The report must match what will happen: pictures being added are not listed as left out.
    if (pictures && pictures.chosen.size) plan.report = withPictures(plan.report, [...pictures.chosen.keys()]);
    if (pictures && pictures.left.length) plan.report.notes.push(`${pictures.left.length} picture${pictures.left.length === 1 ? '' : 's'} your app uses could not be added, because of size or number limits: ${pictures.left.slice(0, 5).join(', ')}.`);
    if (!confirmed && needsConfirmation(plan.report)) return NextResponse.json({ needsConfirm: true, report: plan.report });

    const admin = await createAdminClient();
    const { data: project, error } = await admin
      .from('projects')
      .insert({ user_id: user.id, name: projectName, framework: plan.framework, files: plan.files, project_type: plan.projectType, is_public: false })
      .select('id, name')
      .single();

    if (error) return NextResponse.json({ error: error.message }, { status: 500 });

    // Only now that the person has confirmed and the project exists. Any failure leaves the project as imported.
    if (pictures && pictures.chosen.size) {
      try {
        await admin.storage.createBucket(GENERATED_IMAGES_BUCKET, { public: true }).catch(() => {});
        const stored = await storePictures(plan.files as Record<string, { content?: string }>, pictures, project.id, admin.storage.from(GENERATED_IMAGES_BUCKET));
        const { error: saveError } = stored.added ? await admin.from('projects').update({ files: stored.files }).eq('id', project.id) : { error: null };
        if (saveError || stored.failed.length) plan.report.notes.push(saveError ? 'The pictures were stored but the app could not be updated to use them.' : `${stored.failed.length} picture${stored.failed.length === 1 ? '' : 's'} could not be added.`);
      } catch (e) {
        console.error('[import] pictures failed:', e);
        plan.report.notes.push('The pictures could not be added. The rest of the project was imported.');
      }
    }

    return NextResponse.json({ project, fileCount: plan.report.kept, framework: plan.framework, project_type: plan.projectType, report: plan.report });
  } catch (err) {
    console.error('ZIP import failed:', err);
    return NextResponse.json({ error: 'That file could not be read as a ZIP.' }, { status: 400 });
  }
}
