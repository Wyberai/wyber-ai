import { describe, expect, it } from 'vitest'
import { demoFileName, demoType } from './demo-record'

describe('demo recording', () => {
  it('picks a format the browser has and names the file after the project', () => {
    expect(demoType(t => t.startsWith('video/webm'))).toBe('video/webm;codecs=vp9')
    expect(demoType(() => false)).toBe('')
    expect(demoFileName('ZZ local test (delete me)', 'video/webm')).toBe('ZZ-local-test-delete-me-demo.webm')
    expect(demoFileName('***', 'video/mp4;codecs=avc1')).toBe('app-demo.mp4')
  })
})
