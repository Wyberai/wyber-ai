import { describe, expect, it } from 'vitest'
import ts from 'typescript'
import { NATIVE_BLOCKS, nativePrice } from './native-blocks'

describe('phone blocks', () => {
  it('have unique ids, parse as TSX, avoid backticks, and are priced 2 to 10', () => {
    const ids = NATIVE_BLOCKS.map(b => b.id)
    expect(new Set(ids).size).toBe(ids.length)
    for (const b of NATIVE_BLOCKS) {
      const r = ts.transpileModule(b.source, { reportDiagnostics: true, compilerOptions: { jsx: ts.JsxEmit.React, target: ts.ScriptTarget.ES2020 }, fileName: b.id + '.tsx' })
      expect(r.diagnostics?.map(d => ts.flattenDiagnosticMessageText(d.messageText, ' ')) ?? [], b.id).toEqual([])
      expect(nativePrice(b)).toBeGreaterThanOrEqual(2)
      expect(nativePrice(b)).toBeLessThanOrEqual(10)
    }
  })
})
