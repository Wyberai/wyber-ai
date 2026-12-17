import { PROJECT_FILE_NAMES, PROJECT_FILES_DIR } from '@/lib/project-files/build'
import { readScoreDoc, type ReadScore } from '@/lib/launch-pack/read-score'

/**
 * What an AI agent can ask a project for in one call: which of the 23 project files exist, the build score, and the
 * headline counts of the launch checklist and the security notes. Read only. Everything is read back from the files the
 * build wrote; nothing is recomputed, so the answer is exactly what the person sees in the editor.
 */

type FileVal = string | { content?: string } | null | undefined
const text = (v: FileVal): string => (typeof v === 'string' ? v : (v?.content ?? ''))

export interface Headline { checked: number; problems: number; forYou: number; notApplicable: number }

/** "**15 checked in the code, 0 problems found, 11 for you to do, 3 not applicable.**" back into numbers. */
export function readHeadline(md: string | undefined): Headline | null {
  if (!md) return null
  const m = /\*\*(\d+) checked in the code, (\d+) problems? found, (\d+) for you to do, (\d+) not applicable\.\*\*/.exec(md)
  return m ? { checked: +m[1], problems: +m[2], forYou: +m[3], notApplicable: +m[4] } : null
}

export interface ProjectReport {
  projectFiles: { total: number; present: string[]; missing: string[] }
  legalDrafts: { privacy: boolean; terms: boolean }
  score: ReadScore | null
  launchChecklist: Headline | null
  securityNotes: Headline | null
  note: string
}

export function buildProjectReport(files: Record<string, FileVal>): ProjectReport {
  const has = (p: string) => text(files[p]).trim().length > 0
  const present = PROJECT_FILE_NAMES.filter(n => has(PROJECT_FILES_DIR + n))
  return {
    projectFiles: {
      total: PROJECT_FILE_NAMES.length,
      present: present.map(n => PROJECT_FILES_DIR + n),
      missing: PROJECT_FILE_NAMES.filter(n => !present.includes(n)).map(n => PROJECT_FILES_DIR + n),
    },
    legalDrafts: { privacy: has('docs/legal/PRIVACY_POLICY.md'), terms: has('docs/legal/TERMS_OF_SERVICE.md') },
    score: readScoreDoc(text(files['BUILD_SCORE.md'])),
    launchChecklist: readHeadline(text(files['LAUNCH_CHECKLIST.md'])),
    securityNotes: readHeadline(text(files['SECURITY.md'])),
    note: 'Read from the files in the project. The checks read the code only: they are not a security certificate and they do not run the app. Read the files with read_file for the detail.',
  }
}
