import { publicUrl } from '../lib/publicUrl'

/** Pixels of scene per metre of depth. 7,000 m (a perfect dive) is 4,200 px down. */
export const PX_PER_M = 0.6
const TRENCH_M = 7000

const ZONES: { m: number; text: string; big?: boolean }[] = [
  { m: 200, text: 'the twilight zone · sunlight fades' },
  { m: 332, text: 'deepest scuba dive · 332 m' },
  { m: 1000, text: 'THE MIDNIGHT ZONE', big: true },
  { m: 1300, text: 'no sunlight past here' },
  { m: 1700, text: 'anglerfish hang their lanterns' },
  { m: 2250, text: 'sperm whales hunt giant squid' },
  { m: 3000, text: 'about 300 times the surface pressure' },
  { m: 3800, text: 'the Titanic rests · 3,800 m' },
  { m: 4000, text: 'THE ABYSSAL ZONE', big: true },
  { m: 4800, text: 'near freezing and pitch black' },
  { m: 6000, text: 'THE HADAL ZONE', big: true },
  { m: 6500, text: 'only the trenches go deeper' },
  { m: 7000, text: 'the trench floor · a perfect dive', big: true },
]

const SWIMMERS: { art: string; m: number; left: number; size: number; dur: number; flip?: boolean }[] = [
  { art: 'plankton', m: 60, left: 14, size: 34, dur: 5 },
  { art: 'schooler', m: 140, left: 72, size: 46, dur: 6, flip: true },
  { art: 'schooler', m: 170, left: 80, size: 34, dur: 7, flip: true },
  { art: 'tooclever', m: 420, left: 18, size: 48, dur: 6 },
  { art: 'puffer', m: 760, left: 76, size: 54, dur: 8, flip: true },
  { art: 'rare', m: 1500, left: 12, size: 58, dur: 7 },
  { art: 'deepcut', m: 2600, left: 80, size: 64, dur: 9, flip: true },
  { art: 'rare', m: 3400, left: 22, size: 44, dur: 6 },
  { art: 'deepcut', m: 5200, left: 16, size: 70, dur: 10 },
  { art: 'krillion', m: 6700, left: 78, size: 56, dur: 6, flip: true },
]

function Boat() {
  return (
    <svg className="boat" viewBox="0 0 120 70" aria-hidden="true">
      <path d="M58 6 L58 40" stroke="#1b2c47" strokeWidth="3" />
      <path d="M58 8 L78 14 L58 20 Z" fill="#ff5d8f" />
      <rect x="40" y="30" width="30" height="12" fill="#1b2c47" />
      <rect x="46" y="33" width="5" height="5" fill="#ffd166" />
      <rect x="56" y="33" width="5" height="5" fill="#ffd166" />
      <path d="M10 42 L112 42 L98 58 L22 58 Z" fill="#101d33" />
      <path d="M86 42 L86 20 L92 20" stroke="#1b2c47" strokeWidth="2" fill="none" />
      <path d="M92 20 L92 62" stroke="#c6d5ec" strokeWidth="1" strokeDasharray="2 2" />
    </svg>
  )
}

export function OceanScene({ depthM, sinking }: { depthM: number; sinking?: boolean }) {
  const clamped = Math.max(0, Math.min(TRENCH_M, depthM))
  return (
    <div className="ocean" aria-hidden="true">
      <div className="ocean-world" style={{ transform: `translateY(${-clamped * PX_PER_M}px)` }}>
        <div className="sky">
          <span className="sun" />
          <span className="cloud c1" />
          <span className="cloud c2" />
          <span className="cloud c3" />
          <div className="surface-line">
            <Boat />
          </div>
        </div>
        <div className="water" style={{ height: `calc(${TRENCH_M * PX_PER_M}px + 100vh)` }}>
          <span className="rays" />
          <span className="water-sheen" />
          {ZONES.map((zone) => (
            <p key={zone.m} className={`zone${zone.big ? ' is-big' : ''}`} style={{ top: zone.m * PX_PER_M }}>
              <span>{zone.text}</span>
            </p>
          ))}
          {Array.from({ length: TRENCH_M / 500 + 1 }, (_, i) => i * 500).map((m) => (
            <span key={m} className="tick" style={{ top: m * PX_PER_M }}>
              {m ? `${m.toLocaleString('en-US')}m` : ''}
            </span>
          ))}
          {SWIMMERS.map((fish, i) => (
            <img
              key={i}
              className={`swimmer${fish.flip ? ' flip' : ''}`}
              src={publicUrl(`art/${fish.art}.png`)}
              alt=""
              width={fish.size}
              height={fish.size}
              style={{ top: fish.m * PX_PER_M, left: `${fish.left}%`, animationDuration: `${fish.dur}s` }}
            />
          ))}
          <div className="trench-floor" style={{ top: TRENCH_M * PX_PER_M + 40 }} />
        </div>
      </div>
      <div className={`ocean-wash${sinking ? ' is-sinking' : ''}`} />
      <div className="depth-gauge">
        <span className="gauge-you">you</span>
      </div>
    </div>
  )
}
