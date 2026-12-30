'use client';
import { useState, type FormEvent } from 'react';
import { CV_ACCEPT, LANGUAGES, MAX_CV_BYTES } from '@/lib/careers/options';

export function ApplyForm() {
  const [done, setDone] = useState(false);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  async function send(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const data = new FormData(e.currentTarget);
    if (!data.getAll('languages').length) return setError('Please tick the languages you speak.');
    const cv = data.get('cv');
    if (cv instanceof File && cv.size > MAX_CV_BYTES) return setError('Your CV is larger than 3 MB. Please attach a smaller file.');
    setBusy(true); setError('');
    try {
      const res = await fetch('/api/careers/apply', { method: 'POST', body: data });
      const out = await res.json().catch(() => ({}));
      if (res.ok) setDone(true);
      else setError(out.error || 'Something went wrong. Please try again.');
    } catch {
      setError('You seem to be offline. Please try again.');
    }
    setBusy(false);
  }

  if (done) {
    return (
      <div className="rf-careers-form" role="status">
        <h3>Application received.</h3>
        <p style={{ color: 'var(--rf-ink2)' }}>Thank you. If you are shortlisted, we will contact you on the phone number or email you gave.</p>
      </div>
    );
  }

  const field = (name: string, label: string, extra: Record<string, unknown> = {}) => (
    <label className="f">{label}<input name={name} required {...extra} /></label>
  );

  return (
    <form className="rf-careers-form" onSubmit={send}>
      <div className="rf-careers-row">{field('name', 'Full name', { autoComplete: 'name', maxLength: 80 })}{field('phone', 'Phone or WhatsApp', { type: 'tel', autoComplete: 'tel', minLength: 10, maxLength: 20 })}</div>
      <div className="rf-careers-row">{field('email', 'Email', { type: 'email', autoComplete: 'email', maxLength: 120 })}{field('city', 'City or town', { autoComplete: 'address-level2', maxLength: 80 })}</div>
      <label className="f"><span>Your CV <small>(PDF or Word, up to 3 MB)</small></span><input type="file" name="cv" accept={CV_ACCEPT} required /></label>
      <fieldset>
        <legend>Which of these can you speak comfortably?</legend>
        {LANGUAGES.map(l => <label key={l} className="rf-careers-opt"><input type="checkbox" name="languages" value={l} />{l}</label>)}
      </fieldset>
      <label className="rf-careers-opt"><input type="checkbox" name="consent" value="yes" required />I agree that WyberAi may use these details and my CV to assess my application.</label>
      <input type="text" name="website" tabIndex={-1} autoComplete="off" aria-hidden="true" style={{ position: 'absolute', left: -9999 }} />
      {error && <p className="rf-careers-err" role="alert">{error}</p>}
      <div className="rf-careers-actions"><button className="rf-btn" type="submit" disabled={busy}>{busy ? 'Sending…' : 'Send application'}</button></div>
    </form>
  );
}
