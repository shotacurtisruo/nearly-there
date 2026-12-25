import { expect, mock, test } from 'claude-code/testing'

const MIN = 60e3
const now = new Date(2026, 0, 5, 14, 0).getTime()
const agent = (o: object) => ({
  id: 'a', state: 'working', title: 'Build the booking form', folder: '/w/bakery', project: 'bakery', now: 'Writing calendar.js',
  startedAt: now - 5 * MIN, endedAt: null, waitingSince: null, elapsed: 5 * MIN, helpers: [],
  estimate: { low: 3 * MIN, mid: 8 * MIN, high: 20 * MIN }, ...o,
})
const AGENTS = [
  agent({ helpers: [agent({ id: 'h', title: 'Check small screens', now: 'Using a web browser' })] }),
  agent({ id: 'b', state: 'needs-you', title: 'Plan the newsletter', folder: '/w/news', project: 'news', now: 'Waiting for your answer', waitingSince: now - 2 * MIN, estimate: null }),
  ...[1, 2, 3].map(i => agent({ id: `d${i}`, state: 'done', title: `Old job ${i}`, endedAt: now - i * 60 * MIN, estimate: null, now: null })),
]
const PANE = {
  plugin: 'whats-yo-eta', component: 'Pane', requestId: 'whats-yo-eta',
  props: { title: 'x', isFocused: false, bodyColumns: 50, placement: 'dock', scroll: { offset: 0, bodyRows: 40 }, view: {} },
} as const

function engine(on: any, agents: object[], seen: { opens: number; runs: string[][] }, surfaces = ['desktop']) {
  on('session.surfaces', () => ({ value: surfaces }))
  on('command.register', () => ({ value: { command: 'eta' } }))
  on('ui.open', () => { seen.opens++; return { value: { isPlaced: true } } })
  on('ui.close', () => ({}))
  on('session.start', (_: unknown, e: any) => ({ cwd: e.cwd }))
  mock.store(on)
  const clock = mock.clock(on)
  on('ui.panes', () => ({ value: [] }))
  on('tool.call', () => ({ result: {} }))
  on('http.fetch', () => ({ value: { status: 200, ok: true, headers: {}, text: JSON.stringify({ now, ready: true, agents }) } }))
  on('process.run', (_: unknown, e: any) => { seen.runs.push(e.argv); return { value: { exitCode: 0, stdout: '', stderr: '' } } })
  return clock
}
const settle = async () => { for (let i = 0; i < 500; i++) await Promise.resolve() }

test('shows agents by folder, on every surface', async ($, on) => {
  const seen = { opens: 0, runs: [] as string[][] }
  engine(on, AGENTS, seen)
  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })
  await $.command.run({ command: 'eta', args: '' } as any)
  expect(seen.opens).toBe(1)
  for (const surface of ['terminal', 'desktop', 'vscode', 'mobile'] as const) {
    for (const placement of ['dock', 'widget'] as const) {
      const ui = await $.ui.mount({ ...PANE, props: { ...PANE.props, placement }, surface } as any)
      if (placement === 'dock') {
        for (const text of [/bakery/, /news/, /Build the booking form/, /8 min/, /Your turn/, /Check small screens/, /Likely 3–20 min/, /1 more finished/]) {
          if (!(await ui.find({ type: 'Text', text }))) throw new Error(`${surface} lacks ${text}`)
        }
        const hasBar = surface === 'terminal' ? await ui.find({ type: 'Text', text: /▌/ }) : (await ui.findAll({ type: 'Svg' })).length === 2
        if (!hasBar) throw new Error(`${surface} lacks the pixel bar`)
        await ui.press({ key: 'full-page' })
      }
      await ui.unmount()
    }
  }
  expect(seen.runs.length).toBe(4)
  expect(seen.runs[0]!.at(-1)).toBe('--background')
})

test('opens for a helper, but only once', async ($, on) => {
  const seen = { opens: 0, runs: [] as string[][] }
  engine(on, [], seen)
  const helper = async () => { await $.tool.call({ tool: 'Agent', prompt: 'x', description: 'x' } as any); await settle() }
  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })
  await settle()
  expect(seen.opens).toBe(0)
  await Promise.all([helper(), helper(), helper(), helper()])
  expect(seen.opens).toBe(1)
  await $.command.run({ command: 'eta', args: '' } as any)
  expect(seen.opens).toBe(2)
})

test('stays shut when turned off, until turned on again', async ($, on) => {
  const seen = { opens: 0, runs: [] as string[][] }
  engine(on, [], seen)
  const helper = async () => { await $.tool.call({ tool: 'Agent', prompt: 'x', description: 'x' } as any); await settle() }
  await $.command.run({ command: 'eta', args: 'off' } as any)
  await helper()
  expect(seen.opens).toBe(0)
  await $.command.run({ command: 'eta', args: 'on' } as any)
  await helper()
  expect(seen.opens).toBe(1)
})

test('stays out of scripted runs, which have no screen', async ($, on) => {
  const seen = { opens: 0, runs: [] as string[][] }
  engine(on, [], seen, [])
  await $.tool.call({ tool: 'Agent', prompt: 'x', description: 'x' } as any)
  await settle()
  expect(seen.opens).toBe(0)
})

test('opens when a request runs past a minute, not for a quick one or a helper’s own turn', async ($, on) => {
  const seen = { opens: 0, runs: [] as string[][] }
  const clock = engine(on, [], seen)
  on('turn.start', (_: unknown, e: any) => ({ turnId: e.turnId }))
  on('turn.complete', () => ({ text: '' }))
  const start = (turnId: string, agentId?: string) => $.turn.start({ text: 'x', turnId, ...(agentId && { agentId }) } as any)
  const end = (turnId: string, agentId?: string) => $.turn.complete({ text: '', turnId, reason: 'answer', ...(agentId && { agentId }) } as any)
  await start('quick')
  await clock.advance(50e3)
  await end('quick')
  await start('helper', 'a1')
  await clock.advance(70e3)
  await settle()
  expect(seen.opens).toBe(0)
  await start('long')
  await end('helper', 'a1')
  await clock.advance(59e3)
  await settle()
  expect(seen.opens).toBe(0)
  await clock.advance(2e3)
  await settle()
  expect(seen.opens).toBe(1)
})
