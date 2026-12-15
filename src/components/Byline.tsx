import { useEffect, useRef, useState } from 'react'
import { copyText } from '../lib/copy'
import { publicUrl } from '../lib/publicUrl'

const DISCORD = 'basicallyahucklberi'
const EMAIL = 'hfanggamedev@gmail.com'
const SITE = 'https://hfang1012.github.io/hucklberi/'

/** "by hucklberi": a mouse opens the card on hover; touch and keyboard open it with a tap or Enter. */
export function Byline() {
  const [open, setOpen] = useState(false)
  const [copied, setCopied] = useState<string | null>(null)
  const who = useRef<HTMLSpanElement>(null)
  const name = useRef<HTMLButtonElement>(null)
  const closeTimer = useRef<number | undefined>(undefined)
  const copyTimer = useRef<number | undefined>(undefined)
  const pointer = useRef('mouse')

  const show = () => {
    window.clearTimeout(closeTimer.current)
    setOpen(true)
  }
  const hide = (wait = 0) => {
    window.clearTimeout(closeTimer.current)
    closeTimer.current = window.setTimeout(() => setOpen(false), wait)
  }

  useEffect(() => {
    const onDown = (e: PointerEvent) => {
      if (!who.current?.contains(e.target as Node)) hide()
    }
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        hide()
        name.current?.focus()
      }
    }
    document.addEventListener('pointerdown', onDown)
    document.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('pointerdown', onDown)
      document.removeEventListener('keydown', onKey)
      window.clearTimeout(closeTimer.current)
      window.clearTimeout(copyTimer.current)
    }
  }, [])

  async function copy(value: string) {
    if (!(await copyText(value))) return
    setCopied(value)
    window.clearTimeout(copyTimer.current)
    copyTimer.current = window.setTimeout(() => setCopied(null), 1100)
  }

  return (
    <p className="byline">
      by{' '}
      <span
        ref={who}
        className={`who${open ? ' open' : ''}`}
        onPointerEnter={(e) => e.pointerType === 'mouse' && show()}
        onPointerLeave={(e) => e.pointerType === 'mouse' && hide(240)}
        onBlur={(e) => {
          if (!who.current?.contains(e.relatedTarget as Node) && !who.current?.matches(':hover')) hide()
        }}
      >
        <button
          ref={name}
          type="button"
          className="who-name"
          aria-expanded={open}
          aria-controls="who-card"
          onPointerDown={(e) => {
            pointer.current = e.pointerType
          }}
          onClick={() => {
            if (!open) show()
            else if (pointer.current !== 'mouse') hide() // a mouse already opened it by hovering
            pointer.current = ''
          }}
        >
          hucklberi
        </button>
        <span className="who-card" id="who-card" role="group" aria-label="About hucklberi">
          <span className="who-pic">
            <img src={publicUrl('art/hucklberi.webp')} alt="hucklberi’s profile picture" width={76} height={76} />
            <span className="who-bubble b1" aria-hidden="true" />
            <span className="who-bubble b2" aria-hidden="true" />
            <span className="who-bubble b3" aria-hidden="true" />
          </span>
          <span className="who-info">
            <strong className="who-title">hucklberi</strong>
            <span className="who-row">
              <span className="who-k discord">Discord</span>
              <button type="button" className="who-v" title="Copy username" onClick={() => copy(DISCORD)}>
                {copied === DISCORD ? 'copied!' : DISCORD}
              </button>
            </span>
            <span className="who-row">
              <span className="who-k email">Email</span>
              <button type="button" className="who-v" title="Copy email" onClick={() => copy(EMAIL)}>
                {copied === EMAIL ? 'copied!' : EMAIL}
              </button>
            </span>
            <span className="who-row">
              <span className="who-k site">Site</span>
              <a className="who-v" href={SITE} target="_blank" rel="noopener">
                hfang1012.github.io/hucklberi
              </a>
            </span>
          </span>
        </span>
      </span>
    </p>
  )
}
