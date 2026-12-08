/**
 * Adds Puffer Party questions the daily sheets have never asked.
 * data/party/questions.json is hand-kept: the questions were logged from live
 * games, the answers are ones that fit the category. Tiers there are estimates,
 * so these sheets are marked provisional ('party') and stay out of Strategy.
 * Runs after build-bank.mjs, which rewrites the index without them.
 */
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const PROMPTS_DIR = path.join(ROOT, 'public', 'bank', 'prompts')
const INDEX_PATH = path.join(ROOT, 'public', 'bank', 'index.json')
const TIERS = ['krillion', 'deepcut', 'rare', 'schooler', 'tooclever', 'plankton']

const norm = (text) => text.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim()
const questions = JSON.parse(fs.readFileSync(path.join(ROOT, 'data', 'party', 'questions.json'), 'utf8'))
const index = JSON.parse(fs.readFileSync(INDEX_PATH, 'utf8'))

for (const file of fs.readdirSync(PROMPTS_DIR)) {
  if (file.startsWith('party-')) fs.rmSync(path.join(PROMPTS_DIR, file))
}
index.prompts = index.prompts.filter((prompt) => prompt.provisional !== 'party')
const asked = new Set(index.prompts.map((prompt) => norm(prompt.text)))

let added = 0
for (const question of questions) {
  const key = norm(question.text)
  if (asked.has(key)) continue // a daily sheet with real tiers now covers it
  asked.add(key)
  const tiers = {}
  const seen = new Set()
  for (const tier of TIERS) {
    const answers = (question[tier] ?? []).filter((answer) => !seen.has(norm(answer)) && seen.add(norm(answer)))
    if (answers.length) tiers[tier] = answers
  }
  const id = `party-${key.replace(/ /g, '-').slice(0, 60)}`
  const meta = { id, date: '', dive: 0, slot: 'party', text: question.text, count: seen.size, gems: tiers.krillion ?? [], provisional: 'party' }
  fs.writeFileSync(path.join(PROMPTS_DIR, `${id}.json`), JSON.stringify({ id, date: '', dive: 0, text: question.text, tiers, provisional: 'party' }))
  index.prompts.push(meta)
  added += 1
}

index.promptCount = index.prompts.length
index.answerCount = index.prompts.reduce((sum, prompt) => sum + prompt.count, 0)
fs.writeFileSync(INDEX_PATH, JSON.stringify(index))
console.log(`Puffer Party: ${added} questions added, ${questions.length - added} already covered by a daily sheet`)
