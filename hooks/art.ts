// The yellow card with the big time and the side-eyeing eyes, and its terminal cousin.
import type { Mood, View } from '../types'

const INK = '#141414'
const safe = (s: string) => s.replace(/[<>&"]/g, c => `&#${c.charCodeAt(0)};`)

const MOVES = `@keyframes glance { 0%, 34% { transform: translate(4.5px, -2px); } 38%, 58% { transform: translate(-4.5px, -2px); } 62%, 100% { transform: translate(4.5px, -2px); } }@keyframes blink { 0%, 15%, 19%, 58%, 62%, 82%, 86%, 100% { transform: none; } 17%, 60%, 84% { transform: translateY(19px); } }@keyframes stare { 0%, 40%, 46%, 52%, 100% { transform: translateY(-13px); } 43%, 49% { transform: translateY(19px); } }@keyframes doze { 0%, 100% { transform: translateY(12px); } 50%, 70% { transform: translateY(19px); } }`
// How each mood rests, and how it moves unless the person asked for less motion.
const MOODS: Record<Mood, { pupils: string; lid: string; look: string; blink: string }> = {
  working: { pupils: 'translate(4.5px, -2px)', lid: 'none', look: 'glance 6s ease-in-out infinite', blink: 'blink 6s ease-in-out infinite' },
  needs: { pupils: 'none', lid: 'translateY(-13px)', look: 'none', blink: 'stare 4s ease-in-out infinite' },
  quiet: { pupils: 'translate(4.5px, -2px)', lid: 'translateY(13px)', look: 'none', blink: 'doze 5s ease-in-out infinite' },
}

function eyes(mood: Mood): string {
  const m = MOODS[mood]
  const style = `.p{transform:${m.pupils}}.l{transform:${m.lid}}@media (prefers-reduced-motion:no-preference){${MOVES}.p{animation:${m.look}}.l{animation:${m.blink}}}`
  return `<style>${style}</style><clipPath id="open"><rect class="l" y="23" width="64" height="64"/></clipPath><g clip-path="url(#open)"><g fill="#fff" stroke="${INK}" stroke-width="4.5"><ellipse cx="19" cy="32.5" rx="13" ry="17"/><ellipse cx="45" cy="32.5" rx="13" ry="17"/></g><g class="p" fill="${INK}"><circle cx="19" cy="33.5" r="5.8"/><circle cx="45" cy="33.5" r="5.8"/></g></g><path class="l" d="M6 23h52" stroke="${INK}" stroke-width="5" stroke-linecap="round"/>`
}

export function card({ mood, lead, big, period }: View): string {
  const isTime = /^\d/.test(big)
  const size = isTime ? 104 : 66
  const small = period ? `<tspan font-size="30" font-weight="600" letter-spacing="-.5" dx="10">${safe(period)}</tspan>` : ''
  return `<svg xmlns="http://www.w3.org/2000/svg" width="640" height="${isTime ? 278 : 230}" viewBox="0 0 400 ${isTime ? 174 : 144}" font-family="-apple-system, BlinkMacSystemFont, 'Segoe UI', system-ui, sans-serif" fill="${INK}"><rect width="400" height="100%" rx="18" fill="#ffc400"/><svg x="316" y="14" width="64" height="64" viewBox="0 0 64 64">${eyes(mood)}</svg><text x="24" y="46" font-size="19" font-weight="600" letter-spacing="-.3">${safe(lead || 'What’s Yo ETA')}</text><text x="${isTime ? 19 : 22}" y="${isTime ? 148 : 114}" font-size="${size}" font-weight="700" letter-spacing="${isTime ? -5.5 : -2.6}">${safe(big)}${small}</text></svg>`
}

const DIGITS: Record<string, readonly [string, string, string]> = {
  0: ['█▀█', '█ █', '▀▀▀'], 1: ['▀█ ', ' █ ', '▀▀▀'], 2: ['▀▀█', '█▀▀', '▀▀▀'], 3: ['▀▀█', ' ▀█', '▀▀▀'], 4: ['█ █', '▀▀█', '  ▀'],
  5: ['█▀▀', '▀▀█', '▀▀▀'], 6: ['█▀▀', '█▀█', '▀▀▀'], 7: ['▀▀█', '  █', '  ▀'], 8: ['█▀█', '█▀█', '▀▀▀'], 9: ['█▀█', '▀▀█', '▀▀▀'],
  ':': ['▄', '▄', ' '],
}
/** The time in block digits, three rows tall; words stay as they are. */
export function blocks(big: string): string[] {
  const glyphs = [...big].map(c => DIGITS[c])
  if (glyphs.some(g => !g)) return [big]
  return [0, 1, 2].map(row => glyphs.map(g => g![row]).join(' '))
}
