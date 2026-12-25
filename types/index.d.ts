export type Mood = 'working' | 'needs' | 'quiet'
export type Helper = { title: string; now: string; time: string; isLive: boolean }
export type Live = {
  id: string
  title: string
  now: string
  needsYou: boolean
  big: string
  small: string
  /** Percent of the bar: time so far, and where the likely finish starts. */
  bar?: { past: number; zone: number }
  began: string
  likely: string
  helpers: Helper[]
}
export type Folder = { key: string; name: string; count: string; live: Live[]; past: { id: string; title: string; time: string }[]; more: number }
export type View = { mood: Mood; lead: string; big: string; period: string; call: string; sub: string; folders: Folder[] }

declare module 'claude-code' {
  interface PluginState {
    'whats-yo-eta': { view: Shaped<View> }
  }
}
