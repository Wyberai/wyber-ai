// A private test copy: the project as it is now, built and kept at an address only someone holding it can find, while the published app stays as it was.
// The address carries a signature made for that project; the stored file is named by it too, so neither can be guessed.
import { internalSecret, signParams, verifyParams } from './internal-auth'

export const TEST_BUCKET = 'published-apps'
export const testKey = (projectId: string) => (internalSecret() ? signParams({ projectId, use: 'test-link' }) : null)
export const validTestKey = (projectId: string, key: string) => !!internalSecret() && verifyParams({ projectId, use: 'test-link' }, key)
export const testPath = (projectId: string, key: string) => `test-links/${projectId}/${key}.html`
export const testUrl = (appUrl: string, projectId: string, key: string) => `${appUrl.replace(/\/$/, '')}/try/${projectId}/${key}`
export const isProjectId = (v: string) => /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(v)
