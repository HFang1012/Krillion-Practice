import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from 'react'
import type { BankIndex, PromptMeta, QuestionRecord, Shard, Tier } from '../types'
import { loadShard } from '../lib/bank'
import { copyText } from '../lib/copy'
import {
  BEARINGS,
  COUNTDOWN_SECONDS,
  MAX_SCORE,
  ROUNDS,
  ROUND_SECONDS,
  bearingFor,
  loadDives,
  saveDives,
  type DiveRecord,
  type Round,
} from '../lib/dives'
import { normalize, prepare, rate, type Prepared } from '../lib/score'
import { formatMeters, PROVISIONAL_NOTE, TIER_META, TIERS, sourceLabel } from '../lib/tiers'
import { publicUrl } from '../lib/publicUrl'
import { Descending } from './Descending'
import { DivePanel } from './DivePanel'
import { OceanScene } from './OceanScene'
import { Sprite } from './Sprite'

type Leg = { meta: PromptMeta; shard: Shard; prepared: Prepared }

type Phase = 'loading' | 'surface' | 'countdown' | 'clock' | 'sinking' | 'result' | 'done'

/** How long the answer takes to sink to its tier line before the result card. */
const SINK_MS = 1700
const CORRECTIONS_KEY = 'krillion-practice-corrections'

/** Top to bottom, the lines an answer sinks past. */
const LADDER: Tier[] = ['plankton', 'tooclever', 'schooler', 'rare', 'deepcut', 'krillion']

function shuffle<T>(list: T[]): T[] {
  const copy = list.slice()
  for (let i = copy.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.random() * (i + 1))
    ;[copy[i], copy[j]] = [copy[j], copy[i]]
  }
  return copy
}

/** Seven random prompts, unplayed ones first, with their sheets loaded. */
async function pickLegs(index: BankIndex, played: Set<string>, firstId: string | null): Promise<Leg[]> {
  // A gems-only sheet would call nearly every answer "No echo"; open it only by link.
  const playable = index.prompts.filter((prompt) => prompt.provisional !== 'gems')
  const fresh = shuffle(playable.filter((prompt) => !played.has(prompt.id)))
  const stale = shuffle(playable.filter((prompt) => played.has(prompt.id)))
  const queue = [...fresh, ...stale]
  const forced = firstId ? index.prompts.find((prompt) => prompt.id === firstId) : undefined
  if (forced) queue.unshift(forced)

  const legs: Leg[] = []
  const used = new Set<string>()
  while (legs.length < ROUNDS && queue.length) {
    const batch: PromptMeta[] = []
    while (batch.length < ROUNDS - legs.length && queue.length) {
      const meta = queue.shift()!
      if (used.has(meta.id)) continue
      used.add(meta.id)
      batch.push(meta)
    }
    const loaded = await Promise.allSettled(batch.map((meta) => loadShard(meta.id)))
    loaded.forEach((result, i) => {
      if (result.status === 'fulfilled') {
        legs.push({ meta: batch[i], shard: result.value, prepared: prepare(result.value) })
      }
    })
  }
  if (!legs.length) throw new Error('Could not load any prompt sheets.')
  return legs
}

function toRecord(leg: Leg, round: Round): QuestionRecord {
  return {
    id: leg.meta.id,
    date: leg.meta.date,
    dive: leg.meta.dive,
    text: leg.meta.text,
    attempts: [
      ...round.misses.map((raw) => ({
        raw,
        answer: null,
        tier: 'noecho' as const,
        score: 0,
        counted: 0,
        corrected: false,
        duplicate: false,
      })),
      ...(round.tier !== 'noecho'
        ? [
            {
              raw: round.raw ?? '',
              answer: round.answer,
              tier: round.tier,
              score: round.score,
              counted: round.score,
              corrected: round.corrected,
              duplicate: false,
            },
          ]
        : []),
    ],
    total: round.score,
    best: round.score,
    accuracy: round.score / 100,
    at: Date.now(),
  }
}

const SHEET_CAP = 60

function RoundSheet({ shard }: { shard: Shard }) {
  return (
    <div className="catch-sheet">
      {TIERS.map((tier) => {
        const answers = shard.tiers[tier] ?? []
        if (!answers.length) return null
        const shown = answers.slice(0, SHEET_CAP)
        return (
          <div key={tier} className="catch-tier">
            <p className="tier-kicker" data-tier={tier}>
              {TIER_META[tier].label}
              <small>
                {TIER_META[tier].score}
                {answers.length > 1 ? ` · ${answers.length.toLocaleString('en-US')}` : ''}
              </small>
            </p>
            <ul className="chips">
              {shown.map((answer, i) => (
                <li key={`${answer}-${i}`}>{answer}</li>
              ))}
              {answers.length > shown.length ? (
                <li className="chip-more">+{(answers.length - shown.length).toLocaleString('en-US')} more</li>
              ) : null}
            </ul>
          </div>
        )
      })}
    </div>
  )
}

function loadCorrections(): boolean {
  try {
    return localStorage.getItem(CORRECTIONS_KEY) !== '0'
  } catch {
    return true
  }
}

export function Practice({
  index,
  forcedId,
  onHome,
  onClearForce,
  onAppend,
  onClearLog,
}: {
  index: BankIndex
  forcedId: string | null
  onHome: () => void
  onClearForce: () => void
  onAppend: (record: QuestionRecord) => void
  onClearLog: () => void
}) {
  const [dives, setDives] = useState<DiveRecord[]>(() => loadDives())
  const [legs, setLegs] = useState<Leg[]>([])
  const [replay, setReplay] = useState(false)
  const [phase, setPhase] = useState<Phase>('loading')
  const [error, setError] = useState<string | null>(null)
  const [step, setStep] = useState(0)
  const [rounds, setRounds] = useState<Round[]>([])
  const [input, setInput] = useState('')
  const [misses, setMisses] = useState<string[]>([])
  const [notice, setNotice] = useState<{ text: string; key: number } | null>(null)
  const [correction, setCorrection] = useState<{ from: string; to: string } | null>(null)
  const [left, setLeft] = useState(ROUND_SECONDS)
  const [count, setCount] = useState(COUNTDOWN_SECONDS)
  const [copied, setCopied] = useState<'idle' | 'ok' | 'fail'>('idle')
  const [corrections, setCorrections] = useState(loadCorrections)
  const [logOpen, setLogOpen] = useState(false)
  const inputRef = useRef<HTMLInputElement>(null)
  const dockRef = useRef<HTMLFormElement>(null)
  const deadline = useRef(0)
  const resultAt = useRef(0)
  const buildToken = useRef(0)
  const landed = useRef(false)
  const latest = useRef({ input, misses })
  latest.current = { input, misses }

  const diveNumber = dives.length + 1
  const leg = legs[step] ?? null
  const total = rounds.reduce((sum, round) => sum + round.score, 0)
  const last = rounds[rounds.length - 1] ?? null
  // Between dives the scene rises back to the boat.
  const sceneDepth = phase === 'surface' || phase === 'loading' ? 0 : total * 10

  const build = useCallback(
    async (firstId: string | null) => {
      const mine = ++buildToken.current
      setPhase('loading')
      setError(null)
      try {
        const played = new Set(loadDives().flatMap((dive) => dive.rounds.map((round) => round.id)))
        const next = await pickLegs(index, played, firstId)
        if (buildToken.current !== mine) return
        setLegs(next)
        setReplay(false)
        setStep(0)
        setRounds([])
        setPhase('surface')
      } catch (err: unknown) {
        if (buildToken.current !== mine) return
        setError(err instanceof Error ? err.message : 'Could not start a dive.')
      }
    },
    [index],
  )

  // A #/practice/<id> link puts that prompt first in the next dive.
  useEffect(() => {
    void build(forcedId)
    if (forcedId) onClearForce()
    return () => {
      buildToken.current += 1
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [build, forcedId])

  const startRound = useCallback(() => {
    landed.current = false
    setInput('')
    setMisses([])
    setNotice(null)
    setCorrection(null)
    setLeft(ROUND_SECONDS)
    setCount(COUNTDOWN_SECONDS)
    setPhase('countdown')
  }, [])

  const land = useCallback(
    (round: Round) => {
      const current = legs[step]
      // The clock and a submit can both try to close the same prompt.
      if (!current || landed.current) return
      landed.current = true
      setRounds((prev) => [...prev, round])
      onAppend(toRecord(current, round))
      setPhase('sinking')
    },
    [legs, step, onAppend],
  )

  // The answer sinks to its line, then the result card rises.
  useEffect(() => {
    if (phase !== 'sinking') return
    const id = window.setTimeout(() => {
      resultAt.current = Date.now()
      setPhase('result')
    }, SINK_MS)
    return () => window.clearTimeout(id)
  }, [phase])

  // "descending · the clock starts in 3"
  useEffect(() => {
    if (phase !== 'countdown') return
    const started = Date.now()
    const id = window.setInterval(() => {
      const remaining = COUNTDOWN_SECONDS - Math.floor((Date.now() - started) / 1000)
      if (remaining > 0) {
        setCount(remaining)
        return
      }
      window.clearInterval(id)
      deadline.current = Date.now() + ROUND_SECONDS * 1000
      setLeft(ROUND_SECONDS)
      setPhase('clock')
    }, 100)
    return () => window.clearInterval(id)
  }, [phase, step])

  // The 25-second clock.
  useEffect(() => {
    if (phase !== 'clock') return
    inputRef.current?.focus()
    const tick = () => {
      const remaining = Math.max(0, Math.ceil((deadline.current - Date.now()) / 1000))
      setLeft(remaining)
      if (remaining > 0 || !leg) return
      const { input: typed, misses: tried } = latest.current
      const lastTry = typed.trim() || tried[tried.length - 1] || null
      land({
        id: leg.meta.id,
        date: leg.meta.date,
        dive: leg.meta.dive,
        text: leg.meta.text,
        raw: lastTry,
        answer: null,
        tier: 'noecho',
        score: 0,
        corrected: false,
        misses: tried,
        timedOut: true,
      })
    }
    const id = window.setInterval(tick, 100)
    return () => window.clearInterval(id)
  }, [phase, leg, land])

  function submit(event: FormEvent) {
    event.preventDefault()
    if (phase !== 'clock' || !leg) return
    const raw = input.trim()
    if (!raw) return
    // Submitting the suggested spelling confirms the correction.
    const confirming = correction && normalize(raw) === normalize(correction.to) ? correction : null
    const hit = rate(leg.prepared, raw)
    if (hit.tier === 'noecho') {
      setMisses((prev) => [...prev, raw])
      setCorrection(null)
      setNotice({
        text: hit.checkSpelling ? 'Check your spelling.' : `“${raw}”: no echo. try again`,
        key: Date.now(),
      })
      // Same jolt the dive gives a rejected answer; animate() keeps the input mounted and focused.
      dockRef.current?.animate(
        [
          { transform: 'translateX(0)' },
          { transform: 'translateX(-8px)', offset: 0.2 },
          { transform: 'translateX(7px)', offset: 0.45 },
          { transform: 'translateX(-4px)', offset: 0.7 },
          { transform: 'translateX(2px)', offset: 0.88 },
          { transform: 'translateX(0)' },
        ],
        { duration: 380, easing: 'ease-out' },
      )
      return
    }
    if (hit.corrected && corrections && !confirming) {
      setCorrection({ from: raw, to: hit.answer ?? raw })
      setInput(hit.answer ?? raw)
      setNotice(null)
      inputRef.current?.focus()
      return
    }
    land({
      id: leg.meta.id,
      date: leg.meta.date,
      dive: leg.meta.dive,
      text: leg.meta.text,
      raw: confirming ? confirming.from : raw,
      answer: hit.answer,
      tier: hit.tier,
      score: hit.score,
      corrected: hit.corrected || Boolean(confirming),
      misses,
      timedOut: false,
    })
  }

  const finishDive = useCallback(() => {
    const record: DiveRecord = {
      n: replay ? dives.length : dives.length + 1,
      at: Date.now(),
      total: rounds.reduce((sum, round) => sum + round.score, 0),
      rounds,
      ...(replay ? { replay: true } : {}),
    }
    setDives((prev) => {
      const next = [record, ...prev]
      saveDives(next)
      return next
    })
    setCopied('idle')
    setPhase('done')
  }, [dives.length, replay, rounds])

  const descend = useCallback(() => {
    if (step + 1 >= legs.length) {
      finishDive()
      return
    }
    setStep((value) => value + 1)
    startRound()
  }, [step, legs.length, finishDive, startRound])

  const playAgain = useCallback(() => {
    setReplay(true)
    setStep(0)
    setRounds([])
    startRound()
  }, [startRound])

  // Enter starts the dive, descends after a result, and starts the next dive at the end.
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && logOpen) {
        setLogOpen(false)
        return
      }
      if (event.key !== 'Enter' || event.repeat || event.metaKey || event.ctrlKey || event.altKey || logOpen) return
      const target = event.target
      if (target instanceof HTMLButtonElement || target instanceof HTMLTextAreaElement) return
      if (target instanceof HTMLInputElement && target.id !== 'answer') return
      if (phase === 'surface') {
        event.preventDefault()
        startRound()
      } else if (phase === 'result' && Date.now() - resultAt.current > 350) {
        event.preventDefault()
        descend()
      } else if (phase === 'done') {
        event.preventDefault()
        void build(null)
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [phase, startRound, descend, build, logOpen])

  const shownNumber = replay ? Math.max(1, dives.length) : diveNumber
  const finished = phase === 'done' ? dives[0] : null

  const copyLine = useMemo(() => {
    if (!finished) return ''
    const marks: Record<Tier | 'noecho', string> = {
      krillion: '🦐',
      deepcut: '🟪',
      rare: '🟥',
      schooler: '🟦',
      tooclever: '🟧',
      plankton: '⬜',
      noecho: '⬛',
    }
    return [
      `Krillion Practice ∞ dive #${finished.n}${finished.replay ? ' (replay)' : ''}`,
      `${finished.total}/${MAX_SCORE} · -${formatMeters(finished.total)}`,
      finished.rounds.map((round) => marks[round.tier]).join(''),
    ].join('\n')
  }, [finished])

  function toggleCorrections() {
    setCorrections((value) => {
      const next = !value
      try {
        localStorage.setItem(CORRECTIONS_KEY, next ? '1' : '0')
      } catch {
        // private mode: keep it for this visit
      }
      return next
    })
  }

  const inDive = phase === 'countdown' || phase === 'clock' || phase === 'sinking' || phase === 'result'

  let stage
  if (error) {
    stage = (
      <div className="dive-card">
        <p className="error">{error}</p>
        <button type="button" className="btn btn-primary" onClick={() => void build(null)}>
          Try again
        </button>
      </div>
    )
  } else if (phase === 'loading' || !legs.length) {
    stage = <Descending />
  } else if (phase === 'surface') {
    stage = (
      <section className="surface">
        <h1 className="dive-title">
          <span>KRILLION</span>
          <small>the endless dive</small>
        </h1>
        <p className="surface-copy">dive after dive · rarer answers sink deeper</p>
        <div className="dive-card how-to">
          <p className="card-kicker">how to play</p>
          <ul>
            <li>{ROUNDS} prompts a dive. {ROUND_SECONDS} seconds to name one thing.</li>
            <li>rare answers score big. obvious ones float.</li>
            <li>off the sheet? no echo. try again before the clock runs out.</li>
            <li>every point sinks you 10 metres. {MAX_SCORE} is the trench.</li>
            <li>it never runs out. dive as much as you like.</li>
          </ul>
          <label className="toggle-row">
            <input type="checkbox" checked={corrections} onChange={toggleCorrections} />
            <span>
              <b>Answer corrections</b>
              Preview corrected answers before scoring. Off accepts them immediately.
            </span>
          </label>
        </div>
        <button type="button" className="btn-descent" onClick={startRound} autoFocus>
          ▼ begin descent ▼
        </button>
        <p className="surface-foot">
          endless dive #{shownNumber}
          <button type="button" className="link-btn" onClick={() => setLogOpen(true)}>
            dive log ∞
          </button>
        </p>
      </section>
    )
  } else if (phase === 'done' && finished) {
    const bearing = bearingFor(finished.total)
    stage = (
      <section className="dive-done">
        <div className="done-head">
          <span className="done-brand">KRILLION</span>
          <span>∞ dive #{finished.n} complete{finished.replay ? ' · replay' : ''}</span>
        </div>
        <p className="done-score">
          {finished.total}
          <small>/{MAX_SCORE}</small>
          <span>-{formatMeters(finished.total)}</span>
        </p>

        <div className="dive-chart" role="img" aria-label="Score for each prompt. Deeper is rarer.">
          <p className="chart-label">
            dive log <span>deeper = rarer</span>
          </p>
          <div className="chart-area">
            {[0, 25, 50, 75, 100].map((y) => (
              <span key={y} className="chart-grid" style={{ top: `${y}%` }}>
                {y ? `-${y}` : '0m'}
              </span>
            ))}
            <div className="chart-cols">
              {finished.rounds.map((round, i) => (
                <div key={`${round.id}-${i}`} className="chart-col" data-tier={round.tier}>
                  <span className="chart-stem" style={{ height: `${round.score}%`, animationDelay: `${i * 90}ms` }} />
                  <span className="chart-dot" style={{ top: `${round.score}%`, animationDelay: `${i * 90 + 400}ms` }} />
                  <span className="chart-n">{i + 1}</span>
                </div>
              ))}
            </div>
          </div>
        </div>

        <section className="bearing">
          <h2>the bearing</h2>
          <ul>
            {BEARINGS.map((band) => (
              <li key={band.min} className={band === bearing ? 'is-here' : undefined}>
                <Sprite tier={band.tier} size={28} />
                <span className="bearing-range" data-tier={band.tier}>
                  {band.min}
                  {band.max == null ? '+' : `–${band.max}`}
                </span>
                <span>{band.line}</span>
              </li>
            ))}
          </ul>
        </section>

        <div className="done-actions">
          <button
            type="button"
            className="btn"
            onClick={async () => setCopied((await copyText(copyLine)) ? 'ok' : 'fail')}
          >
            {copied === 'ok' ? 'Copied' : copied === 'fail' ? 'Copy failed' : 'Copy result'}
          </button>
          <button type="button" className="btn" onClick={() => setLogOpen(true)}>
            Dive log ∞
          </button>
        </div>

        <section className="the-catch">
          <h2>the catch</h2>
          <p className="hint">tap a round for every answer</p>
          <ol>
            {finished.rounds.map((round, i) => (
              <li key={`${round.id}-${i}`}>
                <details>
                  <summary>
                    <span className="catch-n">{i + 1}</span>
                    <span className="catch-text">
                      <small>{round.text}</small>
                      <strong>
                        {round.answer ?? (round.raw ? `“${round.raw}”` : '—')}
                        {round.corrected && round.raw ? <em> · typed {round.raw}</em> : null}
                      </strong>
                    </span>
                    <span className="catch-score tier-kicker" data-tier={round.tier}>
                      {round.score}
                    </span>
                  </summary>
                  {legs[i] && legs[i].meta.id === round.id ? <RoundSheet shard={legs[i].shard} /> : null}
                </details>
              </li>
            ))}
          </ol>
        </section>

        <div className="done-next">
          <button type="button" className="btn" onClick={playAgain}>
            play this one again ↻
          </button>
          <button type="button" className="btn-descent small" onClick={() => void build(null)}>
            next dive ▼
          </button>
        </div>
      </section>
    )
  } else if (leg && phase === 'sinking' && last) {
    const at = last.tier === 'noecho' ? -1 : LADDER.indexOf(last.tier)
    stage = (
      <section className="sink-stage">
        <ul className="sink-ladder">
          {LADDER.map((tier, i) => (
            <li
              key={tier}
              data-tier={tier}
              className={i === at ? 'is-hit' : undefined}
              style={{ animationDelay: i === at ? `${SINK_MS - 350}ms` : undefined }}
            >
              <span>
                {TIER_META[tier].label} · {TIER_META[tier].score}
              </span>
            </li>
          ))}
        </ul>
        <p
          className={`sink-word${at < 0 ? ' is-miss' : ''}`}
          data-tier={last.tier}
          style={{ ['--sink-to' as string]: at < 0 ? '0px' : `calc(${(at + 1) * 54}px)` }}
        >
          {last.answer ?? (last.raw ? `“${last.raw}”` : '—')}
        </p>
      </section>
    )
  } else if (leg && phase === 'result' && last) {
    const meta = last.tier === 'noecho' ? null : TIER_META[last.tier]
    stage = (
      <section className="result-stage" data-tier={last.tier}>
        <img
          className={`result-sprite${last.tier === 'noecho' ? ' is-sad' : ''}`}
          src={meta ? meta.art : publicUrl('art/krillion.png')}
          alt=""
          width={96}
          height={96}
        />
        <p className="result-tier" data-tier={last.tier}>
          {meta ? meta.label : 'nothing landed'}
        </p>
        <h2 className="result-answer">
          {last.answer ? `“${last.answer}”` : last.raw ? `“${last.raw}”` : '—'}
        </h2>
        <p className="result-points">
          +{last.score} pts{last.score ? ` · sink ${formatMeters(last.score)}` : ''}
        </p>
        <p className="result-line">{meta ? meta.line : 'the clock beat you to it.'}</p>
        {last.corrected && last.raw && last.answer ? (
          <p className="result-heard">
            typed “{last.raw}” · read as “{last.answer}”
          </p>
        ) : null}
        <p className="result-source">{sourceLabel(leg.meta.dive, leg.meta.date)}</p>
        <button type="button" className="btn-descent small" onClick={descend} autoFocus>
          {step + 1 >= legs.length ? 'surface ▲' : 'descend ▼'}
        </button>
      </section>
    )
  } else if (leg) {
    stage = (
      <section className="prompt-stage">
        <div className="dive-card prompt-card" key={`${replay}-${step}`}>
          <p className="card-kicker">
            prompt {step + 1} of {legs.length}
          </p>
          <h1 className="prompt" id="practice-prompt">
            {leg.meta.text}
          </h1>
          <p className="prompt-sub">▼ rarer answers sink deeper ▼</p>
          {leg.meta.provisional && leg.meta.provisional !== 'party' ? (
            <p className="provisional-note">{PROVISIONAL_NOTE[leg.meta.provisional]}</p>
          ) : null}
        </div>
        {phase === 'countdown' ? (
          <p className="preview-pill">
            descending · the clock starts in <b>{count}</b>
          </p>
        ) : null}
      </section>
    )
  } else {
    stage = <Descending />
  }

  const ringLength = 2 * Math.PI * 22

  return (
    <div className={`dive-screen phase-${phase}`}>
      <OceanScene depthM={sceneDepth} sinking={phase === 'sinking'} />

      <header className="dive-top">
        <button type="button" className="hud-btn" onClick={onHome} aria-label="Back to the surface menu">
          ☰
        </button>
        {inDive ? (
          <>
            <div className="hud-box">
              <small>depth</small>
              <strong>{(total * 10).toLocaleString('en-US')}m</strong>
            </div>
            <div className="hud-pips" aria-label={`Prompt ${step + 1} of ${legs.length}`}>
              <span>
                {legs.map((_, i) => (
                  <i key={i} data-tier={rounds[i]?.tier} className={i === step && !rounds[i] ? 'is-now' : undefined} />
                ))}
              </span>
              <small>
                prompt {Math.min(step + 1, legs.length)} of {legs.length}
              </small>
            </div>
            <div className="hud-box hud-score">
              <small>score</small>
              <strong key={total} className={total ? 'slam' : undefined}>
                {total}
              </strong>
            </div>
          </>
        ) : (
          <span className="hud-spacer" />
        )}
        <button type="button" className="hud-btn" onClick={() => setLogOpen(true)} aria-label="Open the dive log">
          ∞
        </button>
      </header>

      <main className="dive-stage">{stage}</main>

      {phase === 'countdown' || phase === 'clock' ? (
        <div className="dock-wrap">
          {correction ? (
            <div className="correction-pill" role="status">
              “{correction.from}” → <small>corrects to</small> “{correction.to}”
              <em>submit again to confirm · or edit</em>
            </div>
          ) : null}
          {notice ? (
            <p className="reject-line" key={notice.key} role="status">
              {notice.text}
            </p>
          ) : null}
          <form
            ref={dockRef}
            className={`dock${phase === 'clock' && left <= 5 ? ' hot' : ''}`}
            onSubmit={submit}
          >
            <span className="dock-clock" aria-label={`${left} seconds left`}>
              <svg viewBox="0 0 50 50" aria-hidden="true">
                <circle cx="25" cy="25" r="22" className="ring-bg" />
                <circle
                  cx="25"
                  cy="25"
                  r="22"
                  className="ring-fg"
                  style={{
                    strokeDasharray: ringLength,
                    strokeDashoffset: phase === 'clock' ? ringLength * (1 - left / ROUND_SECONDS) : 0,
                  }}
                />
              </svg>
              <b>{phase === 'countdown' ? ROUND_SECONDS : left}</b>
            </span>
            <label className="sr-only" htmlFor="answer">
              Your answer
            </label>
            <input
              id="answer"
              ref={inputRef}
              value={input}
              maxLength={80}
              autoComplete="off"
              autoCapitalize="off"
              autoCorrect="off"
              spellCheck={false}
              disabled={phase !== 'clock'}
              placeholder="type one answer…"
              aria-labelledby="practice-prompt"
              onChange={(event) => {
                setInput(event.target.value)
                if (correction && event.target.value !== correction.to) setCorrection(null)
              }}
            />
            <button type="submit" className="dock-go" disabled={phase !== 'clock' || !input.trim()}>
              dive
            </button>
          </form>
        </div>
      ) : null}

      {logOpen ? (
        <div className="log-drawer" role="dialog" aria-label="Dive log" onClick={() => setLogOpen(false)}>
          <div className="log-drawer-body" onClick={(event) => event.stopPropagation()}>
            <button type="button" className="hud-btn drawer-close" onClick={() => setLogOpen(false)} aria-label="Close">
              ×
            </button>
            <DivePanel
              dives={dives}
              onClear={() => {
                setDives([])
                saveDives([])
                onClearLog()
              }}
            />
          </div>
        </div>
      ) : null}
    </div>
  )
}
