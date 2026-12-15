import type { BankIndex } from '../types'
import { publicUrl } from '../lib/publicUrl'
import { Byline } from './Byline'

export function Home({ index, onNavigate }: { index: BankIndex; onNavigate: (hash: string) => void }) {
  return (
    <div className="home">
      <img className="sprite krill bob hero-krill" src={publicUrl('art/krillion.png')} alt="" width={120} height={120} />
      <p className="eyebrow">KRILLION</p>
      <h1>the practice dive</h1>
      <Byline />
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
            The endless dive: 7 random prompts, 25 seconds each, same tiers and autocorrect. Dive after dive, with your
            average and stats.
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
