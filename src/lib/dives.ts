import type { Tier } from '../types'

/** Prompts per dive, seconds per prompt and the countdown before the clock: same as krillion.io. */
export const ROUNDS = 7
export const ROUND_SECONDS = 25
export const COUNTDOWN_SECONDS = 3
export const MAX_SCORE = ROUNDS * 100

export type Round = {
  id: string
  date: string
  dive: number
  text: string
  /** What landed (or, on a timeout, the last thing typed). Null when nothing was typed. */
  raw: string | null
  answer: string | null
  tier: Tier | 'noecho'
  score: number
  corrected: boolean
  /** Off-sheet tries before the answer that landed. */
  misses: string[]
  /** True when the clock ran out. */
  timedOut: boolean
}

export type DiveRecord = {
  /** Endless dive number, counting from 1. */
  n: number
  at: number
  total: number
  rounds: Round[]
  /** A replay of an earlier dive's prompts. Left out of the averages. */
  replay?: boolean
}

const KEY = 'krillion-practice-dives-v1'

export function loadDives(): DiveRecord[] {
  try {
    const raw = localStorage.getItem(KEY)
    if (!raw) return []
    const data = JSON.parse(raw) as unknown
    if (!Array.isArray(data)) return []
    return data.filter((item) => item && typeof item === 'object' && Array.isArray(item.rounds)) as DiveRecord[]
  } catch {
    return []
  }
}

export function saveDives(dives: DiveRecord[]): void {
  const payload = dives.slice(0, 1000)
  try {
    localStorage.setItem(KEY, JSON.stringify(payload))
  } catch {
    localStorage.setItem(KEY, JSON.stringify(payload.slice(0, 100)))
  }
}

/** krillion.io's end-of-dive bands for a 7-prompt score. */
export const BEARINGS: { min: number; max: number | null; tier: Tier; line: string }[] = [
  { min: 0, max: 150, tier: 'plankton', line: 'Plankton. Plenty of ocean left down there.' },
  { min: 151, max: 250, tier: 'schooler', line: 'Schooler. Swimming with the school.' },
  { min: 251, max: 350, tier: 'rare', line: 'Rare. Below the thermocline. Nice.' },
  { min: 351, max: 449, tier: 'deepcut', line: 'Deep cut. Seriously deep dive.' },
  { min: 450, max: null, tier: 'krillion', line: 'One in a krillion. Trench dweller. Absurd.' },
]

export function bearingFor(total: number) {
  const rounded = Math.round(total)
  return BEARINGS.find((band) => rounded >= band.min && (band.max == null || rounded <= band.max)) ?? BEARINGS[0]
}

const TIER_ORDER: (Tier | 'noecho')[] = ['krillion', 'deepcut', 'rare', 'schooler', 'tooclever', 'plankton', 'noecho']

export type DiveStats = {
  dives: number
  average: number
  best: number
  worst: number
  last7: number | null
  perPrompt: number
  hitRate: number
  gems: number
  counts: Record<Tier | 'noecho', number>
  rounds: number
}

export function diveStats(all: DiveRecord[]): DiveStats {
  const dives = all.filter((dive) => !dive.replay)
  const counts = Object.fromEntries(TIER_ORDER.map((tier) => [tier, 0])) as Record<Tier | 'noecho', number>
  let rounds = 0
  let hits = 0
  for (const dive of dives) {
    for (const round of dive.rounds) {
      counts[round.tier] += 1
      rounds += 1
      if (round.tier !== 'noecho') hits += 1
    }
  }
  const totals = dives.map((dive) => dive.total)
  const sum = totals.reduce((a, b) => a + b, 0)
  // Newest first, so the last seven dives are the head of the list.
  const recent = totals.slice(0, 7)
  return {
    dives: dives.length,
    average: dives.length ? sum / dives.length : 0,
    best: totals.length ? Math.max(...totals) : 0,
    worst: totals.length ? Math.min(...totals) : 0,
    last7: recent.length ? recent.reduce((a, b) => a + b, 0) / recent.length : null,
    perPrompt: rounds ? sum / rounds : 0,
    hitRate: rounds ? hits / rounds : 0,
    gems: counts.krillion,
    counts,
    rounds,
  }
}

export { TIER_ORDER }
