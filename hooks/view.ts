// Turns the raw agent list into exactly the words and numbers the panel shows.
import type { Folder, Live, Mood, View } from '../types'

type Estimate = { reason?: 'loading' | 'learning' | 'unusual'; low: number; mid: number; high: number; slow?: boolean }
type Agent = {
  id: string
  state: 'working' | 'needs-you' | 'done' | 'stopped'
  title: string
  folder: string
  project: string
  now: string | null
  startedAt: number
  endedAt: number | null
  waitingSince: number | null
  elapsed: number
  estimate: Estimate | null
  helpers: Agent[]
}
export type Snapshot = { now: number; agents: Agent[] }

const MIN = 60e3
const FEW = 2

export function span(ms: number): string {
  const m = ms / MIN
  if (m < 1) return 'under a minute'
  if (m < 10) return `${Math.round(m)} min`
  if (m < 57) return `${Math.round(m / 5) * 5} min`
  const h = Math.round(m / 30) / 2
  if (h >= 48) return `${Math.round(h / 24)} days`
  return h === 1 ? '1 hour' : `${String(h).replace(/^0\.5$/, '½').replace('.5', '½')} hours`
}
function range(low: number, high: number): string {
  const a = span(low), b = span(high)
  if (a === b) return a
  if (low < MIN) return `up to ${b}`
  const [an, au = ''] = a.split(' '), [bn, bu = ''] = b.split(' ')
  return au.replace(/s$/, '') === bu.replace(/s$/, '') ? `${an}–${bn} ${bu}` : `${a} to ${b}`
}
const isToday = (t: number, now: number) => new Date(t).toDateString() === new Date(now).toDateString()
const time = (t: number) => new Date(t).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })
const clock = (t: number, now: number) =>
  isToday(t, now) ? time(t) : `${new Date(t).toLocaleDateString([], { weekday: 'short' })} ${time(t)}`
function finish(now: number, left: number): number {
  const step = left > 10 * MIN ? 5 * MIN : MIN
  return Math.round((now + left) / step) * step
}
const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'}`
const isLive = (a: Agent) => a.state === 'working' || a.state === 'needs-you'

const WHY = {
  loading: ['One sec', 'looking at past tasks'],
  learning: ['No guess yet', 'still learning your pace'],
  unusual: ['Hard to say', 'longer than most past tasks'],
} as const

function eta(a: Agent, now: number): readonly [string, string] {
  if (a.state === 'needs-you') return ['Your turn', `waiting ${span(now - (a.waitingSince ?? now))}`]
  if (a.state === 'done') return ['Done', '']
  if (a.state === 'stopped' || !a.estimate) return ['Stopped', '']
  if (a.estimate.reason) return WHY[a.estimate.reason]
  const { mid } = a.estimate
  return [mid < MIN ? 'Any second' : span(mid), `around ${clock(finish(now, mid), now)}`]
}

function live(a: Agent, now: number): Live {
  const [big, small] = eta(a, now)
  const e = a.estimate && !a.estimate.reason ? a.estimate : null
  const total = e ? a.elapsed + e.high : 1
  const percent = (ms: number) => Math.max(1, Math.min(98, Math.round((ms / total) * 100)))
  return {
    id: a.id,
    title: a.title,
    now: a.now ?? '',
    needsYou: a.state === 'needs-you',
    big,
    small,
    ...(e && { bar: { past: percent(a.elapsed), zone: Math.max(percent(a.elapsed), percent(a.elapsed + e.low)) } }),
    began: `Started ${clock(a.startedAt, now)}`,
    likely: !e ? '' : e.slow ? 'Taking longer than most' : `Likely ${range(e.low, e.high)}`,
    helpers: a.helpers.map(h => ({ title: h.title, now: h.now ?? '', time: eta(h, now)[0], isLive: h.state === 'working' })),
  }
}

function folder(key: string, agents: Agent[], now: number): Folder {
  const needs = agents.filter(a => a.state === 'needs-you').sort((a, b) => (a.waitingSince ?? 0) - (b.waitingSince ?? 0))
  const work = agents.filter(a => a.state === 'working').sort((a, b) => a.startedAt - b.startedAt)
  const past = agents.filter(a => !isLive(a)).sort((a, b) => (b.endedAt ?? 0) - (a.endedAt ?? 0))
  const counts = [needs.length && (needs.length === 1 ? '1 needs you' : `${needs.length} need you`), work.length && `${work.length} working`]
  return {
    key,
    name: agents[0]?.project ?? '',
    count: counts.filter(Boolean).join(', ') || `${past.length} finished`,
    live: [...needs, ...work].map(a => live(a, now)),
    past: past.slice(0, FEW).map(a => ({
      id: a.id,
      title: a.title,
      time: `${a.state === 'done' ? 'Done' : 'Stopped'} ${clock(a.endedAt ?? now, now)}`,
    })),
    more: Math.max(0, past.length - FEW),
  }
}

export function viewOf({ now, agents }: Snapshot): View {
  const needs = agents.filter(a => a.state === 'needs-you')
  const work = agents.filter(a => a.state === 'working')
  const mids = work.flatMap(a => (a.estimate && !a.estimate.reason ? [a.estimate.mid] : []))
  let lead = '', big = 'All quiet', period = ''
  if (mids.length) {
    const at = finish(now, Math.max(...mids))
    const words = time(at).match(/^([\d:.]+)\s*(.*)$/)
    big = words?.[1] ?? time(at)
    period = words?.[2] ?? ''
    const day = isToday(at, now) ? '' : ` ${new Date(at).toLocaleDateString([], { weekday: 'long' })}`
    lead = `${work.length === 1 ? 'Done' : 'All done'}${day} around`
  } else if (work.length) big = 'On it'
  else if (needs.length) big = 'Your turn'

  const places = [...new Set(work.map(a => a.folder))]
  let sub = ''
  if (work.length) {
    sub = `${plural(work.length, 'agent')} working ${places.length === 1 ? `in ${work[0]?.project}` : `across ${places.length} folders`}.`
    if (mids.length < work.length) sub += mids.length ? ` No guess yet for ${work.length - mids.length} of them.` : ' No guess yet on the time.'
  } else if (!needs.length) sub = agents.length ? 'Nothing is running right now.' : 'Your agents will show up here.'

  const groups = new Map<string, Agent[]>()
  for (const a of agents) groups.set(a.folder, [...(groups.get(a.folder) ?? []), a])
  const rank = (list: Agent[]) => (list.some(a => a.state === 'needs-you') ? 0 : list.some(a => a.state === 'working') ? 1 : 2)
  const latest = (list: Agent[]) => Math.max(...list.map(a => a.endedAt ?? a.startedAt))
  const mood: Mood = needs.length ? 'needs' : work.length ? 'working' : 'quiet'
  return {
    mood, lead, big, period, sub,
    call: needs.length ? `${plural(needs.length, 'agent')} ${needs.length === 1 ? 'needs' : 'need'} an answer from you.` : '',
    folders: [...groups].sort(([, a], [, b]) => rank(a) - rank(b) || latest(b) - latest(a)).map(([key, list]) => folder(key, list, now)),
  }
}

export const STOPPED: View = {
  mood: 'quiet', lead: '', big: 'One sec', period: '', call: '', sub: 'Looking for your agents.', folders: [],
}
