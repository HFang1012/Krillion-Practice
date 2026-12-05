import type { Tier } from '../types'
import { TIERS } from '../types'
import { fold } from './rules'
import { publicUrl } from './publicUrl'

/** Score for each tier, in TIERS order. */
const SCORE = [100, 85, 60, 30, 15, 10]

type RawRow = [display: string, gems: number, flat: number[]]

type RawStrategy = {
  builtAt: string
  through: string
  minQuestions: number
  topics: string[]
  q: [id: string, text: string, dive: number, date: string, topic: number][]
  a: RawRow[]
  cat: [head: string, questions: number, picks: RawRow[], traps: RawRow[], topic: number][]
  /** Common autocorrects: [typed, flat], flat = [qIndex, tierIndex, landedIndex, corrected, ...]. */
  ac?: [typed: string, flat: number[]][]
  acw?: string[]
}

export type Hit = {
  id: string
  text: string
  dive: number
  date: string
  tier: Tier
  topic: number
  /** Autocorrects only: the sheet answer the typed string turned into. */
  landed?: string
  /** Autocorrects only: false when the typed string was itself on the sheet. */
  corrected?: boolean
}

export type AnswerRow = {
  answer: string
  key: string
  questions: number
  gems: number
  /** Mean score across every question it appeared on. */
  average: number
  /** How many questions it landed in each tier, in TIERS order. */
  mix: number[]
  /** Topics most of its questions come from, biggest first (at most two). */
  topics: number[]
  /** Deepest tier first. */
  hits: Hit[]
}

export type Playbook = { head: string; questions: number; topic: number; picks: AnswerRow[]; traps: AnswerRow[] }

export type Strategy = {
  through: string
  minQuestions: number
  questionCount: number
  topics: string[]
  /** Questions per topic, in topics order. */
  topicSizes: number[]
  answers: AnswerRow[]
  playbooks: Playbook[]
  /** Short strings the game's typo fix turns into real answers on many questions. */
  autocorrects: AnswerRow[]
}

/** A topic needs this share of an answer's questions to show as one of its tags. */
const TAG_SHARE = 0.25

function makeRow(answer: string, hits: Hit[]): AnswerRow {
  const mix = TIERS.map(() => 0)
  const byTopic = new Map<number, number>()
  let sum = 0
  for (const hit of hits) {
    const t = TIERS.indexOf(hit.tier)
    mix[t] += 1
    sum += SCORE[t]
    byTopic.set(hit.topic, (byTopic.get(hit.topic) ?? 0) + 1)
  }
  const count = hits.length
  const ranked = [...byTopic.entries()].sort((a, b) => b[1] - a[1])
  const topics = ranked.filter(([, n], i) => i === 0 || n / count >= TAG_SHARE).slice(0, 2).map(([t]) => t)
  return {
    answer,
    key: fold(answer),
    questions: count,
    gems: mix[0],
    average: count ? sum / count : 0,
    mix,
    topics,
    hits,
  }
}

function toRow(raw: RawRow, questions: RawStrategy['q']): AnswerRow {
  const [answer, , flat] = raw
  const hits: Hit[] = []
  for (let i = 0; i < flat.length; i += 2) {
    const [id, text, dive, date, topic] = questions[flat[i]]
    hits.push({ id, text, dive, date, topic, tier: TIERS[flat[i + 1]] })
  }
  return makeRow(answer, hits)
}

function toAutocorrect([typed, flat]: [string, number[]], questions: RawStrategy['q'], words: string[]): AnswerRow {
  const hits: Hit[] = []
  for (let i = 0; i < flat.length; i += 4) {
    const [id, text, dive, date, topic] = questions[flat[i]]
    hits.push({ id, text, dive, date, topic, tier: TIERS[flat[i + 1]], landed: words[flat[i + 2]], corrected: flat[i + 3] === 1 })
  }
  return makeRow(typed, hits)
}

/** Questions where an autocorrect string was fixed into an answer worth Rare (60) or more. */
export function deepFixes(row: AnswerRow): number {
  let n = 0
  for (const hit of row.hits) if (hit.corrected && (hit.tier === 'krillion' || hit.tier === 'deepcut' || hit.tier === 'rare')) n += 1
  return n
}

/** The same answer counted only on questions from one topic, or null if it never appeared there. */
export function withinTopic(row: AnswerRow, topic: number): AnswerRow | null {
  const hits = row.hits.filter((hit) => hit.topic === topic)
  if (!hits.length) return null
  if (hits.length === row.hits.length) return row
  return makeRow(row.answer, hits)
}

let pending: Promise<Strategy> | null = null

export function loadStrategy(): Promise<Strategy> {
  pending ??= fetch(publicUrl('bank/strategy.json'), { cache: 'no-cache' })
    .then(async (response) => {
      if (!response.ok) throw new Error('The strategy sheet is not built yet. Run npm run strategy, then reload.')
      return (await response.json()) as RawStrategy
    })
    .then((raw) => ({
      through: raw.through,
      minQuestions: raw.minQuestions,
      questionCount: raw.q.length,
      topics: raw.topics,
      topicSizes: raw.topics.map((_, t) => raw.q.filter((q) => q[4] === t).length),
      answers: raw.a.map((row) => toRow(row, raw.q)),
      playbooks: raw.cat.map(([head, questions, picks, traps, topic]) => ({
        head,
        questions,
        topic,
        picks: picks.map((row) => toRow(row, raw.q)),
        traps: traps.map((row) => toRow(row, raw.q)),
      })),
      autocorrects: (raw.ac ?? []).map((row) => toAutocorrect(row, raw.q, raw.acw ?? [])),
    }))
  pending.catch(() => {
    pending = null
  })
  return pending
}

/** Share of questions where the answer scored Rare (60) or deeper. */
export function deepShare(row: AnswerRow): number {
  return row.questions ? (row.mix[0] + row.mix[1] + row.mix[2]) / row.questions : 0
}

export function verdictOf(row: AnswerRow): { label: string; tone: 'deep' | 'rare' | 'mixed' | 'trap' } {
  if (row.average >= 75) return { label: 'Reliable deep pick', tone: 'deep' }
  if (row.average >= 50) return { label: 'Usually rare', tone: 'rare' }
  if (row.average >= 28) return { label: 'Depends on the question', tone: 'mixed' }
  return { label: 'Trap: the school gets here first', tone: 'trap' }
}
