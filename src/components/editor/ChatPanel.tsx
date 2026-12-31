'use client'
import { registerPhotoOffered } from '@/lib/register/table';
import { RegisterStart } from './RegisterStart';
import { socialStudioOffered } from '@/lib/social/studio';
import { openSocial } from '@/lib/social/view';
import { ErrorBoundary } from '@/components/shared/ErrorBoundary';
import { hasSignIn } from '@/lib/has-sign-in';
import { codeText } from '@/lib/data-mode';
import { notBuiltSentence } from '@/lib/not-built-note';
import { compactProgress } from '@/lib/progress-lines';
import { useViewMode } from '@/lib/view-mode';
import { PLAIN_CHAT_KEYS } from '@/lib/plain-words';
import { explainableNoChange } from '@/lib/no-change-reply';
import { ASK_LANG, parseAskBlockBody } from '@/lib/builder-tools/ask';
import { AskCard } from './AskCard';
import { answerOnly, withNothingChangedNote } from '@/lib/chat-only';
import { ChatSearch } from './ChatSearch';
import { DraftBar } from './DraftBar';
import { SideCopyBar } from './SideCopyBar';
import { SavedRequests, saveRequest } from './SavedRequests';
import { MustKeep } from './MustKeep';
import { DoneAlert } from './DoneAlert';
import { AlsoHere } from './AlsoHere';
import { ImageMarkup } from './ImageMarkup';
import { repairStringSeams } from '@/lib/string-seam'
import { creditCost, type ActionType } from '@/lib/credits';
import { fetchFreeFirstProject } from '@/lib/offers/holiday';
import { useLeaveWarning } from '@/lib/use-leave-warning';
import { isRepeatSend, type LastSend } from '@/lib/repeat-send';
import { isPlanLimitResponse, PLAN_LIMIT_NOTE } from '@/lib/plan-limit-note';
import { findHeroImage, heroPrompt } from '@/lib/hero-upsell';
import { replaceTokenInFiles } from '@/lib/image-directives';
import { persistProjectFiles } from '@/lib/persist-project';
import { track } from '@/lib/track';
import { useEditorStore } from '@/store/editor';
import { useRef, useEffect, useState, useCallback, memo, useMemo, type ReactNode } from 'react';
import { shouldOfferDatabase } from '@/lib/data-mode';
import { AutoCheckBanner } from './AutoCheckBanner';
import { AskedCheck, ASKED_CHECK_ON } from './AskedCheck';
import { GoalLoop, GOAL_LOOP_ON } from './GoalLoop';
import { CheckEverything, HELPERS_ON } from './CheckEverything';
import { BusinessResearch } from './BusinessResearch';
import { RESEARCH_ON } from '@/lib/business-research';
import { redactSecrets, isSecretFileName, HIDDEN_KEY_NOTICE } from '@/lib/redact-secrets';
import { riskMessage, sqlRisks, backupFirstSql, type SqlRisk } from '@/lib/sql-safety';
import { mergeSchemaFile, SCHEMA_PATH } from '@/lib/schema-file';
import { parseGenerationOutput, parseEditBlocks, cleanStreamingDisplay, extractProgressLines, extractReasoning } from '@/lib/file-parser';
import { applyEdits } from '@/lib/patch-applier';
import { STARTER_TEMPLATES, isPlaceholderApp } from '@/lib/starter-templates';
import { seedStack, isStack2 } from '@/lib/web-stack';
import { getSkeletonForType } from '@/lib/skeletons';
import { detectDeps, detectDepsInCode, detectRegulated, RegulatedDomain } from '@/lib/detect-deps';
import { classifyIntent } from '@/lib/intent';
import { windowedHistory } from '@/lib/chat-history-window';
import { pickSnapshot, rewindLabel, type SnapshotRow } from '@/lib/rewind';
import { restoreVersion } from '@/lib/restore-version';
import { assessDesignFreshness } from '@/lib/design-quality-check';
import { extractAgentEvents, deriveAgentLanes, stripAgentEvents, type AgentEvent } from '@/lib/agents/events';
// Disable agent team completely for simple per-file generation
const AGENT_TEAM_ENABLED = false;
import { LoopGuard } from '@/lib/agents/loop-guard';
import { runQaChecks } from '@/lib/agents/qa-checks';
import { isOpenShape, openShapeFile, openShapeMarker } from '@/lib/open-shape';
import { parsePlanManifest, buildStagedPlan, capPlannedFiles, pickRouterFile, forgeLine, diffPlannedAgainstWritten, wireLooksApplied, type PlannedFile, EDIT_COMPLETENESS_MIN_FILES, FILL_BATCH_SIZE } from '@/lib/staged-plan';
import { isImportedButMissing } from '@/lib/stub-missing-imports';
import { withTimeout, isBuildStuck } from '@/lib/stuck-build';
import { classifyEditTurn, buildEditRetryPrompt, buildNoChangeRetryPrompt, ALREADY_THERE_MSG, EDIT_RETRY_MSG, EDIT_GAVE_UP_MSG } from '@/lib/edit-outcome';
import { scrubCopy } from '@/lib/customer-copy-rules';
import { deterministicWire } from '@/lib/deterministic-wire';
import { resolveBuildTier, largestAffordableSmallerBuild } from '@/lib/credits';
import { isLaunchReadyApp, floorBuildTier, launchReadyCostText, checkLaunchReady, launchReadySummary } from '@/lib/launch-ready';
import { isBooksRequest, BOOKS_WARNING } from '@/lib/books-warning';
import { isLaunchReadyWebsite, floorWebsiteTier, websiteLaunchReadyCostText, checkWebsiteReady, websiteReadySummary, contactNudge } from '@/lib/website-ready';
import { isLaunchReadySaas, floorSaasTier, saasLaunchReadyCostText, checkSaasReady, saasReadySummary } from '@/lib/saas-ready';
import { checkReplacement, replacementSummary, hasReplacementChecklist } from '@/lib/byos/acceptance';
import { isLaunchReadyMobile, floorMobileTier, mobileLaunchReadyCostText, checkMobileReady, mobileReadySummary } from '@/lib/mobile-ready';
import { useAgentTurnStore } from '@/store/agent-turn';
import type { ChatMessage } from '@/store/editor';
import { AgentTeamFeed, AgentFeedBoundary } from './agent-team/AgentTeamFeed';
import { LiveErrorsBanner } from './LiveErrorsBanner';
import { jsonRequestBody } from '@/lib/compressed-body';
import { isExactRequest } from '@/lib/exact-request';
import { WebsiteLaunchChecklist } from './WebsiteLaunchChecklist';
import { PluginTray } from './PluginTray';
import { TurnReceipt } from './agent-team/TurnReceipt';
import { SecurityReportCard } from './agent-team/SecurityReportCard';
import { LoopStopCard } from './agent-team/LoopStopCard';
import { FixOfferCard } from './agent-team/FixOfferCard';
import { UpgradeModal, type NextFeatureSuggestion } from './UpgradeModal';
import { PLAN_FACTS } from '@/lib/plans';
import { PlanMode } from './PlanMode';
import { DirectionCards } from './DirectionCards';
import { VoiceBuildButton } from '@/components/voice/VoiceBuildButton';
import { FileMentionDropdown } from './FileMentionDropdown';
import { useT } from '@/lib/i18n/useT';
import { useLocale } from '@/lib/i18n/LocaleProvider';
import { LOCALE_SPEECH_CODE } from '@/lib/i18n/locales';
import { EDITOR_CHATPANEL_STRINGS } from '@/lib/i18n/dict/editor-chatpanel';
import { COMMON_STRINGS } from '@/lib/i18n/dict/common';
import ReactMarkdown, { type Components } from 'react-markdown';
import remarkGfm from 'remark-gfm';
import { PrismAsyncLight as SyntaxHighlighter } from 'react-syntax-highlighter';
import { oneDark } from 'react-syntax-highlighter/dist/esm/styles/prism';
import tsxLang from 'react-syntax-highlighter/dist/esm/languages/prism/tsx';
import typescriptLang from 'react-syntax-highlighter/dist/esm/languages/prism/typescript';
import jsxLang from 'react-syntax-highlighter/dist/esm/languages/prism/jsx';
import javascriptLang from 'react-syntax-highlighter/dist/esm/languages/prism/javascript';
import jsonLang from 'react-syntax-highlighter/dist/esm/languages/prism/json';
import cssLang from 'react-syntax-highlighter/dist/esm/languages/prism/css';
import markupLang from 'react-syntax-highlighter/dist/esm/languages/prism/markup';
import bashLang from 'react-syntax-highlighter/dist/esm/languages/prism/bash';
import sqlLang from 'react-syntax-highlighter/dist/esm/languages/prism/sql';
import pythonLang from 'react-syntax-highlighter/dist/esm/languages/prism/python';
import yamlLang from 'react-syntax-highlighter/dist/esm/languages/prism/yaml';
import markdownLang from 'react-syntax-highlighter/dist/esm/languages/prism/markdown';
import { wyberCloudCreationPaused } from '@/lib/wybercloud-pause'
import { day100Path, copyWasTaken } from '@/lib/day100/path'
import { toolsNamed } from '@/lib/tool-offer'

// Register only the languages this app actually generates/discusses — keeps the
// async-light bundle small instead of shipping every Prism grammar.
SyntaxHighlighter.registerLanguage('tsx', tsxLang);
SyntaxHighlighter.registerLanguage('typescript', typescriptLang);
SyntaxHighlighter.registerLanguage('ts', typescriptLang);
SyntaxHighlighter.registerLanguage('jsx', jsxLang);
SyntaxHighlighter.registerLanguage('javascript', javascriptLang);
SyntaxHighlighter.registerLanguage('js', javascriptLang);
SyntaxHighlighter.registerLanguage('json', jsonLang);
SyntaxHighlighter.registerLanguage('css', cssLang);
SyntaxHighlighter.registerLanguage('html', markupLang);
SyntaxHighlighter.registerLanguage('xml', markupLang);
SyntaxHighlighter.registerLanguage('bash', bashLang);
SyntaxHighlighter.registerLanguage('sh', bashLang);
SyntaxHighlighter.registerLanguage('shell', bashLang);
SyntaxHighlighter.registerLanguage('sql', sqlLang);
SyntaxHighlighter.registerLanguage('python', pythonLang);
SyntaxHighlighter.registerLanguage('py', pythonLang);
SyntaxHighlighter.registerLanguage('yaml', yamlLang);
SyntaxHighlighter.registerLanguage('yml', yamlLang);
SyntaxHighlighter.registerLanguage('markdown', markdownLang);
SyntaxHighlighter.registerLanguage('md', markdownLang);

function uid() { return Math.random().toString(36).slice(2, 9); }

// Fold a turn's agent events into the per-message receipt shape
// (ChatMessage.agentReport) — one summary line per agent + the findings list.
function buildAgentReport(events: AgentEvent[], passesUsed: number, credits: number | undefined, t: (key: string) => string): NonNullable<ChatMessage['agentReport']> {
  const lanes = deriveAgentLanes(events);
  const agents = lanes.map(l => {
    let summary = l.lastStatus || (l.state === 'done' ? t('doneStatusMsg') : t('workedThisTurnMsg'));
    if (l.agent === 'security') {
      const fixed = l.findings.filter(f => f.resolution === 'fixed').length;
      const flagged = l.findings.filter(f => f.resolution === 'flagged').length;
      summary = l.findings.length === 0
        ? t('securityNoIssuesMsg')
        : t('securityFixedMsg').replace('{count}', String(fixed)).replace('{plural}', fixed === 1 ? '' : 's')
          + (flagged ? t('securityFlaggedSuffixMsg').replace('{count}', String(flagged)) : '');
    }
    return { id: l.agent, summary };
  });
  const findings = lanes.flatMap(l => l.findings).map(f => ({
    findingId: f.findingId,
    severity: f.severity,
    title: f.detail,
    status: (f.resolution === 'fixed' ? 'fixed' : 'flagged') as 'fixed' | 'flagged',
  }));
  return { agents, findings, passesUsed, credits };
}

// Resolve a local import specifier (relative, `@/`, or `src/`) to an existing
// file path. Bare module specifiers (node_modules) return null.
function resolveSpecifier(spec: string, fromPath: string, pathSet: Set<string>): string | null {
  let base: string;
  if (spec.startsWith('.')) {
    const dir = fromPath.split('/').slice(0, -1);
    for (const p of spec.split('/')) {
      if (p === '.' || p === '') continue;
      else if (p === '..') dir.pop();
      else dir.push(p);
    }
    base = dir.join('/');
  } else if (spec.startsWith('@/')) {
    base = 'src/' + spec.slice(2);
  } else if (spec.startsWith('src/')) {
    base = spec;
  } else {
    return null;
  }
  for (const e of ['', '.tsx', '.ts', '.jsx', '.js', '.vue', '.css']) {
    if (pathSet.has(base + e)) return base + e;
  }
  for (const e of ['/index.tsx', '/index.ts', '/index.jsx', '/index.js']) {
    if (pathSet.has(base + e)) return base + e;
  }
  return null;
}

// Shallow-transitively collect files imported by the seed files. This lets the
// model SEE helper files (lib/api, Auth, hooks) that the relevant files import,
// instead of being blind to them and recreating them every edit (the loop bug).
function collectImportedPaths(seeds: string[], allPaths: string[], getContent: (p: string) => string, maxExtra = 8): string[] {
  const pathSet = new Set(allPaths);
  const found = new Set<string>();
  const seen = new Set(seeds);
  const queue = [...seeds];
  const importRe = /(?:from\s+|import\s+)['"]([^'"]+)['"]/g;
  while (queue.length && found.size < maxExtra) {
    const cur = queue.shift()!;
    const content = getContent(cur);
    if (!content) continue;
    let m: RegExpExecArray | null;
    importRe.lastIndex = 0;
    while ((m = importRe.exec(content)) !== null) {
      const resolved = resolveSpecifier(m[1], cur, pathSet);
      if (resolved && !seen.has(resolved)) {
        seen.add(resolved);
        found.add(resolved);
        queue.push(resolved);
        if (found.size >= maxExtra) break;
      }
    }
  }
  return [...found];
}

// Extract a file's "surface" — exported/declared signatures only — so the model
// is aware of files it isn't shown in full and edits them via their exports
// instead of recreating them. This is the cheap fix for large apps breaking on
// edit: every file's API is visible without paying to ship every file's body.
function extractSignatures(code: string): string {
  const out: string[] = [];
  for (const raw of code.split('\n')) {
    const t = raw.trim();
    if (
      /^export\s+(default\s+)?(async\s+)?(function|const|let|class|interface|type|enum)\b/.test(t) ||
      /^export\s+\{/.test(t) ||
      /^(export\s+)?function\s+\w+/.test(t)
    ) {
      out.push(t.replace(/\s*=>?\s*\{?\s*$/, '').slice(0, 160));
      if (out.length >= 20) break;
    }
  }
  return out.join('\n') || '(no exports detected)';
}

// Strips internal markers (<thinking>/<file>/<edit>/[progress:...]) that can
// leak into a message's natural-language text regardless of which lane
// produced it. Safe to apply to ANY assistant message before rendering —
// unlike cleanMessage below, it never touches code blocks, bullets, or
// sentence count, so it can't mangle a real conversational answer.
function stripInternalMarkers(text: string): string {
  let t = text;
  t = t.replace(/<thinking>[\s\S]*?<\/thinking>/gi, '');
  t = t.replace(/<file[^\s>]*[^>]*>[\s\S]*?<\/file>/gi, '');
  t = t.replace(/<edit\s+path="[^"]*">[\s\S]*?<\/edit>/gi, '');
  // cut any unclosed trailing block (stream/save ended mid-block)
  const _cuts = [t.search(/<thinking>/i), t.search(/<file/i), t.search(/<edit\s+path="/i)].filter(i => i !== -1);
  if (_cuts.length) t = t.slice(0, Math.min(..._cuts));
  t = t.replace(/\[progress:[^\]]+\]/gi, '');
  // Platform protocol that must never render as chat: the auto-applied schema
  // block and stray SEARCH/REPLACE conflict markers outside an <edit> wrapper.
  t = t.replace(/\/\*\s*SQL TO RUN IN SUPABASE[\s\S]*?\*\//gi, '');
  const _openSql = t.search(/\/\*\s*SQL TO RUN IN SUPABASE/i);
  if (_openSql !== -1) t = t.slice(0, _openSql);
  t = t.replace(/<<<<<<<\s*SEARCH[\s\S]*?>>>>>>>\s*REPLACE/g, '');
  const _openSearch = t.search(/<<<<<<<\s*SEARCH/);
  if (_openSearch !== -1) t = t.slice(0, _openSearch);
  return t.trim();
}

// Aggressively distills the BUILD lane's raw commentary (which streams
// alongside <file>/<edit> blocks and can leak code/JSX/file-manifest lines)
// down to a short "Built: X" style confirmation. Only ever call this on
// build-turn text before storing it — never on conversational chat-lane
// answers, which need their full sentences, bullets, and code blocks intact.
function cleanMessage(text: string, doneFallback: string): string {
  let t = stripInternalMarkers(text);
  t = t.replace(/```[\s\S]*?```/g, '');
  // Shorten `src/lib/utils.ts` to `utils.ts` rather than deleting it — a bare
  // delete left holes mid-sentence ("already exists in , so I didn't…").
  t = t.replace(/`src\/([^`]+)`/g, (_m, rest: string) => {
    const name = rest.replace(/\/+$/, '').split('/').pop();
    return name ? '`' + name + '`' : 'the project';
  });
  // Founder copy rules (customer-copy-rules.ts) bind the model's own words
  // too: offending sentences are cut, the rest of the line stays.
  const lines = t.split('\n').map(l => scrubCopy(l.trim())).filter(l => {
    if (!l) return false;
    if (l.startsWith('<file')) return false;
    if (l.startsWith('import ')) return false;
    if (l.startsWith('export ')) return false;
    if (l.startsWith('export default')) return false;
    if (l.startsWith('const ') && l.includes(': ') && l.includes('{')) return false;
    if (l.startsWith('interface ')) return false;
    if (l.startsWith('type ') && l.includes('=')) return false;
    if (l.startsWith('function ') && l.includes('{')) return false;
    if (l.startsWith('return (') || l === 'return (') return false;
    if (l.startsWith('//')) return false;
    if (l === '{' || l === '}' || l === '};' || l === '});') return false;
    if (l.startsWith('{ id:') || l.startsWith('id:') || l.startsWith('name:')) return false;
    if (l.match(/^[a-z]+: ['"\[{]/)) return false;
    // file-manifest list items: "- path/to/File.tsx" or "- File.tsx: description"
    if (l.startsWith('- ') && /\.\w{2,4}/.test(l)) return false;
    // Pre-build PLAN block ("Building: X / Sections: ... / Files: ...") — it's
    // process narration the prompt asks for BEFORE files; persisting it next to
    // the "Built:" recap made every receipt read twice as long and confused
    // users ("Building" and "Built" for the same app in one message). The live
    // ticker already showed it; only the recap is the receipt.
    if (/^building:\s/i.test(l)) return false;
    if (/^sections?:\s/i.test(l)) return false;
    if (/^files?:\s/i.test(l)) return false;
    // continuation/self-heal reasoning openers
    if (/^(i notice|i see that|i'll continue|let me continue|continuing|previous output|your previous|it seems|it looks like)/i.test(l)) return false;
    // file-list headers
    if (/^(here(?:'s| are)|the following files|these files|i(?:'m| will| am) (?:now |going to )?(?:build|creat|generat|output|provid))/i.test(l)) return false;
    // Working narration between blocks ("Now fix Dashboard.tsx — wrap the
    // chart:", "Let me tighten the button row:"). The code blocks it framed
    // are stripped above, so these read as rambling that trails off
    // mid-thought — a real user called the result "shit responses". A line
    // ending in ":" is narration INTO a now-removed block; the openers below
    // are step-by-step commentary, never a finished-result recap. If
    // everything is narration, the caller falls back to "Done" + file chips.
    if (/:$/.test(l) && !l.startsWith('- ') && !/^#{1,4} /.test(l)) return false;
    if (/^(now |let me |i'll (?:go|now|start|then|also)|looking at|checking |verifying |first,? |next,? )/i.test(l)) return false;
    return true;
  });
  let result = lines.join('\n').trim();
  // No more 2-sentence guillotine. A build summary that lists what changed
  // (Lovable-style) is the receipt for the credits just charged — and history
  // threading depends on it: truncating an audit's findings list to two
  // sentences deleted the very list the user's NEXT message ("fix all 6")
  // referred to, leaving the model with nothing to fix. The line filters
  // above already strip code/manifest noise; keep structure (bullets,
  // paragraphs) and just cap runaway length.
  result = result.replace(/[ \t]{2,}/g, ' ').trim();
  if (result.length > 2500) result = result.slice(0, 2500).trimEnd() + '…';
  if (!result || result.length < 3) result = doneFallback;
  return result;
}

// A build receipt renders its first line as the visible lead; everything after
// collapses behind "Show details". Split-only helper — never mutates content.
function splitReceipt(content: string): { lead: string; rest: string } {
  const t = content.trim();
  const nl = t.indexOf('\n');
  if (nl === -1) return { lead: t, rest: '' };
  return { lead: t.slice(0, nl).trim(), rest: t.slice(nl + 1).trim() };
}

// A real fenced code block (```sql ... ``` etc.) with a copy button AND real
// language-aware syntax highlighting — the runnable-SQL / CLI-command case the
// chat lane is now explicitly allowed to output (see /api/assist's system
// prompt) needs to actually be copyable, not squeezed through the inline-`code`
// styling meant for single words, and monospace-only rendering reads as a toy
// next to a real coding assistant.
function CodeBlock({ lang, code }: { lang: string; code: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <div style={{ margin:'6px 0', borderRadius:8, border:'1px solid var(--ide-border)', background:'var(--bg-overlay)', overflow:'hidden' }}>
      <div style={{ display:'flex', alignItems:'center', justifyContent:'space-between', padding:'4px 8px', borderBottom:'1px solid var(--ide-border)', background:'var(--bg-base)' }}>
        <span style={{ fontSize: 12, color:'var(--ide-text3)', fontFamily:'monospace', textTransform:'uppercase', letterSpacing:'0.04em' }}>{lang || 'code'}</span>
        <button
          onClick={() => { navigator.clipboard.writeText(code).then(() => { setCopied(true); setTimeout(() => setCopied(false), 1500); }); }}
          style={{ fontSize: 12, padding:'2px 7px', borderRadius:5, border:'1px solid var(--ide-border)', background:'transparent', color: copied ? 'var(--ide-green)' : 'var(--ide-text3)', cursor:'pointer', fontWeight:600 }}
        >
          {copied ? '✓ Copied' : 'Copy'}
        </button>
      </div>
      <SyntaxHighlighter
        language={lang || 'text'}
        style={oneDark}
        customStyle={{ margin:0, padding:'8px 10px', overflowX:'auto', background:'transparent', fontSize:12, lineHeight:1.5 }}
        codeTagProps={{ style: { fontFamily:'monospace' } }}
      >
        {code}
      </SyntaxHighlighter>
    </div>
  );
}

// Markdown component overrides. Typography (p/h1-h4/ul/ol/li/blockquote/hr/
// table cells/inline code) is now handled by shadcn/typeset CSS — the
// renderMessage() wrapper below applies .typeset.typeset-chat — so those
// elements render bare and pick up typeset's :where() rules instead of
// fighting them with inline styles. Only two overrides remain, both for
// BEHAVIOR typeset doesn't provide:
//  - `a`: forces target="_blank"/rel — link-opening behavior, not styling.
//  - `table`: typeset needs an explicit .typeset-scroll wrapper to make wide
//    tables scroll instead of visually compressing inside the chat column.
//  - `pre`: fenced code blocks land here (inline code never has a `pre`
//    wrapper), rendered as the custom CodeBlock (copy button + real Prism
//    syntax highlighting) that typeset has no equivalent for.
const markdownComponents: Components = {
  a: ({ children, href }) => <a href={href} target="_blank" rel="noopener noreferrer">{children}</a>,
  table: ({ children }) => <div className="typeset-scroll"><table>{children}</table></div>,
  pre: ({ children }) => {
    // children is the single <code> element react-markdown produced for this
    // fenced block; pull its language + text out and render our own CodeBlock
    // instead of the default <pre><code> wrapper.
    const codeEl = Array.isArray(children) ? children[0] : children;
    const props = (codeEl as { props?: { className?: string; children?: ReactNode } })?.props;
    const match = /language-(\w+)/.exec(props?.className || '');
    // children can be an array of text nodes — String() would comma-join them
    // and corrupt copied code, so join('') explicitly.
    const raw = props?.children;
    const codeText = (Array.isArray(raw) ? raw.join('') : String(raw ?? '')).replace(/\n$/, '');
    const ask = match?.[1] === ASK_LANG ? parseAskBlockBody(codeText) : null;
    if (ask) return <AskCard ask={ask} />;
    return <CodeBlock lang={match?.[1] || ''} code={codeText} />;
  },
};

// Follow-ups typed while a build runs: each is run on its own, in order. Past the limit, extra lines join the last one.
const MAX_QUEUED = 10;
function addToQueue(queue: string[], text: string): string[] {
  return queue.length < MAX_QUEUED ? [...queue, text] : [...queue.slice(0, -1), `${queue[queue.length - 1]}\n${text}`];
}

function renderMessage(text: string) {
  // <thinking>/<file>/<edit>/[progress:...] are this app's own custom protocol,
  // not markdown — strip them first, same as before. Also drop any stray
  // ```edited:...``` marker (parseGenerationOutput already strips these from
  // freshly-generated text, but renderMessage also runs on older persisted
  // messages, so keep this defensive strip too).
  const cleaned = stripInternalMarkers(text).replace(/```edited:[^`]*```/g, '');
  return (
    <div className="typeset typeset-chat">
      <ReactMarkdown remarkPlugins={[remarkGfm]} components={markdownComponents}>
        {cleaned}
      </ReactMarkdown>
    </div>
  );
}

// Memoized message body: markdown parsing + Prism highlighting are the most
// expensive render work in the panel, and messages are immutable once done —
// without this, EVERY keystroke in the input box re-parsed and re-highlighted
// every message in the thread (typing became visibly laggy once the chat held
// a few large SQL blocks).
const MessageBody = memo(function MessageBody({ content }: { content: string }) {
  return <>{renderMessage(content)}</>;
});

// What the message-level Copy button should put on the clipboard. When a
// message is mostly one big fenced block (the "run this SQL" case), users
// paste the copy STRAIGHT into the Supabase SQL editor — copying the raw
// markdown (```sql fences, surrounding prose) hands them a guaranteed syntax
// error. Mostly-code messages copy just the runnable code; prose messages
// still copy in full, minus the fence markers.
function copyableMessageText(content: string): string {
  const blocks = [...content.matchAll(/```[\w-]*\n?([\s\S]*?)```/g)].map(m => m[1]);
  const codeLen = blocks.reduce((n, b) => n + b.length, 0);
  if (blocks.length > 0 && codeLen / content.length > 0.5) return blocks.join('\n\n').trim();
  return content.replace(/^```[\w-]*\s*$/gm, '').trim();
}

interface AttachedImage { dataUrl: string; base64: string; mimeType: string; name: string; }
type AttachedKind = 'image' | 'text' | 'pdf' | 'file';
interface AttachedFile { localId: string; name: string; mimeType: string; kind: AttachedKind; size: number; url?: string; text?: string; base64?: string; uploading: boolean; }
const TEXT_FILE_RE = /\.(txt|md|markdown|csv|tsv|json|ya?ml|html?|xml|css|scss|js|jsx|ts|tsx|py|rb|go|rs|java|php|sql|sh|env|toml|ini|log)$/i;
const isTextFile = (f: File) => f.type.startsWith('text/') || f.type === 'application/json' || TEXT_FILE_RE.test(f.name);
const isPdfFile = (f: File) => f.type === 'application/pdf' || /\.pdf$/i.test(f.name);
const isSpreadsheetFile = (f: File) => /\.xlsx?$/i.test(f.name);
const MAX_UPLOAD_BYTES = 25 * 1024 * 1024;
// Next-step prompts for the latest finished build. The first one is shown as the single recommended step and runs on one
// click (owner decision, 18 Nov 2026: one line, one button). The list is the same for everyone of that project type, so
// nothing here claims to know the user's project.
function nextStepsFor(projectType?: string, signedIn = false, hasForm = false): string[] {
  switch (projectType) {
    // A site that already has a form (hidden until a number or email is given) must not be sold another.
    case 'website': return [...(hasForm ? [] : ['Add a contact form']), 'Add a pricing section', 'Improve it for search (SEO)'];
    case 'mobile': return ['Add a profile screen', 'Add an empty state for each list', 'Make the buttons bigger and easier to tap'];
    case 'saas': return ['Add a billing page', 'Add team members and roles', 'Add a first-time setup checklist'];
    default: return [...(signedIn ? [] : ['Add sign-in and user accounts']), 'Make it work well on a phone', 'Add a settings page'];
  }
}

interface Props { projectId?: string; userId?: string; projectType?: string }

type ModelTier = 'fast' | 'default' | 'premium' | 'fable' | 'gpt';
// The visible picker: Sonnet (fast, default selection), Opus (default tier),
// and Fable. 'premium' is intentionally not offered here — it's the same
// Opus model as 'default' with only a priority-queue difference, not a
// distinct choice a user would pick by name. 'gpt' is temporarily pulled
// from the picker (not deleted — MODEL_IDS.gpt/openai-coding.ts stay intact)
// pending a working OpenAI key; re-add it here once that's confirmed live.

// The chat is taken off the screen when another panel is opened, so what was waiting is kept here for each project.
const MUST_KEEP_ON = process.env.NEXT_PUBLIC_MUST_KEEP === 'on';
const SIDE_COPIES_ON = process.env.NEXT_PUBLIC_SIDE_COPIES === 'on';
const IMAGE_MARKUP_ON = process.env.NEXT_PUBLIC_IMAGE_MARKUP === 'on';
const PRESENCE_ON = process.env.NEXT_PUBLIC_PRESENCE === 'on';
const SEND_NOW_ON = process.env.NEXT_PUBLIC_SEND_NOW === 'on';
const STEER_ON = process.env.NEXT_PUBLIC_STEER === 'on';
const TOOL_OFFER_ON = process.env.NEXT_PUBLIC_TOOL_OFFER === 'on';
const keptAcrossPanels = new Map<string, { queued: string[]; askOnly: boolean }>();

export function ChatPanel({ projectId, userId, projectType: projectTypeProp }: Props) {
  const {
    messages, isGenerating, addMessage, updateMessage, setMessages,
    setIsGenerating, bumpGenerationTurn, streamingContent, setStreamingContent, clearStreamingContent,
    setFiles, files, framework, consumeCredit, credits, hasGeneratedFiles, setHasGeneratedFiles,
    project, setProject, hydrated, knowledge, pushCheckpoint, restoreCheckpoint, checkpoints, initialPrompt,
  } = useEditorStore();
  // A build is driven from this page; leaving it part-way loses the build after it was charged, so the browser asks first.
  useLeaveWarning(isGenerating);

  const projectType = projectTypeProp ?? project?.project_type;
  const resolvedProjectId = projectId || project?.id;
  const resolvedUserId = userId || project?.userId;
  const t = useT(EDITOR_CHATPANEL_STRINGS);
  const { developer: developerView } = useViewMode();
  const tc = useT(COMMON_STRINGS);
  const { locale } = useLocale();

  const [input, setInput] = useState('');
  // A message typed while a build/edit is running; sent once it finishes.
  const [queued, setQueued] = useState<string[]>(() => keptAcrossPanels.get(projectId ?? '')?.queued ?? []);
  const autoSendQueuedRef = useRef<string | null>(null);
  const draftRef = useRef('');
  // The last message the box sent, so an identical one cannot go out twice within a few seconds.
  const lastSendRef = useRef<LastSend | null>(null);
  // Agency mode "Fix with AI": the Clients page leaves a drafted prompt for this project. It fills the box so you can
  // read and edit it, and is never sent for you (every build and edit costs credits).
  useEffect(() => {
    if (!resolvedProjectId || !hydrated) return;
    try {
      const key = `wyber_draft_${resolvedProjectId}`;
      const draft = sessionStorage.getItem(key);
      if (draft) { sessionStorage.removeItem(key); setInput(draft); }
    } catch { /* storage blocked: nothing to prefill */ }
  }, [resolvedProjectId, hydrated]);
  const [copiedMessageId, setCopiedMessageId] = useState<string | null>(null);
  // Locally-dismissed design-quality suggestion chips — component-local only,
  // no store/DB change (the suggestion itself is already non-persisted).
  const [dismissedSuggestions, setDismissedSuggestions] = useState<Set<string>>(new Set());
  const [upgradeModalOpen, setUpgradeModalOpen] = useState(false);
  const [upgradeTrigger, setUpgradeTrigger] = useState<'nudge' | 'out-of-credits' | 'low-credit'>('nudge');
  const [buildNudgeDismissed, setBuildNudgeDismissed] = useState(false);
  const [lowCreditNudgeDismissed, setLowCreditNudgeDismissed] = useState(false);
  // AI-generated, project-specific "what you'll build next" for the
  // out-of-credits modal (see /api/credits/next-feature-suggestions) — fetched
  // fresh each time the modal opens for this trigger, not cached across
  // projects/sessions.
  const [nextFeatureSuggestions, setNextFeatureSuggestions] = useState<NextFeatureSuggestion[] | null>(null);
  const [suggestionsLoading, setSuggestionsLoading] = useState(false);
  const fetchNextFeatureSuggestions = useCallback(() => {
    if (!resolvedProjectId) return;
    setSuggestionsLoading(true);
    setNextFeatureSuggestions(null);
    fetch('/api/credits/next-feature-suggestions', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ projectId: resolvedProjectId }),
    })
      .then(r => r.json())
      .then(d => setNextFeatureSuggestions(Array.isArray(d.suggestions) ? d.suggestions : []))
      .catch(() => setNextFeatureSuggestions([]))
      .finally(() => setSuggestionsLoading(false));
  }, [resolvedProjectId]);
  const lastBuildMsgId = useMemo(
    () => [...messages].reverse().find(m => m.status === 'done' && !!m.agentReport)?.id,
    [messages],
  );
  // Collapse consecutive orphaned "streaming, nothing to show yet" bubbles
  // into just the most recent one. A multi-pass build (fill/completeness
  // passes chained back to back) can leave an earlier pass's message stuck
  // at status:'streaming' — never flipped to 'done' — while the next pass
  // opens its OWN streaming message; every such bubble falls back to the
  // exact same generic "Working on your changes..." label (buildMsg is a
  // single shared, elapsed-time-derived string, not per-message), so a run
  // of orphans renders as N visually-identical rows. This doesn't touch
  // when/why a bubble gets orphaned (a real state bug worth its own fix) —
  // it just stops rendering the stale ones once a newer one exists.
  const visibleMessages = useMemo(() => {
    const isEmptyStreamingBubble = (m: typeof messages[number]) =>
      m.role === 'assistant' && m.status === 'streaming' && !m.content && !m.reasoning && !m.filesChanged?.length;
    const out: typeof messages = [];
    for (const msg of messages) {
      const prev = out[out.length - 1];
      if (prev && isEmptyStreamingBubble(prev) && isEmptyStreamingBubble(msg)) out[out.length - 1] = msg;
      else out.push(msg);
    }
    return out;
  }, [messages]);
  // Watchdog for a "working" bubble nothing is working on. Individual paths have orphaned one more than once (the
  // 'Working on your changes...' spinner, 16 Nov), and each was fixed by hand and came back. This is the backstop that
  // does not depend on which path forgot: when no generation is running, an assistant bubble still 'streaming' is closed.
  // Empty ones (the generic spinner) after 45 s; ones with text (e.g. the dropped-connection rescue, which really polls for
  // up to 3 minutes) after 4.5 min. Chains dispatch their next pass within ~1 s, so this never fires mid-chain.
  useEffect(() => {
    if (isGenerating) return;
    const stuck = messages.filter(m => m.role === 'assistant' && m.status === 'streaming');
    if (stuck.length === 0) return;
    const timers = stuck.map(m => setTimeout(() => {
      if (useEditorStore.getState().isGenerating) return;
      const cur = useEditorStore.getState().messages.find(x => x.id === m.id);
      if (!cur || cur.status !== 'streaming') return;
      if (!cur.content && !cur.filesChanged?.length) setMessages(prev => prev.filter(x => x.id !== m.id));
      else updateMessage(m.id, { status: 'done', content: cur.filesChanged?.length ? cur.content : 'That step stopped without a result. Send your request again if something is missing.' });
    }, m.content ? 270_000 : 45_000));
    return () => timers.forEach(clearTimeout);
  }, [isGenerating, messages, setMessages, updateMessage]);
  // The newest finished build (a message that changed files): the only one that offers next-step chips.
  const nextStepMsgId = useMemo(() => {
    for (let i = visibleMessages.length - 1; i >= 0; i--) {
      const m = visibleMessages[i];
      if (m.role === 'assistant' && m.status === 'done' && m.filesChanged?.length) return m.id;
      if (m.role === 'assistant' && m.status === 'streaming') return null;
    }
    return null;
  }, [visibleMessages]);
  useEffect(() => { setDismissedNext(false); }, [nextStepMsgId]);

  // Paid upsell after a build: swap the generated first-screen picture for an art-directed, high-quality one. Two clicks, so a
  // stray click never spends credits: the first shows the price, the second generates.
  const [heroStage, setHeroStage] = useState<'idle' | 'confirm' | 'busy'>('idle');
  const [heroNote, setHeroNote] = useState('');
  const heroImageUrl = useMemo(() => findHeroImage(files as Record<string, { content?: string }>), [files]);
  const heroCost = creditCost('hero-image-gen');
  const upgradeHero = async () => {
    if (!resolvedProjectId || !heroImageUrl || heroStage === 'busy') return;
    setHeroStage('busy'); setHeroNote('');
    try {
      const res = await fetch('/api/images/regenerate', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ projectId: resolvedProjectId, prompt: heroPrompt(files as Record<string, { content?: string }>, project?.name), ratio: '1792x1024', quality: 'high' }),
      });
      const data = await res.json();
      if (!res.ok || !data.url) { setHeroNote(data.error || 'That did not work and you were not charged.'); setHeroStage('idle'); return; }
      const updated = replaceTokenInFiles(files as Record<string, { content?: string }>, heroImageUrl, data.url) as typeof files;
      setFiles(updated);
      void persistProjectFiles(resolvedProjectId, updated, resolvedUserId);
      if (typeof data.credits === 'number') useEditorStore.getState().setCredits(data.credits);
      track('hero_upgrade_done', { projectType: projectType || 'unknown' });
      setHeroNote('New hero image is in. Check the preview.');
      setHeroStage('idle');
    } catch {
      setHeroNote('Network error. You were not charged.'); setHeroStage('idle');
    }
  };
  const [editingMessageId, setEditingMessageId] = useState<string | null>(null);
  const [editingText, setEditingText] = useState('');
  const [elapsed, setElapsed] = useState(0);
  const isFirstBuild = !hasGeneratedFiles;
  // Holiday offer: shown in place of the price while this project's first build is free.
  const [freeFirst, setFreeFirst] = useState(false);
  // A plan is free only before the free build has been taken, which is why it is asked about without a project.
  const [freePlan, setFreePlan] = useState(false);
  useEffect(() => { if (isFirstBuild) fetchFreeFirstProject().then(setFreePlan); }, [isFirstBuild]);
  useEffect(() => {
    let on = true;
    if (!isFirstBuild) setFreeFirst(false);
    else fetchFreeFirstProject(resolvedProjectId).then(f => { if (on) setFreeFirst(f); });
    return () => { on = false; };
  }, [isFirstBuild, resolvedProjectId]);
  const BUILD_MSGS = isFirstBuild
    ? [t('planningAppMsg'), t('settingUpDesignMsg'), t('writingComponentsMsg'), t('wiringInteractionsMsg'), t('addingDataMsg'), t('polishingUiMsg'), t('almostThereMsg')]
    : [t('applyingChangesMsg'), t('updatingComponentsMsg'), t('refiningCodeMsg'), t('almostDoneMsg')];

  useEffect(() => {
    if (!isGenerating) { setElapsed(0); return; }
    setProgressSteps([]);
    const startTime = Date.now();
    const t = setInterval(() => {
      setElapsed(Math.floor((Date.now() - startTime) / 1000));
    }, 1000);
    return () => clearInterval(t);
  }, [isGenerating]);
  // Safety net: if nothing is running and nothing has moved for a few minutes while the build still shows as working, close it
  // ourselves. The build is saved on the server, so the honest state is "built, check the preview", never an endless timer.
  useEffect(() => {
    if (!isGenerating) return;
    const timer = setInterval(() => {
      if (!isBuildStuck({ isGenerating: true, inflight: inflightGenRef.current, lastActivityAt: lastActivityRef.current, now: Date.now() })) return;
      const st = useEditorStore.getState();
      const hasFiles = Object.keys(st.files ?? {}).length > 0 && st.hasGeneratedFiles;
      const stuck = (st.messages ?? []).filter(m => m.role === 'assistant' && m.status === 'streaming');
      const text = hasFiles ? 'Built it. Open the preview and tell me what to change next.' : "That took longer than it should. Nothing more is running. Please try again.";
      for (const m of stuck) st.updateMessage(m.id, hasFiles ? { content: text, status: 'done' } : { content: text, status: 'error' });
      st.setIsGenerating(false);
      setProgressSteps([]);
      clearStreamingContent();
    }, 15_000);
    return () => clearInterval(timer);
  }, [isGenerating, clearStreamingContent]);
  // Phase label derived from elapsed time: one phase per ~10s, CLAMPED at the
  // last entry. The old version advanced every second and wrapped with %, so
  // the label cycled the whole list every few seconds — users watched builds
  // go "Almost there..." → back to "Planning your app...", which read as the
  // build restarting. Real [progress:] markers replace this fallback entirely
  // once they start arriving.
  const buildMsg = BUILD_MSGS[Math.min(Math.floor(elapsed / 10), BUILD_MSGS.length - 1)];

  const [hasInit, setHasInit] = useState(false);
  const [attachedImage, setAttachedImage] = useState<AttachedImage | null>(null);
  const [imageReading, setImageReading] = useState(false);
  const [attachedFiles, setAttachedFiles] = useState<AttachedFile[]>([]);
  const attachedFilesRef = useRef<AttachedFile[]>([]);
  const uploadPromisesRef = useRef<Record<string, Promise<unknown>>>({});
  useEffect(() => { attachedFilesRef.current = attachedFiles; }, [attachedFiles]);
  const [dragOver, setDragOver] = useState(false);
  // The dropdown shows and defaults to Sonnet, but that default is NOT sent
  // to the server as an explicit override — only a tier the user actually
  // picked is (see tierTouched below, and the request-body construction
  // that gates on it). This keeps the server's own resolveModelTier()
  // complexity classifier (a sub-cent Haiku call that escalates genuinely
  // large/complex builds to Opus) doing its job for anyone who never
  // touches the picker, instead of silently hard-locking every untouched
  // build to Sonnet regardless of how complex it turns out to be.
  // Plan gating for the model picker — fetched once (same endpoint TopBar's
  // balance refresh already hits after every turn) so locked tiers can be
  // disabled in the dropdown instead of round-tripping to the server only
  // to bounce with an upgrade-required error.
  const [userPlan, setUserPlan] = useState<string>('free');
  // India vs US pricing differ by more than currency symbol — they're separate
  // plan tiers ($29 Starter vs ₹499 Spark) — so the out-of-credits upgrade CTA
  // below needs the visitor's actual region, not just a $ symbol swap.
  const [creditsCurrency, setCreditsCurrency] = useState<'USD' | 'INR'>('USD');
  useEffect(() => {
    fetch('/api/credits/deduct', { method: 'GET' })
      .then(r => r.json())
      .then(data => {
        if (data.plan) setUserPlan(data.plan);
        if (data.currency === 'INR' || data.currency === 'USD') setCreditsCurrency(data.currency);
      })
      .catch(() => {});
  }, []);
  const [planMode, setPlanMode] = useState(false);
  // "Ask only": answers, never changes the app. Read through a ref so a turn uses what was on when it was sent.
  const [askOnly, setAskOnly] = useState(() => keptAcrossPanels.get(projectId ?? '')?.askOnly ?? false);
  useEffect(() => { keptAcrossPanels.set(projectId ?? '', { queued, askOnly }); }, [projectId, queued, askOnly]);
  const askOnlyRef = useRef(false);
  askOnlyRef.current = askOnly;
  const [searching, setSearching] = useState(false);
  const [pendingPlan, setPendingPlan] = useState<{ prompt: string; image: AttachedImage | null } | null>(null);
  // First-build advisory offer: on a brand-new project's first message, ask
  // once whether the user wants to see a build plan/roadmap first (reuses the
  // existing, already-built Plan Mode flow) instead of silently building.
  // Users don't discover the manual "◎ Plan" toggle on their own — this makes
  // the same feature reachable without requiring that discovery. Shown at
  // most once per project (planOfferShownRef), regardless of outcome.
  const [pendingPlanOffer, setPendingPlanOffer] = useState<{ prompt: string; img: AttachedImage | null; hasAttachments: boolean } | null>(null);
  const planOfferShownRef = useRef(false);
  // Set just before the dashboard/homepage auto-fire programmatically clicks
  // send (see the wyber_auto_generate listener below) so handleSend can tell
  // that submission apart from a message the user actually typed themselves.
  // The user already stated their build intent once, on the dashboard's
  // create screen — showing the plan-offer card again here just freezes the
  // input behind a click the auto-fire never makes (it only ever clicks
  // send), so this path skips straight to a real build instead.
  const autoFireRef = useRef(false);
  // Design direction picked on the offer card's palette cards (null = server
  // prompt-matches one). PlanMode shows its own cards, so this only feeds the
  // "Just build it" path.
  const [offerPaletteId, setOfferPaletteId] = useState<string | null>(null);
  const [lastCreditCost, setLastCreditCost] = useState<number | null>(null);
  const [lastModel, setLastModel] = useState<string | null>(null);
  const [mentionQuery, setMentionQuery] = useState<string | null>(null);
  // Intent router: when a message is conversational (a question/confirmation),
  // we show a lightweight "Thinking…" indicator instead of the build loader and
  // route to /api/assist — no credits, no file parsing.
  const [chatThinking, setChatThinking] = useState(false);

  // ── Pre-gen dep gate state ──────────────────────────────────────────────
  // When deps are detected, we pause before generation and show a connect UI.
  // pendingGenArgs holds (prompt, img) waiting for the user to decide.
  const [pendingGenArgs, setPendingGenArgs] = useState<{ prompt: string; img: AttachedImage | null; needsSupabase: boolean; needsStripe: boolean; composioTools: string[]; customGroup?: { label: string; icon: string; color: string; keys: { name: string; placeholder: string }[] } | null } | null>(null);
  // Inline secret collection for the gate UI (key name → value)
  const [inlineSecrets, setInlineSecrets] = useState<Record<string, string>>({});
  const [secretSaving, setSecretSaving] = useState(false);
  // Live progress steps shown during streaming
  const [progressSteps, setProgressSteps] = useState<string[]>([]);
  // Live extended-thinking text (opt-in, new-build full generation only) while
  // streaming, plus which finished messages have their stored reasoning expanded.
  const [liveReasoning, setLiveReasoning] = useState('');
  const [expandedReasoning, setExpandedReasoning] = useState<Set<string>>(new Set());
  // Build receipts render collapsed (first line + "Show details") — Lovable's
  // progressive disclosure. FULL text stays in message content/history so the
  // model never loses referents (the Jul 8 lesson); only the RENDER collapses.
  const [expandedDetails, setExpandedDetails] = useState<Set<string>>(new Set());

  const connectors = useEditorStore(s => s.connectors);
  const supabaseConnected = connectors.some(c => c.service === 'supabase');
  const wyberCloudConnected = connectors.some(c => c.service === 'cloud-database');
  // After a build: an app with sign-in or business records whose data would be lost on reload gets a plain offer to connect a database.
  const databaseOffer = useMemo(() => (hasGeneratedFiles ? shouldOfferDatabase(files as Record<string, { content?: string }>, supabaseConnected).offer : false), [files, hasGeneratedFiles, supabaseConnected]);
  const [pendingRegulated, setPendingRegulated] = useState<{ prompt: string; img: AttachedImage | null; domains: RegulatedDomain[] } | null>(null);
  const messagesEndRef = useRef<HTMLDivElement>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  // Ref so event handlers always get the latest executeGeneration without stale closure
  const executeGenerationRef = useRef<((msg: string, img: AttachedImage | null, opts?: { silent?: boolean; continuation?: boolean; echoedUser?: boolean; displayContent?: string; paletteId?: string | null; stage?: 'scaffold' | 'fill' | 'wire' | 'agentFix'; stageFiles?: string[]; stagePurposes?: string[]; internalPass?: boolean; finalPass?: boolean; quietRetryEligible?: boolean; qaFix?: boolean; preserveAgentTurn?: boolean; completenessRetryFor?: PlannedFile[]; completenessRetryCount?: number; knownPlan?: PlannedFile[]; totalPlannedFiles?: number; buildId?: string; buildComplexity?: 'HIGH' | 'LOW'; sharedBubbleId?: string; autoRetry?: boolean }) => Promise<boolean>) | null>(null);
  // Cap consecutive self-heal (autofix) runs so a broken build can't loop and drain credits.
  const autofixCountRef = useRef(0);
  // One automatic retry per user turn when the reply changed nothing and explained nothing.
  const noChangeRetriedRef = useRef(false);
  // Set by executeGeneration whenever ITS OWN completeness check (4c) just
  // dispatched a repair pass for files this turn never wrote — mirrors the
  // ownsBubble-gated `completenessRetryFired` local var below, but exposed
  // out-of-band so a caller with no bubble of its own (the one-shot path in
  // runAgenticBuild, which passes sharedBubbleId and so never sees that gate)
  // can still tell whether "done" would be the exact false-ready message the
  // check exists to prevent. Reset at the top of every call, read right after
  // the awaited call returns — safe because wyber-autofix dispatches run on a
  // fresh call stack (deferred via setTimeout), never nested inside the call
  // that fired them.
  const completenessRetryFiredRef = useRef(false);
  // Same out-of-band signal as completenessRetryFiredRef, but for the OTHER
  // wyber-autofix continuations a pass can dispatch: the stream got cut off
  // mid-<file>/mid-<edit> (fileCut/editCut), the entry file is still the
  // starter placeholder (4b), or Verity's QA pass found a structural issue
  // (4b²) — each fires its own continuation the same way 4c does, but (unlike
  // 4c) none of them told the one-shot caller in runAgenticBuild it had
  // happened. That caller used to check only completenessRetryFiredRef before
  // declaring "Built it — tell me what to change next", so any of these three
  // OTHER follow-ups sailed right past that guard and got the same false-
  // ready message while their own continuation was still about to run.
  // Live-reproduced twice on the same todo-app build: first with a genuine
  // fileCut (3 of 8 planned files written), then again — after fixing that —
  // with the placeholder-retry path (4b) firing instead, because App.tsx was
  // still detected as the starter placeholder after the pass. Set at every
  // one of those dispatch sites, not just fileCut/editCut.
  const streamCutRef = useRef(false);
  // Tracks which file paths were written in the last edit turn so the NEXT
  // turn's file-scoring gives them a +50 boost. Without this, the model loses
  // track of its own edits on follow-up messages and rewrites files from scratch.
  const lastChangedPathsRef = useRef<Set<string>>(new Set());
  const MAX_AUTOFIX = 2;
  // Combined ceiling across EVERY repair mechanism for one build turn — the
  // build-error autofix (capped at MAX_AUTOFIX) AND the completeness-check
  // (4c/4d), which dispatches one batch of FILL_BATCH_SIZE files per gap AND
  // lets each batch retry up to MAX_COMPLETENESS_RETRIES on its own, with NO
  // shared cap across batches. A big plan (e.g. 27 files, ~19 unwritten after
  // the first pass) can fan out into 7+ batches, each its own multi-minute
  // pass — live-reproduced: 8 repair passes, ~20 extra minutes, on one build.
  // This is the one choke point every wyber-autofix dispatch passes through
  // (see autofixHandler below), so it's the one place that can bound the
  // TOTAL regardless of which mechanism is asking.
  // EMERGENCY STOPGAP (2026-09-11): cut from 4 — live-reproduced a project
  // that kept "succeeding" (chat said "build is complete" twice) while the
  // live preview stayed hard-crashed (dual-React-instance error from an
  // incompatible dependency the model had added), burning real repair-pass
  // spend on retries that could never succeed. Halving the budget fails
  // fast and cheap instead. Revert once the real fix (react-router-dom ban
  // extended to buildSystemPrompt(), tiered edit pricing) ships.
  const MAX_TOTAL_REPAIR_PASSES = 2;
  const totalRepairPassesRef = useRef(0);
  // What the launch-ready fix pass was asked to add; its closing message names these instead of a generic "done".
  const qaSummaryRef = useRef('');
  // One-shot guard so an already-exhausted budget only ever posts its
  // loopStop/"budget reached" message once per turn, regardless of how many
  // separate mechanisms (ChatPanel's own retries, PreviewPanel's independent
  // heal loop) keep dispatching wyber-autofix against it.
  const repairBudgetNotifiedRef = useRef(false);
  // How many of the (bounded) repair passes ride free before charging like a
  // normal generation. One free top-up covers the common "forgot a file"
  // case; past that, a build needing MANY repairs is doing real work for
  // free, not a repair — live-reproduced: 8 free passes, ~$3 of the ~$3.49
  // real cost on one build, because every repair pass was billed at 0.
  const FREE_REPAIR_PASSES = 1;
  // Futility detection on top of the volume cap: the SAME error signature
  // twice means the fix strategy is failing — stop and show LoopStopCard
  // instead of burning the remaining budget (see lib/agents/loop-guard.ts).
  const loopGuardRef = useRef(new LoopGuard());
  // ── Agent team (flag-gated, see src/lib/agents) ─────────────────────────
  // Accumulated agent events for the CURRENT turn across all its passes (plan
  // → scaffold → fills + client-synthesized events). The streaming pass's live
  // events render on top; the agent-turn store is what the feed reads.
  const turnAgentEventsRef = useRef<AgentEvent[]>([]);
  // Internal passes used this turn (fills, fixes) — the anti-runaway budget.
  const agentPassCountRef = useRef(0);
  const autoRetriedBuildIds = useRef<Set<string>>(new Set());
  const sessionMountTime = useRef(Date.now());
  const buildAutoRetryCountRef = useRef(0);
  // Budget for internal staging passes (scaffold + fill batches + wire).
  // Typical app: 1 scaffold + 3 fill batches + 1 wire = 5 passes.
  // Large app (20 files): 1 scaffold + 7 fill batches (3 files each) + 1 wire = 9 passes.
  // Set to 12 to allow for retries and missing-file recovery passes without hitting the ceiling.
  const MAX_INTERNAL_PASSES = 12;
  // Credits actually charged this turn across passes (fills report 0).
  const turnCreditsRef = useRef(0);
  const agentEvents = useAgentTurnStore(s => s.events);
  const pushAgentEvents = useCallback((...evs: AgentEvent[]) => {
    if (!AGENT_TEAM_ENABLED) return;
    turnAgentEventsRef.current = [...turnAgentEventsRef.current, ...evs];
    useAgentTurnStore.getState().setEvents(turnAgentEventsRef.current);
  }, []);
  // Lifted out of executeGeneration's local scope so a user-facing "Stop" button
  // can abort an in-flight generation from outside that closure.
  const abortControllerRef = useRef<AbortController | null>(null);
  // Auto-reload timer set after a network-drop mid-build (server keeps running
  // and saves files, so we reload once they should be persisted). Cleared if
  // the user starts a new build before the timer fires.
  const dropReloadTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  // Distinguishes a user-pressed Stop from the 320s auto-timeout hitting the
  // same AbortController, so the resulting message can be honest about which.
  const userStoppedRef = useRef(false);
  // Stuck-bubble safety net (see src/lib/stuck-build.ts): how many generate requests run on this page, and when anything last moved.
  const inflightGenRef = useRef(0);
  const lastActivityRef = useRef(Date.now());
  // Whether the tab was backgrounded at any point during the CURRENT
  // generation attempt — the only real corroborating signal for "the
  // computer slept / tab was backgrounded", which is what
  // connectionDroppedMsg claims happened. Reset at the start of each
  // generation (see genController setup below), set true by the
  // visibilitychange listener. A TypeError from fetch() is ALSO exactly
  // what a server-side stream kill (platform maxDuration, proxy idle-kill,
  // a crashed request) looks like — without this signal, every one of
  // those got mislabeled "your wifi/sleep" too, even mid-afternoon on a
  // plugged-in desktop that never left the foreground.
  const wasHiddenDuringGenRef = useRef(false);
  useEffect(() => {
    function onVisibilityChange() {
      if (document.hidden) wasHiddenDuringGenRef.current = true;
    }
    document.addEventListener('visibilitychange', onVisibilityChange);
    return () => document.removeEventListener('visibilitychange', onVisibilityChange);
  }, []);

  // Follow new content only while the reader is at the bottom. If they scrolled up to read, leave them there and
  // offer a "Jump to latest" button. Instant (not smooth) so streaming does not fight the scrollbar, and so
  // reduced-motion settings are respected by construction.
  const listRef = useRef<HTMLDivElement>(null);
  const stuckRef = useRef(true);
  const [showJump, setShowJump] = useState(false);
  const [feedback, setFeedback] = useState<Record<string, 'up' | 'down' | undefined>>({});
  const [dismissedNext, setDismissedNext] = useState(false);
  const onListScroll = useCallback(() => {
    const el = listRef.current; if (!el) return;
    const atBottom = el.scrollHeight - el.scrollTop - el.clientHeight < 80;
    stuckRef.current = atBottom;
    setShowJump(prev => (prev === !atBottom ? prev : !atBottom));
  }, []);
  const jumpToLatest = useCallback(() => {
    const el = listRef.current; if (!el) return;
    el.scrollTop = el.scrollHeight; stuckRef.current = true; setShowJump(false);
  }, []);
  useEffect(() => {
    const el = listRef.current; if (!el) return;
    if (stuckRef.current) el.scrollTop = el.scrollHeight;
    else setShowJump(true);
  }, [messages, streamingContent]);

  useEffect(() => {
    const ta = textareaRef.current; if (!ta) return;
    ta.style.height = 'auto';
    ta.style.height = Math.min(ta.scrollHeight, 160) + 'px';
  }, [input]);

  // Persist a message to Supabase
  const persistMessage = useCallback((role: 'user'|'assistant', content: string, filesChanged?: string[], clientId?: string) => {
    if (!resolvedProjectId) return;
    fetch('/api/projects/messages', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ projectId: resolvedProjectId, role, content, filesChanged: filesChanged || [], clientId }),
    }).catch(() => {});
  }, [resolvedProjectId]);

  // A build whose connection dropped (flaky mobile data, laptop sleep,
  // ERR_CONNECTION_RESET) usually still finishes on the server, which then
  // saves the files itself (persistGeneratedFiles in /api/generate). Wait for
  // that save and load it instead of showing a failure — the credits were
  // already charged for that work. Resolves the rescued paths, or null if
  // nothing arrived (the build really didn't finish → offer Retry).
  // The user never hears about the drop: the bubble just keeps reading as an
  // in-progress build ("Finishing up…") until the saved copy lands.
  const recoverDroppedBuild = useCallback(async (chainId: string): Promise<string[] | null> => {
    if (!resolvedProjectId) return null;
    updateMessage(chainId, { content: 'Finishing up…', status: 'streaming' });
    const snapshot = (f: Record<string, unknown> | null | undefined) => JSON.stringify(Object.entries(f ?? {}).map(([p, v]) => [p, (v as { content?: string })?.content ?? '']).sort());
    const storeFiles = (useEditorStore.getState().files ?? {}) as Record<string, { path: string; content: string; language: string }>;
    const startFiles = snapshot(storeFiles);
    try {
      const { createClient } = await import('@/lib/supabase/client');
      const supabase = createClient();
      // Server builds run up to a few minutes past the point a client drops.
      for (let i = 0; i < 36; i++) {
        await new Promise(r => setTimeout(r, 5000));
        const { data } = await supabase.from('projects').select('files').eq('id', resolvedProjectId).single();
        const saved = data?.files as Record<string, { path: string; content: string; language: string }> | null;
        if (saved && Object.keys(saved).length > 0 && snapshot(saved) !== startFiles) {
          // The server only saves what the model wrote; on a first build the
          // starter files (index.html, main.tsx, package.json…) live only in
          // the store. Merge instead of replace, and save the merge, or the
          // project is left without them (download/export break).
          const merged = { ...storeFiles, ...saved };
          setFiles(merged as Parameters<typeof setFiles>[0]);
          // The normal apply path sets this; without it the project still
          // reads as never-built and the NEXT edit is billed as a 30-credit
          // new build (live: a dark-mode toggle charged web-build, Oct 28).
          setHasGeneratedFiles(true);
          if (Object.keys(merged).length > Object.keys(saved).length) {
            void (async () => fetch('/api/projects', {
              method: 'PATCH', ...(await jsonRequestBody({ projectId: resolvedProjectId, files: merged, userId: resolvedUserId || 'auto' })),
            }))().catch(() => {});
          }
          return Object.keys(saved).filter(p => snapshot({ [p]: saved[p] }) !== snapshot({ [p]: storeFiles[p] }));
        }
      }
    } catch { /* fall through to Retry */ }
    return null;
  }, [resolvedProjectId, resolvedUserId, updateMessage, setFiles, setHasGeneratedFiles]);

  // One rescue per bubble: live, a dropped edit persisted its "Done" receipt
  // twice (31s apart, same bubble id) — a second caller re-entered the same
  // recovery. Whatever the trigger, a bubble is only ever rescued once.
  const rescuedBubblesRef = useRef<Set<string>>(new Set());
  // The bubble that last got a real reply with no file change (a question, an explanation, "already there"): it finished, it did not fail.
  const answeredBubbleRef = useRef<string | null>(null);
  const failBuildAfterDrop = useCallback(async (chainId: string, userMsg: string) => {
    if (rescuedBubblesRef.current.has(chainId)) return;
    rescuedBubblesRef.current.add(chainId);
    const rescued = await recoverDroppedBuild(chainId);
    if (rescued) {
      const msg = 'Done — it\'s live in the preview. Tell me what to change next.';
      updateMessage(chainId, { content: msg, status: 'done', filesChanged: rescued });
      persistMessage('assistant', msg, rescued);
    } else {
      const msg = 'That one didn\'t finish. Tap Retry to run it again.';
      updateMessage(chainId, { content: msg, status: 'error', retryPrompt: userMsg, retryLane: 'build' });
      persistMessage('assistant', msg);
    }
  }, [recoverDroppedBuild, updateMessage, persistMessage]);

  // Init ONLY for brand-new projects — wait for hydration, only seed if truly empty
  useEffect(() => {
    if (!hydrated || hasInit) return;
    setHasInit(true);
    const hasFiles = Object.keys(files ?? {}).length > 0;
    const hasMessages = messages.length > 0;
    // Existing project with work — do NOT reset. Just leave loaded state.
    if (hasFiles || hasMessages) return;
    // Brand new project — seed starter template + greeting (skip if no template for this framework)
    const template = STARTER_TEMPLATES[framework];
    // seedStack changes nothing unless NEXT_PUBLIC_WEB_STACK_2=on (new web projects then start on the new stack).
    if (template) setFiles(seedStack(template, framework, projectType ?? useEditorStore.getState().project?.project_type));
    // Skip greeting when an auto-prompt is about to fire from the dashboard/homepage
    // handoff — that path shows the Plan offer instead, and showing both produces a
    // duplicate-message UX bug (WyberAi ready + plan offer both visible at once).
    const pendingKey = resolvedProjectId ? `wyber_prompt_${resolvedProjectId}` : null;
    const hasPendingPrompt = (pendingKey && sessionStorage.getItem(pendingKey)) || initialPrompt;
    if (hasPendingPrompt) return;
    const greeting = { id: uid(), role:'assistant' as const, content:`**WyberAi ready** — describe what you want to build, or paste a screenshot to match.`, timestamp:Date.now(), status:'done' as const };
    addMessage(greeting);
  }, [hydrated, hasInit, files, messages, framework, setFiles, addMessage, resolvedProjectId, initialPrompt]);

  // Auto-trigger generation if a prompt was passed from dashboard/homepage
  useEffect(() => {
    if (!resolvedProjectId || !hasInit) return;
    const key = `wyber_prompt_${resolvedProjectId}`;
    // Never regenerate over an already-built project. The one-shot sessionStorage
    // key is the primary guard, but if it ever lingers (e.g. a force-reload mid
    // generation), this makes reopening a saved app load it deterministically
    // instead of re-running generation — which is non-deterministic and yields a
    // different app on every open. hasGeneratedFiles is true only once a real app
    // is loaded/built (the brand-new starter scaffold leaves it false).
    if (hasGeneratedFiles) { sessionStorage.removeItem(key); return; }
    // Primary: the one-shot sessionStorage handoff from the dashboard.
    let promptToRun = sessionStorage.getItem(key) || '';
    // Fallback: sessionStorage can be lost to a race or reload, but the project's
    // initial_prompt is durably in the DB. Use it ONLY for a truly fresh, never-
    // touched project (no messages, no files) so we can never re-generate over an
    // existing app or double-charge credits.
    if (!promptToRun && initialPrompt) {
      const st = useEditorStore.getState();
      if (st.messages.length === 0 && Object.keys(st.files).length === 0) {
        promptToRun = initialPrompt;
      }
    }
    if (!promptToRun) return;
    sessionStorage.removeItem(key);
    // Name the project from its prompt RIGHT NOW, independent of the build.
    // The old rename lived in the generate route's after() hook behind
    // first-build detection, which proved unreliable (any files saved to the
    // DB flip it forever) — so projects kept the raw prompt slice as a name.
    // The route no-ops if the user already renamed the project manually.
    fetch('/api/projects/auto-name', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ projectId: resolvedProjectId, prompt: promptToRun }),
    }).then(r => r.json()).then(d => {
      if (!d?.name) return;
      const p = useEditorStore.getState().project;
      if (p && p.name !== d.name) setProject({ ...p, name: d.name });
    }).catch(() => { /* best-effort — worst case the name stays as-is */ });
    const timer = setTimeout(() => {
      setInput(promptToRun);
      window.dispatchEvent(new CustomEvent('wyber_auto_generate', { detail: { prompt: promptToRun } }));
    }, 800);
    return () => clearTimeout(timer);
  }, [resolvedProjectId, hasInit, hasGeneratedFiles, initialPrompt, setProject]);

  useEffect(() => {
    const handler = (e: CustomEvent) => {
      const { prompt } = e.detail;
      if (!prompt) return;
      setInput(prompt);
      autoFireRef.current = true;
      setTimeout(() => {
        const btn = document.querySelector('[data-send-button]') as HTMLButtonElement;
        if (btn) btn.click();
      }, 100);
    };
    window.addEventListener('wyber_auto_generate', handler as EventListener);
    // Self-heal / auto-fix: run silently — no user-visible message, no send button
    const autofixHandler = (e: Event) => {
      const detail = (e as CustomEvent).detail
      if (!detail?.prompt) return
      // Autonomy dial (ask-first): optional fix passes — runtime-error
      // self-heals from the preview AND QA's structural-issue fixes — are
      // OFFERED, not run (this matches the dial's documented contract in
      // store/agent-turn.ts). Build-completion passes that aren't really a
      // new autonomous decision (continuation: cut streams, failed patches —
      // just finishing what this turn already promised) and user-approved
      // offers always run. QA fixes are marked `qaFix` specifically so they
      // stay gated despite also being dispatched with `continuation: true`
      // (that flag is reused there only to skip the futility-guard recording
      // below, not to mean "always run"). This gate comes BEFORE the futility
      // guard so offering doesn't record the error — only an actually-
      // attempted fix counts toward the repeat limit.
      if (AGENT_TEAM_ENABLED && (!detail.continuation || detail.qaFix) && !detail.approved
          && useAgentTurnStore.getState().autonomy === 'ask') {
        useEditorStore.getState().addMessage({
          id: uid(), role: 'assistant', content: '', timestamp: Date.now(), status: 'done',
          fixOffer: {
            prompt: detail.prompt,
            error: detail.error ? String(detail.error).slice(0, 300) : undefined,
            label: detail.qaFix
              ? t('qaFixOfferLabel')
              : t('autoFixOfferLabel'),
          },
        })
        return
      }
      // Futility guard: the SAME runtime error twice means the fix strategy
      // isn't working — stop, show what keeps failing, and hand the user the
      // wheel instead of spending the remaining self-heal budget on it.
      if (detail.error) {
        const seen = loopGuardRef.current.record(detail.error)
        if (seen >= 2) {
          if (AGENT_TEAM_ENABLED) {
            turnAgentEventsRef.current = [...turnAgentEventsRef.current, { agent: 'qa', status: 'stuck', detail: t('sameErrorStoppingMsg') }]
            useAgentTurnStore.getState().setEvents(turnAgentEventsRef.current)
          }
          useEditorStore.getState().addMessage({
            id: uid(), role: 'assistant', content: '', timestamp: Date.now(), status: 'done',
            loopStop: {
              errorSummary: String(detail.error).slice(0, 300),
              attempts: seen,
              retryPrompt: `The app keeps hitting this error even after an auto-fix attempt: "${String(detail.error).slice(0, 180)}". Take a DIFFERENT approach: identify the component responsible and rewrite it from scratch as a complete <file> block instead of patching the failing line.`,
            },
          })
          return
        }
      }
      // A failed-edit retry that cannot run (budget spent) must still tell the user, never vanish.
      if (detail.editRetry && (totalRepairPassesRef.current >= MAX_TOTAL_REPAIR_PASSES || (autofixCountRef.current >= MAX_AUTOFIX && !detail.completenessRetryFor?.length))) {
        useEditorStore.getState().addMessage({ id: uid(), role: 'assistant', content: EDIT_GAVE_UP_MSG, timestamp: Date.now(), status: 'done' })
        return
      }
      // Combined ceiling across every repair mechanism (see MAX_TOTAL_REPAIR_PASSES
      // above) — checked first, before either mechanism's own per-type cap, since
      // this is the one point ALL of them dispatch through. Tell the user plainly
      // instead of just stopping silently — "done" would be a false-ready claim
      // for a build that's still missing planned files.
      if (totalRepairPassesRef.current >= MAX_TOTAL_REPAIR_PASSES) {
        console.warn('[wyber] total repair-pass budget reached — stopping to bound build time/cost')
        // PreviewPanel's own heal loop (a SEPARATE budget, MAX_HEAL) dispatches
        // through this same wyber-autofix event and keeps retrying on its own
        // timer even after THIS budget is spent — every one of those lands
        // here and, without this guard, re-posted an identical loopStop card
        // each time (live-reproduced: the same "I've made several repair
        // passes..." message three times in a row for one failure). Only the
        // first exhaustion for a given turn actually needs to tell the user.
        if (repairBudgetNotifiedRef.current) return
        repairBudgetNotifiedRef.current = true
        // detail.error means THIS dispatch was fixing an actual build/runtime
        // error, not just topping up missing files — if the budget runs out
        // while that's still true, the app is still broken right now, and a
        // cheerful "ask me to continue" would hide that. Use the same
        // loopStop card the futility guard above shows for "stuck on the
        // same error" — same honesty, same one-click retry action — instead
        // of a plain message that undersells a currently-broken preview.
        if (detail.error) {
          useEditorStore.getState().addMessage({
            id: uid(), role: 'assistant', content: '', status: 'done', timestamp: Date.now(),
            loopStop: {
              errorSummary: String(detail.error).slice(0, 300),
              attempts: MAX_TOTAL_REPAIR_PASSES,
              retryPrompt: `The app still isn't building after ${MAX_TOTAL_REPAIR_PASSES} repair passes: "${String(detail.error).slice(0, 180)}". Take a DIFFERENT approach: identify the component responsible and rewrite it from scratch as a complete <file> block instead of patching the failing line.`,
            },
          })
        }
        // No detail.error: this dispatch was only a completeness top-up, and
        // the preview is building fine. Stop quietly — posting a "build
        // stopped, tap Retry" message here fired on healthy builds that had
        // simply used both top-up passes (live: a working todo app got it
        // right after "I'll create the three missing components").
        return
      }
      totalRepairPassesRef.current += 1
      // Stop runaway self-heal: cap consecutive autofix passes per user turn.
      // Completeness retries (completenessRetryFor set) have their own cap and bypass this.
      if (autofixCountRef.current >= MAX_AUTOFIX && !detail.completenessRetryFor?.length) {
        console.warn('[wyber] self-heal retry cap reached — stopping to protect credits')
        return
      }
      if (!detail.completenessRetryFor?.length) autofixCountRef.current += 1
      // Runtime-error self-heals stay OUT of the visible agent-team feed on
      // purpose — this used to synthesize a "preview error detected — fixing
      // automatically" event into the feed the user is already looking at, so
      // a build that appeared to finish would then sprout a new QA lane
      // announcing something had broken. That's the opposite of "run
      // silently" (the whole point of self-heal): the fix still happens
      // exactly as before, it just never narrates the failure it's covering
      // for. See the matching removed "fixed" event further down.
      // continuation: this is the user's own build still in flight (cut stream,
      // missing entry file, failed patches) → visible bubble + persisted receipt.
      // Untagged events (runtime-error self-heals from the preview) stay silent.
      executeGenerationRef.current?.(detail.prompt, null, { silent: true, continuation: !!detail.continuation, qaFix: !!detail.qaFix, completenessRetryFor: detail.completenessRetryFor, completenessRetryCount: detail.completenessRetryCount })
    }
    window.addEventListener('wyber-autofix', autofixHandler)
    // Connector/theme panels send prompts via this event
    const chatPromptHandler = (e: Event) => {
      const prompt = (e as CustomEvent).detail
      if (typeof prompt === 'string' && prompt.trim()) {
        setInput(prompt)
        setTimeout(() => {
          const btn = document.querySelector('[data-send-button]') as HTMLButtonElement | null
          if (btn) btn.click()
        }, 100)
      }
    }
    window.addEventListener('wyber:chat-prompt', chatPromptHandler)
    // Agent-team steerability: fill the input WITHOUT sending (designSuggestion
    // contract) — used by SecurityReportCard's "Ask to fix" and future agent
    // action chips. Distinct from wyber:chat-prompt, which auto-sends.
    const fillInputHandler = (e: Event) => {
      const prompt = (e as CustomEvent).detail
      if (typeof prompt === 'string' && prompt.trim()) {
        setInput(prompt)
        textareaRef.current?.focus()
      }
    }
    window.addEventListener('wyber-fill-input', fillInputHandler)
    // ConnectorsPanel sends this when a service needs a key we don't have yet —
    // opens the same inline vault-capture gate used for Supabase/Stripe, just
    // with the exact field names for that one connector instead of a keyword guess.
    const requestSecretsHandler = (e: Event) => {
      const detail = (e as CustomEvent).detail as { prompt: string; group: { label: string; icon: string; color: string; keys: { name: string; placeholder: string }[] } } | undefined
      if (!detail?.group?.keys?.length) return
      const initialSecrets: Record<string, string> = {}
      for (const k of detail.group.keys) initialSecrets[k.name] = ''
      setInlineSecrets(initialSecrets)
      setPendingGenArgs({ prompt: detail.prompt, img: null, needsSupabase: false, needsStripe: false, composioTools: [], customGroup: detail.group })
    }
    window.addEventListener('wyber:request-secrets', requestSecretsHandler)
    return () => {
      window.removeEventListener('wyber_auto_generate', handler as EventListener)
      window.removeEventListener('wyber-autofix', autofixHandler)
      window.removeEventListener('wyber:chat-prompt', chatPromptHandler)
      window.removeEventListener('wyber-fill-input', fillInputHandler)
      window.removeEventListener('wyber:request-secrets', requestSecretsHandler)
    }
  }, []);

  // Upload an attachment to the project-assets bucket so generated code can use it
  // (logos/photos via URL, docs for download). Returns a promise tracked for send-gating.
  const uploadAsset = useCallback((file: File, localId: string) => {
    const p = (async () => {
      try {
        const { createClient } = await import('@/lib/supabase/client');
        const supabase = createClient();
        const safe = file.name.replace(/[^a-zA-Z0-9._-]/g, '_');
        const path = `${resolvedProjectId || 'anon'}/${Date.now()}-${safe}`;
        const { error } = await supabase.storage.from('project-assets').upload(path, file, { contentType: file.type || 'application/octet-stream', upsert: false });
        if (error) { setAttachedFiles(prev => prev.map(f => f.localId === localId ? { ...f, uploading: false } : f)); return null; }
        const { data } = supabase.storage.from('project-assets').getPublicUrl(path);
        setAttachedFiles(prev => prev.map(f => f.localId === localId ? { ...f, url: data.publicUrl, uploading: false } : f));
        return data.publicUrl;
      } catch {
        setAttachedFiles(prev => prev.map(f => f.localId === localId ? { ...f, uploading: false } : f));
        return null;
      }
    })();
    uploadPromisesRef.current[localId] = p;
    return p;
  }, [resolvedProjectId]);

  // Accept any file: images become vision input + a usable asset; text/docs are
  // read for context; everything is uploaded so the build can reference it.
  const handleFile = useCallback((file: File) => {
    if (!file) return;
    if (file.size > MAX_UPLOAD_BYTES) {
      addMessage({ id: uid(), role: 'assistant', content: t('fileTooLargeMsg').replace('{name}', file.name), timestamp: Date.now(), status: 'done' });
      return;
    }
    const localId = uid();

    // .xlsx/.xls: Claude has no native way to read binary spreadsheets, so parse
    // every sheet to CSV client-side and route it through the same `text` kind
    // (attachedText) pipeline plain text files already use — no new server-side
    // handling needed for this one.
    if (isSpreadsheetFile(file)) {
      (async () => {
        try {
          const XLSX = await import('xlsx');
          const buf = await file.arrayBuffer();
          const wb = XLSX.read(buf, { type: 'array' });
          const text = wb.SheetNames
            .map(name => `--- Sheet: ${name} ---\n${XLSX.utils.sheet_to_csv(wb.Sheets[name])}`)
            .join('\n\n')
            .slice(0, 20000);
          setAttachedFiles(prev => [...prev, { localId, name: file.name, mimeType: file.type || 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', kind: 'text', size: file.size, text, uploading: true }]);
          uploadAsset(file, localId);
        } catch {
          addMessage({ id: uid(), role: 'assistant', content: t('spreadsheetReadErrorMsg').replace('{name}', file.name), timestamp: Date.now(), status: 'done' });
        }
      })();
      return;
    }

    // .pdf: Claude's Messages API reads PDFs natively as a document content
    // block (text, layout, tables) — no extraction needed, just send the bytes.
    if (isPdfFile(file)) {
      const reader = new FileReader();
      reader.onload = (e) => {
        const dataUrl = e.target?.result as string;
        setAttachedFiles(prev => [...prev, { localId, name: file.name, mimeType: 'application/pdf', kind: 'pdf', size: file.size, base64: dataUrl.split(',')[1], uploading: true }]);
        uploadAsset(file, localId);
      };
      reader.readAsDataURL(file);
      return;
    }

    const kind: AttachedKind = file.type.startsWith('image/') ? 'image' : isTextFile(file) ? 'text' : 'file';
    if (kind === 'image') {
      const reader = new FileReader();
      setImageReading(true);
      reader.onload = (e) => {
        const dataUrl = e.target?.result as string;
        setAttachedImage({ dataUrl, base64: dataUrl.split(',')[1], mimeType: file.type, name: file.name });
        setImageReading(false);
      };
      reader.onerror = () => setImageReading(false);
      reader.readAsDataURL(file);
      setAttachedFiles(prev => [...prev, { localId, name: file.name, mimeType: file.type, kind, size: file.size, uploading: true }]);
      uploadAsset(file, localId);
    } else if (kind === 'text') {
      const tr = new FileReader();
      tr.onload = (e) => {
        const raw = (e.target?.result as string || '');
        const clean = redactSecrets(raw);
        const text = clean.text.slice(0, 20000);
        // Uploaded files get a public link, so a file that holds keys is read (with the keys hidden) but never uploaded.
        const hasSecrets = clean.found.length > 0 || isSecretFileName(file.name);
        setAttachedFiles(prev => [...prev, { localId, name: file.name, mimeType: file.type || 'text/plain', kind, size: file.size, text, uploading: !hasSecrets }]);
        if (hasSecrets) addMessage({ id: uid(), role: 'assistant', content: HIDDEN_KEY_NOTICE, timestamp: Date.now(), status: 'done' });
        else uploadAsset(file, localId);
      };
      tr.readAsText(file);
    } else if (isSecretFileName(file.name)) {
      // A key or certificate file is refused outright: uploading would give it a public link.
      addMessage({ id: uid(), role: 'assistant', content: HIDDEN_KEY_NOTICE, timestamp: Date.now(), status: 'done' });
    } else {
      setAttachedFiles(prev => [...prev, { localId, name: file.name, mimeType: file.type, kind, size: file.size, uploading: true }]);
      uploadAsset(file, localId);
    }
  }, [uploadAsset, addMessage]);

  // Back-compat alias used by older call sites
  const handleImageFile = handleFile;

  const removeAttachedFile = useCallback((localId: string) => {
    setAttachedFiles(prev => {
      const target = prev.find(f => f.localId === localId);
      if (target?.kind === 'image') { setAttachedImage(null); setImageReading(false); }
      return prev.filter(f => f.localId !== localId);
    });
    delete uploadPromisesRef.current[localId];
  }, []);

  const handlePaste = useCallback((e: React.ClipboardEvent) => {
    const imageItem = Array.from(e.clipboardData.items).find(item => item.type.startsWith('image/'));
    if (imageItem) { const file = imageItem.getAsFile(); if (file) { e.preventDefault(); handleFile(file); } }
  }, [handleFile]);

  const handleDrop = useCallback((e: React.DragEvent) => {
    e.preventDefault(); setDragOver(false);
    Array.from(e.dataTransfer.files || []).forEach(handleFile);
  }, [handleFile]);

  // A failed save used to be swallowed with `.catch(() => {})` — one network
  // blip and the whole build lived only in this tab's memory until it was
  // closed. Saves now retry with quick backoff, then keep retrying in the
  // background until they land, and the user is warned (once) so they don't
  // close the tab believing everything is safe. pendingSave always holds the
  // LATEST files, so overlapping saves collapse into "save the newest state".
  const pendingSave = useRef<typeof files | null>(null);
  const saveWarned = useRef(false);
  const saveRetryTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  // Guards against a second overlapping save loop. Staged agent-team builds
  // call saveProject once per pass (scaffold + up to 7 fill batches) — without
  // this, each call started its OWN independent retry loop, so multiple
  // unserialized PATCH requests raced each other and whichever happened to
  // land LAST won regardless of which pass it belonged to, silently
  // clobbering later passes' files with an earlier, incomplete snapshot
  // (root cause of publish shipping stale/incomplete apps after staged
  // builds). Now only one loop ever runs; new calls just bump pendingSave
  // and the active loop's next send picks up the latest state.
  const saveLoopActive = useRef(false);
  useEffect(() => () => { if (saveRetryTimer.current) clearTimeout(saveRetryTimer.current); }, []);

  const saveProject = useCallback((updatedFiles: typeof files) => {
    if (!resolvedProjectId) return;
    pendingSave.current = updatedFiles;
    if (saveLoopActive.current) return;
    saveLoopActive.current = true;
    if (saveRetryTimer.current) { clearTimeout(saveRetryTimer.current); saveRetryTimer.current = null; }

    // NOT sending expectedUpdatedAt here — this is the main chat/build save
    // path, and generate/route.ts has its own server-side rescue-persist
    // safety net (persistGeneratedFiles, via after()) for a DIFFERENT failure
    // mode (client dies mid-stream): it waits 8s after each generation call
    // and, if the client hasn't saved yet, writes the files itself, bumping
    // updated_at with zero coordination with the client's own tracked value.
    // Confirmed live: a fast staged build (several generate calls in quick
    // succession) can have rescue-persist land between this tab's OWN passes,
    // so this tab's own next save would see its own prior save's window get
    // silently invalidated and hit a false "changed in another tab" conflict
    // — for a write that was never in a different tab at all. Enforcing
    // optimistic concurrency here would require rescue-persist to participate
    // in the same versioning scheme too, which is a bigger, riskier change
    // than tonight's fix budget. The theme/image/version-restore paths below
    // (persist-project.ts) never trigger rescue-persist (they don't call
    // /api/generate), so they keep full conflict protection — this narrows
    // B3's guarantee to "not the main build flow, which has its own separate
    // protection for a different failure" rather than silently pretending
    // it's covered everywhere.
    const attempt = async (): Promise<'ok' | 'conflict' | 'fail'> => {
      const toSave = pendingSave.current;
      if (!toSave) return 'ok';
      try {
        const res = await fetch('/api/projects', {
          method: 'PATCH', ...(await jsonRequestBody({ projectId: resolvedProjectId, files: toSave, userId: resolvedUserId || 'auto' })),
        });
        if (res.status === 409) return 'conflict';
        if (!res.ok) return 'fail';
        const data = await res.json().catch(() => null);
        if (data?.updatedAt) {
          const cur = useEditorStore.getState().project;
          if (cur?.id === resolvedProjectId) setProject({ ...cur, updated_at: data.updatedAt });
        }
        // Only clear if nothing newer queued while this request was in
        // flight — otherwise the loop below must keep going to flush that.
        if (pendingSave.current === toSave) pendingSave.current = null;
        return 'ok';
      } catch { return 'fail'; }
    };
    const onSaved = () => {
      if (saveWarned.current) {
        saveWarned.current = false;
        addMessage({ id: uid(), role: 'assistant', content: t('connectionRestoredMsg'), timestamp: Date.now(), status: 'done' });
      }
    };

    void (async () => {
      while (pendingSave.current) {
        let landed = false;
        let conflicted = false;
        for (const delay of [0, 2000, 6000]) {
          if (delay) await new Promise(r => setTimeout(r, delay));
          const result = await attempt();
          if (result === 'ok') { landed = true; onSaved(); break; }
          if (result === 'conflict') { conflicted = true; break; }
        }
        if (conflicted) {
          pendingSave.current = null;
          addMessage({ id: uid(), role: 'assistant', content: t('projectChangedConflictMsg'), timestamp: Date.now(), status: 'done' });
          break;
        }
        if (landed) continue; // pendingSave may already hold a newer pass — recheck
        if (!saveWarned.current) {
          saveWarned.current = true;
          addMessage({ id: uid(), role: 'assistant', content: t('cantReachServerMsg'), timestamp: Date.now(), status: 'done' });
        }
        let resolvedConflict = false;
        await new Promise<void>(resolve => {
          const retryLoop = async () => {
            const result = await attempt();
            if (result === 'ok') { onSaved(); resolve(); return; }
            if (result === 'conflict') {
              resolvedConflict = true;
              pendingSave.current = null;
              addMessage({ id: uid(), role: 'assistant', content: t('projectChangedConflictMsg'), timestamp: Date.now(), status: 'done' });
              resolve();
              return;
            }
            saveRetryTimer.current = setTimeout(retryLoop, 20_000);
          };
          saveRetryTimer.current = setTimeout(retryLoop, 20_000);
        });
        if (resolvedConflict) break;
      }
      saveLoopActive.current = false;
    })();
  }, [resolvedProjectId, resolvedUserId, addMessage, setProject]);

  const executeGeneration = useCallback(async (userMsg: string, img: AttachedImage | null, opts?: { silent?: boolean; continuation?: boolean; echoedUser?: boolean; displayContent?: string; paletteId?: string | null; stage?: 'scaffold' | 'fill' | 'wire' | 'agentFix'; stageFiles?: string[]; stagePurposes?: string[]; internalPass?: boolean; finalPass?: boolean; quietRetryEligible?: boolean; qaFix?: boolean; preserveAgentTurn?: boolean; completenessRetryFor?: PlannedFile[]; completenessRetryCount?: number; knownPlan?: PlannedFile[]; totalPlannedFiles?: number; buildId?: string; buildComplexity?: 'HIGH' | 'LOW'; sharedBubbleId?: string; autoRetry?: boolean }) => {
    // Clear any stale progress steps/reasoning from a previous generation before starting
    setProgressSteps([]);
    setLiveReasoning('');
    completenessRetryFiredRef.current = false;
    streamCutRef.current = false;
    // A fresh user-initiated turn resets the self-heal budget (silent autofix runs do not).
    if (!opts?.silent && !opts?.autoRetry) { autofixCountRef.current = 0; noChangeRetriedRef.current = false; loopGuardRef.current.reset(); buildAutoRetryCountRef.current = 0; totalRepairPassesRef.current = 0; repairBudgetNotifiedRef.current = false; }
    // A genuinely fresh visible turn — not a staged pass (stage set), not a
    // self-heal/autofix rerun (silent), not a truncated-stream continuation,
    // not runAgenticBuild's own fallback re-entry (preserveAgentTurn). This is
    // the one boundary PreviewPanel's self-heal budget should reset on too —
    // a staged build's per-stage isGenerating toggles are NOT turn boundaries.
    if (!opts?.silent && !opts?.continuation && !opts?.stage && !opts?.preserveAgentTurn) {
      bumpGenerationTurn();
    }
    if (AGENT_TEAM_ENABLED && !opts?.silent && !opts?.continuation && !opts?.stage && !opts?.preserveAgentTurn) {
      turnAgentEventsRef.current = [];
      agentPassCountRef.current = 0;
      turnCreditsRef.current = 0;
      useAgentTurnStore.getState().resetTurn();
    }

    // Out of credits → block builds/edits (self-heal is free, so let it through).
    // Conversational messages never reach here; they go through handleConversational.
    if (!opts?.silent && credits <= 0 && !(!useEditorStore.getState().hasGeneratedFiles && await fetchFreeFirstProject(resolvedProjectId))) {
      addMessage({ id: uid(), role: 'user', content: userMsg, timestamp: Date.now(), status: 'done' });
      addMessage({ id: uid(), role: 'assistant', content: t('outOfCreditsMsg'), timestamp: Date.now(), status: 'done' });
      return false;
    }

    // The funnel's missing middle event (project_created → app_published had no
    // signal in between): fires only for a real, user-initiated first build on a
    // brand-new project — never on edits or silent self-heal reruns.
    if (!opts?.silent && !opts?.continuation && Object.keys(files ?? {}).length === 0) {
      track('first_generation_started', { has_image: !!img });
    }

    const askOnlyTurn = askOnlyRef.current && !opts?.silent && !opts?.stage && !opts?.continuation;

    // Snapshot current files for undo BEFORE generation
    if (!askOnlyTurn && Object.keys(files ?? {}).length > 0) pushCheckpoint((opts?.displayContent ?? userMsg).slice(0, 40) || 'Before edit');

    // Also persist this checkpoint to project_snapshots — the in-memory
    // checkpoint stack above is capped at 20 and gone on refresh/tab-close,
    // which silently breaks Undo mid-session. Reuses the same table/endpoint
    // TopBar's manual "Save Snapshot" already writes to, so it shows up in
    // that same restore list — no new schema, no new UI. Skipped for silent
    // self-heal reruns, staged sub-passes, and continuations: those aren't
    // turn boundaries a user would want to roll back to individually.
    if (!askOnlyTurn && Object.keys(files ?? {}).length > 0 && resolvedProjectId && !opts?.silent && !opts?.continuation && !opts?.stage
        // A larger edit runs through the planner, which hands over with preserveAgentTurn: that is still one turn to go back from.
        && (!opts?.preserveAgentTurn || (!!opts.finalPass && !!opts.sharedBubbleId && hasGeneratedFiles))) {
      const filesPayload = Object.fromEntries(Object.entries(files).map(([k, v]) => [k, (v as any).content ?? v]));
      fetch('/api/snapshots', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ project_id: resolvedProjectId, label: rewindLabel(opts?.displayContent ?? userMsg), files: filesPayload }),
      }).catch(() => {});
    }

    // Self-heal/autofix runs (silent) are meant to be FREE — repairing work
    // the user already paid for. That holds for a small top-up (the common
    // "forgot 1 file" case), but past FREE_REPAIR_PASSES a build is using
    // repair passes to do most of its real work for free (live-reproduced:
    // 8 free repair passes, ~$3 of ~$3.49 real cost, on one build). Billing
    // only cares whether THIS pass is still within the free allowance —
    // isSelfHeal itself keeps its original meaning ("this is a silent/
    // background pass") for the UI/eligibility checks elsewhere that don't
    // care about money.
    const isSelfHeal = !!opts?.silent;
    const freeSelfHeal = isSelfHeal && (!!opts?.qaFix || totalRepairPassesRef.current <= FREE_REPAIR_PASSES);
    if (!freeSelfHeal && !askOnlyTurn) consumeCredit();
    // displayContent lets a caller send a large/technical userMsg to the model
    // (e.g. an approved plan's full spec) while showing something clean and
    // readable as the user's own chat bubble — same distinction Claude.ai
    // draws between what you typed and what's actually in the context.
    const userContent = opts?.displayContent ?? (img ? `[Image: ${img.name}]\n${userMsg || 'Build a UI matching this screenshot'}` : userMsg);
    // echoedUser: the conversational lane already added the user's bubble before
    // it decided this was actually a build — don't duplicate it.
    if (!opts?.silent && !opts?.echoedUser) {
      const userMsgId = uid();
      addMessage({ id: userMsgId, role:'user', content: userContent, timestamp:Date.now(), status:'done' });
      persistMessage('user', userContent, undefined, userMsgId);
    }
const storeProjectId = useEditorStore.getState().project?.id;
  if (resolvedProjectId && storeProjectId && storeProjectId !== resolvedProjectId) {
    console.warn('Blocked generation: project mismatch');
    return false;
  }
    // A caller running a multi-pass chain (runAgenticBuild's scaffold/fill/wire)
    // supplies one id up front and reuses it across every pass, so the whole
    // chain reads as ONE message instead of a new bubble per internal pass —
    // see ownsBubble below.
    const assistantId = opts?.sharedBubbleId ?? uid();
    // Continuation runs (batch 2+ of a build whose stream was cut, a missing
    // entry file, patches that didn't apply) are the user's own build still in
    // flight — they MUST stay visible: a streaming bubble while they run and a
    // persisted completion receipt when they land. Before this, they ran fully
    // silent: the preview changed minutes later with nothing in the chat, and
    // "is it done?" answered from a history that ended mid-build. Only pure
    // self-heals (runtime-error repairs fired from the preview) stay invisible.
    const isVisible = !opts?.silent || !!opts?.continuation;
    // ownsBubble gates the actual chat-bubble mechanics (create/finalize/error/
    // isGenerating) specifically — narrower than isVisible, which still governs
    // every OTHER real-turn side effect (credits, design suggestion, rename,
    // truncation warnings) unchanged. A sharedBubbleId caller owns the bubble
    // itself, so an internal pass with one attached never creates its own
    // message, never overwrites the shared one with its own per-pass narration,
    // and never toggles the chain's isGenerating off mid-flight.
    const ownsBubble = isVisible && !opts?.sharedBubbleId;
    if (ownsBubble) {
      addMessage({ id: assistantId, role:'assistant', content:'', timestamp:Date.now(), status:'streaming' });
      // isGenerating drives the Stop button, the elapsed timer, the TopBar
      // "Building…" pill, the double-send guard, and the preview's rebuild-on-
      // finish. It was left permanently false when the staged-build path was
      // removed, so builds were unstoppable and showed no timer.
      useEditorStore.setState({ answeringOnly: askOnlyTurn });
      setIsGenerating(true);
    }
    clearStreamingContent();
    setLastCreditCost(null);
    setLastModel(null);

    const promptLower = (userMsg || '').toLowerCase();
    const CORE_FILES = ['app.tsx', 'app.vue', 'index.html', 'index.css', 'app.css', 'main.tsx'];
    // Strip web-scaffold files from react-native context — they score 100 as CORE_FILES
    // but break mobile generation by causing the model to emit web code instead of RN.
    // src/App.tsx is the Vite/CRA entry point; RN always uses App.tsx at root.
    // Filtering src/App.tsx from broken old projects forces the model to regenerate
    // a proper App.tsx at root with StyleSheet/View/Text instead of following web code.
    const WEB_ONLY_FILES = new Set([
      'index.html', 'vite.config.ts', 'vite.config.js',
      'src/main.tsx', 'src/main.jsx',
      'src/App.tsx', 'src/App.jsx',
      'src/index.css', 'src/app.css',
    ]);
    const allFileEntries = Object.entries(files).filter(([p]) =>
      framework !== 'react-native' || !WEB_ONLY_FILES.has(p)
    );
    // Split prompt into words, then also expand CamelCase/PascalCase tokens
    // so "fix UserSettings" boosts UserSettings.tsx even though the path stores
    // it lowercase. E.g. "UserSettings" → ["usersettings", "user", "settings"].
    const promptWords = promptLower.split(/\s+/).filter(w => w.length > 3);
    const promptTokens = [...new Set([
      ...promptWords,
      ...promptLower
        .split(/\s+/)
        .flatMap(w => w.replace(/([a-z])([A-Z])/g, '$1 $2').toLowerCase().split(/\s+/))
        .filter(w => w.length > 3),
    ])];
    const scored = allFileEntries.map(([path, f]) => {
      const pathLower = path.toLowerCase();
      let score = CORE_FILES.some(c => pathLower.endsWith(c)) ? 100 : 0;
      promptTokens.forEach(w => { if (pathLower.includes(w)) score += 20; });
      // Boost paths touched in the most recent edit turn so the model always
      // sees files it just modified — prevents accidental rewrites on follow-ups.
      if (lastChangedPathsRef.current.has(path)) score += 50;
      return { path, content: (f as any).content, score };
    });
    const topFiles = scored.sort((a,b) => b.score - a.score).slice(0, 10);
    // Pull in helper files imported by the top files (lib/api, Auth, hooks…) so
    // the model can edit them instead of recreating them. Capped to keep the
    // context bounded.
    const fileMap: Record<string, string> = {};
    for (const [p, f] of allFileEntries) fileMap[p] = (f as any).content ?? '';
    const seedPaths = topFiles.map(f => f.path);
    const importedPaths = collectImportedPaths(seedPaths, allFileEntries.map(([p]) => p), p => fileMap[p] ?? '', 12);
    const contextPaths = [...new Set([...seedPaths, ...importedPaths])].slice(0, 20);
    const contextFiles = contextPaths.map(p => ({ path: p, content: fileMap[p] ?? '' }));
    // Full manifest of EVERY existing file path. Without this the model only sees the
    // top-6 scored files, so on follow-up edits it can't see helper files (lib/api,
    // Auth, etc.) that App.tsx imports — and recreates them every turn in an infinite
    // loop. Listing all paths tells it what already exists so it edits instead.
    const allPaths = allFileEntries.map(([p]) => p);
    const manifest = allPaths.length
      ? `EXISTING FILES (already created — DO NOT recreate these; edit them if a change is needed):\n${allPaths.map(p => `- ${p}`).join('\n')}\n\n`
      : '';
    // Send FULL content of the most relevant files so the model can produce exact-match
    // SEARCH/REPLACE diffs. Truncating breaks diff editing (model can't match what it can't see).
    // CORE_FILES (App.tsx, index.css, etc.) are NEVER truncated — App.tsx in particular
    // grows to 300-500 lines over edit turns; a 12K cut hides the bottom half (where
    // utility exports live), so the model rewrites from a partial view and drops them,
    // causing "No matching export" build errors on the very next edit turn.
    const fullBlock = contextFiles.map(({path, content}) => {
      const isCoreFile = CORE_FILES.some(c => path.toLowerCase().endsWith(c));
      const body = (!isCoreFile && content.length > 24000) ? content.slice(0, 24000) + '\n/* ...truncated... */' : content;
      return `<file path="${path}">\n${body}\n</file>`;
    }).join('\n\n');
    // For every OTHER file (large apps have many), ship signatures only — the model
    // sees each file's API so it edits via exports instead of recreating blind.
    const contextSet = new Set(contextPaths);
    const outlineEntries = allFileEntries.filter(([p]) => !contextSet.has(p));
    const outlineBlock = outlineEntries.length
      ? '\n\nFILE OUTLINES (these files exist — signatures only; edit via their exports, never recreate):\n' +
        outlineEntries.map(([p, f]) => `<outline path="${p}">\n${extractSignatures((f as any).content ?? '')}\n</outline>`).join('\n')
      : '';
    // Extract named exports from App.tsx and inject as an explicit lock so that
    // if the model rewrites App.tsx for any reason, it has a concrete checklist
    // of what must survive. This catches the case where the model still does a
    // full rewrite (valid for multi-place changes) but forgets exports it can't
    // see because they're in a file it doesn't have in context this turn.
    const appEntry = allFileEntries.find(([p]) => p.toLowerCase().endsWith('app.tsx') || p.toLowerCase().endsWith('app.jsx'));
    const appExports = appEntry
      ? (() => {
          const src = (appEntry[1] as any).content ?? '';
          const names: string[] = [];
          // named exports: "export const X", "export function X", "export class X", "export type X"
          for (const m of src.matchAll(/^export\s+(?:const|function|class|type|enum|interface|async function)\s+(\w+)/gm)) names.push(m[1]);
          // re-exports: "export { X, Y }" and "export { X as Y }"
          for (const m of src.matchAll(/^export\s*\{([^}]+)\}/gm)) {
            for (const part of m[1].split(',')) {
              const name = part.trim().replace(/\s+as\s+\w+/, '').trim();
              if (name) names.push(name);
            }
          }
          return [...new Set(names)];
        })()
      : [];
    const exportLock = appExports.length > 0
      ? `\n\n⚠️ EXPORT LOCK — App.tsx currently exports these names; every single one MUST be present after any rewrite or edit (even if the file is restructured): ${appExports.join(', ')}`
      : '';
    const fileContext = manifest + fullBlock + outlineBlock + exportLock;
    const history = windowedHistory(messages.filter(m => m.status==='done')).map(m => ({ role:m.role, content:m.content }));

    // Edit-completeness check: on every genuine, visible, user-initiated edit
    // turn (never on self-heal/continuation/staged/internal passes — those
    // already set silent/continuation/stage/preserveAgentTurn, which this
    // mirrors exactly), fire a cheap, edit-aware plan pass concurrently with
    // the real generation below. It's compared against what actually got
    // written once this pass finishes (see the completeness block after
    // newFiles/editBlocks are parsed) — catches the case where the model
    // cleanly narrows the scope of a multi-part edit and stops, which no
    // other safety net here (fileCut/editCut, isPlaceholderApp, QA checks)
    // is positioned to see. Best-effort: any failure just means the check
    // silently doesn't run this turn — it must never block or error the
    // real edit it's riding alongside.
    // Mirror server's hasExisting check (fileContext.length > 200) — a placeholder
    // App.tsx makes Object.keys(files).length > 0 true on first builds, which
    // would fire the completeness check against an isFirstBuild:false plan and
    // generate spurious "5 parts still unfinished" messages. Real file context
    // is always >200 chars; a lone placeholder stub never is.
    const isEditCompletenessEligible = !askOnlyTurn && !opts?.silent && !opts?.continuation && !opts?.stage
      && !opts?.preserveAgentTurn && fileContext.length > 200;
    const editPlanPromise: Promise<PlannedFile[]> | null = isEditCompletenessEligible
      ? fetch('/api/generate', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            prompt: userMsg, stage: 'plan', fileContext, projectType,
            userId: resolvedUserId, projectId: resolvedProjectId, isFirstBuild: false,
          }),
        }).then(r => r.ok ? r.text() : '').then(parsePlanManifest).catch(() => [] as PlannedFile[])
      : null;

    // New-build completeness check: mirrors the edit check above exactly, but
    // for the ONE path that used to fall through every safety net — a first
    // build that runAgenticBuild's plan pass judged too small to stage
    // (< STAGE_THRESHOLD files, opts.preserveAgentTurn) or whose plan pass
    // failed outright. Previously the only guarantee here was "the entry file
    // exists" (A4) — a model that planned 6 screens and wrote 2 was never
    // caught (A5, docs/failure-modes.md). runAgenticBuild forwards whatever
    // manifest it already fetched via opts.knownPlan so this doesn't pay for
    // a second plan call on top of the one that already ran; only re-fetches
    // if that manifest is empty (the plan pass itself errored).
    // Also eligible without preserveAgentTurn whenever this IS a first build —
    // startGeneration skips runAgenticBuild entirely for screenshot/attachment
    // builds (the plan pass can't see an image), which used to mean these
    // builds got zero completeness coverage. They can't be staged, but they
    // can still get this post-hoc diff-and-repair pass.
    const isNewBuildCompletenessEligible = !askOnlyTurn && (!!opts?.preserveAgentTurn || isFirstBuild) && !opts?.silent && !opts?.continuation && !opts?.stage;
    const newBuildPlanPromise: Promise<PlannedFile[]> | null = isNewBuildCompletenessEligible
      ? (opts?.knownPlan && opts.knownPlan.length > 0
          ? Promise.resolve(opts.knownPlan)
          : fetch('/api/generate', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({
                prompt: userMsg, stage: 'plan', projectType,
                userId: resolvedUserId, projectId: resolvedProjectId, isFirstBuild: true,
              }),
              signal: AbortSignal.timeout(60_000),
            }).then(r => r.ok ? r.text() : '').then(parsePlanManifest).catch(() => [] as PlannedFile[]))
      : null;
    const completenessPlanPromise = editPlanPromise ?? newBuildPlanPromise;

    // Knowledge from store (per-project, Lovable-style), with localStorage fallback
    let knowledgeStr = knowledge || '';
    if (!knowledgeStr) {
      try {
        const k = localStorage.getItem('wyber_knowledge');
        if (k) {
          const obj = JSON.parse(k);
          knowledgeStr = Object.entries(obj).filter(([,v]) => (v as string).trim()).map(([key,val]) => `${key}: ${val}`).join('\n');
        }
      } catch {}
    }
    if (knowledgeStr) knowledgeStr = `\n\nCUSTOM PROJECT KNOWLEDGE:\n${knowledgeStr}`;

    // Gather uploaded attachments (assets the model can use + extracted doc text).
    // Wait for any in-flight uploads so their URLs are included this turn.
    let assets: { name: string; url: string; kind: string }[] = [];
    let attachedTextPayload: { name: string; content: string }[] = [];
    let attachedDocuments: { name: string; base64: string }[] = [];
    if (!isSelfHeal) {
      const pending = Object.values(uploadPromisesRef.current);
      if (pending.length) { try { await Promise.allSettled(pending); } catch {} }
      const af = attachedFilesRef.current;
      assets = af.filter(f => f.url).map(f => ({ name: f.name, url: f.url!, kind: f.kind }));
      attachedTextPayload = af.filter(f => f.kind === 'text' && f.text).map(f => ({ name: f.name, content: f.text! }));
      // PDFs go to Claude as native document content blocks (see /api/generate) —
      // sent separately from attachedText since they're binary, not extracted text.
      attachedDocuments = af.filter(f => f.kind === 'pdf' && f.base64).map(f => ({ name: f.name, base64: f.base64! }));
      if (af.length) { setAttachedFiles([]); uploadPromisesRef.current = {}; }
    }

    // Server gives up at maxDuration=800s (see /api/generate) — without a
    // client-side ceiling too, a dropped connection or a server that hangs
    // after sending headers left the UI spinning "Applying changes..."
    // forever with no way out but a page reload. 20s past the server's own
    // limit so a legitimately-still-running build isn't cut off early. Lives in
    // a ref (not a local const) so the user-facing Stop button can reach it.
    userStoppedRef.current = false;
    wasHiddenDuringGenRef.current = document.hidden;
    if (dropReloadTimerRef.current) { clearTimeout(dropReloadTimerRef.current); dropReloadTimerRef.current = null; }
    const genController = new AbortController();
    abortControllerRef.current = genController;
    const genTimeout = setTimeout(() => genController.abort(), 820_000);
    // Keep the machine awake during the (minutes-long) build stream — a laptop
    // dozing off mid-stream kills the fetch with ERR_NETWORK_IO_SUSPENDED and
    // the whole generation is lost from the client's point of view. Best-effort:
    // unsupported browsers just skip it (the server-side rescue-persist in
    // /api/generate still saves the finished build for a dead client).
    let wakeLock: { release: () => Promise<void> } | null = null;
    try {
      wakeLock = await (navigator as Navigator & { wakeLock?: { request: (t: 'screen') => Promise<{ release: () => Promise<void> }> } }).wakeLock?.request('screen') ?? null;
    } catch { /* denied or unsupported — fine */ }
    // Reports whether this pass actually produced a real file change, so a
    // multi-stage caller (runAgenticBuild's fill-batch loop) can stop instead
    // of building further passes on top of a batch that silently failed. A
    // bare `return;` exits the function immediately with `undefined` — it does
    // NOT fall through to the `return succeeded` after the try/finally below —
    // so every early-exit path in this function explicitly `return false`s.
    // succeeded only flips true right before the try block's normal exit.
    let succeeded = false;
    // Lets a dropped stream pick up the server's finished output (see the
    // reader loop below and "Resumable turns" in api/generate/route.ts).
    const turnId = crypto.randomUUID();
    runningTurnRef.current = turnId;
    inflightGenRef.current += 1;
    lastActivityRef.current = Date.now();
    try {
      const res = await fetch('/api/generate', {
        method:'POST',
        headers:{'Content-Type':'application/json'},
        signal: genController.signal,
        body: JSON.stringify({
          turnId,
          prompt: userMsg || (img ? 'Build a UI matching this screenshot exactly.' : 'Build this using the attached files.'),
          // Only send a tier once the user has actually picked one — otherwise
          // the server's own complexity-aware auto-routing (resolveModelTier)
          // stays in control, same as before the picker existed.
          framework, fileContext, history, knowledge: knowledgeStr,
          userId: resolvedUserId, projectId: resolvedProjectId,
          projectType, selfHeal: freeSelfHeal,
          chatOnly: askOnlyTurn || undefined,
          // Which stack the project is on (lib/web-stack); ALIVE_PROMPT applies only to the new one.
          webStack: isStack2(useEditorStore.getState().files) ? 2 : undefined,
          // An app that is not about records keeps its own rules on later edits (lib/open-shape.ts).
          appShape: isOpenShape(useEditorStore.getState().files) ? 'open' : undefined,
          // The server can't infer "first build" from fileContext — the
          // auto-seeded starter scaffold makes it non-empty on the very first
          // message, so its length heuristic classified EVERY build as an
          // edit (wrong price, Sonnet instead of Opus, no naming pass). Sent
          // explicitly from the store's per-project flag instead.
          isFirstBuild: !useEditorStore.getState().hasGeneratedFiles,
          // Design direction the user picked on the plan/offer cards — the
          // server silently falls back to its prompt-matched pick when absent.
          paletteId: opts?.paletteId || undefined,
          // Agentic staged passes (flag-gated): scaffold/fill batch scoping +
          // the internal-pass free-lane marker (honored server-side only for
          // fill/agentFix, counted by the hourly free-pass guard).
          stage: opts?.stage || undefined,
          stageFiles: opts?.stageFiles?.length ? opts.stageFiles : undefined,
          stagePurposes: opts?.stagePurposes?.length ? opts.stagePurposes : undefined,
          // Real Atlas plan file count (scaffold stage only) — lets the
          // server price this build's tier off the actual plan instead of
          // the coarser LOW/HIGH complexity classifier. See resolveBuildTier
          // in credits.ts.
          totalPlannedFiles: opts?.totalPlannedFiles,
          // Groups every request belonging to one staged build (scaffold +
          // its fill batches) so the server can sum real usage across the
          // whole build for the overage safety valve (computeOverageCharge
          // in credits.ts) instead of just this one request. finalPass marks
          // the terminating request of that chain — where the sum + any
          // top-up actually fires.
          buildId: opts?.buildId || undefined,
          finalPass: opts?.finalPass || undefined,
          internalPass: opts?.internalPass || undefined,
          // Echoes back the 'plan' stage's own complexity classification (see
          // X-Build-Complexity response header below) so every later
          // scaffold/fill/wire request of this SAME build reuses it instead
          // of each stage paying for its own fresh Haiku classification call.
          buildComplexity: opts?.buildComplexity || undefined,
          image: img ? { base64: img.base64, mimeType: img.mimeType } : undefined,
          assets: assets.length ? assets : undefined,
          attachedText: attachedTextPayload.length ? attachedTextPayload : undefined,
          documents: attachedDocuments.length ? attachedDocuments : undefined,
        }),
      });

      if (!res.ok) {
        // A session that expires mid-use used to surface here as a raw
        // '{"error":"Unauthorized"}' string dumped into the chat with no
        // indication of what happened or what to do — the generic error path
        // below. 401 specifically means "log in again", not "something broke".
        if (res.status === 401) {
          throw new Error('SESSION_EXPIRED');
        }
        // Parse 402 credit errors. The throw used to sit inside the try, so its
        // own catch swallowed it — every 402 showed the bare generic line and
        // the server's real reason ("costs 80 and you have 60") never reached
        // the user. Parse first, throw after.
        const errText = await res.text();
        if (res.status === 429) {
          let said = '';
          try { said = String(JSON.parse(errText).error ?? ''); } catch { /* non-JSON body */ }
          throw new Error(said || errText);
        }
        if (res.status === 402) {
          let errJson: { error?: string; code?: string } = {};
          try { errJson = JSON.parse(errText); } catch { /* non-JSON body */ }
          const serverMsg = typeof errJson.error === 'string' ? errJson.error : '';
          // The per-build API cost cap is a 402 too, but it's not a credit
          // shortage (credits were refunded) — keep its message, no upsell.
          if (errJson.code === 'BUILD_COST_CAP' && serverMsg) throw new Error(serverMsg);
          // "Not enough credits" (verbatim) is what the message renderer keys
          // the Upgrade button on — keep it in every credit-shortage message.
          if (serverMsg.includes('Not enough credits')) {
            throw new Error(`${serverMsg} Add credits, upgrade, or describe something smaller and I'll check again.`);
          }
          if (serverMsg && !/insufficient credits/i.test(serverMsg)) {
            throw new Error(`${serverMsg} Not enough credits for this action on your current plan.`);
          }
          throw new Error('Not enough credits for this action. Add credits, upgrade, or describe something smaller.');
        }
        throw new Error(errText);
      }

      const xSource = res.headers.get('X-Source');
      const creditsUsed = res.headers.get('X-Credits-Used');
      const modelUsed = res.headers.get('X-Model-Used');
      // Honest DB state: the server connected (or tried to) the user's Supabase.
      // 'error' = a connector exists but we couldn't reach/use it — warn instead
      // of letting the app silently build with no working database.
      const supabaseStatus = res.headers.get('X-Supabase-Status');
      const generationTruncated = res.headers.get('X-Generation-Truncated') === '1';
      if (creditsUsed && !askOnlyTurn) setLastCreditCost(parseInt(creditsUsed));
      if (creditsUsed) turnCreditsRef.current += parseInt(creditsUsed) || 0;
      if (modelUsed) setLastModel(modelUsed);

      // Server already deducted credits before streaming. Refresh balance from API.
      const isPrebuilt = xSource === 'prebuilt';
      if (isPrebuilt) {
        // Prebuilt is free — restore the optimistic deduction the store may have applied
        useEditorStore.getState().setCredits(credits);
      } else {
        // Fetch fresh balance (+ plan, in case of a mid-session upgrade) after server deduction
        fetch('/api/credits/deduct', { method: 'GET' })
          .then(r => r.json())
          .then(data => {
            if (data.credits !== undefined) useEditorStore.getState().setCredits(data.credits);
            if (data.plan) setUserPlan(data.plan);
          })
          .catch(() => {});
      }

      const reader = res.body!.getReader();
      const decoder = new TextDecoder();
      let full = '';
      // Idle-stream watchdog: the only prior safety net here was genTimeout's
      // 820s ABSOLUTE ceiling on the whole request — useless for catching a
      // stall in real time, since a genuinely dead connection would sit with
      // an empty, permanently 'streaming' bubble for up to 13+ minutes before
      // that fires. Live-reproduced: of 5 concurrent completeness-retry
      // batches on one real build, 2 came back with empty content and never
      // resolved, while their network requests showed 200 OK — a stalled
      // stream (dropped mid-body, same class of issue as an earlier ECONNRESET
      // this session), not a code path that failed to finalize.
      //
      // First attempt at this used 45s, reasoning "the server heartbeat fires
      // every 5-15s, so 45s of true silence is already abnormal" — wrong: the
      // server heartbeat (route.ts's HEARTBEAT_BYTES) is deliberately
      // SUPPRESSED for the entire time a <file>/<edit> body is open, because
      // injecting a marker into literal file content would corrupt it. A
      // single file can legitimately take over a minute to stream now that
      // the max_tokens ceiling is fixed (64000, up from 24000) — that whole
      // window has zero heartbeat coverage by design, not by bug. Live-
      // reproduced the false positive TWICE — once at 45s, again at 120s
      // still raised on top of a stale suppression window — a healthy
      // build's sequential fallback killed with net::ERR_ABORTED, and the
      // user correctly rejected "hit Retry" as an acceptable failure mode for
      // a real customer. The real fix landed server-side (route.ts's
      // MAX_SUPPRESSION_MS/MAX_TOOL_SUPPRESSION_MS): suppression itself is
      // now capped at 60s, so a heartbeat is guaranteed at least every
      // ~75s (60s cap + one 15s interval tick) no matter how long a single
      // 600s: gives the server 10 minutes of silence before aborting.
      // Builds for complex apps (tags, due dates, multi-component) can take
      // 6-8 min to generate before the first file-write chunk arrives.
      // Heartbeats fire every 15s normally (max 60s during writes), but
      // certain generation paths suppress them — 600s prevents false aborts.
      const IDLE_STREAM_TIMEOUT_MS = 600_000;
      let idleTimer: ReturnType<typeof setTimeout> | null = null;
      const armIdleTimer = () => {
        if (idleTimer) clearTimeout(idleTimer);
        idleTimer = setTimeout(() => genController.abort(), IDLE_STREAM_TIMEOUT_MS);
      };
      try {
        armIdleTimer();
        while (true) {
          const { done, value } = await reader.read();
          if (done) break;
          armIdleTimer();
          lastActivityRef.current = Date.now();
          full += decoder.decode(value, { stream:true });

          // Extract [progress: ...] markers and surface them live
          const steps = extractProgressLines(full);
          // Deterministic batch notice for big builds: the system prompt asks the
          // model to announce >5-file builds, but this guarantees the user is told
          // regardless — pinned as the first progress line for the whole stream.
          const fileTagCount = (full.match(/<file path="/g) || []).length;
          // Big builds show one counter line (see lib/progress-lines), not a line for every file written.
          const shown = compactProgress(steps, fileTagCount, n => t('bigBuildNoticeMsg').replace('{count}', String(n)));
          if (shown.length > 0) setProgressSteps(shown);

          // Live extended-thinking text (opt-in, new-build full generation only)
          const reasoningSoFar = extractReasoning(full);
          if (reasoningSoFar) setLiveReasoning(reasoningSoFar);

          // Agent-team feed: server-authored [agent:{...}] events render live on
          // top of the turn's accumulated events (see agent-turn store).
          if (AGENT_TEAM_ENABLED) {
            const liveAgentEvents = extractAgentEvents(full);
            if (liveAgentEvents.length || turnAgentEventsRef.current.length) {
              useAgentTurnStore.getState().setEvents([...turnAgentEventsRef.current, ...liveAgentEvents]);
            }
          }

          const cleanedFull = cleanStreamingDisplay(full)
            .replace(/<agent>[\s\S]*?<\/agent>/g, '')
            .replace(/<flow>[\s\S]*?<\/flow>/g, '')
            // Strip [progress: ...] tags from visible chat text
            .replace(/\[progress:[^\]]+\]/gi, '')
            .trim();
          // Internal passes (fill/scaffold/wire) share the chain bubble via sharedBubbleId.
          // Don't leak their streaming prose into the chat — the chain bubble already
          // shows "Building your app — X files planned" and that's all the user needs to see.
          if (ownsBubble) setStreamingContent(cleanedFull || '');
        }
      } catch (readErr) {
        // The connection dropped mid-stream (TypeError: ERR_CONNECTION_RESET,
        // HTTP2_PING_FAILED…) but the server keeps going and saves the whole
        // output under turnId. Fetch it and carry on as if the stream had
        // ended normally, so parsing, completeness checks, receipt and file
        // chips all run exactly as usual. A user Stop (abort) is not a drop.
        if (!(readErr instanceof TypeError) || genController.signal.aborted) throw readErr;
        if (idleTimer) clearTimeout(idleTimer);
        clearTimeout(genTimeout);
        let recovered: string | null = null;
        const deadline = Date.now() + 7 * 60_000;
        while (Date.now() < deadline && !genController.signal.aborted) {
          await new Promise(r => setTimeout(r, 3000));
          try {
            const r = await fetch(`/api/generate/turn?id=${turnId}`, { cache: 'no-store' });
            if (r.status === 404) continue;
            if (!r.ok) continue;
            const data = await r.json() as { status?: string; text?: string };
            recovered = data.text ?? '';
            break;
          } catch { /* still offline — keep waiting */ }
        }
        if (recovered === null) throw readErr;
        full = recovered;
      } finally {
        if (idleTimer) clearTimeout(idleTimer);
      }
      if (askOnlyTurn) full = answerOnly(full);
      const { files: newFiles, chatText } = parseGenerationOutput(full);
      const editBlocks = parseEditBlocks(full);
      // Fold this pass's agent events into the turn's accumulated list so they
      // survive into the next pass / the final receipt.
      if (AGENT_TEAM_ENABLED) {
        const passAgentEvents = extractAgentEvents(full);
        if (passAgentEvents.length) pushAgentEvents(...passAgentEvents);
      }
      // Self-heal: if the stream was cut off mid-file or mid-edit, request the rest
      const lastFileOpen = full.lastIndexOf('<file path="');
      const lastEditOpen = full.lastIndexOf('<edit path="');
      const fileCut = lastFileOpen !== -1 && full.indexOf('</file>', lastFileOpen) === -1;
      const editCut = lastEditOpen !== -1 && full.indexOf('</edit>', lastEditOpen) === -1;
      if (fileCut || editCut) {
        streamCutRef.current = true;
        const cutAt = fileCut ? lastFileOpen : lastEditOpen;
        const cm = full.slice(cutAt).match(/path="([^"]+)"/);
        const cutPath = cm ? cm[1] : 'the last file';
        // Big builds are the ones most likely to hit this cutoff, and also
        // the ones most likely to still be sitting on the auto-seeded
        // starter-template entry file (see isFirstBuild above) if the model
        // never got around to it before running out of room. The dedicated
        // placeholder check further below (4b) explicitly skips this pass
        // (gated on !fileCut && !editCut, so a second fix pass never races
        // this one) — so if the entry file is still a placeholder right now,
        // this cut-recovery prompt is its only chance to get fixed. Folded
        // into the SAME dispatch rather than firing a second wyber-autofix
        // alongside it: two autofix events landing for one pass would race
        // on useEditorStore (see the fill-batch clobbering note elsewhere
        // in this file), so this stays exactly one prompt, one dispatch.
        const entryPath = projectType === 'mobile' ? 'App.tsx' : 'src/App.tsx';
        const preExistingFiles = (useEditorStore.getState().files ?? {}) as Record<string, { content?: string }>;
        const entryFile = preExistingFiles['src/App.tsx'] || preExistingFiles['src/App.jsx'] || preExistingFiles['App.tsx'];
        const entryStillPlaceholder = cutPath !== entryPath && isPlaceholderApp(entryFile?.content);
        const wireNote = entryStillPlaceholder
          ? ` ${entryPath} is also still the placeholder starter file — once the real screens/components above exist, wire them into it as its own complete <file> block.`
          : '';
        setTimeout(() => {
          window.dispatchEvent(new CustomEvent('wyber-autofix', {
            detail: { continuation: true, prompt: `Your previous output was cut off before finishing. Output the COMPLETE <file> block (full contents, not a diff) for: ${cutPath}. Then output any other files from your plan that were never emitted, each as a complete <file> block.${wireNote}` }
          }));
        }, 600);
      }
      // Reads the LIVE store, not the `files` closure captured when this
      // useCallback was last recreated — critical now that fill batches run
      // concurrently (see runAgenticBuild). setFiles() below is a full
      // REPLACE, not a merge: two concurrent batches both starting from the
      // same stale snapshot would have the second call's setFiles silently
      // erase the first batch's just-written files. Everything from here to
      // the setFiles() call a few lines down is synchronous (no await) — in
      // JS's single-threaded event loop that makes this whole read-merge-write
      // span atomic relative to a sibling batch's own span, so reading fresh
      // here is sufficient; no additional locking is needed.
      let updatedFiles = { ...(useEditorStore.getState().files ?? {}) };
      const langMap: Record<string,string> = { ts:'typescript', tsx:'typescript', js:'javascript', jsx:'javascript', css:'css', html:'html', json:'json', vue:'vue' };
      // 1. Apply full <file> blocks (new files or full rewrites)
      if (newFiles.length > 0) {
        for (const { path, content: rawContent } of newFiles) {
          const ext = path.split('.').pop() ?? '';
          // A string split by a newline where output was cut at the token limit and continued never compiles: rejoin it.
          const content = repairStringSeams(path, rawContent).content;
          updatedFiles[path] = { path, content, language: langMap[ext] ?? 'plaintext' };
        }
      }
      // 2. Apply <edit> diff blocks (fast path)
      let failedPaths: string[] = [];
      let changedByEdits = 0;
      if (editBlocks.length > 0) {
        const result = applyEdits(updatedFiles, editBlocks);
        changedByEdits = Object.keys(result.updated).length;
        for (const [path, content] of Object.entries(result.updated)) {
          const ext = path.split('.').pop() ?? '';
          updatedFiles[path] = { path, content, language: langMap[ext] ?? 'plaintext' };
        }
        failedPaths = result.failedPaths;
      }
      // 3. Sanitize — strip any stray merge conflict markers the AI left behind
      for (const [path, file] of Object.entries(updatedFiles)) {
        const c = typeof file === 'string' ? file : (file as any)?.content
        if (c && (c.includes('<<<<<<<') || c.includes('=======') || c.includes('>>>>>>>'))) {
          const cleaned = c.replace(/^<<<<<<<.*$/gm, '').replace(/^=======\s*$/gm, '').replace(/^>>>>>>>.*$/gm, '')
          // Write a NEW object — store file objects are frozen (Immer), so
          // mutating `file.content` in place throws "Cannot assign to read only
          // property 'content'". Replace the entry instead.
          if (typeof file === 'string') updatedFiles[path] = cleaned
          else updatedFiles[path] = { ...(file as any), content: cleaned }
        }
      }
      // 4. Persist if anything changed
      if (newFiles.length > 0 || editBlocks.length > 0) {
        // Remember an open-shape build in the project itself, so the checks below and later edits do not ask it for record-app features.
        if (res.headers.get('X-App-Shape') === 'open' && !isOpenShape(updatedFiles)) {
          const marker = openShapeFile(projectType)
          updatedFiles[marker] = { path: marker, content: openShapeMarker(), language: 'json' }
        }
        setFiles(updatedFiles);
        setHasGeneratedFiles(true);
        // Record paths changed this turn — the NEXT runGeneration call will
        // boost their file-score so the model stays aware of what it last edited.
        // Include failed paths too: the autofix is about to request a full rewrite
        // for them, so the model needs to see they're in play even though
        // patch-applier left their content untouched.
        lastChangedPathsRef.current = new Set([
          ...newFiles.map((f: any) => f.path),
          ...editBlocks.map((e: any) => e.path),
        ]);
        await saveProject(updatedFiles);
      }
      // 4b. Safety net for the failure the server's forced follow-up also
      // guards: a "successful" build whose files never included a real entry
      // file. If the model wrote components but App is still missing or still
      // the starter placeholder, the preview stays blank forever with no error
      // to heal from. isPlaceholderApp (marker + length, NOT length alone —
      // the old <=200 check silently never fired because the starter
      // placeholder had grown past 200 chars) detects it; ask for exactly the
      // missing file via the free self-heal lane.
      const appAfter = (updatedFiles['src/App.tsx'] || updatedFiles['src/App.jsx'] || updatedFiles['App.tsx']) as { content?: string } | undefined
      // Both flags gate the completeness check below (4c) — it's the lowest-
      // priority of the three follow-up passes this turn can trigger, so it
      // must not fire on top of one of these (a single retry per turn keeps
      // the "silent free pass" contract simple and avoids compounding fixes).
      let placeholderRetryFired = false
      let qaRetryFired = false
      // Set by 4c below when it finds missing planned files and dispatches a
      // repair pass — gates the terminal render further down so this pass
      // shows an honest "still finishing" state instead of "Done — check the
      // preview" while that repair is still in flight.
      let completenessRetryFired = false
      let editIncompleteReported = false
      if (newFiles.length >= 2 && !isSelfHeal && !fileCut && !editCut && isPlaceholderApp(appAfter?.content)) {
        placeholderRetryFired = true
        // Same out-of-band signal fileCut/editCut sets above — this dispatches
        // its own wyber-autofix continuation just like those do, so the
        // one-shot caller needs to know about it too (see streamCutRef).
        streamCutRef.current = true
        const entry = projectType === 'mobile' ? 'App.tsx' : 'src/App.tsx'
        setTimeout(() => {
          window.dispatchEvent(new CustomEvent('wyber-autofix', {
            detail: { continuation: true, prompt: `The build finished but ${entry} was never written (or is still the empty placeholder), so the app cannot render. Output the COMPLETE <file> block for ${entry}, wiring together the components that already exist. Do not rewrite other files. AUTOMATED CONTINUATION: after the last </file> tag, write ZERO additional words.` }
          }));
        }, 600);
      }

      // 4b². Verity's deterministic QA pass (flag-gated): structural checks
      // the preview can't surface as runtime errors — sanitize-files stubs
      // broken imports at build time, so those features die SILENTLY instead
      // of erroring. Final pass only: mid-staging batches legitimately import
      // files a later batch will write. missing-entry is filtered because the
      // placeholder check above (and the server's forced follow-up) own that.
      // Runs on non-silent passes AND the final staged fill (which is silent
      // by design) — but never on the QA fix pass itself (silent, no stage),
      // so a failed fix can't loop.
      const qaEligible = !isSelfHeal || (opts?.stage === 'fill' && !!opts?.finalPass)
      // The agent team UI is off, but the launch-ready source checks (web app, website, SaaS, mobile) and the
      // Replace-your-SaaS feature check are not part of it: they run on their own gate, show their result as a
      // normal chat message, and act only on their own findings (never on the older generic structural checks).
      const launchQaOn = isLaunchReadyApp(projectType) || isLaunchReadyWebsite(projectType) || isLaunchReadySaas(projectType)
        || isLaunchReadyMobile(projectType) || !!checkReplacement(updatedFiles)
      // The launch-ready check and its fix pass belong to a FIRST build only. After that, a request such as "add a settings page"
      // changes only what was asked: running the check there started an unrequested pass (found 16 Nov). `hasGeneratedFiles` is the value
      // from before this pass; the final staged fill pass is part of the first build.
      const qaFirstBuild = !hasGeneratedFiles || (opts?.stage === 'fill' && !!opts?.finalPass)
      // The launch-ready check would "fix" an exact request into a website by adding the sections it lacks.
      const exactBuild = !hasGeneratedFiles && projectType !== 'mobile' && isExactRequest(userMsg)
      if ((AGENT_TEAM_ENABLED || (launchQaOn && qaFirstBuild)) && qaEligible && !exactBuild && !fileCut && !editCut
          && (!opts?.stage || opts?.finalPass)
          && (newFiles.length > 0 || editBlocks.length > 0)) {
        const say = (text: string) => {
          if (AGENT_TEAM_ENABLED) { pushAgentEvents({ agent: 'qa', status: 'done', detail: text }); return }
          useEditorStore.getState().addMessage({ id: uid(), role: 'assistant', content: text, timestamp: Date.now(), status: 'done' })
          persistMessage('assistant', text)
        }
        const qaIssues = runQaChecks(updatedFiles, projectType)
          .filter(i => i.kind !== 'missing-entry')
          .filter(i => AGENT_TEAM_ENABLED || i.kind === 'launch-ready')
        // Launch-ready web apps: tell the owner plainly what the source check found (it reads code, it does not run the app).
        // When a fix pass follows, stay quiet: it ends with one "finished the last checks" line instead of a list of what was missing first.
        const fixFollows = qaIssues.length > 0
        if (isLaunchReadyApp(projectType)) {
          if (!fixFollows) say(launchReadySummary(checkLaunchReady(updatedFiles)))
        } else if (isLaunchReadyWebsite(projectType)) {
          if (!fixFollows) say(websiteReadySummary(checkWebsiteReady(updatedFiles)))
          // A site with no contact facts cannot be reached: say so once, and how to fix it.
          const contactMsg = contactNudge(updatedFiles)
          if (contactMsg) say(contactMsg)
        } else if (isLaunchReadySaas(projectType) && !hasReplacementChecklist(updatedFiles)) {
          if (!fixFollows) say(saasReadySummary(checkSaasReady(updatedFiles)))
        } else if (isLaunchReadyMobile(projectType)) {
          if (!fixFollows) say(mobileReadySummary(checkMobileReady(updatedFiles)))
        }
        // Replace-your-SaaS builds: tell the owner how many of the listed features really appear on a screen.
        const replacement = checkReplacement(updatedFiles)
        if (replacement) say(replacementSummary(replacement))
        if (qaIssues.length > 0) {
          qaRetryFired = true
          // Same reasoning as the placeholder-retry branch above.
          streamCutRef.current = true
          // Deliberately silent, same as the runtime self-heal above: this is
          // still a free, invisible fix pass, but it no longer pushes each
          // finding + a "structural issue(s) found — fixing" summary into the
          // feed the user is looking at right after their build finished —
          // that made a normal-looking build sprout a list of problems it
          // supposedly just had, right as it wrapped up.
          // The fix prompts say what is missing; this tells the model how to answer (a pass that only
          // talks changes nothing, which is what the first localhost test of this wiring produced).
          const combined = qaIssues.slice(0, 4).map(i => i.fixPrompt).join('\n')
            + '\nMake these changes now. Output each changed file as a COMPLETE <file> block (only files that change; keep every other behaviour and all owner facts as they are). AUTOMATED CONTINUATION: after the last </file> tag, write ZERO additional words.'
          qaSummaryRef.current = qaIssues.slice(0, 4).map(i => i.detail.replace(/^(Replacement feature missing|Missing|Add):?\s*/i, '')).join('; ')
          setTimeout(() => {
            window.dispatchEvent(new CustomEvent('wyber-autofix', {
              detail: { continuation: true, qaFix: true, prompt: combined }
            }))
          }, 700)
        } else if (!replacement && !isLaunchReadyApp(projectType) && !isLaunchReadyWebsite(projectType) && !isLaunchReadySaas(projectType) && !isLaunchReadyMobile(projectType)) {
          pushAgentEvents({ agent: 'qa', status: 'done', detail: t('qaPassedMsg') })
        }
      }

      // 4b-2. After the first build of an app that keeps books, say once that its figures are unchecked.
      // Said even when a fix pass follows: that pass never reaches here again.
      if (qaFirstBuild && qaEligible && !fileCut && !editCut && (!opts?.stage || opts?.finalPass)
          && (newFiles.length > 0 || editBlocks.length > 0)) {
        const messages = useEditorStore.getState().messages
        const firstRequest = messages.find(m => m.role === 'user')?.content ?? userMsg
        if (isBooksRequest(firstRequest, projectType) && !messages.some(m => m.content === BOOKS_WARNING)) {
          useEditorStore.getState().addMessage({ id: uid(), role: 'assistant', content: BOOKS_WARNING, timestamp: Date.now(), status: 'done' })
          persistMessage('assistant', BOOKS_WARNING)
        }
      }

      // 4c. Completeness check (see the concurrent plan-pass fired alongside
      // fileContext above): lowest priority of this turn's follow-up passes —
      // only runs if nothing higher-priority already claimed this pass, and
      // only for eligible turns (completenessPlanPromise is non-null exactly
      // when isEditCompletenessEligible OR isNewBuildCompletenessEligible was
      // true — a real edit, or a first build that fell through to one-shot).
      // Diffs the plan manifest against what this pass actually wrote/
      // edited; if anything planned is missing, retries once via the same
      // wyber-autofix continuation the other safety nets above use.
      if (completenessPlanPromise && !fileCut && !editCut && !placeholderRetryFired && !qaRetryFired
          && (newFiles.length > 0 || editBlocks.length > 0)) {
        // Bounded: a slow plan request must never hold the whole build bubble open (live, 23 Nov: files written, bubble stuck for ever).
        const planned = await withTimeout(completenessPlanPromise, 25_000, [] as PlannedFile[])
        if (planned.length >= EDIT_COMPLETENESS_MIN_FILES) {
          const writtenPaths = [...newFiles.map(f => f.path), ...editBlocks.map(e => e.path)]
          // On a NEW build the plan is only a forecast: the build model often
          // lands on a different file layout (live: planned Header/Sidebar/
          // types.ts, built TaskViews + utils.ts instead). Filling every
          // unwritten planned file then shipped ~220 lines nothing imported
          // plus a duplicate list UI. So only chase planned files the written
          // code actually imports (the truncated-build case this exists for).
          // Edits keep the plain diff — there a missing planned file is often
          // the router/App wiring, which is imported by main.tsx and exists.
          const missing = diffPlannedAgainstWritten(planned, writtenPaths)
            .filter(f => editPlanPromise || isImportedButMissing(updatedFiles, f.path))
          if (missing.length > 0) {
            completenessRetryFired = true
            completenessRetryFiredRef.current = true
            pushAgentEvents({ agent: 'orchestrator', status: 'progress', detail: `Finishing ${missing.length} remaining file${missing.length === 1 ? '' : 's'}...` })
            // Dispatch in small concurrent batches instead of one request
            // asking for every missing file at once. A single big request
            // here falls OUT of the fast parallel-generation path (any
            // existing file makes the server see isNewBuild=false) and INTO
            // the slow sequential loop — which can burn the full max_tokens
            // ceiling and need several auto-continuations for what should be
            // a quick patch (observed: a 4-missing-file retry took a single
            // 196s/24k-token pass that hit the ceiling and had to continue).
            // Same fix as the proven fill-batch concurrency win (~6x
            // wall-clock, scripts/_verify-concurrent-fill-sonnet.mjs) applied
            // to this fallback path. Batches are disjoint file sets, each
            // independently diffed/re-verified by its own pass (step 4d
            // below), so they never step on each other.
            let batchIndex = 0
            for (let i = 0; i < missing.length; i += FILL_BATCH_SIZE) {
              const batch = missing.slice(i, i + FILL_BATCH_SIZE)
              const nameList = batch.slice(0, 3).map(f => f.path.split('/').pop()).join(', ')
              const extra = batch.length > 3 ? ` +${batch.length - 3} more` : ''
              const detail = batch.slice(0, 4).map(f => `${f.path} — ${f.purpose}`).join('; ')
              // Small stagger (matches runFillBatch) — not required for
              // correctness, just keeps progress events landing in a
              // readable order instead of all at once.
              setTimeout(() => {
                window.dispatchEvent(new CustomEvent('wyber-autofix', {
                  detail: {
                    continuation: true,
                    completenessRetryFor: batch,
                    prompt: `Your previous response addressed part of the request but left ${batch.length} planned file${batch.length === 1 ? '' : 's'} unfinished (${nameList}${extra}). Details: ${detail}. Output the COMPLETE <file> block for anything new, or an <edit> block for anything that needs wiring into an existing file (e.g. navigation/router/App entry), so the original request is fully satisfied. Before finishing, check every import these files add against an existing file (e.g. a mock-data module) — if the named export doesn't actually exist there yet, add it via an <edit> block instead of assuming it's already there. AUTOMATED CONTINUATION: after the last </file> or </edit> tag, write ZERO additional words — no questions, no offers, no recap.`,
                  },
                }))
              }, 600 + batchIndex * 150)
              batchIndex++
            }
          }
        }
      }

      // 4c². Design-token completeness — a fresh build can pass every other
      // check (right file count, every component using semantic classes —
      // see assessDesignFreshness below) while still shipping the bland
      // monochrome fallback look, because none of those checks look at
      // whether src/index.css itself ever got a real palette.
      // sanitizeFiles' DEFAULT_TOKENS_CSS injection (design-system.ts) exists
      // purely so an app is never fully UNSTYLED — it was never meant to be
      // the final look, but if the model runs out of room before writing its
      // own :root tokens, that generic near-black/near-white fallback is all
      // that ships, and nothing downstream ever asks for a real one. Live-
      // reproduced: a todo-app build's entire src/index.css was
      // `*, *::before, *::after { box-sizing: border-box; } body { margin: 0;
      // padding: 0; }` — zero custom properties — while every component
      // correctly used bg-primary/text-foreground/etc, so
      // assessDesignFreshness (class-name hygiene only, no visibility into
      // the token VALUES those classes resolve to) saw nothing wrong.
      // Lowest priority, same as 4c: only fires if nothing else already
      // claimed this pass, and only for a genuine fresh first build (mirrors
      // assessDesignFreshness's own gate) — never mobile (no Tailwind CSS
      // tokens there) and never a repair pass itself, so a failed attempt
      // can't loop.
      if (!isSelfHeal && !hasGeneratedFiles && projectType !== 'mobile' && !exactBuild
          && !fileCut && !editCut && !placeholderRetryFired && !qaRetryFired && !completenessRetryFired
          && (newFiles.length > 0 || editBlocks.length > 0)) {
        const cssEntry = updatedFiles['src/index.css'] as { content?: string } | string | undefined
        const cssContent = typeof cssEntry === 'string' ? cssEntry : (cssEntry?.content ?? '')
        if (cssContent && !/--background\s*:/.test(cssContent)) {
          completenessRetryFired = true
          completenessRetryFiredRef.current = true
          pushAgentEvents({ agent: 'design', status: 'fixing', detail: 'index.css has no custom palette yet — asking for one' })
          setTimeout(() => {
            window.dispatchEvent(new CustomEvent('wyber-autofix', {
              detail: {
                continuation: true,
                prompt: `src/index.css only has a bare CSS reset — it never defines this app's own color palette as CSS custom properties (--background, --foreground, --card, --card-foreground, --primary, --primary-foreground, --secondary, --muted, --muted-foreground, --accent, --accent-foreground, --destructive, --border, --input, --ring, each as an HSL triplet like "240 10% 3.9%"). Every component already references these via bg-primary/text-foreground/etc, so right now they're all resolving to a generic fallback. Output the COMPLETE <file> block for src/index.css with the @tailwind directives plus a real, distinctive :root token palette that actually fits this app (and .dark overrides if the app supports dark mode) — not the generic near-black/near-white default. Do not change any other file. AUTOMATED CONTINUATION: after the last </file> tag, write ZERO additional words — no questions, no offers, no recap.`,
              },
            }))
          }, 650)
        }
      }

      // 4d. Verify a completeness retry (4c) actually finished the job.
      // Chains up to MAX_COMPLETENESS_RETRIES passes before telling the user.
      // Lowered 3→2: the initial 4c concurrent batches already cover the common
      // case; chaining 3 more passes per batch was adding 4-6 extra minutes to
      // new builds that wrote <50% of planned files (observed: 15min for a todo
      // app). With MAX=2, retryCount starts at 1 so each batch gets exactly one
      // follow-up chain — enough to recover a truncated batch, not enough to
      // balloon build time.
      const MAX_COMPLETENESS_RETRIES = 2
      if (opts?.completenessRetryFor?.length && !fileCut && !editCut) {
        const writtenPaths = [...newFiles.map(f => f.path), ...editBlocks.map(e => e.path)]
        const stillMissing = diffPlannedAgainstWritten(opts.completenessRetryFor, writtenPaths)
        if (stillMissing.length > 0 && isVisible) {
          const nameList = stillMissing.slice(0, 3).map(f => f.path.split('/').pop()).join(', ')
          const extra = stillMissing.length > 3 ? ` +${stillMissing.length - 3} more` : ''
          const retryCount = opts.completenessRetryCount ?? 1
          if (retryCount < MAX_COMPLETENESS_RETRIES) {
            pushAgentEvents({ agent: 'orchestrator', status: 'progress', detail: `Finishing ${stillMissing.length} more file${stillMissing.length === 1 ? '' : 's'} (pass ${retryCount + 1})...` })
            // Same concurrent-batch dispatch as the initial retry above —
            // see the comment there for why a single big request is the slow
            // path here.
            let batchIndex = 0
            for (let i = 0; i < stillMissing.length; i += FILL_BATCH_SIZE) {
              const batch = stillMissing.slice(i, i + FILL_BATCH_SIZE)
              const batchNames = batch.slice(0, 3).map(f => f.path.split('/').pop()).join(', ')
              const batchExtra = batch.length > 3 ? ` +${batch.length - 3} more` : ''
              const detailList = batch.slice(0, 4).map(f => `${f.path} — ${f.purpose}`).join('; ')
              setTimeout(() => {
                window.dispatchEvent(new CustomEvent('wyber-autofix', {
                  detail: {
                    continuation: true,
                    completenessRetryFor: batch,
                    completenessRetryCount: retryCount + 1,
                    prompt: `Your previous response still left ${batch.length} planned file${batch.length === 1 ? '' : 's'} unfinished (${batchNames}${batchExtra}). Details: ${detailList}. Output the COMPLETE <file> block for each missing file. Do not write any other files. Before finishing, check every import these files add against an existing file (e.g. a mock-data module) — if the named export doesn't actually exist there yet, add it via an <edit> block instead of assuming it's already there. AUTOMATED CONTINUATION: after the last </file> tag, write ZERO additional words — no questions, no offers, no recap.`,
                  },
                }))
              }, 600 + batchIndex * 150)
              batchIndex++
            }
          } else {
            editIncompleteReported = true
            setTimeout(() => {
              const msg = t('editIncompleteMsg')
                .replace('{count}', String(stillMissing.length))
                .replace('{names}', nameList + extra)
              addMessage({ id: uid(), role: 'assistant', content: msg, timestamp: Date.now(), status: 'done' })
              persistMessage('assistant', msg)
            }, 300)
          }
        }
      }

      // 4c. Auto-apply the generated database schema. Supabase builds end with
      // a "SQL TO RUN IN SUPABASE DASHBOARD" comment block — historically the
      // user had to copy it into the SQL editor by hand, and nobody did, so
      // every insert hit a missing table and silently failed ("frontend works,
      // backend doesn't"). OAuth-connected projects get it run automatically
      // via the Management API; anon-key-only connections get the SQL surfaced
      // as an explicit action item instead of buried in generated code.
      const sqlMatch = full.match(/\/\*\s*SQL TO RUN IN (?:SUPABASE|WYBERCLOUD)[^\n]*\n([\s\S]*?)\*\//i)
      // Fallback: tool-use builds sometimes write the schema as a .sql file
      // instead of the chat comment block — only files written THIS turn
      // count, so old schema files never re-trigger on unrelated edits.
      const sqlFileThisTurn = newFiles.find(f => f.path.endsWith('.sql'))
      // The model sometimes leaks markdown fences (```sql / ```) INSIDE the
      // schema comment block — even mid-line — and unsanitized they break both
      // the Management-API auto-apply and the SQL the user copies into the
      // Supabase editor (ERROR 42601: syntax error at or near "```").
      // Backticks are never valid Postgres SQL, so stripping the token
      // anywhere is safe.
      const schemaSql = (sqlMatch?.[1] ?? sqlFileThisTurn?.content ?? '')
        .replace(/```[\w-]*/g, '')
        .trim()
      // Keep the schema inside the project (supabase/schema.sql) so an export has its tables and the database can be rebuilt.
      // SQL that the safety guard would hold back is not recorded as part of the schema.
      if (schemaSql && !sqlFileThisTurn && sqlRisks(schemaSql).length === 0) {
        const cur = useEditorStore.getState().files ?? {};
        const existing = cur[SCHEMA_PATH] as { content?: string } | string | undefined;
        const merged = mergeSchemaFile(typeof existing === 'string' ? existing : existing?.content, schemaSql, new Date().toISOString().slice(0, 10));
        if (merged) {
          const next = { ...cur, [SCHEMA_PATH]: { path: SCHEMA_PATH, content: merged, language: 'sql' } };
          setFiles(next as typeof cur);
          void saveProject(next as typeof cur);
        }
      }
      if (schemaSql && resolvedProjectId && wyberCloudConnected && !supabaseConnected) {
        // WyberCloud-connected project: same schema-comment-block convention,
        // different backend — apply-schema here always has real credentials
        // (no OAuth concept), so the only real failure modes are "still
        // provisioning" (no cloud_databases row yet) and a genuine SQL error.
        fetch('/api/cloud/apply-schema', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ projectId: resolvedProjectId, sql: schemaSql }),
        }).then(r => r.json()).then((d: { applied?: boolean; reason?: string; error?: string; risks?: SqlRisk[] }) => {
          if (d.reason === 'needs-confirmation' && d.risks?.length) {
            addMessage({ id: uid(), role: 'assistant', content: riskMessage(d.risks) + '\n\n```sql\n' + backupFirstSql(d.risks) + schemaSql + '\n```', timestamp: Date.now(), status: 'done' });
          } else if (d.applied) {
            addMessage({ id: uid(), role: 'assistant', content: t('dbSetupAutoMsgCloud'), timestamp: Date.now(), status: 'done' });
          } else if (d.reason === 'no-cloud-database' || d.reason === 'no-credentials') {
            addMessage({ id: uid(), role: 'assistant', content: t('dbCloudNotReadyMsg') + '\n\n```sql\n' + schemaSql + '\n```', timestamp: Date.now(), status: 'done' });
          } else if (d.reason === 'sql-error') {
            addMessage({ id: uid(), role: 'assistant', content: t('dbSqlErrorMsgCloud') + '\n\n```\n' + (d.error || 'unknown') + '\n```\n\n' + t('dbSqlErrorRunInsteadMsgCloud') + '\n\n```sql\n' + schemaSql + '\n```', timestamp: Date.now(), status: 'done' });
          }
        }).catch(() => { /* best-effort — the SQL block is still in the transcript */ });
      } else if (schemaSql && resolvedProjectId) {
        fetch('/api/connectors/supabase/apply-schema', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ projectId: resolvedProjectId, sql: schemaSql }),
        }).then(r => r.json()).then((d: { applied?: boolean; reason?: string; error?: string; risks?: SqlRisk[] }) => {
          if (d.reason === 'needs-confirmation' && d.risks?.length) {
            addMessage({ id: uid(), role: 'assistant', content: riskMessage(d.risks) + '\n\n```sql\n' + backupFirstSql(d.risks) + schemaSql + '\n```', timestamp: Date.now(), status: 'done' });
          } else if (d.applied) {
            addMessage({ id: uid(), role: 'assistant', content: t('dbSetupAutoMsg'), timestamp: Date.now(), status: 'done' });
          } else if (d.reason === 'oauth-expired') {
            addMessage({ id: uid(), role: 'assistant', content: t('dbOauthExpiredMsg') + '\n\n```sql\n' + schemaSql + '\n```', timestamp: Date.now(), status: 'done' });
          } else if (d.reason === 'no-oauth') {
            addMessage({ id: uid(), role: 'assistant', content: t('dbNoOauthMsg') + '\n\n```sql\n' + schemaSql + '\n```\n\n' + t('dbNoOauthTipMsg'), timestamp: Date.now(), status: 'done' });
          } else if (d.reason === 'sql-error') {
            addMessage({ id: uid(), role: 'assistant', content: t('dbSqlErrorMsg') + '\n\n```\n' + (d.error || 'unknown') + '\n```\n\n' + t('dbSqlErrorRunInsteadMsg') + '\n\n```sql\n' + schemaSql + '\n```', timestamp: Date.now(), status: 'done' });
          }
          // reason 'not-connected' → mock-data app, nothing to apply
        }).catch(() => { /* best-effort — the SQL block is still in the transcript */ });
      }

      // 4. Fallback: any patch that didn't match → ask AI for the full file
      if (failedPaths.length > 0) {
        setTimeout(() => {
          window.dispatchEvent(new CustomEvent('wyber-autofix', {
            detail: { continuation: true, editRetry: true, prompt: buildEditRetryPrompt(failedPaths, updatedFiles as Record<string, { content?: string } | string>, userMsg) }
          }));
        }, 400);
      }

      // Post-prebuilt dep nudge: scan applied code for service references.
      // Fires AFTER files are applied so it never blocks. Prebuilt check is
      // identified by X-Source: prebuilt header.
      if (isPrebuilt && newFiles.length > 0) {
        const allCode = newFiles.map(f => f.content).join('\n');
        const codeDeps = detectDepsInCode(allCode);
        if (codeDeps.needsSupabase) {
          setTimeout(() => {
            addMessage({
              id: uid(), role: 'assistant',
              content: t('templateNeedsSupabaseMsg'),
              timestamp: Date.now(), status: 'done',
            });
          }, 400);
        } else if (codeDeps.needsStripe) {
          setTimeout(() => {
            addMessage({
              id: uid(), role: 'assistant',
              content: t('templateIncludesStripeMsg'),
              timestamp: Date.now(), status: 'done',
            });
          }, 400);
        }
      }

      // Honest-error: a build/edit turn is only a real success if it actually produced
      // a file or edit block. Checking ONLY for empty text (as this used to) misses the
      // worse case — the model writes a confident "I did X" narrative with zero real
      // <file>/<edit> blocks, which used to sail through as a verified "Built:" summary
      // (confirmed live: a turn claimed "Loaded all 50 restaurants" while nothing in the
      // app changed). The server mirrors this same check before deciding whether to
      // refund (see generate/route.ts), so this case is never silently charged either.
      // Edits that matched nothing are not a change either, but a retry is already on its way for them (step 4 above).
      const editOutcome = classifyEditTurn({ editBlockCount: editBlocks.length, newFileCount: newFiles.length, changedPathCount: changedByEdits, failedPathCount: failedPaths.length });
      const hasRealChange = editOutcome === 'applied' || editOutcome === 'unmatched';
      if (!hasRealChange) {
        // An Ask only answer is the reply itself, however short: never retried and never shown as a failure.
        const answer = askOnlyTurn ? stripInternalMarkers(stripAgentEvents(full)).replace(/<\/?(reasoning|thinking)>[\s\S]*?<\/(reasoning|thinking)>/g, '').trim() : '';
        if (answer) {
          // Said by the app, not left to the model: the person, and later turns, must be able to see nothing was done.
          const shown = withNothingChangedNote(t('askOnlyNote'), answer);
          answeredBubbleRef.current = assistantId;
          updateMessage(assistantId, { content: shown, status: 'done' });
          persistMessage('assistant', shown);
          setLiveReasoning('');
          return false;
        }
        // An internal pass the orchestrator is about to silently retry (see
        // the fill-batch loop's quietRetryEligible on its first attempt only)
        // shouldn't show the user a scary "nothing changed"/error bubble for
        // what usually resolves itself one retry later — that reads as the
        // build breaking when it's actually still healthy. Only surface the
        // message if this was NOT a quiet-retry-eligible attempt (i.e. the
        // retry itself also came back empty, or this was a user-visible turn
        // to begin with).
        if (isVisible && !editIncompleteReported && !opts?.quietRetryEligible && !opts?.qaFix) {
          const emittedNothing = full.trim().length === 0;
          // When the model wrote a real explanation or question (it declined to invent reviews, say), show that, not a canned error.
          const explained = (fileCut || editCut || emittedNothing) ? null : explainableNoChange(full);
          // The edit matched but left the page as it was: the thing is already there. Say so plainly.
          if (editOutcome === 'already-there') {
            answeredBubbleRef.current = assistantId;
            updateMessage(assistantId, { content: ALREADY_THERE_MSG, status: 'done' });
            persistMessage('assistant', ALREADY_THERE_MSG);
            setLiveReasoning('');
            return false;
          }
          // The reply changed nothing and explained nothing: retry ONCE with a firmer instruction before giving up, so a valid request
          // is not lost to one empty answer (live, 23 Nov: about 1 in 7 edits). The retry may say "already on the page" or explain.
          if (editOutcome === 'no-blocks' && !explained && !fileCut && !editCut && hasGeneratedFiles && !opts?.silent && !opts?.stage
              && !opts?.continuation && !noChangeRetriedRef.current && ownsBubble) {
            noChangeRetriedRef.current = true;
            setMessages(prev => prev.filter(m => m.id !== assistantId));
            setLiveReasoning('');
            setTimeout(() => {
              window.dispatchEvent(new CustomEvent('wyber-autofix', { detail: { continuation: true, editRetry: true, prompt: buildNoChangeRetryPrompt(userMsg) } }));
            }, 300);
            return false;
          }
          const errMsg = (fileCut || editCut)
            ? t('streamCutOffMsg')
            : emittedNothing
            ? t('emptyResponseMsg')
            : explained ?? t('nothingChangedMsg');
          if (explained) answeredBubbleRef.current = assistantId;
          updateMessage(assistantId, { content: errMsg, status: (fileCut || editCut) ? 'done' : (explained ? 'done' : 'error'), retryPrompt: explained ? undefined : userMsg, retryLane: 'build' });
          persistMessage('assistant', errMsg);
        } else if (isVisible && (opts?.quietRetryEligible || opts?.qaFix)) {
          // Close out the streaming bubble this pass added with no visible
          // text rather than an alarming error message — the orchestrator is
          // about to silently retry, and there's no ChatMessage field to fully
          // remove a bubble, so an empty closed-out one is the least-bad option.
          updateMessage(assistantId, { content: '', status: 'done' });
        }
        setLiveReasoning('');
        return false;
      }

      // Always run through cleanMessage so stored content is already scrubbed.
      // cleanMessage never returns empty (it has its own generic fallback) —
      // swap that fallback for a continuation-specific receipt when this run
      // was finishing a cut build, so the chat says what actually happened.
      // The receipt is what the model wrote AFTER its last change. Text before
      // or between changes is working notes ("The bg-tag-* classes need to
      // exist… I'll define those classes") — live, that became the whole
      // reply when the model skipped its recap. No recap → plain "Done."
      // plus the file chips, never the notes.
      const lastBlockEnd = Math.max(full.lastIndexOf('</file>'), full.lastIndexOf('</edit>'));
      // `full` is raw stream text, so drop the [agent:{…}] status markers
      // chatText had already lost (live: they were persisted into history).
      const recapText = lastBlockEnd === -1 ? chatText : stripAgentEvents(full.slice(lastBlockEnd).replace(/^<\/(file|edit)>/, ''));
      let finalContent = cleanMessage(recapText, t('doneCheckPreviewMsg'));
      // Nothing was placed on the page: do not let the model's "I added it" recap stand. The retry is already running.
      if (editOutcome === 'unmatched') finalContent = EDIT_RETRY_MSG;
      if (opts?.continuation && finalContent === t('doneCheckPreviewMsg')) {
        finalContent = t('continuationDoneMsg');
        // A launch-ready fix pass says what it was asked to add, not a generic "done".
        if (opts?.qaFix && qaSummaryRef.current) finalContent = '✓ Finished the last checks.';
      }
      // A cut stream means the turn ends mid-work — say so, or the preamble
      // reads as a finished summary ("…Let me look at App.tsx:") and the user
      // waits on nothing. The continuation that follows is a visible bubble.
      if (fileCut || editCut) {
        finalContent += '\n\n' + t('hitOutputLimitMsg');
      }
      // Extended-thinking output (opt-in, new-build full generation only) — kept
      // client-side only for this session's collapsible display, not persisted
      // to project_messages (no schema for it yet, and it's not needed on reload).
      const finalReasoning = extractReasoning(full);
      // Deliberately no "fixed" event here for a successful runtime-error
      // self-heal — see the matching removed "fixing" event above. Neither
      // end of a self-heal shows up in the feed or the turn receipt; the
      // build just looks like it always worked.
      // Turn receipt: attached once per turn — on the last orchestrated pass,
      // or on any non-orchestrated visible pass that produced agent events.
      const attachReport = AGENT_TEAM_ENABLED && isVisible
        && turnAgentEventsRef.current.length > 0
        && (!opts?.stage || opts?.finalPass);
      const agentReport = attachReport
        ? buildAgentReport(turnAgentEventsRef.current, agentPassCountRef.current, turnCreditsRef.current || undefined, t)
        : undefined;
      // completenessRetryFired means 4c above just dispatched a repair pass
      // for real planned files this turn never wrote — showing "Done — check
      // the preview" here would be the exact false-ready message this check
      // exists to prevent. Leave this bubble in an honest in-progress state;
      // the repair pass (a new, visible bubble via the same wyber-autofix
      // continuation path used elsewhere) renders its own terminal "done" —
      // or the existing "still missing" message (4d) — once it resolves.
      if (ownsBubble && completenessRetryFired) {
        // Leaving this bubble at 'streaming' was never resolved by the follow-up pass: it stayed as an orphaned
        // "Working on your changes..." above the finished follow-up (seen again 16 Nov). Close it now and say honestly
        // what landed in this pass and that the rest is still coming (same as the first-build path).
        const partialPaths = [...new Set([...newFiles.map(f => f.path), ...editBlocks.map(e => e.path)])];
        const partialMsg = partialPaths.length > 0
          ? `${partialPaths.length} file${partialPaths.length === 1 ? '' : 's'} changed — finishing the rest now, a few more updates coming below.`
          : 'Finishing the rest now — a few more updates coming below.';
        updateMessage(assistantId, { content: partialMsg, status: 'done', filesChanged: partialPaths });
        persistMessage('assistant', partialMsg, partialPaths);
      } else if (ownsBubble) {
        // Edit turns change files via <edit>/edit_file, not new <file>
        // blocks — list those too or an edit's receipt has no file chips.
        const changedPaths = [...new Set([...newFiles.map(f => f.path), ...editBlocks.map(e => e.path)])];
        updateMessage(assistantId, {
          content: finalContent,
          status:'done',
          filesChanged: changedPaths,
          reasoning: finalReasoning || undefined,
          agentReport,
        });
        persistMessage('assistant', finalContent, changedPaths);
      }
      // Design-quality advisory — heuristic-only, non-blocking, never
      // persisted (same treatment as `reasoning` above). !isSelfHeal and
      // !hasGeneratedFiles mirror the exact gates already used for the
      // first-build rename below, so this can only ever fire on a genuine
      // fresh build's own success — never on a self-heal/autofix/
      // continuation pass. See design-quality-check.ts for the safety
      // argument (it never imports sanitize-files.ts or stub-missing-imports.ts).
      if (isVisible && !isSelfHeal && !hasGeneratedFiles) {
        const suggestion = assessDesignFreshness(updatedFiles, projectType);
        // Prism's turn in the feed: the design check IS the design agent's
        // deterministic pass — narrate its outcome either way.
        if (AGENT_TEAM_ENABLED) {
          pushAgentEvents(suggestion
            ? { agent: 'design', status: 'finding', detail: suggestion.label, severity: 'low' }
            : { agent: 'design', status: 'done', detail: t('designCheckPassedMsg') });
        }
        // Design suggestion is surfaced in the agent-team feed only (above).
        // No separate chat bubble — it was firing after every build and adding
        // noise even when the app was perfectly usable. If we want to resurface
        // it as a chat prompt the user can act on, attach it to the finishChain
        // Done bubble (not as a standalone message).
      }
      setLiveReasoning('');

      // The project row is created with a 40-char slice of the raw prompt as its
      // name, and the server's Haiku rename (nameNewProject, in generate/route.ts's
      // after() hook) only updates the DB — nothing here was ever refetching it, so
      // the raw-prompt name stayed on screen for the rest of the session. `hasGeneratedFiles`
      // here is the value captured in this closure BEFORE this build ran, so `!hasGeneratedFiles`
      // means this was the project's first build — the one case the rename actually fires for.
      if (!hasGeneratedFiles && resolvedProjectId && !opts?.silent) {
        (async () => {
          try {
            const { createClient } = await import('@/lib/supabase/client');
            const supabase = createClient();
            // Small delay: the rename runs in the server's after() hook, which
            // fires post-response — give it a moment to land before refetching.
            await new Promise(r => setTimeout(r, 2500));
            const { data } = await supabase.from('projects').select('name').eq('id', resolvedProjectId).single();
            if (data?.name && project && data.name !== project.name) {
              setProject({ ...project, name: data.name });
            }
          } catch { /* best-effort — worst case the name just stays as-is */ }
        })();
      }

      // Honest DB warning — connector exists but the server couldn't use it.
      if (supabaseStatus === 'error' && !opts?.silent) {
        setTimeout(() => {
          addMessage({
            id: uid(), role: 'assistant',
            content: t('supabaseUnreachableMsg'),
            timestamp: Date.now(), status: 'done',
          });
        }, 300);
      }

      // GPT-tier turn hit its tool-call iteration cap mid-build — some files
      // may already be in, but the turn may be incomplete. Charge already
      // stands (see server); this just tells the user so they can ask for a
      // follow-up rather than assume the build finished clean.
      if (generationTruncated && !opts?.silent) {
        setTimeout(() => {
          addMessage({
            id: uid(), role: 'assistant',
            content: t('gptTruncatedMsg'),
            timestamp: Date.now(), status: 'done',
          });
        }, 300);
      }

      succeeded = true;
    } catch (err: unknown) {
      // Gated on ownsBubble, not isVisible: an internal chain pass (fill/wire)
      // that errors is about to be retried by the caller (runAgenticBuild) —
      // writing a raw error into the shared bubble here would flash a
      // confusing "error" onto a build that's still in flight and about to
      // recover on retry. The caller writes the shared bubble's error state
      // itself, only once retries are truly exhausted.
      if (ownsBubble) {
        const isAbort = err instanceof Error && err.name === 'AbortError';
        // A session that expires mid-use (long-lived tab, token revoked) used
        // to hit the generic fallback below and show a raw '{"error":
        // "Unauthorized"}' string with no indication of what to actually do —
        // the user had no way to tell "your login expired" apart from "the
        // server broke". Give it a specific, actionable message instead.
        const isSessionExpired = err instanceof Error && err.message === 'SESSION_EXPIRED';
        // fetch() surfaces a dropped connection (sleep/suspend, wifi drop, VPN
        // blip) as a bare TypeError — but that's ALSO exactly what a
        // server-side stream kill looks like (platform maxDuration timeout,
        // a reverse proxy idle-killing a connection while we sit blocked on
        // a slow LLM call, a crashed request). A bare TypeError alone isn't
        // evidence of which one happened — only corroborate "your device"
        // when there's real signal for it (offline, or backgrounded at some
        // point this generation); otherwise say so honestly instead of
        // blaming wifi/sleep on a desk-bound, foregrounded, online session.
        const isStreamTypeError = !isAbort && err instanceof TypeError;
        const isActualNetworkDrop = isStreamTypeError && (!navigator.onLine || wasHiddenDuringGenRef.current);
        const isServerStreamLoss = isStreamTypeError && !isActualNetworkDrop;
        const isNetworkDrop = isActualNetworkDrop || isServerStreamLoss;
        // First timeout: silently remove the error bubble and retry once so
        // the user doesn't have to retype. If the retry also times out,
        // fall through to the visible error + manual Retry button.
        if (isAbort && !userStoppedRef.current && buildAutoRetryCountRef.current < 1) {
          buildAutoRetryCountRef.current += 1;
          setMessages(prev => prev.filter(m => m.id !== assistantId));
          setTimeout(() => executeGenerationRef.current?.(userMsg, img, { echoedUser: true, autoRetry: true }), 800);
        } else if (isNetworkDrop && !isSessionExpired) {
          // The server keeps going and saves the result itself — quietly wait
          // for it instead of telling the user their wifi broke and forcing a
          // page reload (live: ~1 in 6 customer builds hit a dropped stream).
          await failBuildAfterDrop(assistantId, userMsg);
        } else {
          const errMsg = isSessionExpired
            ? t('sessionExpiredBuildMsg')
            : isAbort
            ? (userStoppedRef.current
                ? t('stoppedByUserMsg')
                : t('buildTimedOutMsg'))
            : `${t('errorPrefix')} ${err instanceof Error ? err.message : t('unknownErrorLabel')}`;
          updateMessage(assistantId, { content: errMsg, status:'error', retryPrompt: userMsg, retryLane: 'build' });
          persistMessage('assistant', errMsg);
        }
      }
    } finally {
      inflightGenRef.current = Math.max(0, inflightGenRef.current - 1);
      lastActivityRef.current = Date.now();
      clearTimeout(genTimeout);
      wakeLock?.release().catch(() => {});
      if (abortControllerRef.current === genController) abortControllerRef.current = null;
      // Only the run that set isGenerating clears it — an invisible self-heal
      // (or a sharedBubbleId chain pass, which never set it in the first
      // place) finishing in the background must not flip a visible build's
      // state off early.
      if (ownsBubble) setIsGenerating(false);
      clearStreamingContent();
      setProgressSteps([]);
      // The staged build charges after the response headers arrive, so the balance
      // fetched at stream start can be stale. Re-read it once the run is over.
      fetch('/api/credits/deduct', { method: 'GET' })
        .then(r => r.json())
        .then(data => { if (typeof data?.credits === 'number') useEditorStore.getState().setCredits(data.credits); })
        .catch(() => {});
    }
    return succeeded;
  }, [credits, files, messages, framework, resolvedProjectId, resolvedUserId, knowledge, addMessage, updateMessage, setMessages, setIsGenerating, bumpGenerationTurn, setStreamingContent, clearStreamingContent, consumeCredit, setFiles, hasGeneratedFiles, setHasGeneratedFiles, saveProject, persistMessage, pushCheckpoint, project, setProject, pushAgentEvents, failBuildAfterDrop]);

  // Assign on every render so the autofix event handler always has the latest closure
  executeGenerationRef.current = executeGeneration;

  // ── Agentic staged build: Atlas plans → Forge scaffolds (the one charged
  // pass) → Forge fills in free internal batches, Sentinel reviewing every
  // pass server-side. Falls back to the classic one-shot build whenever the
  // plan is missing or small — the fallback still shows the team feed via the
  // server's coder/security events. Flag-gated by NEXT_PUBLIC_AGENT_TEAM.
  // opts.maxFiles: the user picked "build a simple version" at the credit wall —
  // the plan is scoped (server prompt) and capped (below) to that many files,
  // so it lands in a tier their balance covers, at that tier's normal price.
  const runAgenticBuild = useCallback(async (userMsg: string, img: AttachedImage | null, paletteId?: string | null, opts?: { maxFiles?: number; echoedUser?: boolean }) => {
    turnAgentEventsRef.current = [];
    agentPassCountRef.current = 0;
    turnCreditsRef.current = 0;
    useAgentTurnStore.getState().resetTurn();
    pushAgentEvents({ agent: 'planner', status: 'start', detail: t('mappingBuildMsg') });
    // Echo the user message immediately so the chat isn't blank during the plan pass.
    if (!opts?.echoedUser) {
      const userMsgId = uid();
      addMessage({ id: userMsgId, role: 'user', content: userMsg, timestamp: Date.now(), status: 'done' });
      persistMessage('user', userMsg, undefined, userMsgId);
    }
    // Show a "Planning..." bubble immediately — replaced by the credit estimate
    // once the plan pass returns, or updated to the chain bubble for the full build.
    const chainId = uid();
    addMessage({ id: chainId, role: 'assistant', content: '✦ Planning your build...', timestamp: Date.now(), status: 'streaming' });
    useEditorStore.setState({ answeringOnly: false });
    setIsGenerating(true);
    lastActivityRef.current = Date.now();
    // One id for every request in this build's chain (scaffold + its fill
    // batches, or the one-shot fallback) — lets the server sum real usage
    // across the WHOLE build for the overage safety valve instead of just
    // whichever single request happens to carry finalPass. See
    // computeOverageCharge in credits.ts.
    const buildId = uid();
    // Cross-stage wall-clock timing — each stage is a separate POST (see
    // route.ts's per-request [generate cache] elapsed_ms, now tagged with this
    // same buildId), so this is the only place that can stitch plan/scaffold/
    // fill/wire into one "time to done" number. Purely additive console
    // telemetry — never read by build logic. See [build timing] below.
    const buildStartTime = Date.now();
    let planDoneTime = 0, scaffoldDoneTime = 0, fillDoneTime = 0;

    try {

    // Atlas: the plan pass — a JSON file manifest, free (stage:'plan' skips
    // billing server-side). One retry on failure/empty manifest before
    // dropping to one-shot — same idiom as the fill-batch retry below
    // (transient API errors and network blips are common enough on a single
    // shot that giving up on staging entirely after one miss was needlessly
    // losing the reliable path for builds that would have staged fine on a
    // second try). Retrying costs only latency, never credits.
    // Set by fetchPlanManifest from the plan pass's own X-Build-Complexity
    // response header — echoed back on every later staged request below so
    // scaffold/fill/wire reuse this one classification instead of each
    // paying for a fresh Haiku call against the identical prompt.
    let buildComplexity: 'HIGH' | 'LOW' | undefined;
    let planLimitHit = false;
    const fetchPlanManifest = async (): Promise<PlannedFile[]> => {
      try {
        const res = await fetch('/api/generate', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            prompt: userMsg, stage: 'plan', projectType,
            userId: resolvedUserId, projectId: resolvedProjectId,
            isFirstBuild: true,
            maxPlannedFiles: opts?.maxFiles,
          }),
          signal: AbortSignal.timeout(90_000),
        });
        if (!res.ok) {
          // The free plan's daily plan previews are used up. Said once in the chat below, instead of a silent fallback.
          if (isPlanLimitResponse(res.status, await res.clone().json().catch(() => null))) planLimitHit = true;
          return [];
        }
        const header = res.headers.get('X-Build-Complexity');
        if (header === 'HIGH' || header === 'LOW') buildComplexity = header;
        return parsePlanManifest(await res.text());
      } catch { return [] }
    };

    // Template seed fetch runs in parallel with the plan so it adds zero wait time.
    // When a matching template is found the server injects its files as "current files"
    // for the plan stage → the plan returns only files to MODIFY (edit-completeness
    // mode) → fewer staged passes → ~50% faster build. The client pre-loads the seed
    // files here so subsequent scaffold/fill/wire calls see a non-empty fileContext
    // and generate <edit> blocks (small diff output) rather than full files.
    // One narrow thing is built in one go: planning it into screens, or seeding a template, is how it grew into a website.
    const exactBuild = !hasGeneratedFiles && projectType !== 'mobile' && !opts?.maxFiles && isExactRequest(userMsg);
    const [firstManifest, seedData] = await Promise.all([
      exactBuild ? Promise.resolve([] as PlannedFile[]) : fetchPlanManifest(),
      (projectType !== 'mobile' && !exactBuild
        ? fetch('/api/template-seed', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ prompt: userMsg, projectType }),
          }).then(r => r.ok ? r.json() : null).catch(() => null)
        : Promise.resolve(null)) as Promise<{ files: Record<string, string>; name: string } | null>,
    ]);

    // DB template seed — only load into the store when it's a domain-specific match
    // (score ≥ 8). These templates are real, complete app files that the AI can
    // meaningfully diff against (hasExisting=true → edit mode → faster).
    // Hardcoded skeletons are NOT loaded here: they are generic placeholders whose
    // content never matches what the AI would actually write, so SEARCH blocks built
    // against them fail → autofix loop → slower, not faster. Skeletons are used only
    // as a plan-stage file-structure hint (injected into the plan prompt in route.ts).
    // Computed here (parallel with the plan fetch) but not written into the
    // store yet — the build can still be aborted below for insufficient
    // credits, and writing it now would leave a rejected build's project
    // showing someone else's template instead of the user's own (empty) state.
    const langMap: Record<string, string> = { ts:'typescript', tsx:'typescript', js:'javascript', jsx:'javascript', css:'css', html:'html', json:'json', vue:'vue' };
    const rawSeedFiles: Record<string, string> = (seedData?.files && Object.keys(seedData.files).length > 0)
      ? seedData.files
      : {};
    const seedFileMap: Record<string, { path: string; content: string; language: string }> = {};
    for (const [path, rawVal] of Object.entries(rawSeedFiles)) {
      const ext = path.split('.').pop() ?? '';
      const content = typeof rawVal === 'string' ? rawVal : ((rawVal as any)?.content ?? '');
      seedFileMap[path] = { path, content, language: langMap[ext] ?? 'plaintext' };
    }

    let manifest = firstManifest;
    if (!manifest.length && !exactBuild) {
      await new Promise(r => setTimeout(r, 800));
      manifest = await fetchPlanManifest();
    }
    if (planLimitHit && !manifest.length) {
      useEditorStore.getState().addMessage({ id: uid(), role: 'assistant', content: PLAN_LIMIT_NOTE, timestamp: Date.now(), status: 'done' });
    }
    // Simple-version backstop: the server already asked the planner for at
    // most maxFiles; if it overshoots, cap it (entry files always kept).
    if (opts?.maxFiles) manifest = capPlannedFiles(manifest, opts.maxFiles);
    // Without a plan, the fallback below would one-shot the FULL request —
    // the opposite of what the user just chose. Stop instead; nothing charged.
    if (opts?.maxFiles && !manifest.length) {
      updateMessage(chainId, { content: "I couldn't plan the simpler version just now. Nothing was charged — please try again in a moment.", status: 'error' });
      setIsGenerating(false);
      return;
    }
    const staged: ReturnType<typeof buildStagedPlan> | null = manifest.length ? buildStagedPlan(manifest) : null;
    planDoneTime = Date.now();

    // Show the real credit cost BEFORE spending anything — the plan pass is
    // free and already knows the real file count, so the tiered price (see
    // BUILD_TIER_COSTS in credits.ts) is fully knowable right here, not just
    // discoverable after a 402 from the server mid-build. Reuses creditCost/
    // resolveBuildTier — the exact same functions the server charges from —
    // so this is never just an estimate that can drift from the real price.
    // Always Haiku (fast tier)
    const effectiveModelTier: ModelTier = 'fast';
    const plannedFileCount = staged?.files.length ?? manifest.length;
    // Must match what the server will actually charge (generate/route.ts
    // buildTier): a staged build is priced by its planned file count, but the
    // one-shot path (every build while STAGE_THRESHOLD is 999) is priced by
    // the server's complexity call only — LOW = small, HIGH = large. This
    // used to price every build by file count, so a 26-file complex plan was
    // quoted 120 credits (server charges 80) and a simple 6-10 file plan was
    // quoted 50 (server charges 30), walling users who could afford it.
    const isOneShotBuild = !staged || !staged.shouldStage;
    const launchReadyApp = isLaunchReadyApp(projectType);
    const baseEstimateTier = plannedFileCount > 0
      ? (isOneShotBuild ? resolveBuildTier({ isComplex: buildComplexity === 'HIGH' }) : resolveBuildTier({ totalPlannedFiles: plannedFileCount }))
      : undefined;
    // Launch-ready web apps are priced as at least a large build; the server applies the same floor (generate/route.ts).
    const launchReadySite = isLaunchReadyWebsite(projectType);
    // Launch-ready builds: the server charges a build the planner calls complex at the 'default' price column, so the estimate must too.
    const complexBuild = buildComplexity === 'HIGH';
    const estimateBuildTier = baseEstimateTier && launchReadyApp ? floorBuildTier(baseEstimateTier)
      : baseEstimateTier && launchReadySite ? floorWebsiteTier(baseEstimateTier)
      : baseEstimateTier && isLaunchReadySaas(projectType) ? floorSaasTier(baseEstimateTier)
      : baseEstimateTier && isLaunchReadyMobile(projectType) ? floorMobileTier(baseEstimateTier)
      : baseEstimateTier;
    const anyLaunchReady = launchReadyApp || launchReadySite || isLaunchReadySaas(projectType) || isLaunchReadyMobile(projectType);
    const estimateTierName: ModelTier = anyLaunchReady && complexBuild ? 'default' : effectiveModelTier;
    if (estimateBuildTier) {
      const buildActionType: ActionType = projectType === 'mobile' ? 'mobile-build'
        : projectType === 'website' ? 'website-build'
        : projectType === 'saas' ? 'saas-build'
        : 'web-build';
      const estimatedCost = creditCost(buildActionType, estimateTierName, estimateBuildTier);
      // Read credits fresh from the store — the closure value can be stale if
      // a real-time subscription updated the balance after the last render.
      const freshCredits = useEditorStore.getState().credits ?? 0;
      if (freshCredits < estimatedCost && !(!useEditorStore.getState().hasGeneratedFiles && await fetchFreeFirstProject(resolvedProjectId))) {
        // "Not enough credits" (verbatim) is what the message-renderer below
        // matches on to show the Upgrade button — same reusable upsell moment
        // a post-hoc 402 already triggers, just surfaced before any credits
        // are spent instead of after a failed build.
        // Instead of a dead end, offer a simpler app the balance already
        // covers, at the normal price for that size (pricing unchanged). On
        // the one-shot path that is the standard simple build (LOW = small
        // tier, a 6-10 file plan); on a staged build, the biggest smaller
        // file-count tier. Not offered again on a run that is already simple.
        const smallCost = creditCost(buildActionType, effectiveModelTier, 'small');
        const simple = opts?.maxFiles ? null
          : isOneShotBuild
          ? (estimateBuildTier !== 'small' && smallCost <= freshCredits ? { maxFiles: 10, cost: smallCost } : null)
          : largestAffordableSmallerBuild(buildActionType, estimateBuildTier, freshCredits);
        const shortMsg = simple
          ? `This is a complex app (${plannedFileCount} files planned), so the full version costs ${estimatedCost} credits. You have ${freshCredits}. Not enough credits for the full version.

I can build a **simpler version** instead: just the core screens (up to ${simple.maxFiles} files) for ${simple.cost} credits. Or add credits to build everything you asked for.`
          : `This build needs ~${estimatedCost} credits (${estimateBuildTier} tier, ${plannedFileCount} files planned) — you have ${freshCredits}. Not enough credits for this action. Add credits, upgrade, or describe something smaller and I'll check again.`;
        const msgId = uid();
        track('editor_credit_wall_shown', { planned_files: plannedFileCount, cost: estimatedCost, credits: freshCredits, tier: estimateBuildTier });
        if (simple) track('editor_simple_build_offered', { cost: simple.cost, max_files: simple.maxFiles });
        addMessage({ id: msgId, role: 'assistant', content: shortMsg, timestamp: Date.now(), status: 'error',
          ...(simple ? { simpleBuildOffer: { prompt: userMsg, maxFiles: simple.maxFiles, cost: simple.cost, paletteId } } : {}) });
        persistMessage('assistant', shortMsg);
        pushAgentEvents({ agent: 'planner', status: 'done', detail: t('filesPlannedMsg').replace('{count}', String(plannedFileCount)) });
        setIsGenerating(false);
        return;
      }
    }
    // Credit check passed (or didn't apply) — safe to seed the template now.
    if (Object.keys(seedFileMap).length > 0) {
      setFiles(seedFileMap);
    }
    // Folded into the SAME persistent 'done' event below (not a standalone
    // 'progress' push) — the agent feed only ever shows the latest event per
    // agent, so a separate push here would flash for a moment and then get
    // silently overwritten by the "X files planned" done event a few lines
    // down, before the user ever really saw it.
    const costSuffix = estimateBuildTier ? ` — ~${creditCost(
      projectType === 'mobile' ? 'mobile-build' : projectType === 'website' ? 'website-build' : projectType === 'saas' ? 'saas-build' : 'web-build',
      estimateTierName, estimateBuildTier,
    )}cr` : '';

    // Update the "Planning..." bubble with the real credit estimate now that
    // we know the file count. Tight ±12% range — same functions the server charges from.
    if (estimateBuildTier && plannedFileCount > 0) {
      const buildActionForCost: ActionType = projectType === 'mobile' ? 'mobile-build'
        : projectType === 'website' ? 'website-build'
        : projectType === 'saas' ? 'saas-build'
        : 'web-build';
      const exactCost = creditCost(buildActionForCost, estimateTierName, estimateBuildTier);
      const hi = Math.ceil(exactCost * 1.12);
      const appLabel = projectType === 'mobile' ? 'mobile app'
        : projectType === 'website' ? 'website'
        : projectType === 'saas' ? 'SaaS'
        : 'app';
      const preMsg = launchReadyApp
        ? `Building your launch-ready ${appLabel} — ${plannedFileCount} files planned. Cost: ${launchReadyCostText(complexBuild)}. Starting now.`
        : launchReadySite
        ? `Building your launch-ready ${appLabel} — ${plannedFileCount} files planned. Cost: ${websiteLaunchReadyCostText(complexBuild)}. Starting now.`
        : isLaunchReadySaas(projectType)
        ? `Building your launch-ready ${appLabel} — ${plannedFileCount} files planned. Cost: ${saasLaunchReadyCostText(complexBuild)}. Starting now.`
        : isLaunchReadyMobile(projectType)
        ? `Building your launch-ready ${appLabel} — ${plannedFileCount} files planned. Cost: ${mobileLaunchReadyCostText(complexBuild)}. Starting now.`
        : `Building your ${appLabel} — ${plannedFileCount} files planned, ~${exactCost}–${hi} credits. Starting now.`;
      updateMessage(chainId, { content: preMsg, status: 'done' });
      // Do NOT persist the intermediate progress message — finishChain persists
      // the final summary. Persisting here creates a duplicate DB row that comes
      // back as a separate bubble on every page reload.
    }

    if (!staged || !staged.shouldStage) {
      pushAgentEvents({ agent: 'planner', status: 'done', detail: (staged ? t('compactBuildMsg') : t('buildingOnePassMsg')) + costSuffix });
      // Forward the manifest already fetched above (if the plan pass
      // succeeded but came back under STAGE_THRESHOLD) so the one-shot
      // completeness check doesn't pay for a second plan call — see
      // isNewBuildCompletenessEligible in executeGeneration.
      // echoedUser: user message already added at the top of runAgenticBuild.
      // sharedBubbleId: reuse the planning/credit bubble created above.
      // Simpler version: the one-shot build reads the prompt, not the plan, so
      // spell out the capped plan or it would build the whole complex app.
      const genPrompt = opts?.maxFiles && staged?.files.length
        ? `${userMsg}

SIMPLER VERSION — the user chose a simple build that fits their credits. Build ONLY these files: ${staged.files.map(f => `${f.path} (${f.purpose})`).join('; ')}. Leave every other feature out entirely; do not add placeholder screens or nav links for them.`
        : userMsg;
      const filesBeforeOneShot = { ...(useEditorStore.getState().files ?? {}) } as Record<string, unknown>;
      const oneShotOk = await executeGenerationRef.current?.(genPrompt, img, { paletteId, preserveAgentTurn: true, knownPlan: staged?.files, finalPass: true, buildId, buildComplexity, echoedUser: true, sharedBubbleId: chainId });
      // The one-shot path uses sharedBubbleId, so ownsBubble=false inside executeGeneration
      // and its finally block never calls setIsGenerating(false) or clears progress. Do it here.
      setIsGenerating(false);
      setProgressSteps([]);
      clearStreamingContent();
      console.log(`[build timing] buildId=${buildId} projectType=${projectType} path=one-shot plan_ms=${planDoneTime - buildStartTime} total_ms=${Date.now() - buildStartTime}`);
      // executeGeneration never touches this bubble when ownsBubble=false (see
      // the sharedBubbleId comment right above it) — every write to `chainId`
      // above (both here and in executeGeneration) is gated on ownsBubble,
      // which is false for the whole one-shot path. Left as-is, the chain
      // bubble was created 'streaming' ("Planning your build...") and NEVER
      // moved to 'done' or 'error' once the actual generation finished — the
      // build fully succeeds server-side (files written, project saved) while
      // the chat bubble sits stuck forever. The staged path avoids this via
      // finishChain(); this is the one-shot path's equivalent finalization.
      const plannedPaths = (staged?.files ?? manifest).map(f => f.path);
      const filesAtCloseOneShot = (useEditorStore.getState().files ?? {}) as Record<string, unknown>;
      // No plan (the plan pass failed or hit its daily cap) → name what this
      // build actually changed; an empty list made the receipt a bare "Done."
      // with no file chips (live, Oct 28).
      const contentOfOneShot = (v: unknown) => (typeof v === 'string' ? v : (v as { content?: string } | undefined)?.content ?? '');
      const liveFilesOneShot = plannedPaths.length > 0
        ? plannedPaths.filter(p => filesAtCloseOneShot[p] !== undefined)
        : Object.keys(filesAtCloseOneShot).filter(p => /\.(tsx?|jsx?)$/.test(p) && contentOfOneShot(filesAtCloseOneShot[p]) !== contentOfOneShot(filesBeforeOneShot[p]));
      if (oneShotOk && (completenessRetryFiredRef.current || streamCutRef.current)) {
        // executeGeneration just dispatched its own follow-up pass — either
        // its completeness check (4c) found real planned files this pass
        // never wrote, OR the stream itself got cut off mid-<file>/mid-<edit>
        // (streamCutRef; see its declaration). Both are the same signal the
        // ownsBubble branch inside executeGeneration already respects (see
        // the comment there). "Built it — check the preview" here would be
        // exactly the false-ready message that check exists to prevent —
        // files are still actively being generated.
        //
        // An earlier version of this fix left the bubble at status:'streaming'
        // and stopped, trusting the repair pass's own bubble to be the one
        // that resolves. Live-reproduced the result: since nothing ever comes
        // back to THIS bubble (ownsBubble is false for the whole one-shot
        // path, same reason it needed this finalization block in the first
        // place), it spins forever — an orphaned "Working on your changes..."
        // that never closes, sitting next to the repair pass's own messages
        // that finalize normally. Traded a false "done" for a stuck spinner,
        // which isn't a fix. Finalize it now instead, honestly: say what
        // landed in THIS pass and that the rest is still coming, rather than
        // claiming the build (or even this bubble) is finished.
        const screenNamesSoFar = liveFilesOneShot.map(p => p.split('/').pop()?.replace(/\.(tsx?|jsx?)$/, '') ?? p);
        const partialMsg = screenNamesSoFar.length > 0
          ? 'Finishing the rest.'
          : 'Finishing the rest.';
        updateMessage(chainId, { content: partialMsg, status: 'done', filesChanged: liveFilesOneShot });
        persistMessage('assistant', partialMsg, liveFilesOneShot);
      } else if (oneShotOk) {
        const screenNamesOneShot = liveFilesOneShot.map(p => p.split('/').pop()?.replace(/\.(tsx?|jsx?)$/, '') ?? p);
        const screenListOneShot = screenNamesOneShot.length <= 1
          ? screenNamesOneShot[0]
          : `${screenNamesOneShot.slice(0, -1).join(', ')} and ${screenNamesOneShot[screenNamesOneShot.length - 1]}`;
        const oneShotSummary = screenNamesOneShot.length > 0
          ? ('Built it. Open the preview and tell me what to change next.' + (notBuiltSentence((useEditorStore.getState().files ?? {}) as Record<string, unknown>) ? ' ' + notBuiltSentence((useEditorStore.getState().files ?? {}) as Record<string, unknown>) : ''))
          : t('doneCheckPreviewMsg');
        updateMessage(chainId, { content: oneShotSummary, status: 'done', filesChanged: liveFilesOneShot });
        persistMessage('assistant', oneShotSummary, liveFilesOneShot);
      } else if (answeredBubbleRef.current !== chainId) {
        await failBuildAfterDrop(chainId, userMsg);
      }
      return;
    }
    pushAgentEvents({ agent: 'planner', status: 'done', detail: t('filesPlannedMsg').replace('{count}', String(staged.files.length)) + costSuffix });

    // chainId + setIsGenerating already set at the top of runAgenticBuild.
    // finishChain writes the final summary and clears the loading state.
    const finishChain = (content: string, filesChanged: string[]) => {
      updateMessage(chainId, { content, status: 'done', filesChanged });
      persistMessage('assistant', content, filesChanged);
      setIsGenerating(false);
    };

    // Forge: scaffold — the single charged pass; shell/theme/nav so the
    // preview renders a skeleton right away.
    const hasFills = staged.fillBatches.length > 0;
    // Show actual planned total (scaffold + fills), not the ceiling MAX_INTERNAL_PASSES,
    // so the progress counter reads "2 of 4" not "2 of 8" for a 4-pass plan.
    const totalPassesPlanned = staged.fillBatches.length + 1;
    agentPassCountRef.current += 1;
    useAgentTurnStore.getState().setPasses(agentPassCountRef.current, totalPassesPlanned);
    const scaffoldPurposes = staged.scaffoldPaths.map(p => staged.files.find(f => f.path === p)?.purpose ?? '');
    const runScaffold = () => executeGenerationRef.current?.(userMsg, img, {
      paletteId, stage: 'scaffold', stageFiles: staged.scaffoldPaths, stagePurposes: scaffoldPurposes, finalPass: !hasFills,
      totalPlannedFiles: staged.files.length, buildId, buildComplexity, sharedBubbleId: chainId,
      echoedUser: true,
    });
    let scaffoldOk = await runScaffold();
    // Retry once on transient failure before surfacing an error — same pattern as fill batches.
    if (!scaffoldOk) {
      await new Promise(r => setTimeout(r, 1200));
      scaffoldOk = await runScaffold();
    }
    if (!scaffoldOk) {
      // Usually a dropped connection while the server kept building — load the
      // server-saved result if it lands, else a clean error with Retry.
      await failBuildAfterDrop(chainId, userMsg);
      console.log(`[build timing] buildId=${buildId} projectType=${projectType} path=error failedAt=scaffold plan_ms=${planDoneTime - buildStartTime} total_ms=${Date.now() - buildStartTime}`);
      setIsGenerating(false);
      return;
    }
    scaffoldDoneTime = Date.now();

    // The scaffold pass is explicitly told (see api/generate/route.ts's
    // SCAFFOLD PASS prompt) to render a "Coming up next..." placeholder for
    // every screen not built yet, and fill passes are explicitly forbidden
    // from touching App.tsx/scaffold files — so unless something goes back
    // afterward, those placeholders ship forever even once the real screens
    // exist as complete, working files. willWire gates the final wiring pass
    // added below; when it's going to run, the last fill batch should NOT
    // claim finalPass (that pass, not the last fill batch, is the true end
    // of the chain — completeness QA and the overage safety valve key off it).
    const routerPath = pickRouterFile(staged.scaffoldPaths);
    const willWire = !!routerPath;

    // Dispatched concurrently rather than one-at-a-time — verified safe in a
    // dedicated experiment (scripts/_verify-concurrent-fill-sonnet.mjs): 35/35
    // clean concurrent Sonnet calls, ~6x wall-clock win over sequential, zero
    // empty batches. Each batch still gets its own retry-once-on-stream-
    // failure and its own targeted per-file completeness retry below; a batch
    // that never lands its files doesn't block or cancel any other batch —
    // they were never depending on each other's output at dispatch time, so
    // there's nothing sequential ordering was protecting once budget for all
    // of them is confirmed upfront.
    const affordable = Math.max(0, MAX_INTERNAL_PASSES - agentPassCountRef.current);
    const batchesToRun = staged.fillBatches.slice(0, affordable);
    if (staged.fillBatches.length > affordable) {
      pushAgentEvents({ agent: 'orchestrator', status: 'stuck', detail: t('passBudgetReachedMsg') });
    }

    const runFillBatch = async (batch: PlannedFile[], i: number): Promise<PlannedFile[]> => {
      // Small stagger — not required for correctness (verified clean even at
      // near-simultaneous dispatch) but keeps progress events landing in a
      // readable order instead of all at once.
      await new Promise(r => setTimeout(r, i * 150));
      agentPassCountRef.current += 1;
      useAgentTurnStore.getState().setPasses(agentPassCountRef.current, totalPassesPlanned);
      pushAgentEvents({ agent: 'coder', status: 'progress', detail: forgeLine(batch, 'fill'), pass: agentPassCountRef.current });
      const batchPaths = batch.map(f => f.path);
      const batchPurposes = batch.map(f => f.purpose);
      const isLastBatch = i === batchesToRun.length - 1;
      const dispatch = () => executeGenerationRef.current?.(userMsg, null, {
        silent: true, continuation: true, sharedBubbleId: chainId,
        stage: 'fill', stageFiles: batchPaths, stagePurposes: batchPurposes, internalPass: true,
        finalPass: !willWire && isLastBatch, buildId, buildComplexity,
      });
      let batchOk = await dispatch();
      // Retry once on failure — transient API errors, network blips, and
      // rare empty model responses succeed on a second attempt. Silently
      // retry before giving up so a single bad request doesn't leave the
      // app with missing screens.
      if (batchOk === false) {
        await new Promise(r => setTimeout(r, 1200));
        batchOk = await dispatch();
      }
      if (batchOk === false) return batch;
      // Batch call reported success — but "no stream error" isn't the same as
      // "wrote every file it was asked for." Verify against the actual
      // project files before accepting it.
      const filesNow = () => (useEditorStore.getState().files ?? {}) as Record<string, unknown>;
      return batchPaths.filter(p => filesNow()[p] === undefined).map(p => batch.find(f => f.path === p)!);
    };

    if (batchesToRun.length > 0) {
      const results = await Promise.all(batchesToRun.map((batch, i) => runFillBatch(batch, i)));
      let stillNeedsWork = results.flat();
      // One more silent, consolidated attempt at everything still missing
      // across every batch — the build should recover on its own, not hand
      // the user a "type X to finish" chore. Budget-gated so a pathological
      // plan can't spiral; a typical build uses ~4-5 of the 8-pass budget,
      // leaving room for this sweep.
      if (stillNeedsWork.length > 0 && agentPassCountRef.current < MAX_INTERNAL_PASSES) {
        agentPassCountRef.current += 1;
        useAgentTurnStore.getState().setPasses(agentPassCountRef.current, totalPassesPlanned);
        await new Promise(r => setTimeout(r, 300));
        await executeGenerationRef.current?.(userMsg, null, {
          silent: true, continuation: true, sharedBubbleId: chainId,
          stage: 'fill', stageFiles: stillNeedsWork.map(f => f.path), stagePurposes: stillNeedsWork.map(f => f.purpose),
          internalPass: true, finalPass: !willWire, buildId, buildComplexity,
        });
        const filesNow = () => (useEditorStore.getState().files ?? {}) as Record<string, unknown>;
        stillNeedsWork = stillNeedsWork.filter(f => filesNow()[f.path] === undefined);
      }
      // Whatever is still missing after that doesn't block the close-out
      // below — the final summary only ever lists screens that actually
      // landed, so it never claims something that isn't there.
    }
    fillDoneTime = Date.now();
    // Wire the real screens into the app shell.
    // Step 1: Try deterministic wire (fast, text-based swap of placeholder names).
    // Step 2: Verify it worked — only claim success if the screens are actually wired.
    if (routerPath) {
      const filesNow = (useEditorStore.getState().files ?? {}) as Record<string, unknown>;
      const builtScreens = staged.files.filter(f =>
        !staged.scaffoldPaths.includes(f.path) && filesNow[f.path] !== undefined
      );
      if (builtScreens.length > 0) {
        const routerFile = ((useEditorStore.getState().files ?? {}) as Record<string, { content?: string }>)[routerPath];
        const routerBefore = routerFile?.content;
        if (routerBefore) {
          const screenNames = builtScreens.map(f => ({
            path: f.path,
            name: f.path.split('/').pop()?.replace(/\.(tsx?|jsx?)$/, '') ?? f.path,
          }));
          const wireResult = deterministicWire(routerBefore, screenNames);

          // Always write the result, even if incomplete — it's better than nothing.
          if (wireResult.swappedCount > 0) {
            useEditorStore.getState().setFile(routerPath, wireResult.routerContent);
          }

          // Verify: does the router ACTUALLY reference all the built screens?
          const routerAfter = wireResult.swappedCount > 0 ? wireResult.routerContent : routerBefore;
          const verification = wireLooksApplied(routerBefore, routerAfter, staged.files.filter(f => !staged.scaffoldPaths.includes(f.path)));

          if (verification.applied) {
            pushAgentEvents({
              agent: 'coder',
              status: 'progress',
              detail: `Wired ${screenNames.length} screens into the router`,
            });
          } else {
            // Log diagnostics for debugging
            console.log('[wire-pass] Diagnostics:', {
              swappedCount: wireResult.swappedCount,
              screenCount: screenNames.length,
              missingScreens: verification.missing,
              routerPath,
              hasPlaceholders: routerBefore?.includes('Placeholder'),
            });
            pushAgentEvents({
              agent: 'coder',
              status: 'progress',
              detail: wireResult.swappedCount === 0
                ? `Built ${screenNames.length} screens, but router has no placeholders to swap`
                : `Built ${screenNames.length} screens, but wiring incomplete — missing: ${verification.missing.map((m: string) => m.split('/').pop()?.replace(/\.(tsx?|jsx?)$/, '')).join(', ')}`,
            });
          }
        }
      }
    }

    const filesAtClose = (useEditorStore.getState().files ?? {}) as Record<string, unknown>;
    const liveScreens = staged.files.filter(f => !staged.scaffoldPaths.includes(f.path) && filesAtClose[f.path] !== undefined);
    const screenNames = liveScreens.map(f => f.path.split('/').pop()?.replace(/\.(tsx?|jsx?)$/, '') ?? f.path);
    const screenList = screenNames.length <= 1
      ? screenNames[0]
      : `${screenNames.slice(0, -1).join(', ')} and ${screenNames[screenNames.length - 1]}`;
    const summary = screenNames.length > 0
      ? ('Built it. Open the preview and tell me what to change next.' + (notBuiltSentence((useEditorStore.getState().files ?? {}) as Record<string, unknown>) ? ' ' + notBuiltSentence((useEditorStore.getState().files ?? {}) as Record<string, unknown>) : ''))
      : t('doneCheckPreviewMsg');
    // buildId ties this to the server-side [generate cache] elapsed_ms lines
    // for the same build — cross-reference to split "model latency" from
    // "everything else" (client round-trips, retries, credit checks, wiring).
    console.log(`[build timing] buildId=${buildId} projectType=${projectType} path=staged fileCount=${staged.files.length} fillBatches=${batchesToRun.length} plan_ms=${planDoneTime - buildStartTime} scaffold_ms=${scaffoldDoneTime - planDoneTime} fill_ms=${fillDoneTime - scaffoldDoneTime} wire_ms=${Date.now() - fillDoneTime} total_ms=${Date.now() - buildStartTime}`);
    finishChain(summary, liveScreens.map(f => f.path));
    // First-build verification (flag-gated inside PreviewPanel; a no-op when
    // NEXT_PUBLIC_BUILD_PROBE is off). Fire-and-forget so it can never delay
    // or fail the build itself.
    try { window.dispatchEvent(new CustomEvent('wyber-probe-request', { detail: { projectType } })) } catch { /* advisory */ }

    } catch (e: any) {
      // Any unhandled exception in the build chain (network error, 402 mid-fill,
      // unhandled throw) lands here so isGenerating never gets stuck forever.
      if ((e?.message ?? '').includes('Not enough credits')) {
        const errMsg = `Your build ran out of credits mid-build. Not enough credits for this action. Add credits to try again.`;
        updateMessage(chainId, { content: errMsg, status: 'error', retryPrompt: userMsg, retryLane: 'build' });
        persistMessage('assistant', errMsg);
      } else {
        await failBuildAfterDrop(chainId, userMsg);
      }
      console.log(`[build timing] buildId=${buildId} projectType=${projectType} path=error failedAt=${!planDoneTime ? 'plan' : !scaffoldDoneTime ? 'scaffold' : !fillDoneTime ? 'fill' : 'wire'} plan_ms=${planDoneTime ? planDoneTime - buildStartTime : null} scaffold_ms=${scaffoldDoneTime && planDoneTime ? scaffoldDoneTime - planDoneTime : null} fill_ms=${fillDoneTime && scaffoldDoneTime ? fillDoneTime - scaffoldDoneTime : null} total_ms=${Date.now() - buildStartTime}`);
    } finally {
      // Always clear generating state — the individual happy paths above do this
      // too (finishChain, early credit/scaffold returns) but a thrown exception
      // would skip them without this guard.
      setIsGenerating(false);
      clearStreamingContent();
      setProgressSteps([]);
    }
  }, [projectType, resolvedUserId, resolvedProjectId, pushAgentEvents, addMessage, updateMessage, persistMessage, failBuildAfterDrop, setIsGenerating, clearStreamingContent, t]);

  // The ONE entry point for "start a build/edit now" — the agentic staged
  // path for first builds (flag-gated), the classic single request otherwise.
  // Every lane that kicks off generation (dispatchTurn, the dep-gate's Save
  // keys & build / Build without backend resumes) must go through here, or it
  // silently bypasses the agent team. Screenshot/attachment builds skip
  // staging: the plan pass can't see the image, so its manifest would be a
  // blind guess. Defined ABOVE its callers so their useCallback dep arrays
  // never hit the const's temporal dead zone.
  const startGeneration = useCallback(async (content: string, img: AttachedImage | null, paletteId?: string | null, hasAttachments = false) => {
    // "First build" can NOT be hasGeneratedFiles alone: new projects ship with
    // starter placeholder files, so hydration flips it true before the user's
    // first real build and staging would silently never trigger (found in
    // authed E2E Jul 18). A project is fresh until its entry file stops being
    // the starter placeholder.
    const st = useEditorStore.getState();
    const appFile = (st.files?.['src/App.tsx'] || st.files?.['App.tsx'] || st.files?.['src/App.jsx']) as { content?: string } | undefined;
    const isFirstBuild = !st.hasGeneratedFiles || isPlaceholderApp(appFile?.content);
    // Staged pipeline: plan → scaffold → fill batches → wire.
    // Runs for all first builds without images/attachments.
    // AGENT_TEAM_ENABLED stays false (disables agent-team UI features only).
    if (!img && !hasAttachments && isFirstBuild) {
      await runAgenticBuild(content, img, paletteId);
      return;
    }
    // finalPass + a fresh buildId mark this as a complete, one-request build
    // chain for the overage safety valve (harmless on edits — buildTier is
    // only ever resolved server-side for isNewBuild requests, so the check
    // simply never fires for a plain edit here).
    await executeGeneration(content, img, { ...(paletteId ? { paletteId } : {}), finalPass: true, buildId: uid() });
  }, [executeGeneration, runAgenticBuild]);

  const handleUndo = useCallback(() => {
    if (checkpoints.length === 0) return;
    const last = checkpoints[checkpoints.length - 1];
    restoreCheckpoint(last.id);
    const updated = last.files;
    saveProject(updated as any);
    addMessage({ id: uid(), role:'assistant', content: t('revertedToMsg').replace('{label}', last.label), timestamp:Date.now(), status:'done' });
  }, [checkpoints, restoreCheckpoint, saveProject, addMessage]);

  /**
   * Save one or more inline secrets to the vault, then proceed to generation.
   * Called from the dep-gate UI's "Save & Build" button.
   */
  const saveSecretsAndBuild = useCallback(async () => {
    if (!pendingGenArgs) return;
    setSecretSaving(true);
    try {
      for (const [name, value] of Object.entries(inlineSecrets)) {
        if (!value.trim()) continue;
        await fetch('/api/secrets', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ name, value: value.trim() }),
        });
      }
    } catch { /* non-fatal — proceed anyway */ }
    const { prompt, img } = pendingGenArgs;
    setInlineSecrets({});
    setSecretSaving(false);
    setPendingGenArgs(null);
    await startGeneration(prompt, img);
    // Tell the Connectors panel to refresh only after the triggered build
    // finishes — firing this right after the vault save made the panel show
    // "✓ Connected" while "Applying changes..." was still spinning, which
    // read as a stuck/contradictory state even though both were accurate.
    window.dispatchEvent(new CustomEvent('wyber:secrets-saved'));
  }, [pendingGenArgs, inlineSecrets, startGeneration]);

  /**
   * Conversational lane: questions, confirmations, greetings. Hits /api/assist,
   * which deducts no credits and parses no files. If `forceChat` is false the
   * server may decide the message is actually a build/edit — in that case it
   * returns X-Assist-Intent: action and we route to executeGeneration instead.
   */
  const handleConversational = useCallback(async (userMsg: string, img: AttachedImage | null, forceChat: boolean, opts?: { echoedUser?: boolean }) => {
    const hasFiles = Object.keys(files ?? {}).length > 0;
    // Echo the user's message immediately (always correct to show their own text) —
    // unless the caller already did (a retry re-sending a message already on screen).
    if (!opts?.echoedUser) {
      const userMsgId = uid();
      addMessage({ id: userMsgId, role: 'user', content: userMsg, timestamp: Date.now(), status: 'done' });
      persistMessage('user', userMsg, undefined, userMsgId);
    }

    // The WHOLE project, not a selection. The AI wrote these files — it must
    // never have to ask the user to find or paste one (most users never even
    // open the code view). Generated apps almost always fit a modern context
    // window whole; files are sent full (most relevant first) until the char
    // budget is spent, and anything past it ships as a signature outline so
    // the model still KNOWS the file and its API rather than being blind to it.
    const allPaths = Object.keys(files ?? {});
    const manifest = allPaths.length
      ? `EXISTING FILES:\n${allPaths.map(p => `- ${p}`).join('\n')}`
      : '';
    const CHAT_CORE = ['app.tsx', 'app.vue', 'index.html', 'index.css', 'app.css', 'main.tsx'];
    const chatPromptLower = userMsg.toLowerCase();
    const chatScored = Object.entries(files ?? {})
      .map(([path, f]) => {
        const pathLower = path.toLowerCase();
        let score = CHAT_CORE.some(c => pathLower.endsWith(c)) ? 100 : 0;
        chatPromptLower.split(/\s+/).filter(w => w.length > 3).forEach(w => { if (pathLower.includes(w)) score += 20; });
        return { path, content: ((f as any).content ?? '') as string, score };
      })
      .sort((a, b) => b.score - a.score);
    const CHAT_CONTEXT_BUDGET = 200_000; // chars ≈ 50k tokens — cached after turn 1
    let chatBudgetUsed = 0;
    const chatFullFiles: string[] = [];
    const chatOutlines: string[] = [];
    for (const { path, content } of chatScored) {
      const body = content.length > 12000 ? content.slice(0, 12000) + '\n/* ...truncated... */' : content;
      if (chatBudgetUsed + body.length <= CHAT_CONTEXT_BUDGET) {
        chatFullFiles.push(`<file path="${path}">\n${body}\n</file>`);
        chatBudgetUsed += body.length;
      } else {
        chatOutlines.push(`<outline path="${path}">\n${extractSignatures(content)}\n</outline>`);
      }
    }
    const chatFileContext = manifest
      + (chatFullFiles.length ? '\n\n' + chatFullFiles.join('\n\n') : '')
      + (chatOutlines.length ? '\n\nFILE OUTLINES (content omitted for size — exported signatures only):\n' + chatOutlines.join('\n') : '');
    const history = messages.filter(m => m.status === 'done').slice(-10).map(m => ({ role: m.role, content: m.content }));

    setChatThinking(true);
    try {
      const res = await fetch('/api/assist', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ prompt: userMsg, fileContext: chatFileContext, history, hasFiles, forceChat, projectId: resolvedProjectId }),
      });

      if (!res.ok) {
        if (res.status === 401) throw new Error('SESSION_EXPIRED');
        throw new Error(await res.text());
      }

      // The server reclassified this as a real build/edit → hand to the build
      // lane. Two paths land here: the pre-reply Haiku classification (empty
      // body) and the reply model's own <<BUILD>> handoff, whose body is a
      // restatement of the work (e.g. the full list of issues it proposed) —
      // a far better build prompt than a bare "fix all 6 now".
      if (res.headers.get('X-Assist-Intent') === 'action') {
        setChatThinking(false);
        const handoff = (await res.text()).trim();
        await executeGeneration(handoff || userMsg, img, { echoedUser: true });
        return;
      }

      // Stream the conversational reply into a fresh assistant bubble.
      const assistantId = uid();
      const reader = res.body!.getReader();
      const decoder = new TextDecoder();
      let full = '';
      let created = false;
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        full += decoder.decode(value, { stream: true });
        if (!created && full.trim()) {
          setChatThinking(false);
          addMessage({ id: assistantId, role: 'assistant', content: full, timestamp: Date.now(), status: 'done' });
          created = true;
        } else if (created) {
          updateMessage(assistantId, { content: full });
        }
      }
      // Safety net: if a <<BUILD>> handoff slipped past the server's detection
      // window (marker buried deeper than its scan), never render or persist
      // raw protocol text — keep only the prose before the marker.
      if (created && full.includes('<<BUILD>>')) {
        full = full.slice(0, full.indexOf('<<BUILD>>')).trim()
          || t('buildHandoffFallbackMsg');
        updateMessage(assistantId, { content: full });
      }
      if (!created) {
        // Empty reply — degrade gracefully, still no charge.
        setChatThinking(false);
        addMessage({ id: assistantId, role: 'assistant', content: t('rephraseMsg'), timestamp: Date.now(), status: 'done' });
        full = t('rephraseMsg');
      }
      persistMessage('assistant', full);
    } catch (err) {
      setChatThinking(false);
      const isSessionExpired = err instanceof Error && err.message === 'SESSION_EXPIRED';
      const errMsg = isSessionExpired
        ? t('sessionExpiredChatMsg')
        : `${t('errorPrefix')} ${err instanceof Error ? err.message : t('couldNotReachAssistantLabel')}`;
      addMessage({ id: uid(), role: 'assistant', content: errMsg, timestamp: Date.now(), status: 'error', retryPrompt: userMsg, retryLane: 'chat' });
    } finally {
      setChatThinking(false);
    }
  }, [files, messages, addMessage, updateMessage, persistMessage, executeGeneration]);

  // The intent-routing tail shared by a normal send, a Retry, and edit-and-
  // regenerate: classify (CHAT/AMBIGUOUS → conversational lane, EDIT/BUILD →
  // generation) and dispatch. Pulled out of handleSend so those other entry
  // points don't have to re-run handleSend's input-box-specific gates above
  // this point (plan mode, regulated-domain notice, pre-gen dep gate) — those
  // only make sense for a message freshly typed into the box.
  const dispatchTurn = useCallback(async (content: string, img: AttachedImage | null, hasAttachments = false, paletteId?: string | null) => {
    const isNewBuild = Object.keys(files ?? {}).length === 0;
    // A new project already holds starter files. Until a real app replaces them, the first brief is a build, not a comment.
    const st = useEditorStore.getState();
    const entry = (st.files?.['src/App.tsx'] || st.files?.['App.tsx'] || st.files?.['src/App.jsx']) as { content?: string } | undefined;
    const nothingBuilt = isNewBuild || !st.hasGeneratedFiles || isPlaceholderApp(entry?.content);
    // Ask only goes to the builder, which reads the project's files; the help assistant never sees them.
    // With nothing built there is nothing to read, and it must not start a build either.
    if (askOnlyRef.current) {
      if (nothingBuilt) await handleConversational(content, img, true);
      else await executeGeneration(content, img, {});
      return;
    }
    if (!img && !hasAttachments) {
      const intent = classifyIntent(content, !nothingBuilt);
      if (intent === 'CHAT' || intent === 'AMBIGUOUS') {
        await handleConversational(content, img, intent === 'CHAT');
        return;
      }
    }
    await startGeneration(content, img, paletteId, hasAttachments);
  }, [files, handleConversational, startGeneration, executeGeneration]);

  // Everything that runs once the user has settled on "just build it" —
  // regulated-domain notice, pre-gen dep gate, then the intent router. Pulled
  // out of handleSend so the plan-offer gate's "Just build it" button can run
  // the exact same path without duplicating it a third time (pendingRegulated
  // already duplicates it once, for its own "continue" button).
  const proceedPastPlanOffer = useCallback(async (userMsg: string, img: AttachedImage | null, hasAttachments: boolean, paletteId?: string | null) => {
    // ── Regulated-domain notice (non-blocking) ──────────────────────────
    // Only on new builds; skip if user already acknowledged this prompt.
    const isNewBuild = Object.keys(files ?? {}).length === 0;
    if (isNewBuild && !img) {
      const regulated = detectRegulated(userMsg)
      if (regulated.length > 0) {
        setPendingRegulated({ prompt: userMsg, img, domains: regulated })
        return
      }
    }

    // ── Pre-gen dep gate ────────────────────────────────────────────────
    // Only for new builds (no existing files), and only when there's no
    // image attached (image = screenshot-to-app, never needs a dep gate).
    if (isNewBuild && !img) {
      const deps = detectDeps(userMsg);
      if (deps.hasAnyDep) {
        // Check which keys the user already has stored
        let existingNames: string[] = [];
        try {
          const r = await fetch('/api/secrets');
          if (r.ok) {
            const data = await r.json();
            existingNames = (data.secrets ?? []).map((s: { name: string }) => s.name.toUpperCase());
          }
        } catch { /* can't fetch secrets — show gate anyway */ }

        const missingSupabase = deps.needsSupabase &&
          !existingNames.some(n => n.includes('SUPABASE'))
        const missingStripe = deps.needsStripe &&
          !existingNames.some(n => n.includes('STRIPE'))
        const missingComposio = deps.composioTools.filter(t =>
          !existingNames.some(n => n.toUpperCase().includes(t.toUpperCase()))
        );

        const hasMissing = missingSupabase || missingStripe || missingComposio.length > 0;
        if (hasMissing) {
          // Show the gate — do NOT start generation yet
          setPendingGenArgs({ prompt: userMsg, img, needsSupabase: missingSupabase, needsStripe: missingStripe, composioTools: missingComposio });
          // Pre-fill secret key names so the UI has fields ready
          const initialSecrets: Record<string, string> = {};
          if (missingSupabase) { initialSecrets['SUPABASE_URL'] = ''; initialSecrets['SUPABASE_ANON_KEY'] = ''; }
          if (missingStripe)   { initialSecrets['STRIPE_PUBLISHABLE_KEY'] = ''; }
          for (const t of missingComposio) initialSecrets[`${t.toUpperCase()}_API_KEY`] = '';
          setInlineSecrets(initialSecrets);
          return; // do NOT call executeGeneration here
        }
      }
    }
    // ───────────────────────────────────────────────────────────────────

    // ── Intent router ───────────────────────────────────────────────────
    // Images always build (screenshot-to-app). Otherwise classify: CHAT and
    // AMBIGUOUS go to the conversational lane (no credits, no build loader);
    // EDIT/BUILD go straight to generation.
    await dispatchTurn(userMsg, img, hasAttachments, paletteId);
  }, [files, dispatchTurn]);

  // Synchronous re-entrancy lock. `isGenerating` alone isn't enough to stop a
  // double-fire: it only flips true once the async work below actually kicks
  // in, so two handleSend() calls in the same tick (Enter + Enter, or Enter +
  // click, right after pasting a long prompt) both read the same stale
  // `false` and both pass the guard — sending the same message twice, one
  // real turn and one duplicate that lands moments later. This ref closes
  // that gap: it's set before anything async happens and only released once
  // the whole turn (including the awaited generation) is done.
  const sendingRef = useRef(false);

  const handleSend = useCallback(async () => {
    // No credits<=0 gate here — conversational messages are FREE, so the box
    // stays usable at 0 credits. The build/edit path is blocked separately in
    // executeGeneration with a clear "out of credits" message.
    if ((!input.trim() && !attachedImage && attachedFiles.length === 0) || isGenerating || imageReading || sendingRef.current) return;
    if (isRepeatSend(lastSendRef.current, input, Date.now())) return;
    lastSendRef.current = { text: input.trim(), at: Date.now() };
    sendingRef.current = true;
    try {
      // Keys are taken out before the message is shown, sent or saved.
      const typed = redactSecrets(input.trim());
      const userMsg = typed.text;
      if (typed.found.length) addMessage({ id: uid(), role: 'assistant', content: HIDDEN_KEY_NOTICE, timestamp: Date.now(), status: 'done' });
      const img = attachedImage;
      const hasAttachments = attachedFiles.length > 0;
      setInput('');
      setAttachedImage(null);
      if (planMode && !askOnly) {
        setPendingPlan({ prompt: userMsg, image: img });
        return;
      }

      // ── First-build advisory offer ─────────────────────────────────────
      // Ask once, on a genuinely new project's first message, whether the user
      // wants to see a build plan/roadmap first — most people never discover
      // the manual "◎ Plan" toggle above the input box on their own. Gated on
      // `isFirstBuild` (!hasGeneratedFiles), NOT an empty-files check — every
      // brand-new project gets an auto-seeded starter-template scaffold on
      // mount (see the hydration effect above) so `files` is never actually
      // empty by the time the user can type anything.
      //
      // Skipped for the dashboard/homepage auto-fire (autoFireRef): that
      // submission already carries the prompt the user typed on the create
      // screen to state their build intent once — showing the offer again
      // here just freezes input/send behind a card the auto-fire never
      // clicks through, silently stranding the project with no build, no
      // charge, and no visible error (the bug behind most new signups never
      // actually generating anything).
      if (isFirstBuild && !askOnly && !img && !planOfferShownRef.current && !autoFireRef.current) {
        planOfferShownRef.current = true;
        setPendingPlanOffer({ prompt: userMsg, img, hasAttachments });
        return;
      }
      planOfferShownRef.current = true;
      autoFireRef.current = false;

      await proceedPastPlanOffer(userMsg, img, hasAttachments);
    } finally {
      sendingRef.current = false;
    }
  }, [input, attachedImage, attachedFiles, isGenerating, planMode, askOnly, isFirstBuild, proceedPastPlanOffer]);

  // Flush the queued message once the run finishes. The short settle delay
  // lets a build's own follow-up passes (completeness/continuation) claim
  // isGenerating first, so the queued edit never races them.
  useEffect(() => {
    if (isGenerating || !queued.length) return;
    const timer = setTimeout(() => {
      if (useEditorStore.getState().isGenerating) return;
      autoSendQueuedRef.current = queued[0];
      setQueued(q => q.slice(1));
      setInput(typing => { draftRef.current = typing; return queued[0]; });
    }, 3000);
    return () => clearTimeout(timer);
  }, [isGenerating, queued]);
  useEffect(() => {
    if (autoSendQueuedRef.current !== null && input === autoSendQueuedRef.current && !isGenerating) {
      autoSendQueuedRef.current = null;
      handleSend();
      // Sending empties the box; put back what was being typed. If it did not send, both stay.
      const draft = draftRef.current;
      draftRef.current = '';
      if (draft) setInput(now => now ? `${now}\n${draft}` : draft);
    }
  }, [input, isGenerating, handleSend]);

  // Halts an in-flight generation via the ref-lifted AbortController (see
  // executeGeneration). userStoppedRef distinguishes this from the 320s
  // auto-timeout hitting the same controller, so the resulting message is honest
  // about which happened.
  const handleStop = useCallback(() => {
    userStoppedRef.current = true;
    abortControllerRef.current?.abort();
    // Stop means stop: hand a queued message back to the box instead of
    // auto-sending it the moment the cancelled run winds down.
    setQueued(q => { if (q.length) setInput(prev => prev ? `${q.join('\n')}\n${prev}` : q.join('\n')); return []; });
  }, []);

  // Hand a queued message to the build that is running. It goes back in the queue if the build finishes first.
  const runningTurnRef = useRef('');
  const addToBuild = useCallback(async (index: number, text: string) => {
    setQueued(q => q.filter((_, j) => j !== index));
    const taken = await fetch('/api/generate/note', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ turnId: runningTurnRef.current, note: text }) })
      .then(r => r.json()).then(d => !!d.taken).catch(() => false);
    if (!taken) { setQueued(q => [...q, text]); return; }
    // It stays in the conversation, so later turns know it was asked.
    const id = uid();
    addMessage({ id, role: 'user', content: text, timestamp: Date.now(), status: 'done' });
    persistMessage('user', text, undefined, id);
  }, [addMessage, persistMessage]);

  // Stop what is running and send this queued message next; the others stay queued behind it.
  const sendNow = useCallback((index: number) => {
    userStoppedRef.current = true;
    abortControllerRef.current?.abort();
    setQueued(q => index < q.length ? [q[index], ...q.filter((_, j) => j !== index)] : q);
  }, []);

  const handleCopyMessage = useCallback((id: string, content: string) => {
    navigator.clipboard.writeText(copyableMessageText(content)).then(() => {
      setCopiedMessageId(id);
      setTimeout(() => setCopiedMessageId(prev => (prev === id ? null : prev)), 1500);
    });
  }, []);

  // Re-sends whatever the failed turn originally sent, through whichever lane
  // it originally used (retryPrompt/retryLane, set at the point of failure) —
  // not a fresh classification, since re-classifying could pick a different
  // lane than what actually failed.
  const handleRetry = useCallback(async (messageId: string) => {
    const msg = messages.find(m => m.id === messageId);
    if (!msg?.retryPrompt) return;
    setMessages(prev => prev.filter(m => m.id !== messageId));
    if (msg.retryLane === 'chat') {
      await handleConversational(msg.retryPrompt, null, true, { echoedUser: true });
    } else {
      await executeGeneration(msg.retryPrompt, null, { echoedUser: true });
    }
  }, [messages, setMessages, handleConversational, executeGeneration]);

  // Auto-retry disabled: silent retries burn credits without the user knowing.
  // Builds that fail now surface a visible error + Retry button so the user
  // can decide whether to retry. Re-enable only if builds fail transiently at
  // a high rate from causes the user can't see (e.g. Anthropic 529).
  // useEffect(() => {
  //   const errorMsg = [...messages].reverse().find(m => m.status === 'error' && m.retryLane === 'build' && m.retryPrompt);
  //   if (!errorMsg || isGenerating) return;
  //   if (autoRetriedBuildIds.current.has(errorMsg.id)) return;
  //   if (errorMsg.timestamp < sessionMountTime.current) return;
  //   if (buildAutoRetryCountRef.current >= 1) return;
  //   autoRetriedBuildIds.current.add(errorMsg.id);
  //   buildAutoRetryCountRef.current += 1;
  //   const timer = setTimeout(() => handleRetry(errorMsg.id), 2000);
  //   return () => clearTimeout(timer);
  // }, [messages, isGenerating, handleRetry]);

  const handleStartEdit = useCallback((msg: { id: string; content: string }) => {
    setEditingMessageId(msg.id);
    setEditingText(msg.content);
  }, []);

  const handleCancelEdit = useCallback(() => {
    setEditingMessageId(null);
    setEditingText('');
  }, []);

  // v1 scope: linear edit, not branching — everything from the edited message
  // onward is discarded (both client state and the DB rows, via the PATCH
  // below) and the edited content is resent through the normal dispatch path,
  // which re-classifies and re-persists it fresh. Matches how a user retyping
  // the message from scratch would behave.
  const handleSaveEdit = useCallback(async () => {
    const messageId = editingMessageId;
    const newContent = editingText.trim();
    if (!messageId || !newContent || isGenerating) return;
    const idx = messages.findIndex(m => m.id === messageId);
    if (idx === -1) return;
    setEditingMessageId(null);
    setEditingText('');
    setMessages(messages.slice(0, idx));
    if (resolvedProjectId) {
      try {
        await fetch('/api/projects/messages', {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ projectId: resolvedProjectId, messageId }),
        });
      } catch { /* best-effort — the in-memory truncation above already reflects the edit */ }
    }
    await dispatchTurn(newContent, null, false);
  }, [editingMessageId, editingText, isGenerating, messages, setMessages, resolvedProjectId, dispatchTurn]);

  // Code and chat go back together (lib/rewind). The code as it is now is saved first, so the code can be brought back from History.
  // The message goes back into the box, unsent.
  const rewindingRef = useRef(false);
  const handleRewind = useCallback(async (msg: { id: string; content: string; timestamp: number }) => {
    if (isGenerating || rewindingRef.current || !resolvedProjectId) return;
    rewindingRef.current = true;
    const say = (content: string) => addMessage({ id: uid(), role: 'assistant', content, timestamp: Date.now(), status: 'done' });
    try {
      const list = await fetch(`/api/snapshots?project_id=${resolvedProjectId}`).then(r => r.json()) as { snapshots?: SnapshotRow[] };
      const match = pickSnapshot(list.snapshots ?? [], msg);
      const full = match ? await fetch(`/api/snapshots/${match.id}?project_id=${resolvedProjectId}`).then(r => r.json()) as { snapshot?: { files?: Record<string, string> } } : null;
      if (!full?.snapshot?.files) { say(t('rewindNoVersion')); return; }
      if (!window.confirm(t('rewindConfirm'))) return;
      const current = Object.fromEntries(Object.entries(useEditorStore.getState().files ?? {}).map(([p, v]) => [p, (v as { content?: string }).content ?? '']));
      const saved = await fetch('/api/snapshots', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ project_id: resolvedProjectId, label: 'Before rewind', files: current }) });
      if (!saved.ok) { say(t('rewindSaveFailed')); return; }
      if (!(await restoreVersion(resolvedProjectId, full.snapshot.files))) { say(t('rewindNotSaved')); return; }
      const idx = messages.findIndex(m => m.id === msg.id);
      if (idx === -1) return;
      setMessages(messages.slice(0, idx));
      setInput(msg.content);
      await fetch('/api/projects/messages', { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ projectId: resolvedProjectId, messageId: msg.id }) }).catch(() => {});
    } catch {
      say(t('rewindFailed'));
    } finally {
      rewindingRef.current = false;
    }
  }, [isGenerating, resolvedProjectId, messages, setMessages, addMessage]);

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      // Mid-generation, Enter queues instead of sending (the box used to be
      // disabled while still looking live, so whatever the user typed was
      // silently thrown away). A second queued line is appended to the first.
      if (isGenerating) {
        const text = input.trim();
        if (!text) return;
        setQueued(q => addToQueue(q, text));
        setInput('');
        return;
      }
      handleSend();
    }
  };

  return (
    <div className="wy-chat-root" style={{ height:'100%', display:'flex', flexDirection:'column', background:'var(--bg-surface)', position:'relative' }}
      onDragOver={e => { e.preventDefault(); setDragOver(true); }}
      onDragLeave={() => setDragOver(false)}
      onDrop={handleDrop}
    >
      {/* Header */}
      <div style={{ padding:'0 12px', height:40, display:'flex', alignItems:'center', justifyContent:'space-between', borderBottom:'1px solid var(--ide-border)', background:'var(--bg-base)', flexShrink:0 }}>
        <div style={{ display:'flex', alignItems:'center', gap:6 }}>
          <div style={{ width:7, height:7, borderRadius:'50%', background:'var(--ide-green)', boxShadow:'0 0 6px rgba(34,197,94,0.5)' }} />
          <span style={{ fontSize:12, fontWeight:600, color:'var(--ide-text)', letterSpacing:'-0.02em' }}>WyberAi</span>
          {lastModel && lastCreditCost && (
            <span style={{ fontSize: 12, padding:'1px 6px', borderRadius:10, background:'var(--bg-overlay)', color:'var(--ide-text3)', border:'1px solid var(--ide-border)' }}>
              {lastCreditCost}cr
            </span>
          )}
        </div>
        <div style={{ display:'flex', alignItems:'center', gap:5 }}>
          {checkpoints.length > 0 && !isGenerating && (
            <button
              onClick={handleUndo}
              title={t('undoTooltip')}
              style={{ fontSize: 12, padding:'3px 8px', borderRadius:5, border:'1px solid var(--ide-border)', background:'transparent', color:'var(--ide-text3)', cursor:'pointer', fontWeight:600, letterSpacing:'-0.01em', transition:'var(--t)' }}
            >
              {t('undoButton')}
            </button>
          )}
          {!isFirstBuild && (
            <button
              onClick={() => { setAskOnly(v => !v); setPlanMode(false); }}
              aria-pressed={askOnly}
              title={t('askOnlyTooltip')}
              style={{ fontSize: 12, padding:'3px 8px', borderRadius:5, border:`1px solid ${askOnly ? 'var(--accent-dim)' : 'var(--ide-border)'}`, background: askOnly ? 'var(--accent-glow)' : 'transparent', color: askOnly ? 'var(--accent)' : 'var(--ide-text3)', cursor:'pointer', fontWeight:600 }}
            >
              {t('askOnlyButton')}
            </button>
          )}
          <button
            type="button" onClick={() => setSearching(v => !v)} aria-pressed={searching} aria-label={t('chatSearchLabel')} title={t('chatSearchLabel')}
            style={{ fontSize: 12, padding:'3px 8px', borderRadius:5, border:'1px solid var(--ide-border)', background: searching ? 'var(--accent-glow)' : 'transparent', color:'var(--ide-text3)', cursor:'pointer', fontWeight:600 }}
          >
            {t('chatSearchButton')}
          </button>
          <button
            onClick={() => { setPlanMode(v => !v); setAskOnly(false); }}
            title={t('planModeTooltip')}
            style={{ fontSize: 12, padding:'3px 8px', borderRadius:5, border:`1px solid ${planMode ? 'var(--accent-dim)' : 'var(--ide-border)'}`, background: planMode ? 'var(--accent-glow)' : 'transparent', color: planMode ? 'var(--accent)' : 'var(--ide-text3)', cursor:'pointer', fontWeight:600, letterSpacing:'-0.01em', transition:'var(--t)' }}
          >
            {t('planModeButton')}
          </button>
        </div>
      </div>

      {searching && <ChatSearch messages={messages} onClose={() => setSearching(false)} />}
      {/* Side by side, so that on a phone these bars do not push the conversation off the screen. */}
      <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'stretch', flexShrink: 0 }}>
        {!isFirstBuild && resolvedProjectId && <DraftBar projectId={resolvedProjectId} busy={isGenerating} />}
        {SIDE_COPIES_ON && !isFirstBuild && resolvedProjectId && <SideCopyBar projectId={resolvedProjectId} busy={isGenerating} />}
      </div>
      {PRESENCE_ON && resolvedProjectId && <AlsoHere projectId={resolvedProjectId} />}

      {/* Storage banner moved to PreviewPanel as platform chrome */}

      {/* Plan mode pending */}
      {pendingPlan && (
        <div style={{ flexShrink:0, borderBottom:'1px solid var(--border)', overflow:'auto', maxHeight:400 }}>
          <PlanMode
            prompt={pendingPlan.prompt}
            framework={framework}
            fileContext={Object.entries(files).slice(0,10).map(([p,f]) => `<file path="${p}">\n${(f as any).content.slice(0,1500)}\n</file>`).join('\n\n')}
            projectId={projectId}
            projectType={projectType}
            onApprove={(planSpec, paletteId) => {
              const { image, prompt: originalPrompt } = pendingPlan;
              setPendingPlan(null);
              // The model gets the full plan spec (title/approach/steps/Q&A);
              // the chat bubble shows the user's own original words instead —
              // a giant technical spec dumped into the thread would look
              // nothing like a normal message.
              executeGeneration(planSpec, image, { displayContent: originalPrompt, paletteId });
            }}
            onCancel={() => setPendingPlan(null)}
          />
        </div>
      )}

      {/* ── First-build advisory offer ────────────────────────────────── */}
      {pendingPlanOffer && (
        <div style={{ flexShrink:0, borderBottom:'1px solid var(--ide-border)', background:'var(--bg-base)', padding:'12px 14px', display:'flex', flexDirection:'column', gap:10 }}>
          <div style={{ display:'flex', alignItems:'center', gap:7 }}>
            <div style={{ width:22, height:22, borderRadius:6, background:'var(--accent)', display:'flex', alignItems:'center', justifyContent:'center', flexShrink:0 }}>
              <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="white" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"><path d="M9 11l3 3L22 4"/><path d="M21 12v7a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11"/></svg>
            </div>
            <div>
              <div style={{ fontSize:12, fontWeight:700, color:'var(--ide-text)', letterSpacing:'-0.01em' }}>{t('planOfferTitle')}</div>
              <div style={{ fontSize: 12, color:'var(--ide-text3)', marginTop:1 }}>
                {t('planOfferDesc')}
              </div>
            </div>
          </div>
          {/* Free design-direction pick — applies to both buttons' builds */}
          <DirectionCards prompt={pendingPlanOffer.prompt} selectedId={offerPaletteId} onPick={setOfferPaletteId} projectType={projectType} />
          <div style={{ display:'flex', gap:7 }}>
            <button
              onClick={() => {
                const { prompt, img } = pendingPlanOffer;
                setPendingPlanOffer(null);
                setPendingPlan({ prompt, image: img });
              }}
              style={{ flex:1, padding:'7px 0', borderRadius:7, border:'none', background:'var(--accent)', color:'var(--app-on-solid)', fontSize:12, fontWeight:700, cursor:'pointer' }}
            >
              {t('showPlanButton').replace('{credits}', String(freePlan ? 0 : creditCost('plan', 'default')))}
            </button>
            <button
              onClick={async () => {
                const { prompt, img, hasAttachments } = pendingPlanOffer;
                const picked = offerPaletteId;
                setPendingPlanOffer(null);
                setOfferPaletteId(null);
                await proceedPastPlanOffer(prompt, img, hasAttachments, picked);
              }}
              style={{ padding:'7px 14px', borderRadius:7, border:'1px solid var(--ide-border)', background:'transparent', color:'var(--ide-text2)', fontSize:12, fontWeight:600, cursor:'pointer' }}
            >
              {t('justBuildItButton')}
            </button>
          </div>
        </div>
      )}

      {/* ── Regulated-domain compliance notice ─────────────────────── */}
      {pendingRegulated && (
        <div style={{ flexShrink: 0, borderBottom: '1px solid var(--ide-border)', background: 'color-mix(in srgb, var(--app-warn) 9%, var(--app-surface))', padding: '14px 14px 12px', display: 'flex', flexDirection: 'column', gap: 10 }}>
          <div style={{ display: 'flex', alignItems: 'flex-start', gap: 9 }}>
            <div style={{ fontSize: 20, lineHeight: 1, marginTop: 1 }}>⚠️</div>
            <div>
              <div style={{ fontSize: 12, fontWeight: 700, color: 'var(--app-warn)', letterSpacing: '-0.01em', marginBottom: 3 }}>
                {t('regulatedTitle')}
              </div>
              <div style={{ fontSize: 12, color: 'var(--app-text-2)', lineHeight: 1.6 }}>
                {t('regulatedIntroPrefix')}{' '}
                <strong style={{ color: 'var(--app-warn)' }}>
                  {pendingRegulated.domains.map(d => d.label).join(' and ')}
                </strong>
                {' '}{t('regulatedIntroSuffix')}
              </div>
            </div>
          </div>

          <div style={{ display: 'flex', flexDirection: 'column', gap: 5, paddingLeft: 29 }}>
            {pendingRegulated.domains.map(d => (
              <div key={d.label} style={{ fontSize: 12, color: 'var(--app-warn)', background: 'rgba(251,191,36,0.06)', border: '1px solid rgba(251,191,36,0.15)', borderRadius: 6, padding: '5px 9px', lineHeight: 1.5 }}>
                <strong>{d.label}:</strong> {d.requirement}
              </div>
            ))}
          </div>

          <div style={{ fontSize: 12, color: 'var(--app-text-3)', lineHeight: 1.6, paddingLeft: 29 }}>
            {t('regulatedFooterNotice')}
          </div>

          <div style={{ display: 'flex', gap: 7, paddingLeft: 29 }}>
            <button
              onClick={async () => {
                const { prompt, img } = pendingRegulated
                setPendingRegulated(null)
                // Re-run the full handleSend path but skip regulated check by injecting directly
                setInput('')
                setAttachedImage(null)
                const isNew = Object.keys(files ?? {}).length === 0
                if (isNew && !img) {
                  const deps = detectDeps(prompt)
                  if (deps.hasAnyDep) {
                    let existingNames: string[] = []
                    try {
                      const r = await fetch('/api/secrets')
                      if (r.ok) { const data = await r.json(); existingNames = (data.secrets ?? []).map((s: { name: string }) => s.name.toUpperCase()) }
                    } catch { /* proceed anyway */ }
                    const missingSupabase = deps.needsSupabase && !existingNames.some(n => n.includes('SUPABASE'))
                    const missingStripe   = deps.needsStripe   && !existingNames.some(n => n.includes('STRIPE'))
                    const missingComposio = deps.composioTools.filter(t => !existingNames.some(n => n.toUpperCase().includes(t.toUpperCase())))
                    if (missingSupabase || missingStripe || missingComposio.length > 0) {
                      const initialSecrets: Record<string, string> = {}
                      if (missingSupabase) { initialSecrets['SUPABASE_URL'] = ''; initialSecrets['SUPABASE_ANON_KEY'] = '' }
                      if (missingStripe)   { initialSecrets['STRIPE_PUBLISHABLE_KEY'] = '' }
                      for (const t of missingComposio) initialSecrets[`${t.toUpperCase()}_API_KEY`] = ''
                      setInlineSecrets(initialSecrets)
                      setPendingGenArgs({ prompt, img, needsSupabase: missingSupabase, needsStripe: missingStripe, composioTools: missingComposio })
                      return
                    }
                  }
                }
                await executeGeneration(prompt, img)
              }}
              style={{ flex: 1, padding: '7px 0', borderRadius: 7, border: 'none', background: 'rgba(251,191,36,0.15)', color: 'var(--app-warn)', fontSize: 12, fontWeight: 700, cursor: 'pointer' }}
            >
              {t('regulatedProceedButton')}
            </button>
            <button
              onClick={() => { setPendingRegulated(null); setInput(pendingRegulated.prompt) }}
              style={{ padding: '7px 14px', borderRadius: 7, border: '1px solid var(--ide-border)', background: 'transparent', color: 'var(--ide-text2)', fontSize: 12, fontWeight: 600, cursor: 'pointer' }}
            >
              {tc('cancel')}
            </button>
          </div>
        </div>
      )}

      {/* ── Dep-gate panel ─────────────────────────────────────────── */}
      {pendingGenArgs && (
        <div style={{ flexShrink:0, borderBottom:'1px solid var(--ide-border)', background:'var(--bg-base)', padding:'12px 14px', display:'flex', flexDirection:'column', gap:10 }}>
          {/* Header */}
          <div style={{ display:'flex', alignItems:'center', gap:7 }}>
            <div style={{ width:22, height:22, borderRadius:6, background:'var(--accent)', display:'flex', alignItems:'center', justifyContent:'center', flexShrink:0 }}>
              <svg width="11" height="11" viewBox="0 0 32 32" fill="none"><path d="M20 7L11 16L20 25" stroke="white" strokeWidth="2.8" strokeLinecap="round" strokeLinejoin="round"/></svg>
            </div>
            <div>
              <div style={{ fontSize:12, fontWeight:700, color:'var(--ide-text)', letterSpacing:'-0.01em' }}>{t('depGateTitle')}</div>
              <div style={{ fontSize: 12, color:'var(--ide-text3)', marginTop:1 }}>
                {developerView ? t('depGateDesc') : PLAIN_CHAT_KEYS.why}
              </div>
            </div>
          </div>

          {/* Supabase section */}
          {pendingGenArgs.needsSupabase && (
            <div style={{ background:'rgba(63,207,142,0.06)', border:'1px solid rgba(63,207,142,0.2)', borderRadius:8, padding:'10px 12px' }}>
              <div style={{ display:'flex', alignItems:'center', gap:6, marginBottom:8 }}>
                <span style={{ fontSize:14 }}>🗄</span>
                <span style={{ fontSize:12, fontWeight:700, color:'var(--app-ok)' }}>Supabase</span>
                <span style={{ fontSize: 12, color:'var(--ide-text3)' }}>{t('supabaseSectionDesc')}</span>
              </div>
              <div style={{ display:'flex', flexDirection:'column', gap:5 }}>
                {['SUPABASE_URL', 'SUPABASE_ANON_KEY'].map(key => (
                  <input key={key}
                    placeholder={key === 'SUPABASE_URL' ? 'https://xxxx.supabase.co' : 'eyJhbGci...'}
                    value={inlineSecrets[key] ?? ''}
                    onChange={e => setInlineSecrets(s => ({ ...s, [key]: e.target.value }))}
                    style={{ width:'100%', padding:'6px 9px', borderRadius:6, border:'1px solid rgba(63,207,142,0.2)', background:'var(--bg-elevated)', color:'var(--ide-text)', fontSize: 12, fontFamily:'monospace', outline:'none' }}
                  />
                ))}
                <div style={{ fontSize: 12, color:'var(--ide-text3)' }}>
                  {t('supabaseFindKeysNote')}
                </div>
              </div>
            </div>
          )}

          {/* Stripe section */}
          {pendingGenArgs.needsStripe && (
            <div style={{ background:'rgba(99,91,255,0.06)', border:'1px solid rgba(99,91,255,0.2)', borderRadius:8, padding:'10px 12px' }}>
              <div style={{ display:'flex', alignItems:'center', gap:6, marginBottom:8 }}>
                <span style={{ fontSize:14 }}>💳</span>
                <span style={{ fontSize:12, fontWeight:700, color:'#635BFF' }}>Stripe</span>
                <span style={{ fontSize: 12, color:'var(--ide-text3)' }}>{t('stripeSectionDesc')}</span>
              </div>
              <input
                placeholder="pk_live_... or pk_test_..."
                value={inlineSecrets['STRIPE_PUBLISHABLE_KEY'] ?? ''}
                onChange={e => setInlineSecrets(s => ({ ...s, 'STRIPE_PUBLISHABLE_KEY': e.target.value }))}
                style={{ width:'100%', padding:'6px 9px', borderRadius:6, border:'1px solid rgba(99,91,255,0.2)', background:'var(--bg-elevated)', color:'var(--ide-text)', fontSize: 12, fontFamily:'monospace', outline:'none' }}
              />
              <div style={{ fontSize: 12, color:'var(--ide-text3)', marginTop:5 }}>
                {t('stripeFindKeysNote')}
              </div>
            </div>
          )}

          {/* Generic connector (from the Connectors panel) */}
          {pendingGenArgs.customGroup && (
            <div style={{ background:`color-mix(in srgb, ${pendingGenArgs.customGroup.color} 6%, transparent)`, border:`1px solid color-mix(in srgb, ${pendingGenArgs.customGroup.color} 20%, transparent)`, borderRadius:8, padding:'10px 12px' }}>
              <div style={{ display:'flex', alignItems:'center', gap:6, marginBottom:8 }}>
                <span style={{ fontSize:14 }}>{pendingGenArgs.customGroup.icon}</span>
                <span style={{ fontSize:12, fontWeight:700, color:pendingGenArgs.customGroup.color }}>{pendingGenArgs.customGroup.label}</span>
              </div>
              <div style={{ display:'flex', flexDirection:'column', gap:5 }}>
                {pendingGenArgs.customGroup.keys.map(k => (
                  <input key={k.name}
                    placeholder={k.placeholder}
                    value={inlineSecrets[k.name] ?? ''}
                    onChange={e => setInlineSecrets(s => ({ ...s, [k.name]: e.target.value }))}
                    style={{ width:'100%', padding:'6px 9px', borderRadius:6, border:`1px solid ${pendingGenArgs.customGroup!.color}33`, background:'var(--bg-elevated)', color:'var(--ide-text)', fontSize: 12, fontFamily:'monospace', outline:'none' }}
                  />
                ))}
              </div>
            </div>
          )}

          {/* Composio tools */}
          {pendingGenArgs.composioTools.length > 0 && (
            <div style={{ background:'rgba(14,165,233,0.06)', border:'1px solid rgba(14,165,233,0.2)', borderRadius:8, padding:'10px 12px' }}>
              <div style={{ fontSize:12, fontWeight:700, color:'var(--blue)', marginBottom:6 }}>
                {t('composioToolsNeeded').replace('{tools}', pendingGenArgs.composioTools.join(', '))}
              </div>
              <div style={{ fontSize: 12, color:'var(--ide-text3)' }}>
                {t('composioConnectNote')}
              </div>
            </div>
          )}

          {/* Actions */}
          <div style={{ display:'flex', gap:7 }}>
            <button
              onClick={saveSecretsAndBuild}
              disabled={secretSaving}
              style={{ flex:1, padding:'7px 0', borderRadius:7, border:'none', background:'var(--accent)', color:'var(--app-on-solid)', fontSize:12, fontWeight:700, cursor:'pointer', opacity: secretSaving ? 0.7 : 1 }}
            >
              {secretSaving ? tc('saving') : developerView ? t('saveKeysAndBuildButton') : PLAIN_CHAT_KEYS.save}
            </button>
            <button
              onClick={() => {
                const { prompt, img } = pendingGenArgs;
                setPendingGenArgs(null);
                setInlineSecrets({});
                startGeneration(prompt, img);
              }}
              style={{ padding:'7px 14px', borderRadius:7, border:'1px solid var(--ide-border)', background:'transparent', color:'var(--ide-text2)', fontSize:12, fontWeight:600, cursor:'pointer' }}
            >
              {developerView ? t('buildWithoutBackendButton') : PLAIN_CHAT_KEYS.skip}
            </button>
          </div>
        </div>
      )}
      {/* ─────────────────────────────────────────────────────────── */}

      {dragOver && (
        <div style={{ position:'absolute', inset:0, background:'rgba(124,110,247,0.1)', border:'2px dashed var(--accent)', borderRadius:8, display:'flex', alignItems:'center', justifyContent:'center', zIndex:50, pointerEvents:'none' }}>
          <span style={{ fontSize:14, color:'var(--accent)', fontWeight:500 }}>{t('dropFilesBanner')}</span>
        </div>
      )}

      {/* Messages */}
      {resolvedProjectId && (
        <AgentFeedBoundary>
          <LiveErrorsBanner projectId={resolvedProjectId} />
          <AutoCheckBanner projectId={resolvedProjectId} />
        </AgentFeedBoundary>
      )}
      <div style={{ flex:1, minHeight:0, position:'relative', display:'flex', flexDirection:'column' }}>
      <div ref={listRef} onScroll={onListScroll} role="log" aria-label="Conversation" aria-relevant="additions" aria-busy={isGenerating || chatThinking} tabIndex={0} className="wy-chat-list" style={{ flex:1, overflow:'auto', padding:'8px 0', scrollbarWidth:'thin', overscrollBehavior:'contain' }}>
        {visibleMessages.map(msg => (
          <div key={msg.id} style={{ padding:'4px 12px', marginBottom:1 }}>
            {msg.role === 'user' ? (
              editingMessageId === msg.id ? (
                <div style={{ display:'flex', justifyContent:'flex-end' }}>
                  <div style={{ width:'85%', display:'flex', flexDirection:'column', gap:5 }}>
                    <textarea
                      value={editingText}
                      onChange={e => setEditingText(e.target.value)}
                      onKeyDown={e => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); handleSaveEdit(); } if (e.key === 'Escape') handleCancelEdit(); }}
                      autoFocus
                      rows={Math.min(8, Math.max(2, editingText.split('\n').length))}
                      style={{ width:'100%', padding:'9px 13px', borderRadius:10, border:'1px solid var(--accent)', background:'var(--bg-elevated)', color:'var(--ide-text)', fontSize:12, lineHeight:1.55, fontFamily:'inherit', resize:'vertical', outline:'none' }}
                    />
                    <div style={{ display:'flex', gap:6, justifyContent:'flex-end' }}>
                      <button onClick={handleCancelEdit} style={{ fontSize: 12, padding:'4px 10px', borderRadius:6, border:'1px solid var(--ide-border)', background:'transparent', color:'var(--ide-text3)', cursor:'pointer', fontWeight:600 }}>{tc('cancel')}</button>
                      <button onClick={handleSaveEdit} disabled={!editingText.trim()} style={{ fontSize: 12, padding:'4px 10px', borderRadius:6, border:'none', background:'var(--accent)', color:'var(--app-on-solid)', cursor: editingText.trim() ? 'pointer' : 'not-allowed', fontWeight:600, opacity: editingText.trim() ? 1 : 0.5 }}>{t('saveRegenerateButton')}</button>
                    </div>
                  </div>
                </div>
              ) : (
                <div style={{ display:'flex', justifyContent:'flex-end', alignItems:'flex-end', gap:5 }}>
                  {!isGenerating && !msg.content.startsWith('[Image:') && (
                    <button onClick={() => handleRewind(msg)} type="button" className="wy-tap" aria-label={t('rewindButton')} title={t('rewindButton')}
                      style={{ background:'none', border:'none', color:'var(--ide-text3)', cursor:'pointer', padding:3, borderRadius:5, fontSize:13, lineHeight:1, flexShrink:0 }}>
                      &#8630;
                    </button>
                  )}
                  {!msg.content.startsWith('[Image:') && (
                    <button onClick={() => saveRequest(msg.content)} type="button" className="wy-tap" aria-label={t('savedAdd')} title={t('savedAdd')}
                      style={{ background:'none', border:'none', color:'var(--ide-text3)', cursor:'pointer', padding:3, borderRadius:5, display:'flex', flexShrink:0, fontSize:13, lineHeight:1 }}>☆</button>
                  )}
                  {!isGenerating && !msg.content.startsWith('[Image:') && (
                    <button
                      onClick={() => handleStartEdit(msg)} type="button" className="wy-tap" aria-label={t('editRegenerateTooltip')}
                      title={t('editRegenerateTooltip')}
                      style={{ background:'none', border:'none', color:'var(--ide-text3)', cursor:'pointer', padding:3, borderRadius:5, display:'flex', flexShrink:0 }}
                    >
                      <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M17 3a2.85 2.83 0 1 1 4 4L7.5 20.5 2 22l1.5-5.5Z"/></svg>
                    </button>
                  )}
                  <div style={{ background:'var(--accent)', borderRadius:'22px 22px 6px 22px', padding:'12px 17px', fontSize:14, lineHeight:1.55, color:'var(--app-on-solid)', maxWidth:'85%', letterSpacing:'-0.01em' }}>
                    {msg.content.startsWith('[Image:') ? (
                      <div style={{ display:'flex', alignItems:'center', gap:5 }}>
                        <svg width="12" height="12" viewBox="0 0 16 16" fill="currentColor" style={{opacity:0.8}}><rect x="1" y="1" width="14" height="14" rx="2" stroke="currentColor" strokeWidth="1.5" fill="none"/><circle cx="5.5" cy="5.5" r="1.5"/><path d="M1 11l4-4 3 3 2-2 5 5" stroke="currentColor" strokeWidth="1.5" fill="none" strokeLinecap="round" strokeLinejoin="round"/></svg>
                        {msg.content.split('\n')[0].replace('[Image: ','').replace(']','')}
                      </div>
                    ) : msg.content}
                  </div>
                </div>
              )
            ) : (
              <div style={{ display:'flex', gap:8, alignItems:'flex-start' }}>
                <div style={{ width:22, height:22, borderRadius:6, background:'var(--accent)', display:'flex', alignItems:'center', justifyContent:'center', flexShrink:0, marginTop:2 }}>
                  <svg width="11" height="11" viewBox="0 0 32 32" fill="none"><path d="M20 7L11 16L20 25" stroke="white" strokeWidth="2.8" strokeLinecap="round" strokeLinejoin="round"/><path d="M23 11L28 16L23 21" stroke="white" strokeWidth="2.8" strokeLinecap="round" strokeLinejoin="round" opacity="0.4"/></svg>
                </div>
                <div style={{ flex:1, minWidth:0 }}>
                  <div style={{ fontSize:13, lineHeight:1.65, color: msg.status === 'error' ? 'var(--ide-red)' : 'var(--ide-text2)', letterSpacing:'-0.01em' }}>
                    {msg.status === 'streaming'
                      ? <div style={{ display:'flex', flexDirection:'column', gap:5 }}>
                          {liveReasoning && (
                            <div style={{ fontSize: 12.5, fontStyle:'italic', color:'var(--ide-text3)', maxHeight:54, overflow:'hidden', maskImage:'linear-gradient(to bottom, black 60%, transparent)', WebkitMaskImage:'linear-gradient(to bottom, black 60%, transparent)' }}>
                              🧠 {liveReasoning.slice(-260)}
                            </div>
                          )}
                          {AGENT_TEAM_ENABLED && agentEvents.length > 0
                            ? <AgentFeedBoundary>
                                <AgentTeamFeed elapsed={elapsed} progressSteps={progressSteps} />
                              </AgentFeedBoundary>
                            : progressSteps.length > 0
                            ? <div style={{ display:'flex', flexDirection:'column', gap:3 }}>
                                {progressSteps.map((step, i) => {
                                  const isLast = i === progressSteps.length - 1;
                                  return (
                                    <span key={i} style={{ display:'flex', alignItems:'center', gap:6, fontSize: 12, color: isLast ? 'var(--ide-text2)' : 'var(--ide-text3)' }}>
                                      {isLast
                                        ? <span style={{ width:9, height:9, borderRadius:'50%', border:'1.5px solid var(--accent)', borderTopColor:'transparent', animation:'spin 0.8s linear infinite', display:'inline-block', flexShrink:0 }}/>
                                        : <span style={{ width:9, height:9, borderRadius:'50%', background:'var(--ide-green)', display:'inline-block', flexShrink:0 }}/>
                                      }
                                      {step}
                                    </span>
                                  );
                                })}
                                <span style={{ fontSize: 12, color:'var(--ide-text3)', marginTop:1 }}>{elapsed > 0 && `${elapsed}s`}</span>
                              </div>
                            : <span style={{ display:'flex', alignItems:'center', gap:7, color:'var(--ide-text3)', fontSize: 12 }}>
                                <span style={{ width:10, height:10, borderRadius:'50%', border:'2px solid var(--accent)', borderTopColor:'transparent', animation:'spin 0.8s linear infinite', display:'inline-block' }}/>
                                <span className="ide-shimmer-text">{buildMsg}</span> {elapsed > 0 && `(${elapsed}s)`}
                              </span>
                          }
                        </div>
                      : <>
                          {msg.reasoning && (
                            <div style={{ marginBottom:6 }}>
                              <button
                                onClick={() => setExpandedReasoning(prev => {
                                  const next = new Set(prev);
                                  if (next.has(msg.id)) next.delete(msg.id); else next.add(msg.id);
                                  return next;
                                })}
                                style={{ display:'flex', alignItems:'center', gap:4, fontSize: 12.5, fontWeight:600, color:'var(--ide-text3)', background:'transparent', border:'none', cursor:'pointer', padding:0 }}
                              >
                                🧠 {expandedReasoning.has(msg.id) ? t('hideReasoningLabel') : t('showReasoningLabel')}
                                <svg width="8" height="8" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" style={{ transform: expandedReasoning.has(msg.id) ? 'rotate(180deg)' : 'none', transition:'transform 0.15s' }}><path d="M6 9l6 6 6-6"/></svg>
                              </button>
                              {expandedReasoning.has(msg.id) && (
                                <div style={{ marginTop:5, padding:'8px 10px', borderRadius:8, border:'1px solid var(--ide-border)', background:'var(--bg-elevated)', fontSize: 12, fontStyle:'italic', lineHeight:1.6, color:'var(--ide-text3)', whiteSpace:'pre-wrap' }}>
                                  {msg.reasoning}
                                </div>
                              )}
                            </div>
                          )}
                          {(() => {
                            // Build receipts (messages that changed files) collapse
                            // to their first line; prose answers render in full.
                            if (!msg.filesChanged?.length) return <MessageBody content={msg.content} />;
                            const { lead, rest } = splitReceipt(msg.content);
                            if (!rest) return <MessageBody content={msg.content} />;
                            const detailsOpen = expandedDetails.has(msg.id);
                            return (
                              <>
                                <MessageBody content={lead} />
                                <button
                                  onClick={() => setExpandedDetails(prev => {
                                    const next = new Set(prev);
                                    if (next.has(msg.id)) next.delete(msg.id); else next.add(msg.id);
                                    return next;
                                  })}
                                  style={{ display:'flex', alignItems:'center', gap:4, fontSize: 12.5, fontWeight:600, color:'var(--ide-text3)', background:'transparent', border:'none', cursor:'pointer', padding:0, marginTop:4 }}
                                >
                                  {detailsOpen ? t('hideDetailsLabel') : t('showDetailsLabel')}
                                  <svg width="8" height="8" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" style={{ transform: detailsOpen ? 'rotate(180deg)' : 'none', transition:'transform 0.15s' }}><path d="M6 9l6 6 6-6"/></svg>
                                </button>
                                {detailsOpen && (
                                  <div style={{ marginTop:5 }}>
                                    <MessageBody content={rest} />
                                  </div>
                                )}
                              </>
                            );
                          })()}
                        </>
                    }
                  </div>
                  {msg.filesChanged && msg.filesChanged.length > 0 && (
                    // A whole-product build touches 20+ files: fold them behind one line instead of a wall of chips.
                    <details open={msg.filesChanged.length <= 4} style={{ marginTop:6 }}>
                      {msg.filesChanged.length > 4 && (
                        <summary style={{ cursor:'pointer', fontSize:12, color:'var(--ide-text2)' }}>{msg.filesChanged.length} files written</summary>
                      )}
                      <div style={{ marginTop:4, display:'flex', flexWrap:'wrap', gap:3 }}>
                        {msg.filesChanged.map(f => (
                          <span key={f} style={{ background:'var(--accent-glow)', color:'var(--accent)', padding:'1px 6px', borderRadius:4, fontSize: 12, border:'1px solid var(--accent-dim)', fontFamily:'monospace' }}>✎ {f}</span>
                        ))}
                      </div>
                    </details>
                  )}
                  {msg.agentReport && (
                    <AgentFeedBoundary>
                      {msg.agentReport.agents.some(a => a.id === 'security') && (
                        <SecurityReportCard report={msg.agentReport} />
                      )}
                      <TurnReceipt report={msg.agentReport} />
                    </AgentFeedBoundary>
                  )}
                  {msg.status === 'done' && msg.id === lastBuildMsgId && userPlan === 'free' && !buildNudgeDismissed && (
                    <div style={{ marginTop:10, padding:'12px 14px', borderRadius:10, border:'1px solid rgba(14,165,233,0.18)', background:'linear-gradient(135deg,rgba(14,165,233,0.06),rgba(14,165,233,0.02))' }}>
                      <div style={{ display:'flex', alignItems:'flex-start', justifyContent:'space-between', gap:8 }}>
                        <div>
                          <div style={{ fontSize:12, fontWeight:700, color:'var(--app-accent)', marginBottom:4 }}>Build more, faster.</div>
                          <div style={{ fontSize:12, color:'var(--ide-text2)', lineHeight:1.5 }}>
                            You're on free — {credits} credit{credits === 1 ? '' : 's'} left. Go annual from {creditsCurrency === 'INR' ? '₹399/mo' : '$23/mo'} and <span style={{ color:'var(--app-ok)', fontWeight:700 }}>save 20%</span> — {PLAN_FACTS.starter.credits} credits/mo.
                          </div>
                        </div>
                        <button onClick={() => setBuildNudgeDismissed(true)} style={{ background:'none', border:'none', color:'var(--ide-text3)', cursor:'pointer', fontSize:16, lineHeight:1, padding:2, flexShrink:0 }}>×</button>
                      </div>
                      <div style={{ display:'flex', gap:8, marginTop:10 }}>
                        <button
                          onClick={() => { track('editor_post_build_nudge_upgrade_clicked', { billing: 'annual' }); setUpgradeTrigger('nudge'); setUpgradeModalOpen(true); }}
                          style={{ fontSize:12, fontWeight:700, padding:'6px 14px', borderRadius:7, border:'none', background:'linear-gradient(135deg,var(--app-accent),var(--app-violet))', color:'var(--app-on-solid)', cursor:'pointer', fontFamily:'inherit' }}
                        >Upgrade — Save 20%</button>
                        <button
                          onClick={() => setBuildNudgeDismissed(true)}
                          style={{ fontSize:12, padding:'6px 14px', borderRadius:7, border:'1px solid color-mix(in srgb, var(--app-text) 10%, transparent)', background:'transparent', color:'var(--ide-text3)', cursor:'pointer', fontFamily:'inherit' }}
                        >Maybe later</button>
                      </div>
                    </div>
                  )}
                  {/* Proactive version of the out-of-credits moment below —
                      fires while the balance is just getting low (10% of the
                      plan's monthly allotment, floor 5), before a message
                      actually fails. Suppressed when the free-plan nudge above
                      is already showing for this same message so the two
                      don't stack. */}
                  {msg.status === 'done' && msg.id === lastBuildMsgId && !lowCreditNudgeDismissed
                    && !(userPlan === 'free' && !buildNudgeDismissed)
                    && credits > 0
                    && credits <= Math.max(5, Math.round((PLAN_FACTS[userPlan as keyof typeof PLAN_FACTS]?.credits ?? PLAN_FACTS.free.credits) * 0.1))
                    && (
                    <div style={{ marginTop:10, padding:'12px 14px', borderRadius:10, border:'1px solid rgba(249,115,22,0.2)', background:'linear-gradient(135deg,rgba(249,115,22,0.07),rgba(249,115,22,0.02))' }}>
                      <div style={{ display:'flex', alignItems:'flex-start', justifyContent:'space-between', gap:8 }}>
                        <div>
                          <div style={{ fontSize:12, fontWeight:700, color:'var(--app-warn)', marginBottom:4 }}>Running low on credits.</div>
                          <div style={{ fontSize:12, color:'var(--ide-text2)', lineHeight:1.5 }}>
                            Only {credits} credit{credits === 1 ? '' : 's'} left — top up now so your next message doesn't get blocked mid-build.
                          </div>
                        </div>
                        <button onClick={() => setLowCreditNudgeDismissed(true)} style={{ background:'none', border:'none', color:'var(--ide-text3)', cursor:'pointer', fontSize:16, lineHeight:1, padding:2, flexShrink:0 }}>×</button>
                      </div>
                      <div style={{ display:'flex', gap:8, marginTop:10 }}>
                        <button
                          onClick={() => { track('editor_low_credit_nudge_upgrade_clicked'); setUpgradeTrigger('low-credit'); setUpgradeModalOpen(true); fetchNextFeatureSuggestions(); }}
                          style={{ fontSize:12, fontWeight:700, padding:'6px 14px', borderRadius:7, border:'none', background:'linear-gradient(135deg,var(--app-warn),#ea580c)', color:'var(--app-on-solid)', cursor:'pointer', fontFamily:'inherit' }}
                        >Top up →</button>
                        <button
                          onClick={() => setLowCreditNudgeDismissed(true)}
                          style={{ fontSize:12, padding:'6px 14px', borderRadius:7, border:'1px solid color-mix(in srgb, var(--app-text) 10%, transparent)', background:'transparent', color:'var(--ide-text3)', cursor:'pointer', fontFamily:'inherit' }}
                        >Maybe later</button>
                      </div>
                    </div>
                  )}
                  {(msg.status === 'done' || msg.status === 'error') && (
                    <div style={{ marginTop:5, display:'flex', gap:4 }}>
                      <button
                        onClick={() => handleCopyMessage(msg.id, msg.content)}
                        className="wy-tap wy-act" aria-label={t('copyMessageTooltip')} title={t('copyMessageTooltip')}
                        style={{ fontSize: 12, padding:'2px 7px', borderRadius:5, border:'1px solid var(--ide-border)', background:'transparent', color: copiedMessageId === msg.id ? 'var(--ide-green)' : 'var(--ide-text3)', cursor:'pointer', fontWeight:600 }}
                      >
                        {copiedMessageId === msg.id ? '✓ ' + tc('copied') : tc('copy')}
                      </button>
                      {msg.status === 'error' && msg.retryPrompt && !isGenerating && (
                        <button
                          onClick={() => handleRetry(msg.id)}
                          className="wy-tap wy-act" aria-label={t('retryMessageTooltip')} title={t('retryMessageTooltip')}
                          style={{ fontSize: 12, padding:'2px 7px', borderRadius:5, border:'1px solid var(--ide-border)', background:'transparent', color:'var(--ide-text3)', cursor:'pointer', fontWeight:600, display:'flex', alignItems:'center', gap:3 }}
                        >
                          <svg width="9" height="9" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"><path d="M3 12a9 9 0 1 0 3-6.7"/><path d="M3 3v5h5"/></svg>
                          {tc('retry')}
                        </button>
                      )}
                      {msg.status === 'done' && (
                        <span role="group" aria-label="Rate this response" style={{ display:'inline-flex', gap:4, marginLeft:'auto' }}>
                          {(['up','down'] as const).map(v => (
                            <button key={v} type="button" className="wy-tap wy-act" aria-pressed={feedback[msg.id] === v}
                              aria-label={v === 'up' ? 'Good response' : 'Needs work'} title={v === 'up' ? 'Good response' : 'Needs work'}
                              onClick={() => { setFeedback(f => ({ ...f, [msg.id]: f[msg.id] === v ? undefined as unknown as 'up' : v })); if (feedback[msg.id] !== v) track('chat_feedback', { value: v, files: msg.filesChanged?.length ?? 0, projectType: projectType || 'unknown' }); }}
                              style={{ fontSize:12, padding:'2px 7px', borderRadius:5, border:'1px solid var(--ide-border)', background: feedback[msg.id] === v ? 'var(--accent-dim)' : 'transparent', color: feedback[msg.id] === v ? 'var(--ide-text)' : 'var(--ide-text3)', cursor:'pointer', display:'flex', alignItems:'center' }}>
                              <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" style={{ transform: v === 'down' ? 'rotate(180deg)' : undefined }}><path d="M7 10v12"/><path d="M15 5.88 14 10h5.83a2 2 0 0 1 1.92 2.56l-2.33 8A2 2 0 0 1 17.5 22H4a2 2 0 0 1-2-2v-8a2 2 0 0 1 2-2h2.76a2 2 0 0 0 1.79-1.11L12 2a3.13 3.13 0 0 1 3 3.88Z"/></svg>
                            </button>
                          ))}
                        </span>
                      )}
                    </div>
                  )}
                  {msg.id === nextStepMsgId && !isGenerating && !dismissedNext && (
                    <div style={{ marginTop:8, display:'flex', flexWrap:'wrap', gap:6, alignItems:'center' }} role="group" aria-label="Suggested next steps">
                      <span style={{ fontSize:12, color:'var(--ide-text3)' }}>Recommended next:</span>
                      {/* One recommended step, one click: it sends straight away. The edit price is shown before it runs, as for any change. */}
                      {(() => {
                        // What this project still needs to be running with real customers, worked out from its own files. Once everything
                        // that applies is done, the older general suggestion takes over.
                        const live = useEditorStore.getState().files as Record<string, { content?: string }>;
                        const route = day100Path({ projectType, files: live, published: !!project?.deployed_url, copyTaken: copyWasTaken(resolvedProjectId) });
                        const step = route.next;
                        const label = step ? step.title : nextStepsFor(projectType, hasSignIn(live), /<form/.test(codeText(live)))[0];
                        if (!label) return null;
                        return (
                          <>
                            <button key={label} type="button" title={step?.why} onClick={() => {
                                track('chat_next_step_picked', { label, projectType: projectType || 'unknown', step: step?.id ?? 'general' });
                                if (step) {
                                  const a = step.action;
                                  if (a.kind === 'supabase') { window.dispatchEvent(new CustomEvent('wyber-open-supabase')); return; }
                                  if (a.kind === 'tab') { window.dispatchEvent(new CustomEvent('wyber-open-panel-tab', { detail: a.tab })); return; }
                                  if (a.kind === 'publish') { window.dispatchEvent(new Event('wyber-open-publish')); return; }
                                  setInput(a.text);
                                } else {
                                  if (label === 'Add sign-in and user accounts') { window.dispatchEvent(new CustomEvent('wyber-open-supabase')); return; }
                                  setInput(label);
                                }
                                setDismissedNext(true);
                                setTimeout(() => (document.querySelector('[data-send-button]') as HTMLButtonElement | null)?.click(), 120);
                              }}
                              style={{ fontSize:12, fontWeight:700, padding:'6px 14px', borderRadius:999, border:'none', background:'var(--app-accent)', color:'var(--app-on-solid)', cursor:'pointer', fontFamily:'var(--font-sans)' }}>{label} →</button>
                            {step && <span style={{ fontSize:11.5, color:'var(--ide-text3)', flexBasis:'100%' }}>{step.why} <span style={{ opacity:0.8 }}>({route.done} of {route.total} done)</span></span>}
                          </>
                        );
                      })()}
                      {projectType !== 'mobile' && heroImageUrl && (
                        <button type="button" disabled={heroStage === 'busy'}
                          onClick={() => { if (heroStage === 'confirm') void upgradeHero(); else { setHeroStage('confirm'); track('hero_upgrade_offer_clicked', { projectType: projectType || 'unknown' }); } }}
                          style={{ fontSize:12, fontWeight:700, padding:'6px 14px', borderRadius:999, border:'1px solid var(--app-accent)', background: heroStage === 'confirm' ? 'var(--app-accent)' : 'transparent', color: heroStage === 'confirm' ? 'var(--app-on-solid)' : 'var(--app-accent)', cursor: heroStage === 'busy' ? 'wait' : 'pointer', fontFamily:'var(--font-sans)' }}>
                          {heroStage === 'busy' ? 'Creating your hero…' : heroStage === 'confirm' ? `Confirm: spend ${heroCost} credits` : `✨ Premium hero image · ${heroCost} credits`}
                        </button>
                      )}
                      {databaseOffer && (
                        <button type="button" title="Right now this app forgets what people enter when the page reloads, and other people cannot see it. A database fixes that."
                          onClick={() => { track('database_offer_clicked', { projectType: projectType || 'unknown' }); window.dispatchEvent(new CustomEvent('wyber-open-supabase')); }}
                          style={{ fontSize:12, fontWeight:700, padding:'6px 14px', borderRadius:999, border:'1px solid var(--app-warn)', background:'transparent', color:'var(--app-warn)', cursor:'pointer', fontFamily:'var(--font-sans)' }}>Save your data: connect a database</button>
                      )}
                      {developerView && (
                        <button type="button" onClick={() => window.dispatchEvent(new CustomEvent('wyber-open-panel-tab', { detail: 'actions' }))}
                          style={{ fontSize:12, fontWeight:700, padding:'6px 14px', borderRadius:999, border:'1px solid var(--ide-border)', background:'transparent', color:'var(--ide-text2)', cursor:'pointer', fontFamily:'var(--font-sans)' }}>Run checks</button>
                      )}
                      {heroNote && <span role="status" style={{ fontSize:12, color:'var(--ide-text3)' }}>{heroNote}</span>}
                      <button type="button" className="wy-tap" aria-label="Hide suggestions" onClick={() => setDismissedNext(true)}
                        style={{ background:'none', border:'none', color:'var(--ide-text3)', cursor:'pointer', fontSize:14, lineHeight:1, padding:0 }}>×</button>
                    </div>
                  )}
                  {/* Highest-intent upsell moment: they just tried to build and
                      got blocked by credits. A plain error bubble was a dead
                      end here — this is the one place a free user is guaranteed
                      to see, mid-session, right after wanting to do more. */}
                  {msg.simpleBuildOffer && (
                    <button
                      disabled={isGenerating}
                      onClick={() => {
                        const offer = msg.simpleBuildOffer!;
                        track('editor_simple_build_chosen', { maxFiles: offer.maxFiles, cost: offer.cost });
                        updateMessage(msg.id, { simpleBuildOffer: undefined });
                        runAgenticBuild(offer.prompt, null, offer.paletteId, { maxFiles: offer.maxFiles, echoedUser: true });
                      }}
                      style={{ marginTop:8, marginRight:8, display:'inline-flex', alignItems:'center', gap:6, fontSize:12, fontWeight:700, padding:'7px 13px', borderRadius:8, border:'1px solid rgba(34,197,94,0.35)', background:'linear-gradient(135deg, rgba(34,197,94,0.16), rgba(34,197,94,0.06))', color:'var(--app-ok)', cursor: isGenerating ? 'default' : 'pointer', opacity: isGenerating ? 0.5 : 1, fontFamily:'inherit' }}
                    >
                      Build simpler version · {msg.simpleBuildOffer.cost} credits →
                    </button>
                  )}
                  {msg.status === 'error' && msg.content.includes('Not enough credits') && (
                    <button
                      onClick={() => { track('editor_out_of_credits_upgrade_clicked'); setUpgradeTrigger('out-of-credits'); setUpgradeModalOpen(true); fetchNextFeatureSuggestions(); }}
                      style={{ marginTop:8, display:'inline-flex', alignItems:'center', gap:6, fontSize:12, fontWeight:700, padding:'7px 13px', borderRadius:8, border:'1px solid rgba(14,165,233,0.35)', background:'linear-gradient(135deg, rgba(14,165,233,0.16), rgba(14,165,233,0.06))', color:'var(--app-accent)', cursor:'pointer', fontFamily:'inherit' }}
                    >
                      <svg width="12" height="12" viewBox="0 0 24 24" fill="currentColor"><path d="M13 2 3 14h7l-1 8 11-14h-7l1-6z"/></svg>
                      Add credits & keep building →
                    </button>
                  )}
                  {msg.designSuggestion && !dismissedSuggestions.has(msg.id) && (
                    <div style={{ marginTop:6, display:'flex', alignItems:'center', gap:6 }}>
                      <button
                        onClick={() => { setInput(msg.designSuggestion!.prompt); textareaRef.current?.focus(); }}
                        title={t('fillFollowUpTooltip')}
                        style={{ fontSize: 12, padding: '4px 10px', borderRadius: 20, border: '1px solid var(--ide-border)', background: 'transparent', color: 'var(--ide-text2)', cursor: 'pointer', fontFamily: 'var(--font-sans)', whiteSpace: 'nowrap' }}
                        onMouseEnter={e => { (e.currentTarget as HTMLElement).style.color = 'var(--ide-text)'; (e.currentTarget as HTMLElement).style.borderColor = 'rgba(14,165,233,0.4)'; }}
                        onMouseLeave={e => { (e.currentTarget as HTMLElement).style.color = 'var(--ide-text2)'; (e.currentTarget as HTMLElement).style.borderColor = 'var(--ide-border)'; }}
                      >
                        {msg.designSuggestion.label}
                      </button>
                      <button
                        onClick={() => setDismissedSuggestions(prev => new Set(prev).add(msg.id))}
                        title={t('dismissTooltip')}
                        style={{ background:'none', border:'none', color:'var(--ide-text3)', cursor:'pointer', fontSize:14, lineHeight:1, padding:0 }}
                      >
                        ×
                      </button>
                    </div>
                  )}
                  {msg.loopStop && (
                    <AgentFeedBoundary>
                      <LoopStopCard
                        loopStop={msg.loopStop}
                        onRetry={(p) => { setInput(p); textareaRef.current?.focus(); }}
                        onDismiss={() => updateMessage(msg.id, { loopStop: undefined })}
                      />
                    </AgentFeedBoundary>
                  )}
                  {msg.fixOffer && (
                    <AgentFeedBoundary>
                      <FixOfferCard
                        fixOffer={msg.fixOffer}
                        onFix={() => {
                          const offer = msg.fixOffer!
                          updateMessage(msg.id, { fixOffer: undefined })
                          window.dispatchEvent(new CustomEvent('wyber-autofix', {
                            detail: { prompt: offer.prompt, error: offer.error, approved: true },
                          }))
                        }}
                        onDismiss={() => updateMessage(msg.id, { fixOffer: undefined })}
                      />
                    </AgentFeedBoundary>
                  )}
                </div>
              </div>
            )}
          </div>
        ))}

        {/* Fallback build indicator — shows when isGenerating but no streaming bubble exists.
            Shows progressSteps (parallel-agent progress) when present, else the time-based
            buildMsg ticker. A streaming assistant message also renders steps inside its own
            bubble — the !messages.some(streaming) guard prevents double-display. */}
        {isGenerating && !messages.some(m => m.status === 'streaming') && (
          <div style={{ padding:'4px 12px' }}>
            <div style={{ display:'flex', gap:8, alignItems:'flex-start' }}>
              <div style={{ width:22, height:22, borderRadius:6, background:'var(--accent)', display:'flex', alignItems:'center', justifyContent:'center', flexShrink:0, marginTop:2 }}>
                <svg width="11" height="11" viewBox="0 0 32 32" fill="none"><path d="M20 7L11 16L20 25" stroke="white" strokeWidth="2.8" strokeLinecap="round" strokeLinejoin="round"/><path d="M23 11L28 16L23 21" stroke="white" strokeWidth="2.8" strokeLinecap="round" strokeLinejoin="round" opacity="0.4"/></svg>
              </div>
              <div style={{ flex:1, paddingTop:3 }}>
                {progressSteps.length > 0
                  ? <div style={{ display:'flex', flexDirection:'column', gap:3 }}>
                      {progressSteps.map((step, i) => {
                        const isLast = i === progressSteps.length - 1;
                        return (
                          <span key={i} style={{ display:'flex', alignItems:'center', gap:6, fontSize: 12, color: isLast ? 'var(--ide-text2)' : 'var(--ide-text3)' }}>
                            {isLast
                              ? <span style={{ width:9, height:9, borderRadius:'50%', border:'1.5px solid var(--accent)', borderTopColor:'transparent', animation:'spin 0.8s linear infinite', display:'inline-block', flexShrink:0 }}/>
                              : <span style={{ width:9, height:9, borderRadius:'50%', background:'var(--ide-green)', display:'inline-block', flexShrink:0 }}/>
                            }
                            {step}
                          </span>
                        );
                      })}
                      <span style={{ fontSize: 12, color:'var(--ide-text3)', marginTop:1 }}>{elapsed > 0 && `${elapsed}s`}</span>
                    </div>
                  : <div style={{ display:'flex', alignItems:'center', gap:6, paddingTop:2, fontSize:12, color:'var(--ide-text3)' }}>
                      <span style={{ width:10, height:10, borderRadius:'50%', border:'2px solid var(--accent)', borderTopColor:'transparent', animation:'spin 0.8s linear infinite', display:'inline-block' }}/>
                      <span className="ide-shimmer-text">{buildMsg}</span> {elapsed > 0 && `(${elapsed}s)`}
                    </div>
                }
              </div>
            </div>
          </div>
        )}

        {chatThinking && (
          <div style={{ padding:'4px 12px' }}>
            <div style={{ display:'flex', gap:8, alignItems:'flex-start' }}>
              <div style={{ width:22, height:22, borderRadius:6, background:'var(--accent)', display:'flex', alignItems:'center', justifyContent:'center', flexShrink:0, marginTop:2 }}>
                <svg width="11" height="11" viewBox="0 0 32 32" fill="none"><path d="M20 7L11 16L20 25" stroke="white" strokeWidth="2.8" strokeLinecap="round" strokeLinejoin="round"/><path d="M23 11L28 16L23 21" stroke="white" strokeWidth="2.8" strokeLinecap="round" strokeLinejoin="round" opacity="0.4"/></svg>
              </div>
              <div style={{ display:'flex', alignItems:'center', gap:6, paddingTop:5, fontSize:12, color:'var(--ide-text3)' }}>
                <span style={{ width:10, height:10, borderRadius:'50%', border:'2px solid var(--accent)', borderTopColor:'transparent', animation:'spin 0.8s linear infinite', display:'inline-block' }}/>
                <span className="ide-shimmer-text">{t('thinkingLabel')}</span>
              </div>
            </div>
          </div>
        )}
        <div ref={messagesEndRef} />
      </div>
      {showJump && (
        <button type="button" onClick={jumpToLatest} className="wy-jump wy-tap" aria-label="Jump to latest message">
          <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><line x1="12" y1="5" x2="12" y2="19"/><polyline points="19 12 12 19 5 12"/></svg>
          Latest
        </button>
      )}
      </div>

      {/* Attached files */}
      {attachedFiles.length > 0 && (
        <div style={{ margin:'0 12px', display:'flex', flexWrap:'wrap', gap:6, flexShrink:0 }}>
          {attachedFiles.map(f => (
            <div key={f.localId} style={{ padding:'6px 8px', background:'var(--bg-elevated)', borderRadius:8, border:'1px solid var(--accent-dim)', display:'flex', alignItems:'center', gap:8, maxWidth:220 }}>
              {f.kind === 'image' && attachedImage?.name === f.name
                ? <img src={attachedImage.dataUrl} alt="" style={{ width:32, height:32, objectFit:'cover', borderRadius:5, flexShrink:0 }} />
                : <span style={{ fontSize:18, flexShrink:0 }}>{f.kind === 'image' ? '🖼' : f.kind === 'pdf' ? '📕' : f.kind === 'text' && /\.xlsx?$/i.test(f.name) ? '📊' : f.kind === 'text' ? '📄' : '📎'}</span>}
              <div style={{ minWidth:0 }}>
                <div style={{ fontSize:12, color:'var(--text-primary)', fontWeight:500, overflow:'hidden', textOverflow:'ellipsis', whiteSpace:'nowrap' }}>{f.name}</div>
                <div style={{ fontSize: 12, color:'var(--text-muted)' }}>{f.uploading ? t('uploadingLabel') : f.kind === 'image' ? t('imageLabel') : f.kind === 'pdf' ? t('pdfReadLabel') : f.kind === 'text' && /\.xlsx?$/i.test(f.name) ? t('spreadsheetReadLabel') : f.kind === 'text' ? t('docReadLabel') : t('attachedLabel')}</div>
              </div>
              {IMAGE_MARKUP_ON && f.kind === 'image' && attachedImage?.name === f.name && (
                <ImageMarkup src={attachedImage.dataUrl} onDone={dataUrl => setAttachedImage({ ...attachedImage, dataUrl, base64: dataUrl.split(',')[1], mimeType: 'image/jpeg' })} />
              )}
              <button onClick={() => removeAttachedFile(f.localId)} style={{ background:'none', border:'none', color:'var(--text-muted)', cursor:'pointer', fontSize:16, flexShrink:0, lineHeight:1 }}>×</button>
            </div>
          ))}
        </div>
      )}

      {/* Input */}
      <div className="ed-composer" style={{ padding:'10px 14px 16px', borderTop:'none', background:'transparent', flexShrink:0 }}>
        <AgentFeedBoundary>
          <PluginTray phone={projectType === 'mobile'} projectId={resolvedProjectId} onAsk={request => { setInput(request); textareaRef.current?.focus(); }} />
        </AgentFeedBoundary>
        <div style={{ background:'var(--bg-elevated)', borderRadius:22, border:`1px solid ${input.trim() ? 'color-mix(in srgb, var(--app-accent) 55%, transparent)' : 'var(--ide-border)'}`, boxShadow: input.trim() ? '0 0 0 4px var(--app-accent-soft)' : 'none', overflow:'visible', position:'relative', transition:'border-color 0.15s', display:'flex', flexDirection:'column' }}>{mentionQuery !== null && (
            <FileMentionDropdown
              query={mentionQuery}
              files={Object.keys(files ?? {})}
              onSelect={(path) => {
                const base = path.split('/').pop() || path;
                setInput(prev => prev.replace(/@[\w./-]*$/, base + ' '));
                setMentionQuery(null);
                textareaRef.current?.focus();
              }}
              onClose={() => setMentionQuery(null)}
            />
          )}
          {resolvedProjectId && projectType === 'website' && (
            <AgentFeedBoundary>
              <WebsiteLaunchChecklist projectId={resolvedProjectId} />
            </AgentFeedBoundary>
          )}
          {/* Smart prompt suggestions — show contextual chips when input is empty */}
          {!input && !isGenerating && !pendingGenArgs && !pendingPlan && !pendingPlanOffer && credits > 0 && messages.length > 0 && (
            <div style={{ display: 'flex', gap: 4, padding: '6px 10px 0', flexWrap: 'wrap' }}>
              {(Object.keys(files).length > 2 || hasGeneratedFiles
                ? [
                    ...(wyberCloudConnected || wyberCloudCreationPaused() ? [] : [{ label: t('quickActionAddWyberCloud'), action: 'openCloud' as const }]),
                    { label: t('quickActionDarkMode'), prompt: 'Add a dark/light mode toggle with persistent theme. Use CSS variables for all colors.' },
                    ...(supabaseConnected ? [] : [{ label: t('quickActionConnectSupabase'), action: 'openSupabase' as const }]),
                    { label: t('quickActionAddSettings'), prompt: 'Add a Settings page with profile info, notification preferences, and theme toggle.' },
                    // A phone app has one screen size to fit; "make responsive" means nothing there.
                    ...(projectType === 'mobile' ? [] : [{ label: t('quickActionMakeResponsive'), prompt: 'Make the entire app fully responsive. Mobile-first layout, collapsible sidebar, stacked cards on small screens.' }]),
                  ]
                : [
                    { label: t('quickActionCrmDashboard'), prompt: 'Build a CRM dashboard with leads table, pipeline columns, and KPI cards.' },
                    { label: t('quickActionSaasLanding'), prompt: 'Build a modern SaaS landing page with hero, features, pricing, and CTA sections.' },
                    { label: t('quickActionProjectManager'), prompt: 'Build a project management app with Kanban board, task details, and team view.' },
                    { label: t('quickActionEcommerceStore'), prompt: 'Build an e-commerce store with product grid, shopping cart, and checkout flow.' },
                  ]
              ).slice(0, 4).map(s => {
                const isWyberCloud = 'action' in s && s.action === 'openCloud';
                return (
                <button
                  key={s.label}
                  onClick={() => {
                    if (isWyberCloud) {
                      window.dispatchEvent(new CustomEvent('wyber-open-panel-tab', { detail: 'database' })); // 'database' is WyberCloud (free); 'cloud' is the bring-your-own Supabase form
                    } else if ('action' in s && s.action === 'openSupabase') {
                      window.dispatchEvent(new CustomEvent('wyber-open-supabase'));
                    } else if ('prompt' in s) {
                      setInput(s.prompt);
                      textareaRef.current?.focus();
                    }
                  }}
                  style={isWyberCloud ? {
                    fontSize: 12.5, padding: '6px 13px', borderRadius: 999, cursor: 'pointer', fontFamily: 'var(--font-sans)',
                    transition: 'all 0.15s', whiteSpace: 'nowrap', border: '1px solid transparent',
                    background: 'linear-gradient(135deg, var(--app-accent), #2563eb)', color: 'var(--app-on-solid)', fontWeight: 600,
                  } : {
                    fontSize: 12.5, padding: '6px 13px', borderRadius: 999, border: '1px solid var(--ide-border)', background: 'transparent', color: 'var(--ide-text2)', cursor: 'pointer', fontFamily: 'var(--font-sans)', transition: 'all 0.15s', whiteSpace: 'nowrap',
                  }}
                  onMouseEnter={e => { if (!isWyberCloud) { (e.target as HTMLElement).style.borderColor = 'var(--app-accent)'; (e.target as HTMLElement).style.color = 'var(--app-accent)'; } else { (e.target as HTMLElement).style.opacity = '0.9'; } }}
                  onMouseLeave={e => { if (!isWyberCloud) { (e.target as HTMLElement).style.borderColor = 'var(--ide-border)'; (e.target as HTMLElement).style.color = 'var(--ide-text3)'; } else { (e.target as HTMLElement).style.opacity = '1'; } }}
                >{s.label}</button>
                );
              })}
            </div>
          )}
          {socialStudioOffered() && hasGeneratedFiles && (
            <div style={{ margin: '8px 10px 0', display: 'flex', gap: 6, flexWrap: 'wrap' }}>
              {([['social', 'Social media'], ['competitors', 'Competitor watch']] as const).map(([view, label]) => (
                <button key={view} type="button" className="app-btn app-sm app-secondary" onClick={() => openSocial(view)}>
                  {label}
                </button>
              ))}
            </div>
          )}
          {RESEARCH_ON && !hasGeneratedFiles && <BusinessResearch onUse={setInput} />}
          {registerPhotoOffered() && !hasGeneratedFiles && (
            <ErrorBoundary fallbackMessage="Starting from a register is unavailable right now."><RegisterStart /></ErrorBoundary>
          )}
          <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'flex-start' }}>
            {ASKED_CHECK_ON && <AskedCheck onFix={setInput} />}
            {GOAL_LOOP_ON && hasGeneratedFiles && <GoalLoop />}
            {HELPERS_ON && hasGeneratedFiles && <CheckEverything projectId={projectId ?? ''} asked={messages.filter(m => m.role === 'user').map(m => m.content).slice(-1)[0] ?? ''} />}
            {MUST_KEEP_ON && <MustKeep onFix={setInput} />}
            <DoneAlert />
            <SavedRequests asked={messages.filter(m => m.role === 'user').map(m => m.content)} onPick={text => setInput(prev => prev ? `${prev}\n${text}` : text)} />
          </div>
          {queued.map((text, i) => (
            <div key={`${i}:${text}`} style={{ display:'flex', alignItems:'flex-start', gap:8, margin:'8px 10px 0', padding:'6px 10px', borderRadius:8, background:'var(--bg-overlay)', border:'1px solid var(--ide-border)', fontSize: 12, color:'var(--ide-text2)' }}>
              <span style={{ flexShrink:0, color:'var(--accent)', fontWeight:600 }}>{i === 0 ? t('queueNext') : t('queueThen').replace('{n}', String(i + 1))}</span>
              <span style={{ flex:1, minWidth:0, whiteSpace:'pre-wrap', wordBreak:'break-word', maxHeight:54, overflow:'hidden' }}>{text}</span>
              <button onClick={() => { setInput(prev => prev ? `${text}\n${prev}` : text); setQueued(q => q.filter((_, j) => j !== i)); }} className="wy-tap" aria-label={t('queueEdit')} title={t('queueEdit')}
                style={{ flexShrink:0, background:'none', border:'none', color:'var(--ide-text3)', cursor:'pointer', fontSize: 12, padding:0 }}>{t('queueEditWord')}</button>
              {STEER_ON && isGenerating && <button type="button" onClick={() => addToBuild(i, text)} className="wy-tap" style={{ flexShrink:0, background:'none', border:'none', color:'var(--accent)', cursor:'pointer', fontSize: 12, fontWeight:600, padding:0 }}>Add to this build</button>}
              {SEND_NOW_ON && isGenerating && <button type="button" onClick={() => sendNow(i)} className="wy-tap" style={{ flexShrink:0, background:'none', border:'none', color:'var(--accent)', cursor:'pointer', fontSize: 12, fontWeight:600, padding:0 }}>{t('queueSendNow')}</button>}
              <button onClick={() => setQueued(q => q.filter((_, j) => j !== i))} className="wy-tap" aria-label={t('queueRemove')} title={t('queueRemove')}
                style={{ flexShrink:0, background:'none', border:'none', color:'var(--ide-text3)', cursor:'pointer', fontSize:13, lineHeight:1, padding:0 }}>&times;</button>
            </div>
          ))}
          {TOOL_OFFER_ON && toolsNamed(input, connectors.map(c => c.service)).map(tool => (
            <button key={tool.id} type="button" className="wy-tap" onClick={() => window.dispatchEvent(new CustomEvent('wyber-open-panel-tab', { detail: 'connectors' }))}
              style={{ margin:'8px 0 0 12px', background:'none', border:'1px solid var(--ide-border)', borderRadius:999, color:'var(--ide-text2)', cursor:'pointer', fontSize: 12, padding:'3px 10px' }}>Connect {tool.name}</button>
          ))}
          <textarea
            ref={textareaRef} value={input} aria-label="Message WyberAi" className="wy-chat-input" enterKeyHint="send"
            onChange={e => {
              const v = e.target.value;
              setInput(v);
              const m = v.slice(0, e.target.selectionStart).match(/@([\w./-]*)$/);
              setMentionQuery(m ? m[1] : null);
            }}
            onKeyDown={handleKeyDown}
            onPaste={handlePaste}
            placeholder={credits <= 0 && !freeFirst ? t('noCreditsPlaceholder') : planMode ? t('planModePlaceholder') : pendingGenArgs ? (developerView ? t('pendingKeysPlaceholder') : PLAIN_CHAT_KEYS.placeholder) : isGenerating ? 'Type your next change — it runs as soon as this one finishes' : t('defaultPlaceholder')}
            disabled={!!pendingPlan || !!pendingGenArgs || !!pendingPlanOffer}
            rows={1}
            style={{ width:'100%', border:'none', outline:'none', background:'transparent', resize:'none', padding:'10px 12px 6px', fontFamily:'var(--font-sans)', fontSize:13, color:'var(--ide-text)', lineHeight:1.55, minHeight:44, maxHeight:160, overflowY:'auto', letterSpacing:'-0.01em' }}
          />
          <div style={{ display:'flex', alignItems:'center', justifyContent:'space-between', padding:'5px 8px 7px', gap: 6 }}>
            <div style={{ display:'flex', gap:4, alignItems:'center', flex: 1 }}>
              <input ref={fileInputRef} type="file" multiple style={{ display:'none' }} onChange={e => { Array.from(e.target.files || []).forEach(handleFile); e.target.value=''; }} />
              <button type="button" className="wy-tap" aria-label={t('attachFilesTooltip')} onClick={() => fileInputRef.current?.click()} title={t('attachFilesTooltip')}
                style={{ background:'none', border:'none', color:'var(--ide-text3)', cursor:'pointer', padding:'3px 5px', borderRadius:5, transition:'var(--t)', display:'flex', alignItems:'center' }}>
                <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d="M21.44 11.05l-9.19 9.19a6 6 0 01-8.49-8.49l9.19-9.19a4 4 0 015.66 5.66l-9.2 9.19a2 2 0 01-2.83-2.83l8.49-8.48"/></svg>
              </button>
              <VoiceBuildButton
                size={24}
                surface="editor"
                showType={false}
                disabled={isGenerating}
                onConfirm={({ prompt }) => setInput(prev => prev ? prev + ' ' + prompt : prompt)}
              />
              {/* Cost estimate — Haiku only */}
              {(() => {
                const est = creditCost(isFirstBuild ? 'web-build' : 'small-edit', 'fast');
                return (
                  <span title={t('costEstimateTooltip')} style={{ fontSize: 12, padding:'2px 7px', borderRadius:5, border:'1px solid var(--ide-border)', background:'transparent', color:'var(--ide-text3)', fontFamily:'var(--font-sans)', letterSpacing:'-0.01em', display:'inline-flex', alignItems:'center', gap:3 }}>
                    {freeFirst ? 'Free first build' : `~${est}cr`}
                  </span>
                );
              })()}
            </div>
            {(() => {
            // Mid-run with text typed, the button queues it (it used to be the
            // Stop button, so "send" killed the running build instead).
            const showStop = isGenerating && !input.trim();
            return (
            <button
              onClick={showStop ? handleStop : isGenerating ? () => { const text = input.trim(); setQueued(q => addToQueue(q, text)); setInput(''); } : handleSend}
              data-send-button="true" type="button" className="wy-tap wy-send"
              aria-label={showStop ? t('stopGeneratingTooltip') : isGenerating ? 'Queue this message' : 'Send message'}
              title={showStop ? t('stopGeneratingTooltip') : isGenerating ? 'Queue — runs when this one finishes' : undefined}
              disabled={!isGenerating && ((!input.trim() && !attachedImage && attachedFiles.length === 0) || !!pendingPlan || !!pendingGenArgs || !!pendingPlanOffer)}
              style={{
                width: 30, height: 30, borderRadius: 8, border: 'none', flexShrink: 0,
                background: showStop ? 'var(--ide-red)' : (!input.trim() && !attachedImage && attachedFiles.length === 0) ? 'var(--bg-overlay)' : 'var(--accent)',
                color: showStop ? 'var(--app-on-solid)' : (!input.trim() && !attachedImage && attachedFiles.length === 0) ? 'var(--ide-text3)' : 'var(--app-on-solid)',
                cursor: showStop ? 'pointer' : (!input.trim() && !attachedImage && attachedFiles.length === 0) ? 'not-allowed' : 'pointer',
                boxShadow: !showStop && (input.trim() || attachedImage || attachedFiles.length > 0) ? '0 0 12px var(--brand-glow, rgba(14,165,233,0.35))' : 'none',
                display: 'flex', alignItems: 'center', justifyContent: 'center',
                transition: 'background var(--brand-dur-fast, 0.15s) var(--brand-ease, ease), box-shadow var(--brand-dur-base, 0.24s) var(--brand-ease, ease), transform var(--brand-dur-fast, 0.15s) var(--brand-ease-spring, ease)',
                transform: !showStop && (input.trim() || attachedImage || attachedFiles.length > 0) ? 'scale(1.05)' : 'scale(1)',
              }}
            >
              {showStop
                ? <svg width="11" height="11" viewBox="0 0 24 24" fill="currentColor"><rect x="5" y="5" width="14" height="14" rx="2"/></svg>
                : <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"><line x1="12" y1="19" x2="12" y2="5"/><polyline points="5 12 12 5 19 12"/></svg>
              }
            </button>
            );
            })()}
          </div>
        </div>
      </div>
      <UpgradeModal
        open={upgradeModalOpen}
        onClose={() => setUpgradeModalOpen(false)}
        currency={creditsCurrency}
        trigger={upgradeTrigger}
        currentPlan={userPlan}
        projectName={project?.name}
        suggestions={nextFeatureSuggestions ?? undefined}
        suggestionsLoading={suggestionsLoading}
      />
    </div>
  );
}
