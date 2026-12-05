/**
 * Common autocorrects: short strings (4–5 letters) that the game's typo fix
 * turns into a real, usually deep answer on many different questions.
 *
 * The scorer (src/lib/score.ts) tries an exact match first. If there is none,
 * a 4+ letter guess is corrected to the sheet answer one edit away (a letter
 * dropped, added, swapped or changed), as long as one answer is the clear best.
 * Checking every string on every sheet is far too slow, so this runs in passes:
 *   1. Count, for every 4–5 letter string, how many sheets have a Rare-or-deeper
 *      answer one edit away. Strings are packed into integers so the counts fit
 *      in typed arrays instead of a Map with millions of keys.
 *   2. Keep the best candidates and note which sheets they can reach at all.
 *   3. Run the real scorer on just those sheets for the final, exact result.
 */
import { normalize, prepare, rate } from '../src/lib/score.ts'

const LETTERS = 'abcdefghijklmnopqrstuvwxyz '
const BASE = 28 // 1..26 letters, 27 space; 0 never used, so lengths cannot collide
const SIZE = BASE ** 5
const GOOD = new Set(['krillion', 'deepcut', 'rare'])
const MIN_SHEETS = 12
const CANDIDATES = 3000

function encode(s) {
  let value = 0
  for (let i = 0; i < s.length; i += 1) {
    const c = s.charCodeAt(i)
    if (c === 32) value = value * BASE + 27
    else if (c >= 97 && c <= 122) value = value * BASE + (c - 96)
    else return -1
  }
  return value
}

function decode(value) {
  let s = ''
  while (value) {
    s = LETTERS[(value % BASE) - 1] + s
    value = Math.floor(value / BASE)
  }
  return s
}

const typeable = (s) => s.length >= 4 && s.length <= 5 && s[0] !== ' ' && s[s.length - 1] !== ' ' && !s.includes('  ')

/** Every 4–5 letter string within one edit of `a`, including `a` itself. */
function neighbors(a, emit) {
  if (typeable(a)) emit(a)
  for (let i = 0; i <= a.length; i += 1) {
    const left = a.slice(0, i)
    const right = a.slice(i)
    if (right) {
      const dropped = left + right.slice(1)
      if (typeable(dropped)) emit(dropped)
    }
    if (right.length > 1) {
      const swapped = left + right[1] + right[0] + right.slice(2)
      if (typeable(swapped)) emit(swapped)
    }
    for (const ch of LETTERS) {
      if (right && ch !== right[0]) {
        const changed = left + ch + right.slice(1)
        if (typeable(changed)) emit(changed)
      }
      const added = left + ch + right
      if (typeable(added)) emit(added)
    }
  }
}

/**
 * @param {{tiers: Record<string, string[]>}[]} sheets in question order
 * @param {number} limit how many strings to return
 * @returns {{typed: string, hits: [sheet: number, tier: string, answer: string, corrected: boolean][]}[]}
 */
export function findAutocorrects(sheets, limit) {
  const each = (onlyGood, fn) => {
    sheets.forEach((sheet, si) => {
      for (const [tier, list] of Object.entries(sheet.tiers)) {
        if (onlyGood && !GOOD.has(tier)) continue
        for (const answer of list) {
          const a = normalize(answer)
          if (a.length >= 3 && a.length <= 6) neighbors(a, (s) => fn(s, si))
        }
      }
    })
  }

  // Pass 1: sheets with a deep answer one edit away, per string.
  const lastSheet = new Int32Array(SIZE).fill(-1)
  const sheetsNear = new Uint16Array(SIZE)
  each(true, (s, si) => {
    const v = encode(s)
    if (v >= 0 && lastSheet[v] !== si) {
      lastSheet[v] = si
      sheetsNear[v] += 1
    }
  })
  const best = []
  for (let v = 0; v < SIZE; v += 1) if (sheetsNear[v] >= MIN_SHEETS) best.push(v)
  best.sort((a, b) => sheetsNear[b] - sheetsNear[a])

  // Pass 2: every sheet each candidate could land on, deep or not.
  const reach = new Map(best.slice(0, CANDIDATES).map((v) => [v, new Set()]))
  each(false, (s, si) => {
    const v = encode(s)
    if (v >= 0) reach.get(v)?.add(si)
  })

  // Pass 3: the real scorer decides.
  const prepared = new Map()
  const results = []
  for (const [v, sheetSet] of reach) {
    const typed = decode(v)
    const hits = []
    let deepFixes = 0
    for (const si of [...sheetSet].sort((a, b) => a - b)) {
      let p = prepared.get(si)
      if (!p) prepared.set(si, (p = prepare(sheets[si])))
      const r = rate(p, typed)
      if (r.tier === 'noecho' || !r.answer) continue
      hits.push([si, r.tier, r.answer, r.corrected])
      if (r.corrected && GOOD.has(r.tier)) deepFixes += 1
    }
    results.push({ typed, hits, deepFixes })
  }
  results.sort((a, b) => b.deepFixes - a.deepFixes || b.hits.length - a.hits.length || a.typed.localeCompare(b.typed))
  return results.slice(0, limit)
}
