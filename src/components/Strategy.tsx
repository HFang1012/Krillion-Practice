import { useEffect, useMemo, useState } from 'react'
import { TIERS, type Tier } from '../types'
import { fold } from '../lib/rules'
import { TIER_META, sourceLabel } from '../lib/tiers'
import { deepFixes, deepShare, loadStrategy, verdictOf, withinTopic, type AnswerRow, type Strategy as StrategyData } from '../lib/strategy'
import { CopyChip } from './CopyChip'
import { Descending } from './Descending'
import { Sprite } from './Sprite'
import { TopBar } from './TopBar'

const PAGE = 50
/** Deep picks and traps need this many questions behind them to mean anything. */
const SOLID = 8
/** Within one topic there are fewer questions, so the bar is lower. */
const SOLID_IN_TOPIC = 4

type Lens = 'common' | 'deep' | 'traps' | 'gems' | 'autocorrect' | 'categories'

const LENSES: { id: Lens; label: string; copy: string }[] = [
  { id: 'common', label: 'Most common', copy: 'Answers that turn up on the most questions. Open one to see where it landed each time.' },
  {
    id: 'deep',
    label: 'Deep picks',
    copy: 'Recurring answers that usually score Rare or deeper. Safe to reach for when they fit.',
  },
  {
    id: 'traps',
    label: 'Traps',
    copy: 'Recurring answers that usually score Schooler or lower. Everyone else thinks of them too.',
  },
  { id: 'gems', label: 'Past gems', copy: 'Answers that have been One in a Krillion, most repeated first.' },
  {
    id: 'autocorrect',
    label: 'Autocorrects',
    copy: 'Short strings the game fixes into a different real answer on question after question, usually a deep one. Open one to see what it turns into each time.',
  },
  {
    id: 'categories',
    label: 'By category',
    copy: 'Question types that keep coming back, with the answers to go for and the ones to skip.',
  },
]

const pct = (value: number) => `${Math.round(value * 100)}%`

/** krillion.io's own order: surface to trench, plankton first and the gem at the bottom. */
const DIVE_ORDER = [...TIERS].reverse()
const mixOf = (row: AnswerRow, tier: Tier) => row.mix[TIERS.indexOf(tier)]

/** A core sample: length is how many questions, bands are the tiers it landed in. */
function Strata({ row, scale }: { row: AnswerRow; scale: number }) {
  const summary = DIVE_ORDER.map((tier) => (mixOf(row, tier) ? `${mixOf(row, tier)} ${TIER_META[tier].label}` : null))
    .filter(Boolean)
    .join(', ')
  return (
    <span className="strata" style={{ ['--reach' as string]: `${Math.max(6, (row.questions / scale) * 100)}%` }}>
      <span className="strata-core" role="img" aria-label={summary} title={summary}>
        {DIVE_ORDER.map((tier) =>
          mixOf(row, tier) ? <span key={tier} data-tier={tier} style={{ flexGrow: mixOf(row, tier) }} /> : null,
        )}
      </span>
    </span>
  )
}

function AnswerDetail({
  row,
  topicName,
  onOpenQuestion,
}: {
  row: AnswerRow
  topicName: string | null
  onOpenQuestion: (id: string) => void
}) {
  const verdict = verdictOf(row)
  const auto = row.hits.some((hit) => hit.landed !== undefined)
  const fixes = auto ? deepFixes(row) : 0
  // Read top to bottom like a dive: plankton near the surface, the gem on the trench floor.
  const groups = DIVE_ORDER.flatMap((tier) => {
    const hits = row.hits.filter((hit) => hit.tier === tier)
    return hits.length ? [{ tier, hits }] : []
  })
  return (
    <div className="strat-detail">
      <p className="strat-verdict" data-tone={verdict.tone}>
        {auto ? `Fixed into a Rare or deeper answer on ${fixes} ${topicName ? `${topicName} ` : ''}questions` : verdict.label}
      </p>
      <p className="strat-facts">
        {auto
          ? `It counts on ${row.questions} questions in all and averages ${Math.round(row.average)} points. Type it as written: 4+ letters is what lets the game fix it.`
          : null}
        {auto ? null : `Average ${Math.round(row.average)} points, about ${(Math.round(row.average) * 10).toLocaleString('en-US')} m down.`}{auto ? null : <> Rare or deeper on {pct(deepShare(row))} of its {row.questions}{' '}
        {topicName ? `${topicName} ` : ''}questions{row.gems ? `, and the gem ${row.gems === 1 ? 'once' : `${row.gems} times`}` : ''}.</>}
      </p>
      <div className="strat-copy">
        <CopyChip answer={row.answer} />
      </div>
      {groups.map((group) => (
        <section key={group.tier} className="strat-tier">
          <h3 className="strat-tierline" data-tier={group.tier}>
            <span className="strat-tierline-tag">
              <Sprite tier={group.tier} size={20} />
              {TIER_META[group.tier].label} · {TIER_META[group.tier].score}
              {group.hits.length > 1 ? <small>{group.hits.length}</small> : null}
            </span>
          </h3>
          <ul className="strat-questions">
            {group.hits.map((hit) => (
              <li key={hit.id}>
                <button type="button" onClick={() => onOpenQuestion(hit.id)} title="Open this question in Learn">
                  <span>
                    {hit.text}
                    {hit.landed !== undefined ? (
                      <em className="strat-landed">{hit.corrected ? `becomes ${hit.landed}` : 'on the sheet as typed'}</em>
                    ) : null}
                  </span>
                  <small>
                    {sourceLabel(hit.dive, hit.date)}
                  </small>
                </button>
              </li>
            ))}
          </ul>
        </section>
      ))}
    </div>
  )
}

function AnswerList({
  rows,
  topicNames,
  topicName = null,
  ranked = true,
  openKey,
  onToggle,
  onOpenQuestion,
  empty,
}: {
  rows: AnswerRow[]
  topicNames: string[]
  /** Set when the list is narrowed to one topic: tags are hidden and the detail says so. */
  topicName?: string | null
  ranked?: boolean
  openKey: string | null
  onToggle: (key: string) => void
  onOpenQuestion: (id: string) => void
  empty: string
}) {
  const [shown, setShown] = useState(PAGE)
  useEffect(() => setShown(PAGE), [rows])
  const scale = rows.reduce((max, row) => Math.max(max, row.questions), 1)
  const visible = rows.slice(0, shown)

  if (rows.length === 0) return <p className="dictionary-note">{empty}</p>

  return (
    <>
      <ol className={`strat-list${ranked ? '' : ' is-unranked'}`}>
        {visible.map((row, index) => {
          const open = openKey === row.key
          return (
            <li key={row.key} className={open ? 'is-open' : undefined}>
              <button type="button" className="strat-row" aria-expanded={open} onClick={() => onToggle(row.key)}>
                {ranked ? <span className="strat-rank">{index + 1}</span> : null}
                <span className="strat-label">
                  <span className="strat-name">
                    {row.answer}
                    {row.gems ? (
                      <img
                        className="sprite krill strat-gem"
                        src={TIER_META.krillion.art}
                        alt={row.gems === 1 ? 'was the gem once' : `was the gem ${row.gems} times`}
                        width={22}
                        height={22}
                      />
                    ) : null}
                  </span>
                  {topicName ? null : (
                    <span className="strat-tags">
                      {row.topics.map((t) => (
                        <span key={t} data-topic={t}>
                          {topicNames[t]}
                        </span>
                      ))}
                    </span>
                  )}
                </span>
                <span className="strat-count">
                  {row.questions}
                  <small>{row.questions === 1 ? 'question' : 'questions'}</small>
                </span>
                <Strata row={row} scale={scale} />
              </button>
              {open ? <AnswerDetail row={row} topicName={topicName} onOpenQuestion={onOpenQuestion} /> : null}
            </li>
          )
        })}
      </ol>
      {rows.length > shown ? (
        <button type="button" className="btn strat-more" onClick={() => setShown((n) => n + PAGE)}>
          Show {Math.min(PAGE, rows.length - shown)} more of {(rows.length - shown).toLocaleString('en-US')}
        </button>
      ) : null}
    </>
  )
}

function Legend() {
  return (
    <ul className="strat-legend" aria-label="Tier colors, surface to trench">
      {DIVE_ORDER.map((tier) => (
        <li key={tier} data-tier={tier}>
          <Sprite tier={tier} size={18} />
          {TIER_META[tier].label}
        </li>
      ))}
    </ul>
  )
}

export function Strategy({
  points,
  onHome,
  onNavigate,
}: {
  points: number
  onHome: () => void
  onNavigate: (hash: string) => void
}) {
  const [data, setData] = useState<StrategyData | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [lens, setLens] = useState<Lens>('common')
  const [query, setQuery] = useState('')
  const [openKey, setOpenKey] = useState<string | null>(null)
  const [head, setHead] = useState<string | null>(null)
  const [topic, setTopic] = useState<number | null>(null)

  useEffect(() => {
    let cancel = false
    loadStrategy()
      .then((next) => {
        if (!cancel) setData(next)
      })
      .catch((err: unknown) => {
        if (!cancel) setError(err instanceof Error ? err.message : 'Could not load the strategy sheet.')
      })
    return () => {
      cancel = true
    }
  }, [])

  const needle = fold(query)

  // Narrowing to a topic recounts every answer on that topic's questions only.
  // Autocorrects are their own list; everything else reads the recurring answers.
  const auto = lens === 'autocorrect'
  const pool = useMemo(() => {
    if (!data) return []
    const source = auto ? data.autocorrects : data.answers
    if (topic === null) return source
    return source
      .map((row) => withinTopic(row, topic))
      .filter((row): row is AnswerRow => row !== null)
      .sort((a, b) => b.questions - a.questions || b.average - a.average || a.answer.localeCompare(b.answer))
  }, [data, topic, auto])

  const solid = topic === null ? SOLID : SOLID_IN_TOPIC

  const rows = useMemo(() => {
    const all = pool
    if (needle) return all.filter((row) => row.key.includes(needle))
    if (lens === 'deep')
      return all
        .filter((row) => row.questions >= solid && row.average >= 60)
        .sort((a, b) => b.average - a.average || b.questions - a.questions)
    if (lens === 'traps')
      return all
        .filter((row) => row.questions >= solid && row.average <= 30)
        .sort((a, b) => a.average - b.average || b.questions - a.questions)
    if (auto) return all.slice().sort((a, b) => deepFixes(b) - deepFixes(a) || b.questions - a.questions)
    if (lens === 'gems') return all.filter((row) => row.gems > 0).sort((a, b) => b.gems - a.gems || b.questions - a.questions)
    return all
  }, [pool, lens, needle, solid, auto])

  const playbooks = data ? data.playbooks.filter((p) => topic === null || p.topic === topic) : []
  const playbook = playbooks.find((p) => p.head === head) ?? playbooks[0] ?? null
  const topicName = data && topic !== null ? data.topics[topic] : null

  function toggle(key: string) {
    setOpenKey((prev) => (prev === key ? null : key))
  }

  function openQuestion(id: string) {
    onNavigate(`#/learn/${id}`)
  }

  const lensMeta = LENSES.find((l) => l.id === lens)!

  return (
    <div className="screen">
      <TopBar mode="Strategy" points={points} onHome={onHome} />
      <main className="sheet strat-sheet">
        <p className="dive-label">
          {data
            ? `${data.answers.length.toLocaleString('en-US')} recurring answers across ${data.questionCount.toLocaleString('en-US')} questions · through ${data.through}`
            : 'Reading every sheet'}
        </p>
        <h1 className="prompt">strategy</h1>

        {error ? <p className="error">{error}</p> : null}
        {!data && !error ? <Descending /> : null}

        {data ? (
          <>
            <form className="dict-search strat-search" onSubmit={(event) => event.preventDefault()}>
              <label className="sr-only" htmlFor="strategy-query">
                Find an answer
              </label>
              <input
                id="strategy-query"
                value={query}
                onChange={(event) => {
                  setQuery(event.target.value)
                  setOpenKey(null)
                }}
                placeholder={auto ? 'Find an autocorrect' : 'Find an answer'}
                autoComplete="off"
              />
            </form>

            {!needle ? (
              <div className="strat-lenses" role="tablist" aria-label="Ways to read the answers">
                {LENSES.map((l) => (
                  <button
                    key={l.id}
                    type="button"
                    role="tab"
                    aria-selected={lens === l.id}
                    className={`strat-lens${lens === l.id ? ' is-on' : ''}`}
                    onClick={() => {
                      setLens(l.id)
                      setOpenKey(null)
                    }}
                  >
                    {l.label}
                  </button>
                ))}
              </div>
            ) : null}

            <div className="strat-topics" aria-label="Topics">
              <button
                type="button"
                className={`strat-topic${topic === null ? ' is-on' : ''}`}
                aria-pressed={topic === null}
                onClick={() => {
                  setTopic(null)
                  setOpenKey(null)
                }}
              >
                All topics
              </button>
              {data.topics.map((name, t) =>
                data.topicSizes[t] ? (
                  <button
                    key={name}
                    type="button"
                    data-topic={t}
                    className={`strat-topic${topic === t ? ' is-on' : ''}`}
                    aria-pressed={topic === t}
                    onClick={() => {
                      setTopic(topic === t ? null : t)
                      setOpenKey(null)
                    }}
                    title={`${data.topicSizes[t]} questions`}
                  >
                    {name}
                    <small>{data.topicSizes[t]}</small>
                  </button>
                ) : null,
              )}
            </div>

            <p className="dictionary-note strat-lens-copy">
              {needle
                ? auto
                  ? `${rows.length.toLocaleString('en-US')} of the ${data.autocorrects.length} autocorrect strings match.`
                  : `${rows.length.toLocaleString('en-US')} ${rows.length === 1 ? 'answer matches' : 'answers match'}${topicName ? ` in ${topicName}` : ''}. Only answers seen on ${data.minQuestions}+ questions, or gems seen twice, are here.`
                : `${lensMeta.copy}${lens === 'deep' || lens === 'traps' ? ` Seen on ${solid}+ ${topicName ?? ''} questions.`.replace('  ', ' ') : ''}`}
            </p>
            <Legend />

            {lens === 'categories' && !needle && !playbook ? (
              <p className="dictionary-note">
                No {topicName} question type has come up three or more times yet. Try another topic.
              </p>
            ) : null}
            {lens === 'categories' && !needle && playbook ? (
              <>
                <div className="strat-heads" aria-label="Question types">
                  {playbooks.map((p) => (
                    <button
                      key={p.head}
                      type="button"
                      className={`strat-head${p.head === playbook.head ? ' is-on' : ''}`}
                      aria-pressed={p.head === playbook.head}
                      onClick={() => {
                        setHead(p.head)
                        setOpenKey(null)
                      }}
                    >
                      {p.head}
                      <small>{p.questions}</small>
                    </button>
                  ))}
                </div>
                <section className="strat-playbook">
                  <h2>Go deep</h2>
                  <p className="dictionary-note">
                    Seen on 2+ of the {playbook.questions} {playbook.head} questions, sorted by average score.
                  </p>
                  <AnswerList
                    rows={playbook.picks}
                    topicNames={data.topics}
                    openKey={openKey}
                    onToggle={toggle}
                    onOpenQuestion={openQuestion}
                    empty="Nothing deep repeats in this category yet."
                  />
                </section>
                <section className="strat-playbook">
                  <h2>Skip</h2>
                  <p className="dictionary-note">The usual first thoughts. Average 20 points or less.</p>
                  <AnswerList
                    rows={playbook.traps}
                    topicNames={data.topics}
                    ranked={false}
                    openKey={openKey}
                    onToggle={toggle}
                    onOpenQuestion={openQuestion}
                    empty="No repeat traps in this category."
                  />
                </section>
              </>
            ) : (
              <AnswerList
                rows={rows}
                topicNames={data.topics}
                topicName={topicName}
                ranked={!needle}
                openKey={openKey}
                onToggle={toggle}
                onOpenQuestion={openQuestion}
                empty={needle ? 'No recurring answer matches. Try fewer letters.' : 'Nothing here yet.'}
              />
            )}
          </>
        ) : null}
      </main>
    </div>
  )
}
