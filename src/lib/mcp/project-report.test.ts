import { describe, it, expect } from 'vitest'
import { buildProjectReport, readHeadline } from './project-report'
import { PROJECT_FILE_NAMES, PROJECT_FILES_DIR } from '@/lib/project-files/build'

describe('the project report an AI agent can ask for', () => {
  it('there are 23 project files, as promised', () => {
    expect(PROJECT_FILE_NAMES.length).toBe(23)
  })

  it('reads the headline counts back from the checklist text', () => {
    expect(readHeadline('x\n**15 checked in the code, 0 problems found, 11 for you to do, 3 not applicable.**\ny')).toEqual({ checked: 15, problems: 0, forYou: 11, notApplicable: 3 })
    expect(readHeadline('**9 checked in the code, 1 problem found, 10 for you to do, 4 not applicable.**')).toEqual({ checked: 9, problems: 1, forYou: 10, notApplicable: 4 })
    expect(readHeadline('no headline here')).toBeNull()
    expect(readHeadline(undefined)).toBeNull()
  })

  it('lists which files exist and which are missing, with their paths', () => {
    const files: Record<string, { content: string }> = {}
    for (const n of PROJECT_FILE_NAMES.slice(0, 20)) files[PROJECT_FILES_DIR + n] = { content: `# ${n}` }
    files['docs/legal/PRIVACY_POLICY.md'] = { content: 'draft' }
    files[PROJECT_FILES_DIR + PROJECT_FILE_NAMES[20]] = { content: '   ' } // blank counts as missing
    const r = buildProjectReport(files)
    expect(r.projectFiles.total).toBe(23)
    expect(r.projectFiles.present).toHaveLength(20)
    expect(r.projectFiles.missing).toHaveLength(3)
    expect(r.projectFiles.missing[0].startsWith(PROJECT_FILES_DIR)).toBe(true)
    expect(r.legalDrafts).toEqual({ privacy: true, terms: false })
    expect(r.score).toBeNull()
    expect(r.launchChecklist).toBeNull()
  })

  it('reports the score and both headlines when the files are there, accepting plain strings too', () => {
    const r = buildProjectReport({
      'BUILD_SCORE.md': '**87 out of 100.** That meets the 85 we aim for on a first build.',
      'LAUNCH_CHECKLIST.md': '**15 checked in the code, 0 problems found, 9 for you to do, 5 not applicable.**',
      'SECURITY.md': { content: '**7 checked in the code, 0 problems found, 4 for you to do, 13 not applicable.**' },
    })
    expect(r.score?.total).toBe(87)
    expect(r.launchChecklist?.forYou).toBe(9)
    expect(r.securityNotes?.notApplicable).toBe(13)
  })

  it('says plainly that the checks are not a certificate', () => {
    expect(buildProjectReport({}).note).toMatch(/not a security certificate/)
  })
})
