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
import { prepare, rate, type Prepared } from '../lib/score'
import { formatMeters, NO_ECHO, PROVISIONAL_NOTE, TIER_META, TIERS, sourceLabel } from '../lib/tiers'
import { Descending } from './Descending'
import { DivePanel } from './DivePanel'
import { Sprite } from './Sprite'
import { TopBar } from './TopBar'

type Leg = { meta: PromptMeta; shard: Shard; prepared: Prepared }

type Phase = 'loading' | 'surface' | 'countdown' | 'clock' | 'result' | 'done'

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

export function Practice({
  index,
  forcedId,
  points,
  onHome,
  onClearForce,
  onAppend,
  onClearLog,
}: {
  index: BankIndex
  forcedId: string | null
  points: number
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
  const [echo, setEcho] = useState<string | null>(null)
  const [left, setLeft] = useState(ROUND_SECONDS)
  const [copied, setCopied] = useState<'idle' | 'ok' | 'fail'>('idle')
  const inputRef = useRef<HTMLInputElement>(null)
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
    setEcho(null)
    setLeft(ROUND_SECONDS)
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
      resultAt.current = Date.now()
      setPhase('result')
    },
    [legs, step, onAppend],
  )

  // The countdown before the clock.
  useEffect(() => {
    if (phase !== 'countdown') return
    const id = window.setTimeout(() => {
      deadline.current = Date.now() + ROUND_SECONDS * 1000
      setLeft(ROUND_SECONDS)
      setPhase('clock')
    }, COUNTDOWN_SECONDS * 1000)
    return () => window.clearTimeout(id)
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
    const hit = rate(leg.prepared, raw)
    if (hit.tier === 'noecho') {
      // Off the sheet: the clock keeps running and the text stays to fix.
      setMisses((prev) => [...prev, raw])
      setEcho(raw)
      return
    }
    land({
      id: leg.meta.id,
      date: leg.meta.date,
      dive: leg.meta.dive,
      text: leg.meta.text,
      raw,
      answer: hit.answer,
      tier: hit.tier,
      score: hit.score,
      corrected: hit.corrected,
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
      if (event.key !== 'Enter' || event.repeat || event.metaKey || event.ctrlKey || event.altKey) return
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
  }, [phase, startRound, descend, build])

  const diveDepth = formatMeters(total)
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

  let body
  if (error) {
    body = (
      <>
        <p className="error">{error}</p>
        <button type="button" className="btn btn-primary" onClick={() => void build(null)}>
          Try again
        </button>
      </>
    )
  } else if (phase === 'loading' || !legs.length) {
    body = <Descending />
  } else if (phase === 'surface') {
    body = (
      <section className="surface">
        <p className="eyebrow">The endless dive</p>
        <p className="surface-copy">
          {ROUNDS} prompts · {ROUND_SECONDS} seconds each · rarer answers sink deeper
        </p>
        <ul className="surface-rules">
          <li>Name one thing per prompt.</li>
          <li>Off the sheet? No echo. Try again before the clock runs out.</li>
          <li>Typos within a letter or two are read as the answer you meant.</li>
          <li>Every point sinks you 10 metres. {MAX_SCORE} is the trench.</li>
          <li>Dive after dive. It never runs out.</li>
        </ul>
        <button type="button" className="btn btn-primary btn-dive" onClick={startRound} autoFocus>
          ▼ Begin descent ▼
        </button>
        <p className="hint">Endless dive #{shownNumber} · Enter</p>
      </section>
    )
  } else if (phase === 'done' && finished) {
    const bearing = bearingFor(finished.total)
    body = (
      <section className="dive-done">
        <p className="eyebrow">∞ dive #{finished.n} complete{finished.replay ? ' · replay' : ''}</p>
        <p className="done-score">
          {finished.total}
          <small>/{MAX_SCORE}</small>
          <span>-{formatMeters(finished.total)}</span>
        </p>

        <div className="dive-chart" role="img" aria-label="Score for each prompt. Deeper is rarer.">
          <p className="chart-label">Dive log · deeper = rarer</p>
          <div className="chart-cols">
            {finished.rounds.map((round, i) => (
              <div key={`${round.id}-${i}`} className="chart-col">
                <span className="chart-bar" data-tier={round.tier} style={{ height: `${Math.max(round.score, 2)}%` }} />
                <span className="chart-n">{i + 1}</span>
              </div>
            ))}
          </div>
        </div>

        <section className="bearing">
          <h2>The bearing</h2>
          <ul>
            {BEARINGS.map((band) => (
              <li key={band.min} className={band === bearing ? 'is-here' : undefined}>
                <Sprite tier={band.tier} size={32} />
                <span className="bearing-range">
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
        </div>

        <section className="the-catch">
          <h2>The catch</h2>
          <p className="hint">Tap a round for every answer</p>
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
                  {legs[i] && legs[i].meta.id === round.id ? (
                    <RoundSheet shard={legs[i].shard} />
                  ) : null}
                </details>
              </li>
            ))}
          </ol>
        </section>

        <div className="next-bar">
          <button type="button" className="btn" onClick={playAgain}>
            Play this one again ↻
          </button>
          <button type="button" className="btn btn-primary" onClick={() => void build(null)}>
            Next dive ▼
          </button>
        </div>
      </section>
    )
  } else if (leg) {
    const lastMeta = last && last.tier !== 'noecho' ? TIER_META[last.tier] : null
    body = (
      <>
        <div className="dive-hud">
          <span>
            Depth <strong>{diveDepth}</strong>
          </span>
          <span className="hud-pips" aria-label={`Prompt ${step + 1} of ${legs.length}`}>
            {legs.map((_, i) => (
              <i
                key={i}
                data-tier={rounds[i]?.tier}
                className={i === step && phase !== 'result' ? 'is-now' : undefined}
              />
            ))}
            <small>
              Prompt {Math.min(step + (phase === 'result' ? 2 : 1), legs.length)} of {legs.length}
            </small>
          </span>
          <span>
            Score <strong>{total}</strong>
          </span>
        </div>

        {phase === 'result' && last ? (
          <article className={`result dive-result ${last.tier === 'noecho' ? 'is-miss' : 'is-hit'}`} data-tier={last.tier}>
            <Sprite tier={last.tier} size={96} />
            <div>
              <p className="tier-kicker" data-tier={last.tier}>
                {lastMeta ? lastMeta.label : last.timedOut ? 'Nothing landed' : NO_ECHO.label}
              </p>
              <h2>{last.answer ?? (last.raw ? `“${last.raw}”` : '—')}</h2>
              <p className="points">
                +{last.score} pts
                {last.score ? <small>sink {formatMeters(last.score)}</small> : null}
              </p>
              <p className="flavor">{lastMeta ? lastMeta.line : 'the clock beat you to it.'}</p>
              {last.corrected && last.raw ? <p className="heard">Typed {last.raw}, read as {last.answer}</p> : null}
              <p className="dive-label result-source">
                {last.text} · {sourceLabel(leg.meta.dive, leg.meta.date)}
              </p>
            </div>
          </article>
        ) : (
          <>
            <p className="dive-label">Prompt {step + 1} of {legs.length}</p>
            <h1 className="prompt" id="practice-prompt">
              {leg.meta.text}
            </h1>
            <p className="hint">▼ rarer answers sink deeper ▼</p>
            {leg.meta.provisional && leg.meta.provisional !== 'party' ? (
              <p className="provisional-note">{PROVISIONAL_NOTE[leg.meta.provisional]}</p>
            ) : null}
          </>
        )}

        {phase === 'result' ? (
          <div className="next-bar">
            <p className="hint">Enter</p>
            <button type="button" className="btn btn-primary" onClick={descend} autoFocus>
              {step + 1 >= legs.length ? 'Surface ▲' : 'Descend ▼'}
            </button>
          </div>
        ) : (
          <>
            <form className="answer-form dive-form" onSubmit={submit}>
              <span
                className={`dive-clock${phase === 'clock' && left <= 5 ? ' is-low' : ''}`}
                aria-live="off"
              >
                {phase === 'countdown' ? '…' : left}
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
                placeholder={phase === 'countdown' ? 'descending · the clock starts soon' : 'type one answer…'}
                aria-labelledby="practice-prompt"
                onChange={(event) => setInput(event.target.value)}
              />
              <button type="submit" className="btn btn-primary" disabled={phase !== 'clock' || !input.trim()}>
                Dive
              </button>
            </form>
            <div className="clock-track" aria-hidden="true">
              <span
                key={`${step}-${phase}`}
                className={phase === 'clock' ? 'is-running' : undefined}
                style={{ animationDuration: `${ROUND_SECONDS}s` }}
              />
            </div>
            <p className="echo-line" role="status">
              {echo ? `“${echo}”: no echo. try again` : ' '}
            </p>
          </>
        )}
      </>
    )
  } else {
    body = <Descending />
  }

  return (
    <div className="screen">
      <TopBar mode="Practice" points={points} onHome={onHome} logCount={dives.length} />
      <div className="layout has-log">
        <main className="sheet">{body}</main>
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
  )
}
