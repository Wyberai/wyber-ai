import { describe, expect, it } from 'vitest'
import { missingComponents } from './missing-names'

const check = (code: string) => missingComponents({ 'src/App.tsx': code }).map(m => m.name)

describe('components used but never brought in', () => {
  it('finds one that was not imported', () => {
    expect(check('import { User } from "lucide-react"\nexport default () => <div><ShieldCheck size={2} /><User /></div>')).toEqual(['ShieldCheck'])
    expect(check('export default () => <Card>hello</Card>')).toEqual(['Card'])
  })

  it('leaves alone everything that is declared somehow', () => {
    for (const code of [
      'import Card from "./Card"\nexport default () => <Card />',
      'function Row() { return null }\nexport default () => <Row />',
      'export default ({ icon: Icon }) => <Icon />',
      'const [first, Second] = parts\nexport default () => <Second />',
      'const [x] = useState<User>()\nconst f = <T,>(v: T) => v',
      'const help = "<Name> goes here"\n// <Ghost />\nexport default () => <p>{help}</p>',
    ]) expect(check(code)).toEqual([])
  })

  it('only looks at screen files', () => {
    expect(missingComponents({ 'src/a.ts': 'const a = x as unknown as <Thing >' })).toEqual([])
  })
})
