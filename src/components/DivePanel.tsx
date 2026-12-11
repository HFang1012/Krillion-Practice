import { useState } from 'react'
import { MAX_SCORE, TIER_ORDER, bearingFor, diveStats, type DiveRecord } from '../lib/dives'
import { NO_ECHO, TIER_META } from '../lib/tiers'
import { Sprite } from './Sprite'

function fixed(value: number): string {
  return value.toLocaleString('en-US', { maximumFractionDigits: 1 })
}

export function DivePanel({ dives, onClear }: { dives: DiveRecord[]; onClear: () => void }) {
  const [armed, setArmed] = useState(false)
  const stats = diveStats(dives)
  const most = Math.max(1, ...TIER_ORDER.map((tier) => stats.counts[tier]))

  return (
    <aside className="log dive-panel" id="log">
      <div className="log-head">
        <div>
          <h2>Dive stats</h2>
          <p>
            {stats.dives} dive{stats.dives === 1 ? '' : 's'} · {stats.rounds} prompts
          </p>
        </div>
        {dives.length ? (
          <button
            type="button"
            className="btn btn-ghost btn-tiny"
            onClick={() => {
              if (!armed) {
                setArmed(true)
                return
              }
              setArmed(false)
              onClear()
            }}
          >
            {armed ? 'Confirm' : 'Clear'}
          </button>
        ) : null}
      </div>

      {stats.dives === 0 ? (
        <p className="log-empty">Finish a dive of 7 and your average, best and tier mix show up here.</p>
      ) : (
        <>
          <dl className="stat-grid">
            <div className="stat-main">
              <dt>Average / {MAX_SCORE}</dt>
              <dd>{fixed(stats.average)}</dd>
              <small>{bearingFor(stats.average).line.split('.')[0]}</small>
            </div>
            <div>
              <dt>Last 7 dives</dt>
              <dd>{stats.last7 == null ? '—' : fixed(stats.last7)}</dd>
            </div>
            <div>
              <dt>Best</dt>
              <dd>{stats.best}</dd>
            </div>
            <div>
              <dt>Worst</dt>
              <dd>{stats.worst}</dd>
            </div>
            <div>
              <dt>Per prompt</dt>
              <dd>{fixed(stats.perPrompt)}</dd>
            </div>
            <div>
              <dt>Landed</dt>
              <dd>{Math.round(stats.hitRate * 100)}%</dd>
            </div>
            <div>
              <dt>Gems</dt>
              <dd>{stats.gems}</dd>
            </div>
          </dl>

          <ul className="tier-mix">
            {TIER_ORDER.map((tier) => (
              <li key={tier}>
                <span className="tier-kicker" data-tier={tier}>
                  {tier === 'noecho' ? NO_ECHO.label : TIER_META[tier].label}
                </span>
                <span className="mix-bar">
                  <span data-tier={tier} style={{ width: `${(stats.counts[tier] / most) * 100}%` }} />
                </span>
                <span className="mix-n">{stats.counts[tier]}</span>
              </li>
            ))}
          </ul>
        </>
      )}

      {dives.length ? (
        <>
          <h2 className="recent-head">Recent dives</h2>
          <ul className="log-list">
            {dives.slice(0, 50).map((dive) => (
              <li key={dive.at}>
                <details>
                  <summary>
                    <Sprite tier={bearingFor(dive.total).tier} size={36} />
                    <span className="log-text">
                      <strong>
                        ∞ #{dive.n} · {dive.total}/{MAX_SCORE}
                      </strong>
                      <small>
                        {dive.replay ? 'replay · ' : ''}
                        {new Date(dive.at).toLocaleDateString('en-US', { month: 'short', day: 'numeric' })}
                        {' · '}
                        <span className="mini-pips">
                          {dive.rounds.map((round, i) => (
                            <i key={i} data-tier={round.tier} />
                          ))}
                        </span>
                      </small>
                    </span>
                  </summary>
                  <ul className="log-attempts">
                    {dive.rounds.map((round, i) => (
                      <li key={i}>
                        <span>
                          {round.text}
                          <br />
                          <b>{round.answer ?? round.raw ?? '—'}</b>
                        </span>
                        <span className="tier-kicker" data-tier={round.tier}>
                          {round.score}
                        </span>
                      </li>
                    ))}
                  </ul>
                </details>
              </li>
            ))}
          </ul>
        </>
      ) : null}
    </aside>
  )
}
