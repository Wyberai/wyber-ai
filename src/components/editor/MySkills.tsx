'use client';
import { useCallback, useEffect, useState } from 'react';
import { createClient } from '@/lib/supabase/client';
import { MAX_INSTRUCTIONS, matchSkills, parseSkillFile, type Skill } from '@/lib/user-skills';
import { makePack, readPack } from '@/lib/skill-pack';
import { readSaved, SAVED_KEY, withSaved } from '@/lib/saved-requests';

const SKILL_FILES_ON = process.env.NEXT_PUBLIC_SKILL_FILES === 'on';

// The person's skills, shown under "My rules". Rules apply to every build; a skill is used only when the request calls for it.
// Read and written straight to the database, whose rules let a person see only their own.
const BLANK: Skill = { name: '', description: '', triggers: '', instructions: '', enabled: true };
const EXAMPLE = '---\nname: GST billing\ndescription: How I want bills and invoices to work\ntriggers: bill, invoice, GST\n---\n- Show amounts in rupees with two decimals\n- Every bill has a number, date and GSTIN\n- Totals show tax separately';

export function MySkills() {
  const [skills, setSkills] = useState<Skill[] | null>(null);
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState<Skill | null>(null);
  const [pasted, setPasted] = useState('');
  const [tryText, setTryText] = useState('');
  const [status, setStatus] = useState('');

  const load = useCallback(async () => {
    const { data, error } = await createClient().from('user_skills').select('id, name, description, triggers, instructions, enabled').order('name');
    if (!error) setSkills((data ?? []) as Skill[]);
  }, []);
  useEffect(() => { void load(); }, [load]);

  // Hidden until it can really load and save.
  if (!skills) return null;

  const save = async () => {
    if (!draft) return;
    const row = { name: draft.name.trim(), description: draft.description.trim(), triggers: draft.triggers.trim(), instructions: draft.instructions.trim(), enabled: draft.enabled, updated_at: new Date().toISOString() };
    if (!row.name || !row.instructions) { setStatus('A skill needs a name and instructions.'); return; }
    const db = createClient();
    const { error } = draft.id ? await db.from('user_skills').update(row).eq('id', draft.id) : await db.from('user_skills').insert(row);
    if (error) { setStatus(error.code === '23505' ? 'You already have a skill with that name.' : error.message); return; }
    setDraft(null); setPasted(''); setStatus('Saved. It applies to all your projects.'); void load();
  };
  const remove = async (s: Skill) => {
    if (!s.id || !window.confirm(`Delete the skill "${s.name}"?`)) return;
    const { error } = await createClient().from('user_skills').delete().eq('id', s.id);
    setStatus(error ? error.message : 'Deleted.'); if (!error) { setDraft(null); void load(); }
  };

  const saved = () => { try { return readSaved(localStorage.getItem(SAVED_KEY)); } catch { return []; } };
  const exportPack = () => {
    const url = URL.createObjectURL(new Blob([makePack(skills, saved())], { type: 'application/json' }));
    const link = document.createElement('a');
    link.href = url; link.download = 'wyber-skills.json'; link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };
  const importPack = async (file: File) => {
    const pack = file.size < 500_000 ? readPack(await file.text(), skills.map(s => s.name)) : null;
    if (!pack) { setStatus('That is not a WyberAi skill file.'); return; }
    if (pack.skills.length) {
      const { error } = await createClient().from('user_skills').insert(pack.skills.map(s => ({ ...s, updated_at: new Date().toISOString() })));
      if (error) { setStatus(error.message); return; }
    }
    try {
      localStorage.setItem(SAVED_KEY, JSON.stringify([...pack.requests].reverse().reduce(withSaved, saved())));
      window.dispatchEvent(new Event('wyber-saved-requests'));
    } catch { /* not kept */ }
    const count = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'}`;
    setStatus(`Added ${count(pack.skills.length, 'skill')} and ${count(pack.requests.length, 'saved request')}.${pack.skills.length ? ' Skills arrive switched off: read each, then switch it on.' : ''}`);
    void load();
  };

  const box = { width: '100%', background: 'var(--bg-elevated)', border: '1px solid var(--ide-border)', borderRadius: 8, padding: '8px 10px', color: 'var(--ide-text)', fontSize: 12, lineHeight: 1.5, fontFamily: 'inherit' } as const;
  const link = { background: 'none', border: 'none', padding: 0, cursor: 'pointer', color: 'var(--app-accent)', fontSize: 12, fontWeight: 700, fontFamily: 'inherit' } as const;
  const used = tryText.trim() ? matchSkills(skills, tryText) : [];

  return (
    <div style={{ flexShrink: 0, maxHeight: '60%', overflowY: 'auto', borderTop: '1px solid var(--ide-border)', padding: '10px 14px' }}>
      <button type="button" aria-expanded={open} onClick={() => setOpen(v => !v)}
        style={{ width: '100%', display: 'flex', justifyContent: 'space-between', gap: 8, background: 'none', border: 'none', padding: 0, cursor: 'pointer', color: 'var(--ide-text)', fontSize: 12, fontWeight: 700, textAlign: 'left' }}>
        <span>My skills (all projects){skills.length ? ` · ${skills.length}` : ''}</span>
        <span aria-hidden="true">{open ? '▾' : '▸'}</span>
      </button>
      {open && (
        <div style={{ marginTop: 8, display: 'flex', flexDirection: 'column', gap: 8 }}>
          <p style={{ margin: 0, fontSize: 12, lineHeight: 1.5, color: 'var(--ide-text2)' }}>Teach the builder how you do a particular thing, once. A skill is used in any of your projects when your request mentions one of its trigger words or its name. Don’t put passwords or keys here.</p>
          {skills.map(s => (
            <div key={s.id} style={{ display: 'flex', justifyContent: 'space-between', gap: 8, fontSize: 12, color: 'var(--ide-text2)' }}>
              <button type="button" style={link} onClick={() => { setDraft(s); setStatus(''); }}>{s.name}</button>
              <span>{s.enabled ? (s.triggers || 'matched by description') : 'off'}</span>
            </div>
          ))}
          {draft ? (
            <>
              {!draft.id && (
                <>
                  <textarea aria-label="Paste a SKILL.md" value={pasted} rows={4} placeholder={EXAMPLE} style={{ ...box, fontFamily: 'var(--font-mono, monospace)', resize: 'vertical' }}
                    onChange={e => { setPasted(e.target.value); if (e.target.value.trim()) setDraft({ ...draft, ...parseSkillFile(e.target.value) }); }} />
                  <div style={{ fontSize: 12, color: 'var(--ide-text3)' }}>Paste a SKILL.md above, or fill in the boxes.</div>
                </>
              )}
              <input aria-label="Skill name" value={draft.name} maxLength={60} placeholder="Name" style={box} onChange={e => setDraft({ ...draft, name: e.target.value })} />
              <input aria-label="What it is for" value={draft.description} maxLength={500} placeholder="What it is for" style={box} onChange={e => setDraft({ ...draft, description: e.target.value })} />
              <input aria-label="Trigger words" value={draft.triggers} maxLength={300} placeholder="Trigger words, with commas: bill, invoice, GST" style={box} onChange={e => setDraft({ ...draft, triggers: e.target.value })} />
              <textarea aria-label="Instructions" value={draft.instructions} maxLength={MAX_INSTRUCTIONS} rows={7} placeholder="Instructions" style={{ ...box, resize: 'vertical', fontFamily: 'var(--font-mono, monospace)' }} onChange={e => setDraft({ ...draft, instructions: e.target.value })} />
              <label style={{ display: 'flex', gap: 6, alignItems: 'center', fontSize: 12, color: 'var(--ide-text2)' }}><input type="checkbox" checked={draft.enabled} onChange={e => setDraft({ ...draft, enabled: e.target.checked })} /> Use this skill</label>
              <div style={{ display: 'flex', gap: 10, alignItems: 'center' }}>
                <button type="button" className="btn btn-primary" style={{ fontSize: 12 }} onClick={save}>Save skill</button>
                <button type="button" style={link} onClick={() => { setDraft(null); setPasted(''); setStatus(''); }}>Cancel</button>
                {draft.id && <button type="button" style={{ ...link, color: 'var(--app-bad)' }} onClick={() => remove(draft)}>Delete</button>}
              </div>
            </>
          ) : (
            <button type="button" style={{ ...link, alignSelf: 'flex-start' }} onClick={() => { setDraft({ ...BLANK }); setStatus(''); }}>+ Add a skill</button>
          )}
          {skills.length > 0 && !draft && (
            <>
              <input aria-label="Try a request" value={tryText} placeholder="Check: type a request to see which skills it would use" style={box} onChange={e => setTryText(e.target.value)} />
              {tryText.trim() && <div role="status" style={{ fontSize: 12, color: 'var(--ide-text2)' }}>{used.length ? `Would use: ${used.map(s => s.name).join(', ')}` : 'No skill would be used for that.'}</div>}
            </>
          )}
          {SKILL_FILES_ON && !draft && (
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 12, alignItems: 'center', fontSize: 12, color: 'var(--ide-text2)' }}>
              <button type="button" style={link} onClick={exportPack}>Save skills and requests to a file</button>
              <label style={{ ...link, position: 'relative' }}>Bring in a file
                <input type="file" accept=".json,application/json" style={{ position: 'absolute', inset: 0, opacity: 0, cursor: 'pointer' }} onChange={e => { const f = e.target.files?.[0]; e.target.value = ''; if (f) void importPack(f); }} />
              </label>
            </div>
          )}
          {status && <div role="status" style={{ fontSize: 12, color: 'var(--ide-text3)' }}>{status}</div>}
        </div>
      )}
    </div>
  );
}
