// Visitor-tracking beacon injected into every published app's index.html at
// publish time (publish/route.ts, alongside injectPwa). Fires one POST per
// page load to /api/analytics/track with a per-browser-session id (so
// "visitors" can be distinguished from raw page views) — no cookies, no
// third-party script, no PII beyond what the request already carries (IP,
// user-agent) which we don't even store beyond the raw user-agent string.
//
// Same isolation philosophy as the PWA runtime: dependency-free, wrapped in
// try/catch, can never break the app it's embedded in. Inert on the
// preview-builder host (checked via location.hostname) so building/previewing
// a project never pollutes its own analytics. This can't be a window.top
// check — every published app is ALSO served inside a sandboxed srcDoc
// iframe (src/app/app/[slug]/page.tsx, for XSS isolation), so window.top !==
// window.self is true there too; a top-check would silently kill tracking
// on 100% of real published traffic.

export const ANALYTICS_MARKER = '<!--wyber-analytics-->'

const PREVIEW_BUILDER_HOST = (() => {
  try { return new URL(process.env.NEXT_PUBLIC_PREVIEW_BUILDER_URL || 'https://preview-builder.wyberai.com').hostname }
  catch { return 'preview-builder.wyberai.com' }
})()

function buildSnippet(projectId: string, publicPath: string): string {
  return String.raw`
${ANALYTICS_MARKER}
<script>
(function () {
  try {
    if (location.hostname === ${JSON.stringify(PREVIEW_BUILDER_HOST)}) return; // inert on the editor's live-preview host
    var KEY = 'wyber:analytics-session';
    var sessionId = sessionStorage.getItem(KEY);
    if (!sessionId) {
      sessionId = 'sid_' + Math.random().toString(36).slice(2) + Date.now().toString(36);
      sessionStorage.setItem(KEY, sessionId);
    }
    var payload = JSON.stringify({
      projectId: ${JSON.stringify(projectId)},
      // Every published app is served inside a sandboxed srcDoc iframe
      // (src/app/app/[slug]/page.tsx, for XSS isolation), where
      // location.pathname is always the literal string "srcdoc" — using it
      // meant the Analytics panel's "Top Pages" showed "srcdoc" for 100% of
      // real visitors on every published app, not just this one. The real
      // path is known once, at publish time, so it's baked in here instead.
      path: ${JSON.stringify(publicPath)},
      referrer: document.referrer || null,
      sessionId: sessionId,
    });
    var send = function (url, body) {
      if (navigator.sendBeacon) {
        navigator.sendBeacon(url, new Blob([body], { type: 'application/json' }));
      } else {
        fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: body, keepalive: true }).catch(function () {});
      }
    };
    send('https://wyberai.com/api/analytics/track', payload);

    // What people do on the page, sent in small batches: taps on call / WhatsApp / email / UPI links, other taps (the button's own
    // words, never anything typed), form submissions, how far down they scroll, how long they stay and how fast the page loaded.
    // Nothing a visitor types is read. Sent when the page is hidden or closed, and at once for a tap that leaves the page.
    var PID = ${JSON.stringify(projectId)}, PATH = ${JSON.stringify(publicPath)};
    var queue = [], taps = 0, done = false, depths = {}, lcp = 0, cls = 0, visible = 0, since = Date.now();
    var flush = function () {
      if (!queue.length) return;
      send('https://wyberai.com/api/analytics/track', JSON.stringify({ projectId: PID, sessionId: sessionId, path: PATH, events: queue.splice(0, 12) }));
    };
    var note = function (kind, name, value) { queue.push({ kind: kind, name: name, value: value }); if (queue.length >= 10) flush(); };
    document.addEventListener('click', function (e) {
      try {
        var el = e.target && e.target.closest ? e.target.closest('a,button,[role=button]') : null;
        if (!el) return;
        var href = (el.getAttribute('href') || '').toLowerCase();
        if (href.indexOf('tel:') === 0) { note('contact', 'call'); flush(); return; }
        if (href.indexOf('mailto:') === 0) { note('contact', 'email'); flush(); return; }
        if (href.indexOf('upi:') === 0) { note('contact', 'upi'); flush(); return; }
        if (/^(https?:)?\/\/(wa\.me|api\.whatsapp\.com|wa\.link)/.test(href)) { note('contact', 'whatsapp'); flush(); return; }
        if (taps >= 20) return;
        taps++;
        if (/^https?:/.test(href)) {
          var host = new URL(href).host;
          if (host !== location.host) { note('click', 'outbound ' + host.slice(0, 40)); flush(); return; }
        }
        var label = (el.getAttribute('aria-label') || el.textContent || '').replace(/\s+/g, ' ').trim().slice(0, 40);
        if (label && !/@|\d{6,}/.test(label)) note('click', label.toLowerCase());
      } catch (x) {}
    }, true);
    document.addEventListener('submit', function (e) {
      try { var f = e.target; note('form', String((f && (f.id || f.getAttribute('name'))) || 'form').slice(0, 40)); flush(); } catch (x) {}
    }, true);
    window.addEventListener('scroll', function () {
      try {
        var d = document.documentElement, room = d.scrollHeight - d.clientHeight;
        if (room <= 0) return;
        var p = (window.scrollY / room) * 100;
        [25, 50, 75, 100].forEach(function (m) { if (!depths[m] && p >= (m === 100 ? 98 : m)) { depths[m] = 1; note('scroll', String(m)); } });
      } catch (x) {}
    }, { passive: true });
    try { new PerformanceObserver(function (l) { var es = l.getEntries(); if (es.length) lcp = es[es.length - 1].startTime; }).observe({ type: 'largest-contentful-paint', buffered: true }); } catch (x) {}
    try { new PerformanceObserver(function (l) { l.getEntries().forEach(function (s) { if (!s.hadRecentInput) cls += s.value; }); }).observe({ type: 'layout-shift', buffered: true }); } catch (x) {}
    var leave = function () {
      try {
        if (document.visibilityState === 'visible') { since = Date.now(); return; }
        visible += Date.now() - since;
        if (!done) {
          done = true;
          var secs = Math.round(visible / 1000);
          if (secs >= 1) note('time', '', Math.min(1800, secs));
          if (lcp) note('vital', 'lcp', Math.round(lcp));
          note('vital', 'cls', Math.round(cls * 1000));
        }
        flush();
      } catch (x) {}
    };
    document.addEventListener('visibilitychange', leave);
    window.addEventListener('pagehide', leave);

    // Live-error alerts: report uncaught errors real visitors hit, so the
    // owner gets "visitors hit an error → Fix it" (/api/app-errors). Each
    // distinct message is sent once per page load, max 5 per load.
    var seen = {}, sent = 0;
    var report = function (message, stack, source) {
      try {
        message = String(message || '').slice(0, 500);
        if (!message || seen[message] || sent >= 5) return;
        seen[message] = 1; sent++;
        send('https://wyberai.com/api/app-errors', JSON.stringify({
          projectId: ${JSON.stringify(projectId)},
          path: ${JSON.stringify(publicPath)},
          message: message,
          stack: String(stack || '').slice(0, 2000),
          source: String(source || '').slice(0, 300),
        }));
      } catch (e) {}
    };
    window.addEventListener('error', function (e) {
      if (!e || !e.message) return; // resource-load errors (img/script 404s) carry no message
      report(e.message, e.error && e.error.stack, e.filename);
    });
    window.addEventListener('unhandledrejection', function (e) {
      var r = e && e.reason;
      report(r && r.message ? r.message : r, r && r.stack, '');
    });
  } catch (e) {}
})();
</script>`
}

export function injectAnalytics(html: string, opts: { projectId: string; publicPath?: string }): string {
  if (html.includes(ANALYTICS_MARKER)) return html
  const snippet = buildSnippet(opts.projectId, opts.publicPath || '/')
  return html.includes('</body>')
    ? html.replace('</body>', `${snippet}\n</body>`)
    : html + snippet
}
