import type { Provisional, Tier } from '../types'
import { TIERS } from '../types'
import { publicUrl } from './publicUrl'

export { TIERS }

export const TIER_META: Record<
  Tier,
  { label: string; score: number; line: string; art: string }
> = {
  krillion: {
    label: 'One in a Krillion',
    score: 100,
    line: 'The designated gem. Trench floor.',
    art: publicUrl('art/krillion.png'),
  },
  deepcut: {
    label: 'Deep cut',
    score: 85,
    line: 'True obscurity. Few go this deep.',
    art: publicUrl('art/deepcut.png'),
  },
  rare: {
    label: 'Rare',
    score: 60,
    line: 'Genuinely uncommon. Nice pull.',
    art: publicUrl('art/rare.png'),
  },
  schooler: {
    label: 'Schooler',
    score: 30,
    line: 'Solid — swims with the school.',
    art: publicUrl('art/schooler.png'),
  },
  tooclever: {
    label: 'Too clever',
    score: 15,
    line: 'The go-to obscure pick. Everyone reaches for it.',
    art: publicUrl('art/tooclever.png'),
  },
  plankton: {
    label: 'Plankton',
    score: 10,
    line: 'The answer everyone blurts out.',
    art: publicUrl('art/plankton.png'),
  },
}

export const NO_ECHO = {
  label: 'No echo',
  score: 0,
  line: 'No echo. Not on this sheet.',
}

export const PROVISIONAL_NOTE: Record<Provisional, string> = {
  estimated: 'Provisional: official tiers are not out yet. The gem is real; other tiers are estimated from how often players picked each answer.',
  gems: 'Provisional: only the 100-point answer is out so far. Anything else reads as No echo until the full sheet lands.',
  party: 'From Puffer Party, not a daily dive. Every answer here fits the question; the tiers are estimates.',
}

/** Where a sheet came from: a dated daily dive, or Puffer Party (dive 0). */
export function sourceLabel(dive: number, date: string): string {
  return dive ? `Dive #${dive} · ${date}` : 'Puffer Party'
}

export function depthMeters(points: number): number {
  return points * 10
}

export function formatMeters(points: number): string {
  return `${depthMeters(points).toLocaleString('en-US')} m`
}

export function formatAccuracy(accuracy: number): string {
  return `${Math.round(accuracy * 100)}%`
}
