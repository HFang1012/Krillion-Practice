import type { Shard, Tier } from '../types'

// Kept free of value imports so scripts/build-strategy.mjs can run this file in Node.
// Must match TIERS in src/types.ts and the scores in src/lib/tiers.ts.
const TIERS: Tier[] = ['krillion', 'deepcut', 'rare', 'schooler', 'tooclever', 'plankton']
const TIER_SCORE: Record<Tier, number> = { krillion: 100, deepcut: 85, rare: 60, schooler: 30, tooclever: 15, plankton: 10 }

export type Entry = {
  answer: string
  tier: Tier
  score: number
  norm: string
  mask: number
}

export type Prepared = {
  byNorm: Map<string, Entry>
  buckets: Map<number, Entry[]>
  /**
   * The end of a proper name: a surname ("hopper" → Jim Hopper) or a team nickname
   * ("49ers" → San Francisco 49ers, "red sox" → Boston Red Sox). Used only when one answer has it.
   */
  surnames: Map<string, Entry[]>
  /** The same short forms, one answer each, so a typo of a nickname is still caught. */
  shortForms: Map<string, Entry>
  /** Initials of multi-word answers ("lotr" → The Lord of the Rings), one answer each. */
  acronyms: Map<string, Entry>
}

const ALPHA = 'abcdefghijklmnopqrstuvwxyz0123456789 '
const ROW = new Uint16Array(96)
const NEXT = new Uint16Array(96)

/** Same folding the archive practice tool uses before an exact sheet match. */
export function normalize(value: string): string {
  return value
    .toLowerCase()
    .trim()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
}

function charMask(value: string): number {
  let mask = 0
  for (let i = 0; i < value.length; i += 1) {
    const code = value.charCodeAt(i)
    let bit = 36
    if (code >= 97 && code <= 122) bit = code - 97
    else if (code >= 48 && code <= 57) bit = 26 + (code - 48)
    mask |= 1 << bit
  }
  return mask
}

function bitCount(value: number): number {
  let count = 0
  let rest = value
  while (rest) {
    rest &= rest - 1
    count += 1
  }
  return count
}

function sharedPrefix(a: string, b: string): number {
  const limit = Math.min(a.length, b.length)
  let i = 0
  while (i < limit && a.charCodeAt(i) === b.charCodeAt(i)) i += 1
  return i
}

function editAtMost(a: string, b: string, max: number): number | null {
  const aLen = a.length
  const bLen = b.length
  if (Math.abs(aLen - bLen) > max || aLen >= ROW.length || bLen >= ROW.length) return null
  for (let j = 0; j <= bLen; j += 1) ROW[j] = j
  for (let i = 1; i <= aLen; i += 1) {
    NEXT[0] = i
    let rowMin = i
    const code = a.charCodeAt(i - 1)
    for (let j = 1; j <= bLen; j += 1) {
      const cost = code === b.charCodeAt(j - 1) ? 0 : 1
      const del = ROW[j] + 1
      const ins = NEXT[j - 1] + 1
      const sub = ROW[j - 1] + cost
      let value = del < ins ? del : ins
      if (sub < value) value = sub
      NEXT[j] = value
      if (value < rowMin) rowMin = value
    }
    if (rowMin > max) return null
    for (let j = 0; j <= bLen; j += 1) ROW[j] = NEXT[j]
  }
  return ROW[bLen] <= max ? ROW[bLen] : null
}

/** krillion.io ignores a leading article: "the pad thai" and "a latte" are exact hits. */
export function stripArticle(norm: string): string {
  return norm.replace(/^(?:the|a|an) (?=\S)/, '')
}

/**
 * Looks like a proper name: two to four capitalised words, where a word may also start with
 * a digit ("Jim Hopper", "San Francisco 49ers", "Philadelphia 76ers", "Boston Red Sox").
 * "Hot chocolate" is not one, so "chocolate" alone stays a miss, as on krillion.io.
 */
function isName(answer: string): boolean {
  const words = answer.trim().split(/\s+/).filter((word) => word !== '&')
  return (
    words.length >= 2 &&
    words.length <= 4 &&
    words.every((word) => /^(?:[A-Z\u00C0-\u00DE][\p{L}'.-]*|[0-9]+[\p{L}]*\.?)$/u.test(word))
  )
}

export function prepare(shard: Shard): Prepared {
  const byNorm = new Map<string, Entry>()
  for (const tier of TIERS) {
    const score = TIER_SCORE[tier]
    for (const answer of shard.tiers[tier] ?? []) {
      const norm = normalize(answer)
      if (!norm) continue
      const prev = byNorm.get(norm)
      if (prev && prev.score >= score) continue
      byNorm.set(norm, { answer, tier, score, norm, mask: charMask(norm) })
    }
  }
  // "The Office" is also reachable as "office", unless that is an answer of its own.
  for (const entry of [...byNorm.values()]) {
    const bare = stripArticle(entry.norm)
    if (bare !== entry.norm && !byNorm.has(bare)) byNorm.set(bare, entry)
  }
  const buckets = new Map<number, Entry[]>()
  const surnames = new Map<string, Entry[]>()
  const seen = new Set<Entry>()
  for (const entry of byNorm.values()) {
    if (seen.has(entry)) continue
    seen.add(entry)
    const list = buckets.get(entry.norm.length)
    if (list) list.push(entry)
    else buckets.set(entry.norm.length, [entry])
    if (isName(entry.answer)) {
      const words = entry.norm.split(' ')
      const keys = new Set<string>()
      const last = words[words.length - 1]
      if (last.length >= 4 || /\d/.test(last)) keys.add(last)
      // "Red Sox", "Blue Jays", "Maple Leafs", "Trail Blazers".
      if (words.length >= 3) keys.add(words.slice(-2).join(' '))
      for (const key of keys) {
        const named = surnames.get(key)
        if (named) named.push(entry)
        else surnames.set(key, [entry])
      }
    }
  }
  const shortForms = new Map<string, Entry>()
  for (const [key, list] of surnames) {
    if (list.length === 1 && !byNorm.has(key)) shortForms.set(key, list[0])
  }
  return { byNorm, buckets, surnames, shortForms, acronyms: buildAcronyms(byNorm) }
}

const SMALL_WORDS = new Set(['of', 'the', 'and', 'a', 'an', 'in', 'on', 'for', 'to', 'at', 'by', 'with', 'de', 'la', 'le', 'du', 'del'])
const NUMBER_WORD = /^(?:\d+|[ivx]+)$/

/**
 * Every way someone might abbreviate a multi-word answer:
 *   The Lord of the Rings → lotr, lr · Grand Theft Auto V → gtav, gta v
 *   Ultimate Fighting Championship → ufc · Kentucky Fried Chicken → kfc
 */
export function acronymKeys(norm: string): string[] {
  const words = stripArticle(norm).split(' ').filter(Boolean)
  if (words.length < 2) return []
  const tail = words.length > 2 && NUMBER_WORD.test(words[words.length - 1]) ? words[words.length - 1] : null
  const body = tail ? words.slice(0, -1) : words
  if (body.length < 2) return []
  const initials = (list: string[]) => list.map((word) => (/^\d+$/.test(word) ? word : word[0])).join('')
  const forms = new Set<string>([initials(body)])
  const content = body.filter((word) => !SMALL_WORDS.has(word))
  if (content.length >= 2) forms.add(initials(content))
  const keys = new Set<string>()
  for (const form of forms) {
    if (form.length < 3 && !tail) continue
    keys.add(form)
    if (tail) {
      keys.add(form + tail)
      keys.add(`${form} ${tail}`)
    }
  }
  return [...keys]
}

function buildAcronyms(byNorm: Map<string, Entry>): Map<string, Entry> {
  const found = new Map<string, Entry | null>()
  const seen = new Set<Entry>()
  for (const entry of byNorm.values()) {
    if (seen.has(entry)) continue
    seen.add(entry)
    // "The Legend of Zelda: Breath of the Wild" → also botw (and loz) from each side of the colon.
    const parts = entry.answer.split(/\s*[:–—]\s+|\s+-\s+/).map(normalize).filter(Boolean)
    const keys = new Set([entry.norm, ...(parts.length > 1 ? parts : [])].flatMap(acronymKeys))
    for (const key of keys) {
      const prev = found.get(key)
      // Two answers share the initials: neither gets them.
      found.set(key, prev === undefined || prev === entry ? entry : null)
    }
  }
  const acronyms = new Map<string, Entry>()
  for (const [key, entry] of found) {
    if (entry && !byNorm.has(key)) acronyms.set(key, entry)
  }
  return acronyms
}

type Near = { hit: Entry | null; ambiguous: boolean }

function withinOne(norm: string, byNorm: Map<string, Entry>): Near {
  const hits: Entry[] = []
  const seen = new Set<string>()
  const consider = (candidate: string) => {
    const hit = byNorm.get(candidate)
    // krillion.io never fixes a typo into an answer shorter than four letters ("woww" is not "wow").
    if (!hit || seen.has(hit.norm) || hit.norm === norm || hit.norm.length < 4) return
    seen.add(hit.norm)
    hits.push(hit)
  }

  for (let i = 0; i <= norm.length; i += 1) {
    const left = norm.slice(0, i)
    const right = norm.slice(i)
    if (right) consider(left + right.slice(1))
    if (right.length > 1) consider(left + right[1] + right[0] + right.slice(2))
    for (let k = 0; k < ALPHA.length; k += 1) {
      const char = ALPHA[k]
      if (right && char !== right[0]) consider(left + char + right.slice(1))
      consider(left + char + right)
    }
  }

  if (hits.length === 0) return { hit: null, ambiguous: false }
  hits.sort(
    (a, b) => sharedPrefix(norm, b.norm) - sharedPrefix(norm, a.norm) || b.score - a.score,
  )
  if (hits.length === 1) return { hit: hits[0], ambiguous: false }
  if (sharedPrefix(norm, hits[0].norm) > sharedPrefix(norm, hits[1].norm)) return { hit: hits[0], ambiguous: false }
  return { hit: null, ambiguous: true }
}

function withinTwo(norm: string, buckets: Map<number, Entry[]>): Near {
  const queryMask = charMask(norm)
  let found: Entry | null = null
  for (let length = norm.length - 2; length <= norm.length + 2; length += 1) {
    const bucket = buckets.get(length)
    if (!bucket) continue
    for (const entry of bucket) {
      if (bitCount(queryMask ^ entry.mask) > 4) continue
      const distance = editAtMost(norm, entry.norm, 2)
      if (distance == null || distance < 1 || distance > 2) continue
      if (found && found.norm !== entry.norm) return { hit: null, ambiguous: true }
      found = entry
    }
  }
  return { hit: found, ambiguous: false }
}

/** Whole-phrase aliases krillion.io accepts as a correction ("usa" → United States). */
const PHRASE_ALIASES: Record<string, string[]> = {
  usa: ['united states'],
  us: ['united states'],
  america: ['united states'],
  'united states of america': ['united states'],
  'the us': ['united states'],
  'the usa': ['united states'],
  uk: ['united kingdom'],
  'the uk': ['united kingdom'],
  'great britain': ['united kingdom'],
  britain: ['united kingdom'],
  holland: ['netherlands'],
  'the netherlands': ['netherlands'],
  uae: ['united arab emirates'],
  drc: ['democratic republic of the congo', 'dr congo'],
  'dr congo': ['democratic republic of the congo'],
  czechia: ['czech republic'],
  'czech republic': ['czechia'],
  burma: ['myanmar'],
  myanmar: ['burma'],
  'ivory coast': ['cote d ivoire'],
  'cote d ivoire': ['ivory coast'],
  swaziland: ['eswatini'],
  eswatini: ['swaziland'],
  'east timor': ['timor leste'],
  'timor leste': ['east timor'],
  ussr: ['soviet union'],
  nyc: ['new york city', 'new york'],
  'new york city': ['new york'],
  la: ['los angeles'],
  sf: ['san francisco'],
  dc: ['washington dc', 'washington d c'],
  'washington dc': ['washington'],
  vegas: ['las vegas'],
  philly: ['philadelphia'],
  nola: ['new orleans'],
  'hot coco': ['hot cocoa', 'hot chocolate'],
  'man u': ['manchester united'],
  'man utd': ['manchester united'],
  'man united': ['manchester united'],
  'man city': ['manchester city'],
  spurs: ['tottenham hotspur', 'san antonio spurs'],
  barca: ['barcelona', 'fc barcelona'],
  'real': ['real madrid'],
  'atleti': ['atletico madrid'],
  bayern: ['bayern munich', 'fc bayern munich'],
  psg: ['paris saint germain'],
  'inter': ['inter milan'],
  juve: ['juventus'],
  'hot cocoa': ['hot chocolate'],
}

/** Word-level abbreviations, tried in both directions. */
const WORD_ALIASES: Record<string, string[]> = {
  s: ['south'],
  n: ['north'],
  e: ['east'],
  w: ['west'],
  st: ['saint', 'street'],
  saint: ['st'],
  mt: ['mount', 'mountain'],
  mount: ['mt'],
  ft: ['fort'],
  fort: ['ft'],
  dr: ['doctor'],
  doctor: ['dr'],
  mr: ['mister'],
  mister: ['mr'],
  jr: ['junior'],
  sr: ['senior'],
  and: ['n'],
  // City abbreviations on team names.
  sf: ['san francisco'],
  la: ['los angeles'],
  ny: ['new york'],
  kc: ['kansas city'],
  gb: ['green bay'],
  tb: ['tampa bay'],
  ne: ['new england'],
  nyc: ['new york'],
  philly: ['philadelphia'],
  // Team nicknames.
  niners: ['49ers'],
  '49s': ['49ers'],
  '49er': ['49ers'],
  sixers: ['76ers'],
  '76s': ['76ers'],
  pats: ['patriots'],
  bucs: ['buccaneers'],
  jags: ['jaguars'],
  phins: ['dolphins'],
  fins: ['dolphins'],
  cards: ['cardinals'],
  boys: ['cowboys'],
  bolts: ['chargers', 'lightning'],
  skins: ['redskins', 'commanders'],
  mavs: ['mavericks'],
  cavs: ['cavaliers'],
  wolves: ['timberwolves', 'wolverhampton wanderers'],
  blazers: ['trail blazers'],
  dbacks: ['diamondbacks'],
  nats: ['nationals'],
  halos: ['angels'],
  habs: ['canadiens'],
  pens: ['penguins'],
  canes: ['hurricanes'],
  sens: ['senators'],
  avs: ['avalanche'],
  '1': ['one'],
  '2': ['two'],
  '3': ['three'],
  '4': ['four'],
  '5': ['five'],
}

/** Place words that krillion.io's aliases add or drop ("mexico city" ↔ "mexico"). */
const PLACE_WORDS = ['city', 'town', 'village', 'island', 'islands', 'state', 'province', 'county', 'district']
const PREFIXES = ['republic of ', 'the republic of ', 'kingdom of ', 'state of ', 'city of ', 'principality of ']

function singulars(norm: string): string[] {
  const out: string[] = []
  if (norm.length < 4) return out
  if (norm.endsWith('ies')) out.push(norm.slice(0, -3) + 'y')
  if (norm.endsWith('es')) out.push(norm.slice(0, -2))
  if (norm.endsWith('s') && !norm.endsWith('ss')) out.push(norm.slice(0, -1))
  return out
}

/** Every alternate spelling of the guess that krillion.io would correct to a listed answer. */
function variants(norm: string): string[] {
  const out = new Set<string>()
  const add = (value: string) => {
    const v = value.replace(/\s+/g, ' ').trim()
    if (v && v !== norm) out.add(v)
  }
  for (const alias of PHRASE_ALIASES[norm] ?? []) add(alias)
  for (const one of singulars(norm)) add(one)
  // The plural is listed and the guess is singular.
  add(norm + 's')
  add(norm + 'es')
  if (/[^aeiou]y$/.test(norm)) add(norm.slice(0, -1) + 'ies')
  for (const prefix of PREFIXES) if (norm.startsWith(prefix)) add(norm.slice(prefix.length))
  const words = norm.split(' ')
  words.forEach((word, i) => {
    for (const swap of WORD_ALIASES[word] ?? []) add([...words.slice(0, i), swap, ...words.slice(i + 1)].join(' '))
  })
  const last = words[words.length - 1]
  if (words.length > 1 && PLACE_WORDS.includes(last)) add(words.slice(0, -1).join(' '))
  for (const place of PLACE_WORDS) add(`${norm} ${place}`)
  if (words.length > 1) add(words.join(''))
  return [...out]
}

export type RateHit = {
  norm: string
  tier: Tier | 'noecho'
  score: number
  answer: string | null
  /** True when the guess was not the listed spelling: krillion.io shows these as a correction first. */
  corrected: boolean
  /** Close to more than one answer: krillion.io says "Check your spelling." */
  checkSpelling?: boolean
}

const MISS = (norm: string, checkSpelling = false): RateHit => ({
  norm,
  tier: 'noecho',
  score: 0,
  answer: null,
  corrected: false,
  ...(checkSpelling ? { checkSpelling: true } : {}),
})

const hitOf = (entry: Entry, corrected: boolean): RateHit => ({
  norm: entry.norm,
  tier: entry.tier,
  score: entry.score,
  answer: entry.answer,
  corrected,
})

function typo(prepared: Prepared, norm: string): Near {
  if (norm.length < 4 || norm.length > 90) return { hit: null, ambiguous: false }
  const close = withinOne(norm, prepared.byNorm)
  if (close.hit || close.ambiguous || norm.length < 8) return close
  return withinTwo(norm, prepared.buckets)
}

/**
 * Rates a guess the way krillion.io does, as far as its behaviour can be seen from outside:
 * case, accents, punctuation and a leading "the/a/an" never matter; plurals, common
 * abbreviations and aliases, a surname on its own, and typos a letter or two off are
 * offered as corrections; a guess close to several answers asks you to check the spelling.
 */
export function rate(prepared: Prepared, raw: string): RateHit {
  const full = normalize(raw)
  if (!full) return MISS(full)
  const norm = stripArticle(full)

  const exact = prepared.byNorm.get(full) ?? prepared.byNorm.get(norm)
  if (exact) return hitOf(exact, false)

  for (const variant of variants(norm)) {
    const hit = prepared.byNorm.get(variant) ?? prepared.byNorm.get(stripArticle(variant))
    if (hit) return hitOf(hit, true)
  }
  if (PHRASE_ALIASES[full]) {
    for (const alias of PHRASE_ALIASES[full]) {
      const hit = prepared.byNorm.get(alias)
      if (hit) return hitOf(hit, true)
    }
  }

  for (const key of [norm, ...variants(norm)]) {
    const named = prepared.surnames.get(key)
    if (named && named.length === 1) return hitOf(named[0], true)
  }

  // Initials: "N.Y.C." and "n y c" read as "nyc"; a plural acronym ("ufcs") too.
  const squeezed = /^(?:[a-z0-9] )+[a-z0-9]$/.test(norm) ? norm.replace(/ /g, '') : norm
  const acronym =
    prepared.acronyms.get(squeezed) ??
    (squeezed.endsWith('s') ? prepared.acronyms.get(squeezed.slice(0, -1)) : undefined)
  // Short guesses are far likelier to be initials than a typo; longer ones get the typo check first.
  if (acronym && squeezed.length <= 5) return hitOf(acronym, true)

  let ambiguous = false
  // Try with the article too: "the ptt" is one letter off "the pitt", "ptt" is too short to fix.
  for (const candidate of new Set([norm, full, ...singulars(norm)])) {
    const near = typo(prepared, candidate)
    if (near.hit) return hitOf(near.hit, true)
    if (near.ambiguous) ambiguous = true
  }
  // A typo of a nickname or surname ("jaguers", "hoppr").
  if (!ambiguous && norm.length >= 4) {
    const near = withinOne(norm, prepared.shortForms)
    if (near.hit) return hitOf(near.hit, true)
    if (near.ambiguous) ambiguous = true
  }
  if (acronym) return hitOf(acronym, true)
  return MISS(norm, ambiguous)
}

export function spreadAnswers(list: string[], count: number): string[] {
  if (list.length <= count) return list.slice()
  const picked: string[] = []
  for (let i = 0; i < count; i += 1) {
    const index = Math.min(list.length - 1, Math.floor(((i + 0.5) * list.length) / count))
    picked.push(list[index])
  }
  return picked
}
