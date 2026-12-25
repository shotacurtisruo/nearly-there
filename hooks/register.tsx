import { atom, read, update } from 'claude-code'
import type { EngineInterface, Register } from 'claude-code'

import type { Live, View } from '../types'
import { blocks, card, pixels } from './art'
import { STOPPED, viewOf } from './view'

const PANE = 'whats-yo-eta'
const TITLE = 'What’s Yo ETA'
const URL = 'http://127.0.0.1:4747/api/state'
const LONG_MS = 60e3
const TAXI = '#ffc400'
const view = atom({ plugin: 'whats-yo-eta', key: 'view' } as const, STOPPED, { shape: 'view-1' })

let isOpen = false, wasClosed = false, isBusy = false, isDeciding = false, shown = ''
let timer: { cancel: () => void } | undefined // runs while Claude works on a request

function page($: EngineInterface, flags: string[] = []) {
  return $.process.run(['node', `${$.plugin.root}/bin/whats-yo-eta.js`, '--background', ...flags])
}

/** Reads the agents from the local page's server, starting it if it isn't running. */
async function refresh($: EngineInterface) {
  if (!isOpen || isBusy) return
  isBusy = true
  try {
    const got = await $.http.fetch(URL, { timeoutMs: 5000 }).catch(() => null)
    if (!got?.ok) {
      await page($, ['--no-open'])
      return
    }
    const next: View = viewOf(JSON.parse(got.text))
    const words = JSON.stringify(next)
    if (words !== shown) {
      await update($, view, () => next)
      shown = words
    }
  } catch (error) {
    $.ui.log(`panel could not refresh: ${String(error)}`, { to: 'debug' })
  } finally {
    isBusy = false
  }
}

async function open($: EngineInterface) {
  isOpen = (await $.ui.open({ id: PANE, title: TITLE })).isPlaced
  await refresh($)
}

/** Opens the panel when a helper starts or a request runs long: not if it is up, was closed or turned off, or in a script with no screen. */
async function openByItself($: EngineInterface) {
  if (isOpen || wasClosed || isDeciding) return
  isDeciding = true // several helpers can start at once
  try {
    if ((await $.session.surfaces()).length > 0 && !(await $.store.get('isAutoOff'))) await open($)
  } finally {
    isDeciding = false
  }
}

export const register: Register = on => {
  on('session.start', async ($, e, next) => {
    const started = await next(e)
    await $.command.register({ name: 'eta', description: 'Show what your agents are doing and when they’ll be done', argumentHint: '[on|off]' })
    $.clock.every(3000, () => void refresh($))
    // After a reload the panel may still be up: pick up where it left off.
    isOpen = (await $.ui.panes()).some(pane => pane.id === PANE)
    void refresh($)
    return started
  })

  on('command.run', { command: 'eta' }, async ($, e) => {
    const choice = e.args.trim().toLowerCase()
    if (choice === 'off' || choice === 'on') {
      await $.store.set('isAutoOff', choice === 'off')
      return { text: choice === 'off' ? 'It won’t open by itself any more. Type /eta to open it, or /eta on to undo this.' : 'It will open by itself when a helper starts or a request takes more than a minute.' }
    }
    wasClosed = false
    await open($)
    return { text: 'Opened What’s Yo ETA beside the chat.' }
  })

  on('tool.call', { tool: 'Agent' }, async ($, e, next) => {
    void openByItself($)
    return next(e)
  })

  on('turn.start', async ($, e, next) => {
    if (e.agentId === undefined) {
      timer?.cancel()
      timer = $.clock.after(LONG_MS, () => void openByItself($))
    }
    return next(e)
  })

  on('turn.complete', async ($, e, next) => {
    if (e.agentId === undefined) timer?.cancel()
    return next(e)
  })

  on('ui.close', { id: PANE }, async ($, e, next) => {
    const closed = await next(e)
    isOpen = false
    wasClosed = e.origin.kind === 'person'
    return closed
  })

  on('ui.render', { component: 'Pane', requestId: PANE }, async ($, e) => {
    isOpen = true // also when a panel that had no room gets it later
    const v = await read($, view)
    const { Box, Text, Button } = $.ui.resolve(e)
    const isTerminal = e.surface === 'terminal'
    const words = [v.lead, v.big, v.period].filter(Boolean).join(' ')

    const hero = () => {
      if (e.surface === 'terminal') {
        return (
          <Box flexDirection="column">
            <Text bold>{v.lead || TITLE}</Text>
            {blocks(v.big).map((row, i, rows) => (
              <Text bold color={TAXI}>{i === rows.length - 1 && v.period ? `${row} ${v.period}` : row}</Text>
            ))}
          </Box>
        )
      }
      const { Svg } = $.ui.resolve(e)
      return <Svg source={card(v)} alt={words} isInteractive />
    }
    if (e.props.placement === 'widget') return hero()

    const bar = ({ past, zone }: NonNullable<Live['bar']>, isMoving: boolean) => {
      if (e.surface === 'terminal') {
        const cells = Math.max(10, e.props.bodyColumns - 1)
        const a = Math.max(1, Math.round((cells * past) / 100)), b = Math.max(0, Math.round((cells * zone) / 100) - a)
        return (
          <Text>
            <Text>{'▌'.repeat(a)}</Text>
            <Text dimColor>{'·'.repeat(b)}</Text>
            <Text color={TAXI}>{'▌'.repeat(Math.max(1, cells - a - b))}</Text>
          </Text>
        )
      }
      const { Svg } = $.ui.resolve(e)
      return <Svg source={pixels({ past, zone }, isMoving)} alt="Time so far, then the likely finish in yellow" isInteractive />
    }

    const agent = (a: Live) => (
      <Box flexDirection="column" gap="xs">
        <Box justifyContent="space-between" gap="md">
          <Box flexDirection="column" flexShrink={1}>
            <Text weight="semibold" maxLines={2}>{a.title}</Text>
            {a.now !== '' && <Text size="footnote" {...(a.needsYou ? { color: 'error' } : { dimColor: true })} maxLines={2}>{a.now}</Text>}
          </Box>
          <Box flexDirection="column" alignItems="flex-end" flexShrink={0}>
            <Text size="heading" weight="bold" tabular {...(a.needsYou && { color: 'error' })}>{a.big}</Text>
            <Text size="footnote" dimColor>{a.small}</Text>
          </Box>
        </Box>
        {a.bar && bar(a.bar, !a.needsYou)}
        {!a.needsYou && (
          <Box justifyContent="space-between" gap="md">
            <Text size="caption" dimColor>{a.began}</Text>
            <Text size="caption" dimColor>{a.likely}</Text>
          </Box>
        )}
        {a.helpers.length > 0 && (
          <Box flexDirection="column" gap="xs" paddingLeft="md">
            <Text size="caption" dimColor>Helpers</Text>
            {a.helpers.map(helper => (
              <Box justifyContent="space-between" gap="md">
                <Box flexDirection="column" flexShrink={1}>
                  <Text size="footnote" maxLines={1} wrap="end" dimColor={!helper.isLive}>{helper.title}</Text>
                  {helper.now !== '' && <Text size="caption" dimColor maxLines={1} wrap="end">{helper.now}</Text>}
                </Box>
                <Box flexShrink={0}><Text size="footnote" weight={helper.isLive ? 'semibold' : 'regular'} dimColor={!helper.isLive}>{helper.time}</Text></Box>
              </Box>
            ))}
          </Box>
        )}
      </Box>
    )

    return (
      <Box flexDirection="column" gap="lg">
        <Box flexDirection="column" gap="sm">
          {hero()}
          {v.call !== '' && <Text weight="semibold" color="error">{v.call}</Text>}
          {v.sub !== '' && <Text dimColor>{v.sub}</Text>}
        </Box>
        {v.folders.map(f => (
          <Box flexDirection="column" gap="sm">
            <Box height={isTerminal ? 1 : 0.08} width="100%" {...(!isTerminal && { backgroundColor: 'text' })}>
              {isTerminal && <Text dimColor>{'─'.repeat(Math.max(1, e.props.bodyColumns - 1))}</Text>}
            </Box>
            <Box justifyContent="space-between" gap="md">
              <Text size="heading" weight="bold" wrap="end">{f.name}</Text>
              <Box flexShrink={0}><Text size="footnote" dimColor>{f.count}</Text></Box>
            </Box>
            {f.live.map(agent)}
            {f.past.map(p => (
              <Box justifyContent="space-between" gap="md">
                <Box flexShrink={1}><Text size="footnote" wrap="end" maxLines={1}>{p.title}</Text></Box>
                <Box flexShrink={0}><Text size="footnote" dimColor>{p.time}</Text></Box>
              </Box>
            ))}
            {f.more > 0 && <Text size="caption" dimColor>{`${f.more} more finished`}</Text>}
          </Box>
        ))}
        <Box><Button key="full-page" label="Open the full page" onPress={async () => { await page($) }} /></Box>
      </Box>
    )
  })
}
