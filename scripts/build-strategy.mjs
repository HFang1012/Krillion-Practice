/**
 * Writes public/bank/strategy.json: every answer that recurs across questions,
 * with the tier it earned on each one. Powers the Strategy screen.
 *
 * Shape (kept compact; it ships to the browser whole):
 *   q:   [id, text, dive, date, topic][]   questions, referenced by position
 *   topics: string[]                       topic names; q[i][4] indexes into it
 *   a:   [display, gems, flat][]           flat = [qIndex, tierIndex, qIndex, tierIndex, ...]
 *   cat: [head, questionCount, picks, traps, topic][]   picks/traps are rows like `a`
 *   ac:  [typed, flat][]                   common autocorrects; flat = [qIndex, tierIndex, landedIndex, corrected(0|1), ...]
 *   acw: string[]                           the answers autocorrects landed on; landedIndex points here
 */
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { fold } from '../src/lib/rules.ts'
import { headOf } from './lexicon-core.mjs'
import { TOPICS, topicOf } from './topics.mjs'
import { findAutocorrects } from './autocorrect-core.mjs'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const BANK = path.join(ROOT, 'public', 'bank')
const OUT = path.join(BANK, 'strategy.json')

// Same order as src/types.ts TIERS. Lower index = deeper.
const TIERS = ['krillion', 'deepcut', 'rare', 'schooler', 'tooclever', 'plankton']
const SCORE = [100, 85, 60, 30, 15, 10]

/** An answer has to turn up on this many questions to make the main list. */
const MIN_QUESTIONS = 5
/** Gems that repeat are kept even below MIN_QUESTIONS. */
const MIN_REPEAT_GEMS = 2
/** Categories with at least this many questions get a playbook. */
const MIN_CATEGORY_QUESTIONS = 3
const CATEGORY_PICKS = 24
const CATEGORY_TRAPS = 12
/** Heads too vague to give advice about. */
const SKIP_HEADS = new Set(['word', 'feature', 'term', 'thing', 'character'])

const index = JSON.parse(fs.readFileSync(path.join(BANK, 'index.json'), 'utf8'))
// Provisional sheets carry estimated tiers; Strategy only counts official ones.
index.prompts = index.prompts.filter((meta) => !meta.provisional)
const questions = index.prompts.map((meta) => [meta.id, meta.text, meta.dive, meta.date, topicOf(meta.text)])

/** key -> { spellings: Map<string, number>, hits: Map<qIndex, tierIndex> } */
const answers = new Map()
/** head -> qIndex[] */
const categories = new Map()
/** Every sheet in question order, kept for the autocorrect search. */
const sheets = []

index.prompts.forEach((meta, qIndex) => {
  const shard = JSON.parse(fs.readFileSync(path.join(BANK, 'prompts', `${meta.id}.json`), 'utf8'))
  sheets.push(shard)
  const head = headOf(meta.text)
  if (head) {
    if (!categories.has(head)) categories.set(head, [])
    categories.get(head).push(qIndex)
  }
  TIERS.forEach((tier, tierIndex) => {
    for (const answer of shard.tiers[tier] ?? []) {
      const key = fold(answer)
      if (!key) continue
      let entry = answers.get(key)
      if (!entry) {
        entry = { spellings: new Map(), hits: new Map() }
        answers.set(key, entry)
      }
      entry.spellings.set(answer, (entry.spellings.get(answer) ?? 0) + 1)
      // Two spellings on one sheet: keep the deeper tier.
      const prev = entry.hits.get(qIndex)
      if (prev === undefined || tierIndex < prev) entry.hits.set(qIndex, tierIndex)
    }
  })
})

function displayOf(entry) {
  return [...entry.spellings.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))[0][0]
}

function gemsOf(hits) {
  let gems = 0
  for (const tier of hits.values()) if (tier === 0) gems += 1
  return gems
}

function row(entry, onlyQuestions = null) {
  const flat = []
  const pairs = [...entry.hits.entries()]
    .filter(([q]) => !onlyQuestions || onlyQuestions.has(q))
    .sort((a, b) => a[1] - b[1] || a[0] - b[0])
  for (const [q, t] of pairs) flat.push(q, t)
  let gems = 0
  for (const [, t] of pairs) if (t === 0) gems += 1
  return [displayOf(entry), gems, flat]
}

function avg(flat) {
  let sum = 0
  for (let i = 1; i < flat.length; i += 2) sum += SCORE[flat[i]]
  return sum / (flat.length / 2)
}

const main = []
for (const entry of answers.values()) {
  if (entry.hits.size >= MIN_QUESTIONS || gemsOf(entry.hits) >= MIN_REPEAT_GEMS) main.push(row(entry))
}
main.sort((a, b) => b[2].length - a[2].length || avg(b[2]) - avg(a[2]) || a[0].localeCompare(b[0]))

const playbooks = []
for (const [head, qList] of categories) {
  if (qList.length < MIN_CATEGORY_QUESTIONS || SKIP_HEADS.has(head)) continue
  const only = new Set(qList)
  const rows = []
  for (const entry of answers.values()) {
    let n = 0
    for (const q of entry.hits.keys()) if (only.has(q)) n += 1
    if (n >= 2) rows.push(row(entry, only))
  }
  const picks = rows
    .filter((r) => avg(r[2]) >= 60)
    .sort((a, b) => avg(b[2]) - avg(a[2]) || b[2].length - a[2].length || a[0].localeCompare(b[0]))
    .slice(0, CATEGORY_PICKS)
  const traps = rows
    .filter((r) => avg(r[2]) <= 20)
    .sort((a, b) => b[2].length - a[2].length || avg(a[2]) - avg(b[2]) || a[0].localeCompare(b[0]))
    .slice(0, CATEGORY_TRAPS)
  const votes = new Map()
  for (const q of qList) votes.set(questions[q][4], (votes.get(questions[q][4]) ?? 0) + 1)
  const topic = [...votes.entries()].sort((a, b) => b[1] - a[1])[0][0]
  if (picks.length || traps.length) playbooks.push([head, qList.length, picks, traps, topic])
}
playbooks.sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))

/** How many autocorrect strings ship. */
const AUTOCORRECTS = 150
const landedWords = []
const landedIndex = new Map()
const autocorrects = findAutocorrects(sheets, AUTOCORRECTS).map(({ typed, hits }) => {
  const flat = []
  for (const [q, tier, answer, corrected] of hits.sort((a, b) => TIERS.indexOf(a[1]) - TIERS.indexOf(b[1]) || a[0] - b[0])) {
    if (!landedIndex.has(answer)) {
      landedIndex.set(answer, landedWords.length)
      landedWords.push(answer)
    }
    flat.push(q, TIERS.indexOf(tier), landedIndex.get(answer), corrected ? 1 : 0)
  }
  return [typed, flat]
})

fs.writeFileSync(
  OUT,
  JSON.stringify({ builtAt: index.builtAt, through: index.officialThrough || index.through, minQuestions: MIN_QUESTIONS, topics: TOPICS, q: questions, a: main, cat: playbooks, ac: autocorrects, acw: landedWords }),
)
const kb = Math.round(fs.statSync(OUT).size / 1024)
console.log(`Wrote strategy: ${main.length.toLocaleString('en-US')} recurring answers, ${playbooks.length} category playbooks, ${autocorrects.length} autocorrects, ${kb} KB`)
