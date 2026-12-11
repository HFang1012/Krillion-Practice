import { formatMeters } from '../lib/tiers'

export function TopBar({
  mode,
  points,
  onHome,
  logCount,
  onLog,
}: {
  mode: 'Learn' | 'Practice' | 'Dictionary' | 'Strategy'
  points: number
  onHome: () => void
  logCount?: number
  /** Opens a log panel instead of jumping to #log. */
  onLog?: () => void
}) {
  return (
    <header className="topbar">
      <button type="button" className="btn btn-ghost" onClick={onHome}>
        Surface
      </button>
      <p className="brand">
        KRILLION <span>{mode}</span>
      </p>
      <div className="depth-read">
        {logCount != null && onLog ? (
          <button type="button" className="depth-log-btn" onClick={onLog}>
            Log {logCount}
          </button>
        ) : logCount != null ? (
          <a href="#log">
            Log {logCount}
          </a>
        ) : (
          <span>depth</span>
        )}
        <strong>{formatMeters(points)}</strong>
      </div>
    </header>
  )
}
