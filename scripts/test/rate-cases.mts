// Cases checked by hand against krillion.io (Dec 2026) with its "Answer corrections" preview on.
// "fix" = krillion.io showed a correction pill; "exact" = accepted straight away; "miss" = no echo.
import { prepare, rate } from '../../src/lib/score.ts'
const sheets: Record<string, any> = {
  noodle: { tiers: { plankton: ['Pad thai', 'Ramen'], schooler: ['Pad see ew', 'Lo mein'], rare: ['Pho'] } },
  ape: { tiers: { plankton: ['Gorilla', 'Chimpanzee'], schooler: ['Orangutan', 'Bonobo', 'Human'], rare: ['Western gorilla'] } },
  st: { tiers: { plankton: ['Eleven'], schooler: ['Jim Hopper', 'Steve Harrington', 'Dustin Henderson', 'Billy Hargrove'], rare: ['Mr. Clarke'] } },
  drink: { tiers: { plankton: ['Coffee', 'Tea', 'Hot chocolate'], schooler: ['Latte', 'Chai'], rare: ['Hot cocoa'] } },
  wine: { tiers: { plankton: ['Merlot', 'Red wine'], schooler: ['Riesling', 'Chardonnay', 'Zinfandel', 'Pinot Noir'] } },
  excl: { tiers: { plankton: ['Wow', 'Yay'] } },
  country: { tiers: { plankton: ['France', 'United States', 'United Kingdom'], schooler: ['Netherlands', 'South Korea', 'Ireland', 'Ivory Coast', 'Saint Lucia'] } },
  nfl: { tiers: { plankton: ['San Francisco 49ers', 'Dallas Cowboys', 'Kansas City Chiefs'], schooler: ['Jacksonville Jaguars', 'New England Patriots', 'Los Angeles Rams', 'Los Angeles Chargers'], rare: ['Tampa Bay Buccaneers'] } },
  mlb: { tiers: { plankton: ['Boston Red Sox', 'Toronto Blue Jays', 'Chicago White Sox'], schooler: ['Philadelphia 76ers'] } },
  city: { tiers: { plankton: ['Mexico City', 'Paris'], schooler: ['Quezon City', 'Kansas City'], rare: ['Ho Chi Minh City'] } },
}
const cases: [string, string, string][] = [
  ['noodle', 'pad thai', 'exact Pad thai'], ['noodle', 'padthai', 'fix Pad thai'], ['noodle', 'the pad thai', 'exact Pad thai'],
  ['noodle', 'pad thai dish', 'miss'], ['noodle', 'zzqx', 'miss'],
  ['ape', 'gorila', 'fix Gorilla'], ['ape', 'gorillas', 'fix Gorilla'], ['ape', 'gorilla ape', 'miss'], ['ape', 'western gorila', 'fix Western gorilla'],
  ['ape', 'orangutang', 'fix Orangutan'], ['ape', 'orangutans', 'fix Orangutan'], ['ape', 'humans', 'fix Human'],
  ['st', 'elevn', 'fix Eleven'], ['st', 'elven', 'fix Eleven'], ['st', 'steve harington', 'fix Steve Harrington'],
  ['st', 'dustin hendrsn', 'fix Dustin Henderson'], ['st', 'jim hoper', 'fix Jim Hopper'], ['st', 'hopper', 'fix Jim Hopper'], ['st', 'mr clarke', 'exact Mr. Clarke'],
  ['drink', 'tae', 'miss'], ['drink', 'cofee', 'fix Coffee'], ['drink', 'teas', 'fix Tea'], ['drink', 'hot choclate', 'fix Hot chocolate'],
  ['drink', 'chocolate', 'miss'], ['drink', 'a latte', 'exact Latte'], ['drink', 'lattes', 'fix Latte'],
  ['wine', 'merlott', 'fix Merlot'], ['wine', 'merlot wine', 'miss'], ['wine', 'reisling', 'fix Riesling'], ['wine', 'chardonay', 'fix Chardonnay'], ['wine', 'pino noir', 'fix Pinot Noir'],
  ['excl', 'woww', 'miss'], ['excl', 'yay!', 'exact Yay'],
  ['country', 'frnace', 'fix France'], ['country', 'france country', 'miss'], ['country', 'usa', 'fix United States'], ['country', 'holland', 'fix Netherlands'],
  ['country', 's korea', 'fix South Korea'], ['country', 'republic of ireland', 'fix Ireland'], ['country', 'the uk', 'fix United Kingdom'], ['country', 'st lucia', 'fix Saint Lucia'],
  ['nfl', '49ers', 'fix San Francisco 49ers'], ['nfl', '49s', 'fix San Francisco 49ers'], ['nfl', 'niners', 'fix San Francisco 49ers'],
  ['nfl', 'san francisco 49ers', 'exact San Francisco 49ers'], ['nfl', 'sf 49ers', 'fix San Francisco 49ers'], ['nfl', 'cowboys', 'fix Dallas Cowboys'],
  ['nfl', 'jaguers', 'fix Jacksonville Jaguars'], ['nfl', 'pats', 'fix New England Patriots'], ['nfl', 'bucs', 'fix Tampa Bay Buccaneers'],
  ['nfl', 'chiefs', 'fix Kansas City Chiefs'], ['nfl', 'los angeles', 'miss'], ['nfl', 'rams', 'fix Los Angeles Rams'],
  ['mlb', 'red sox', 'fix Boston Red Sox'], ['mlb', 'blue jays', 'fix Toronto Blue Jays'], ['mlb', 'sox', 'miss'], ['mlb', 'sixers', 'fix Philadelphia 76ers'],
  ['city', 'mexico', 'fix Mexico City'], ['city', 'paris city', 'fix Paris'], ['city', 'quezon', 'fix Quezon City'], ['city', 'ho chi minh', 'fix Ho Chi Minh City'], ['city', 'kansas city', 'exact Kansas City'],
]
let bad = 0
const prepared = Object.fromEntries(Object.entries(sheets).map(([k, v]) => [k, prepare(v)]))
for (const [sheet, typed, want] of cases) {
  const r = rate(prepared[sheet], typed)
  const got = r.tier === 'noecho' ? (r.checkSpelling ? 'spelling' : 'miss') : `${r.corrected ? 'fix' : 'exact'} ${r.answer}`
  if (got !== want) bad++
  console.log(got === want ? 'ok  ' : 'BAD ', typed.padEnd(20), '→', got, got === want ? '' : `(want ${want})`)
}
console.log(bad ? `${bad} failing` : 'all pass')
if (bad) process.exit(1)
