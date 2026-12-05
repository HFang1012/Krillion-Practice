import { useState } from 'react'
import type { BankIndex } from '../types'
import { publicUrl } from '../lib/publicUrl'

/** Splash lines for the home title. One is picked per visit. */
const SPLASHES = [
  'Now with more krill!',
  'Dive deeper!',
  'Plankton is still points!',
  '100% ocean-grade!',
  'Mind the anglerfish!',
  'Spell it right!',
  'Trench floor or bust!',
  'Seven prompts a day!',
  'No echo? Try again!',
  'Too clever by half!',
  'Bring a flashlight!',
  'Schooler is a valid lifestyle!',
  'Gem hunting season!',
  'Fresh from the deep!',
  'Also try the dictionary!',
  'Practice makes plankton!',
  'Hold your breath!',
  'Bubbles not included!',
  'Rare, but not that rare!',
]

function pickSplash(index: BankIndex): string {
  const live = [
    `${index.promptCount.toLocaleString('en-US')} prompts deep!`,
    `${index.answerCount.toLocaleString('en-US')} answers!`,
    `Fresh through ${index.through}!`,
  ]
  const pool = [...SPLASHES, ...live]
  return pool[Math.floor(Math.random() * pool.length)]
}

export function Home({ index, onNavigate }: { index: BankIndex; onNavigate: (hash: string) => void }) {
  const [splash, setSplash] = useState(() => pickSplash(index))
  return (
    <div className="home">
      <img className="sprite krill bob hero-krill" src={publicUrl('art/krillion.png')} alt="" width={120} height={120} />
      <p className="eyebrow">KRILLION</p>
      <div className="title-wrap">
        <h1>the practice dive</h1>
        <button
          type="button"
          className="splash"
          title="Another one"
          onClick={() => setSplash(pickSplash(index))}
          // Long lines shrink, as in the game this nods to.
          style={{ fontSize: `${Math.max(14, Math.min(22, 440 / splash.length))}px` }}
        >
          {splash}
        </button>
      </div>
      <p className="tagline">one in a krillion.</p>
      <aside className="fair-play" role="note">
        <p className="fair-play-title">⚠ Play fair</p>
        <p>
          This site exists to help you learn and practice. Please don&rsquo;t use it to look up answers during a live
          dive on krillion.io. That is dishonest to every other player, and accounts caught doing it can be banned.
        </p>
      </aside>
      <div className="mode-grid">
        <button type="button" className="mode-card" onClick={() => onNavigate('#/learn')}>
          <img className="sprite krill" src={publicUrl('art/krillion.png')} alt="" width={72} height={72} />
          <span className="mode-kicker">Mode 01</span>
          <span className="mode-name">Learn</span>
          <span className="mode-copy">
            A random prompt, the gem, and a look at the ladder. Enter or the button drops you onto the next one.
          </span>
        </button>
        <button type="button" className="mode-card" onClick={() => onNavigate('#/practice')}>
          <img className="sprite" src={publicUrl('art/puffer.png')} alt="" width={72} height={72} />
          <span className="mode-kicker">Mode 02</span>
          <span className="mode-name">Practice</span>
          <span className="mode-copy">
            Type an answer and get the same tier, points, and depth. Extra hits raise that question. Next logs it.
          </span>
        </button>
        <button type="button" className="mode-card" onClick={() => onNavigate('#/dictionary')}>
          <img className="sprite" src={publicUrl('art/schooler.png')} alt="" width={72} height={72} />
          <span className="mode-kicker">Mode 03</span>
          <span className="mode-name">Dictionary</span>
          <span className="mode-copy">Search a question and read every answer on its sheet.</span>
        </button>
        <button type="button" className="mode-card" onClick={() => onNavigate('#/strategy')}>
          <img className="sprite" src={publicUrl('art/deepcut.png')} alt="" width={72} height={72} />
          <span className="mode-kicker">Mode 04</span>
          <span className="mode-name">Strategy</span>
          <span className="mode-copy">
            The answers that keep coming back, where each one landed, and which to go for or skip.
          </span>
        </button>
      </div>
      <p className="home-stats">
        {index.promptCount.toLocaleString('en-US')} prompts · {index.answerCount.toLocaleString('en-US')} answers · through {index.through}
        {index.officialThrough && index.officialThrough < index.through
          ? ` · official tiers through ${index.officialThrough}, later days provisional`
          : ''}
      </p>
      <footer className="fine-print">
        <p>Unofficial practice. Not affiliated with krillion.io.</p>
        <p>
          Sheets from the{' '}
          <a href={index.source} target="_blank" rel="noreferrer">
            public archive
          </a>
          . The live dive is at{' '}
          <a href="https://krillion.io/" target="_blank" rel="noreferrer">
            krillion.io
          </a>
          .
        </p>
      </footer>
    </div>
  )
}
