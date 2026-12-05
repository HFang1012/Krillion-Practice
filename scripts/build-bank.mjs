/**
 * Pulls dated answer sheets from krilliongame.com into lazy prompt shards.
 * The official /api/reveal endpoint is closed; these archive pages still
 * include every stored answer, tier, and score.
 */
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const CACHE = path.join(ROOT, 'data', 'cache')
const PROMPTS_DIR = path.join(ROOT, 'public', 'bank', 'prompts')
const INDEX_PATH = path.join(ROOT, 'public', 'bank', 'index.json')
const ORIGIN = 'https://krilliongame.com/krillion-answers'

const SCORE_TIER = new Map([
  [100, 'krillion'],
  [85, 'deepcut'],
  [60, 'rare'],
  [30, 'schooler'],
  [15, 'tooclever'],
  [10, 'plankton'],
])

const args = process.argv.slice(2)
const refresh = args.includes('--refresh')
const onlyIndex = args.indexOf('--only')
const only = onlyIndex >= 0 ? args[onlyIndex + 1] : null

function decode(value) {
  return value
    .replace(/&amp;/g, '&')
    .replace(/&#x([0-9a-fA-F]+);/g, (_, hex) => String.fromCodePoint(parseInt(hex, 16)))
    .replace(/&#(\d+);/g, (_, num) => String.fromCodePoint(Number(num)))
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&nbsp;/g, ' ')
    .replace(/<[^>]+>/g, '')
    .replace(/\s+/g, ' ')
    .trim()
}

function tierFromHeading(heading) {
  const text = heading.trim().toLowerCase()
  if (text.startsWith('one in a krillion')) return 'krillion'
  if (text.startsWith('deep cut')) return 'deepcut'
  if (text.startsWith('too clever')) return 'tooclever'
  if (text.startsWith('schooler')) return 'schooler'
  if (text.startsWith('plankton')) return 'plankton'
  if (text.startsWith('rare')) return 'rare'
  return null
}

function parseDive(html, date) {
  const title = html.match(/<title>([^<]+)<\/title>/)?.[1] ?? ''
  const dive = Number(title.match(/Dive #(\d+)/)?.[1] ?? 0)
  const warnings = []
  const prompts = []
  const blocks = html.split('<section class="answer-block"').slice(1)

  for (const block of blocks) {
    const slot = block.match(/id="prompt-(p\d+)"/)?.[1]
    const h2 = block.match(/<h2>([\s\S]*?)<\/h2>/)?.[1] ?? ''
    const text = decode(h2.match(/<span lang="en">([\s\S]*?)<\/span>/)?.[1] ?? '')
    const declared = Number(block.match(/Open the complete answer list \((\d+)\)/)?.[1] ?? NaN)
    const full = block.split('<div class="answer-full"')[1] ?? ''
    const tiers = {
      krillion: [],
      deepcut: [],
      rare: [],
      schooler: [],
      tooclever: [],
      plankton: [],
    }
    let parsed = 0

    for (const part of full.split('<div class="answer-tier">').slice(1)) {
      const heading = decode(part.match(/<h3>([^<]*)/)?.[1] ?? '')
      const headingTier = tierFromHeading(heading)
      for (const li of part.split('<li>').slice(1)) {
        const scoreMatch = li.match(/<span class="score">(\d+)<\/span>/)
        if (!scoreMatch || scoreMatch.index == null) continue
        parsed += 1
        const answer = decode(li.slice(0, scoreMatch.index))
        const score = Number(scoreMatch[1])
        if (!answer) continue
        const scoreTier = SCORE_TIER.get(score) ?? null
        const tier = scoreTier ?? headingTier
        if (!tier) {
          warnings.push(`${date} ${slot} unknown score ${score} for "${answer}"`)
          continue
        }
        if (headingTier && scoreTier && headingTier !== scoreTier) {
          warnings.push(`${date} ${slot} "${answer}" heading ${headingTier} score ${score}`)
        }
        tiers[tier].push(answer)
      }
    }

    if (!slot || !text) {
      warnings.push(`${date} skipped a block (slot=${slot || 'missing'})`)
      continue
    }
    const truncated = Number.isFinite(declared) && declared > parsed
    if (Number.isFinite(declared) && declared !== parsed) {
      warnings.push(`${date} ${slot} declared ${declared} parsed ${parsed}`)
    }

    const compact = {}
    let count = 0
    for (const [tier, list] of Object.entries(tiers)) {
      if (!list.length) continue
      compact[tier] = list
      count += list.length
    }
    prompts.push({
      id: `${date}-${slot}`,
      date,
      dive,
      slot,
      text,
      count,
      gems: tiers.krillion,
      tiers: compact,
      ...(truncated ? { truncated: true } : {}),
    })
  }

  return { dive, prompts, warnings }
}

/*
 * Provisional sheets. Since dive #139 (2026-12-01) the source posts a page before
 * the official tiers: either the seven 100-point answers only, or every accepted
 * answer with how many players picked it (/data/player-selections-<date>.json).
 * Tiers are curated by the game, not derived from picks, so these are estimates:
 * answers are ranked by picks and cut into tiers at the shares the official
 * sheets used through November (about 0.5% plankton, 2% schooler, 11% rare, the
 * rest deep cut). The gem is the one known 100. Once the official sheet appears
 * the normal parser takes over and the estimate is replaced.
 */
const SELECTIONS = 'https://krilliongame.com/data/player-selections'
const GEM_ARCHIVE = 'https://dailykrillionanswers.com/archive/'
const ESTIMATE_CUTS = [
  [0.005, 'plankton'],
  [0.025, 'schooler'],
  [0.135, 'rare'],
]

function gemKey(value) {
  return value.normalize('NFKD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '')
}

function pageLines(html) {
  return html
    .replace(/<script[\s\S]*?<\/script>|<style[\s\S]*?<\/style>/g, '')
    .split(/<[^>]+>/)
    .map(decode)
    .filter(Boolean)
}

/** Gems by dive number from a second archive, for pages that list picks but not the gem. */
let gemArchive = null
function loadGemArchive() {
  gemArchive ??= fetchText(GEM_ARCHIVE)
    .then((html) => {
      const lines = pageLines(html)
      const byDive = new Map()
      lines.forEach((line, i) => {
        const dive = Number(line.match(/^Dive #(\d+)$/)?.[1] ?? 0)
        const count = Number(lines[i + 1]?.match(/^· (\d+) prompts$/)?.[1] ?? 0)
        if (dive && count && !byDive.has(dive)) byDive.set(dive, lines.slice(i + 2, i + 2 + count))
      })
      return byDive
    })
    .catch((error) => {
      console.warn(`  ! gem archive unavailable: ${error.message}`)
      return new Map()
    })
  return gemArchive
}

function estimateTiers(picks) {
  const sorted = [...picks].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
  const tiers = { plankton: [], schooler: [], rare: [], deepcut: [] }
  let start = 0
  for (const [share, tier] of ESTIMATE_CUTS) {
    const end = Math.max(start + 1, Math.round(share * sorted.length))
    for (const [answer] of sorted.slice(start, end)) tiers[tier].push(answer)
    start = Math.max(start, end)
  }
  for (const [answer] of sorted.slice(start)) tiers.deepcut.push(answer)
  return tiers
}

async function parsePending(html, date) {
  const title = html.match(/<title>([^<]+)<\/title>/)?.[1] ?? ''
  const dive = Number(title.match(/Dive #(\d+)/)?.[1] ?? 0)
  const slots = [...html.matchAll(/<li id="prompt-(p\d+)">([\s\S]*?)<details([^>]*)>([\s\S]*?)<\/details>/g)].map((m) => ({
    slot: m[1],
    text: decode(m[2]),
    gem: m[3].includes('data-archived-pick') ? decode(m[4].match(/<p>([\s\S]*?)<\/p>/)?.[1] ?? '') : '',
  }))
  if (slots.length !== 7 || slots.some((s) => !s.text)) return null

  let picks = null
  try {
    picks = JSON.parse(await fetchText(`${SELECTIONS}-${date}.json`)).prompts ?? null
  } catch (error) {
    if (!(error instanceof NotPublished)) throw error
  }
  if (!picks && slots.every((s) => !s.gem)) return null

  // Pages with picks do not show the gem: take it from the second archive and
  // pin it to the prompt whose answer list contains it.
  if (picks && slots.some((s) => !s.gem)) {
    const gems = (await loadGemArchive()).get(dive) ?? []
    for (const gem of gems) {
      const key = gemKey(gem)
      const owner = slots.find((s) => !s.gem && (picks[s.slot] ?? []).some(([answer]) => gemKey(answer) === key))
      if (owner) owner.gem = (picks[owner.slot] ?? []).find(([answer]) => gemKey(answer) === key)[0]
    }
  }

  const kind = picks ? 'estimated' : 'gems'
  const prompts = slots.map(({ slot, text, gem }) => {
    const list = (picks?.[slot] ?? []).filter(([answer]) => answer && gemKey(answer) !== gemKey(gem))
    const tiers = { krillion: gem ? [gem] : [], ...estimateTiers(list) }
    const compact = Object.fromEntries(Object.entries(tiers).filter(([, l]) => l.length))
    const count = Object.values(compact).reduce((sum, l) => sum + l.length, 0)
    return { id: `${date}-${slot}`, date, dive, slot, text, count, gems: tiers.krillion, tiers: compact, provisional: kind }
  })
  return { dive, prompts, warnings: [], provisional: kind }
}

/*
 * Second source: krillionanswer.today keeps every dive's full tiered answer list
 * at /answers/<dive>/<slot>.json, with the prompt text on its dive page. Its
 * tiers agree with krilliongame.com wherever both have an answer. It is used
 * where krilliongame.com falls short: answer lists cut off at the page's size
 * cap, and days whose official sheet krilliongame.com has not posted yet.
 */
const SECOND = 'https://krillionanswer.today'
const FIRST_DIVE_DATE = '2026-07-16'

function diveOfDate(date) {
  return Math.round((Date.parse(`${date}T00:00:00Z`) - Date.parse(`${FIRST_DIVE_DATE}T00:00:00Z`)) / 86400000) + 1
}

async function fetchSecondList(date, dive, slot) {
  const file = path.join(CACHE, `second-${dive}-${slot}.json`)
  let raw
  if (!refresh && !isRecent(date) && fs.existsSync(file)) raw = fs.readFileSync(file, 'utf8')
  else {
    raw = await fetchText(`${SECOND}/answers/${dive}/${slot}.json`)
    fs.mkdirSync(CACHE, { recursive: true })
    fs.writeFileSync(file, raw)
  }
  const list = JSON.parse(raw)
  if (!Array.isArray(list) || !list.length) throw new Error(`second source ${dive}/${slot} is empty`)
  const tiers = { krillion: [], deepcut: [], rare: [], schooler: [], tooclever: [], plankton: [] }
  for (const entry of list) {
    const answer = typeof entry?.answer === 'string' ? entry.answer.trim() : ''
    const tier = SCORE_TIER.get(entry?.score) ?? (entry?.tier in tiers ? entry.tier : null)
    if (answer && tier) tiers[tier].push(answer)
  }
  return tiers
}

function compactTiers(tiers) {
  const compact = Object.fromEntries(Object.entries(tiers).filter(([, list]) => list.length))
  const count = Object.values(compact).reduce((sum, list) => sum + list.length, 0)
  return { compact, count }
}

/** Replace a cut-off answer list with the second source's full one, keeping any answer only we have. */
async function fillTruncated(parsed, date) {
  for (const prompt of parsed.prompts) {
    if (!prompt.truncated) continue
    try {
      const full = await fetchSecondList(date, parsed.dive, prompt.slot)
      if (prompt.gems[0] && gemKey(full.krillion[0] ?? '') !== gemKey(prompt.gems[0])) {
        parsed.warnings.push(`${date} ${prompt.slot} second source gem "${full.krillion[0]}" ≠ "${prompt.gems[0]}", not filled`)
        continue
      }
      const seen = new Set(Object.values(full).flat())
      let kept = 0
      for (const [tier, list] of Object.entries(prompt.tiers)) {
        for (const answer of list) {
          if (seen.has(answer)) continue
          full[tier].push(answer)
          kept += 1
        }
      }
      const { compact, count } = compactTiers(full)
      parsed.warnings.push(`${date} ${prompt.slot} cut off at ${prompt.count}, filled to ${count} from the second source (${kept} only here)`)
      prompt.tiers = compact
      prompt.count = count
      prompt.gems = full.krillion
      delete prompt.truncated
    } catch (error) {
      parsed.warnings.push(`${date} ${prompt.slot} cut off; second source failed: ${error.message}`)
    }
  }
  return parsed
}

/** A whole day from the second source, or null when it does not have it yet. */
async function parseSecond(date, dive) {
  let html
  try {
    html = await fetchText(`${SECOND}/krillion-answers-archive/krillion-dive-${dive}/`)
  } catch (error) {
    if (error instanceof NotPublished) return null
    throw error
  }
  // The page data is a JSON string inside a script, so quotes arrive escaped.
  if (!html.includes(`\\"date\\":\\"${date}\\"`)) return null
  const slots = [...html.matchAll(/\\"id\\":\\"(p\d)\\",\\"text\\":\\"(.*?)\\",\\"category/g)].map((m) => ({
    slot: m[1],
    // Escaped twice: once as a JS string in the page, once as JSON inside that.
    text: decode(JSON.parse(`"${JSON.parse(`"${m[2]}"`)}"`)),
  }))
  const unique = [...new Map(slots.map((s) => [s.slot, s])).values()]
  if (unique.length !== 7 || unique.some((s) => !s.text)) return null
  const prompts = []
  for (const { slot, text } of unique) {
    let tiers
    try {
      tiers = await fetchSecondList(date, dive, slot)
    } catch (error) {
      if (error instanceof NotPublished) return null
      throw error
    }
    const { compact, count } = compactTiers(tiers)
    prompts.push({ id: `${date}-${slot}`, date, dive, slot, text, count, gems: tiers.krillion, tiers: compact })
  }
  return { dive, prompts, warnings: [], second: true }
}

function extractDates(html) {
  const raw = html.match(/id="krilling-practice-data">([\s\S]*?)<\/script>/)?.[1]
  if (!raw) return []
  const data = JSON.parse(raw)
  return Array.isArray(data.dates) ? data.dates.map((entry) => entry.date) : []
}

function linkedDates(html) {
  return [...html.matchAll(/krillion-answers\/(\d{4}-\d{2}-\d{2})\//g)].map((m) => m[1])
}

/** Every calendar day from the first dive through today (UTC and a day ahead for time zones). */
function calendarDates(from) {
  const out = []
  const end = new Date(Date.now() + 14 * 3600 * 1000).toISOString().slice(0, 10)
  for (let d = new Date(`${from}T00:00:00Z`); d.toISOString().slice(0, 10) <= end; d.setUTCDate(d.getUTCDate() + 1)) {
    out.push(d.toISOString().slice(0, 10))
  }
  return out
}

class NotPublished extends Error {}

async function fetchText(url) {
  let lastError = new Error(`Failed to fetch ${url}`)
  for (let attempt = 1; attempt <= 4; attempt += 1) {
    try {
      const response = await fetch(url, {
        headers: { 'user-agent': 'Mozilla/5.0 KrillionPractice/1.0' },
        signal: AbortSignal.timeout(180000),
      })
      if (response.status === 404) throw new NotPublished(`404 ${url}`)
      if (!response.ok) throw new Error(`${response.status} ${url}`)
      return await response.text()
    } catch (error) {
      if (error instanceof NotPublished) throw error
      lastError = error instanceof Error ? error : lastError
      await new Promise((resolve) => setTimeout(resolve, 400 * attempt))
    }
  }
  throw lastError
}

/** The newest two days are still collecting answers, so they are always refetched. */
const FRESH_DAYS = 2

function isRecent(date) {
  const ageMs = Date.now() - Date.parse(`${date}T00:00:00Z`)
  return ageMs < FRESH_DAYS * 24 * 3600 * 1000 + 14 * 3600 * 1000
}

async function loadPage(date) {
  const file = path.join(CACHE, `${date}.html`)
  if (!refresh && !isRecent(date) && fs.existsSync(file) && fs.statSync(file).size > 500) {
    return fs.readFileSync(file, 'utf8')
  }
  const html = await fetchText(`${ORIGIN}/${date}/`)
  fs.mkdirSync(CACHE, { recursive: true })
  fs.writeFileSync(file, html)
  return html
}

async function mapPool(items, limit, fn) {
  let cursor = 0
  async function worker() {
    while (cursor < items.length) {
      const index = cursor
      cursor += 1
      await fn(items[index], index)
    }
  }
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, () => worker()))
}

async function main() {
  fs.mkdirSync(PROMPTS_DIR, { recursive: true })
  let dates
  if (only) {
    dates = [only]
  } else {
    // Union of three sources so a day is never skipped: the seed page's embedded
    // date list, every link on the archive index, and every calendar day since dive #1.
    const seed = await fetchText(`${ORIGIN}/2026-07-16/`)
    const archive = await fetchText(`${ORIGIN}/`).catch(() => '')
    const listed = new Set([...extractDates(seed), ...linkedDates(archive)])
    if (listed.size < 7) throw new Error('Date list looks incomplete')
    dates = [...new Set([...listed, ...calendarDates('2026-07-16')])].sort()
    const unlisted = dates.filter((date) => !listed.has(date))
    if (unlisted.length) console.log(`Also checking ${unlisted.length} unlisted days: ${unlisted.join(', ')}`)
  }
  const results = new Array(dates.length)
  const failures = []
  const unpublished = []
  const provisional = []
  const fromSecond = []

  await mapPool(dates, 3, async (date, index) => {
    const started = Date.now()
    try {
      let html = ''
      let parsed = { dive: 0, prompts: [], warnings: [] }
      try {
        html = await loadPage(date)
        parsed = parseDive(html, date)
        if (parsed.prompts.length !== 7) {
          const file = path.join(CACHE, `${date}.html`)
          fs.rmSync(file, { force: true })
          html = await loadPage(date)
          parsed = parseDive(html, date)
        }
      } catch (error) {
        if (!(error instanceof NotPublished)) throw error
      }
      const pending = !html || (parsed.prompts.length === 0 && /still pending|tiers: pending|class="pending-note"/i.test(html))
      if (parsed.prompts.length === 7) {
        await fillTruncated(parsed, date)
      } else if (pending) {
        // No official sheet here yet (a 404, or a placeholder without tiers).
        // Take the day from the second source; failing that, estimate from what
        // the placeholder shows (see parsePending); failing that, retry later.
        const dive = Number(html.match(/Dive #(\d+)/)?.[1] ?? 0) || diveOfDate(date)
        parsed = (await parseSecond(date, dive)) ?? (html ? await parsePending(html, date) : null)
        if (!parsed) throw new NotPublished(`${date} answer sheet still pending`)
        if (parsed.second && html) {
          // Keep krilliongame.com's wording where its placeholder shows the prompt.
          for (const m of html.matchAll(/<li id="prompt-(p\d+)">([\s\S]*?)<details/g)) {
            const prompt = parsed.prompts.find((p) => p.slot === m[1])
            const text = decode(m[2])
            if (prompt && text) prompt.text = text
          }
        }
        if (parsed.second) fromSecond.push(date)
        else provisional.push(`${date} (${parsed.provisional})`)
      }
      if (parsed.prompts.length !== 7) {
        throw new Error(`${date} parsed ${parsed.prompts.length} prompts`)
      }
      for (const prompt of parsed.prompts) {
        fs.writeFileSync(
          path.join(PROMPTS_DIR, `${prompt.id}.json`),
          JSON.stringify({
            id: prompt.id,
            date: prompt.date,
            dive: prompt.dive,
            text: prompt.text,
            tiers: prompt.tiers,
            ...(prompt.provisional ? { provisional: prompt.provisional } : {}),
          }),
        )
      }
      results[index] = parsed
      const answers = parsed.prompts.reduce((sum, prompt) => sum + prompt.count, 0)
      const seconds = ((Date.now() - started) / 1000).toFixed(1)
      console.log(`[${index + 1}/${dates.length}] ${date} dive ${parsed.dive} · ${answers} answers · ${seconds}s`)
      for (const warning of parsed.warnings) console.warn(`  ! ${warning}`)
    } catch (error) {
      if (error instanceof NotPublished) {
        unpublished.push(date)
        return
      }
      const message = error instanceof Error ? error.message : String(error)
      failures.push(`${date}: ${message}`)
      console.error(`[${index + 1}/${dates.length}] ${date} FAILED ${message}`)
    }
  })

  const prompts = results
    .filter(Boolean)
    .flatMap((parsed) => parsed.prompts)
    .sort((a, b) => b.date.localeCompare(a.date) || a.slot.localeCompare(b.slot))
    .map(({ tiers: _tiers, truncated: _truncated, ...meta }) => meta)

  const index = {
    builtAt: new Date().toISOString(),
    source: `${ORIGIN}/`,
    through: prompts.reduce((latest, prompt) => (prompt.date > latest ? prompt.date : latest), ''),
    /** Last day with official tiers. Later days are provisional (see parsePending). */
    officialThrough: prompts.reduce((latest, prompt) => (!prompt.provisional && prompt.date > latest ? prompt.date : latest), ''),
    promptCount: prompts.length,
    answerCount: prompts.reduce((sum, prompt) => sum + prompt.count, 0),
    prompts,
  }
  fs.writeFileSync(INDEX_PATH, JSON.stringify(index))
  console.log(`Wrote ${index.promptCount} prompts, ${index.answerCount} answers, through ${index.through}`)

  const known = prompts.find((prompt) => prompt.text.startsWith('Name a country that shares a land'))
  if (known) {
    console.log(`Check gem: ${known.id} → ${known.gems.join(', ') || '(none)'}`)
  }

  if (fromSecond.length) {
    console.log(`Taken from the second source (not on krilliongame.com yet): ${fromSecond.sort().join(', ')}`)
  }
  if (provisional.length) {
    console.warn(`Provisional (official tiers pending): ${provisional.sort().join(', ')}`)
  }
  if (unpublished.length) {
    console.warn(`Not published at the source yet: ${unpublished.join(', ')}`)
  }
  const diveNumbers = new Set(prompts.map((prompt) => prompt.dive))
  const maxDive = Math.max(0, ...diveNumbers)
  const missingDives = []
  for (let dive = 1; dive <= maxDive; dive += 1) if (!diveNumbers.has(dive)) missingDives.push(dive)
  index.missingDives = missingDives
  fs.writeFileSync(INDEX_PATH, JSON.stringify(index))
  if (missingDives.length) console.warn(`Missing dives (source has no page): #${missingDives.join(', #')}`)

  if (failures.length) {
    console.error(`${failures.length} dates failed`)
    process.exitCode = 1
  }
}

main().catch((error) => {
  console.error(error)
  process.exitCode = 1
})
