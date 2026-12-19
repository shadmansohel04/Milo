import { useCallback, useEffect, useRef, useState } from 'react'
import {
  ArrowDown,
  ArrowLeftRight,
  Check,
  FastForward,
  RotateCcw,
} from 'lucide-react'
import { Navbar } from './components/Navbar'
import { MiloWordmark } from './components/MiloLogo'
import { SceneCanvas } from './components/SceneCanvas'
import { BudgetState } from './components/beats/SelfHealBudgets3D'
import { WaitlistForm } from './components/WaitlistForm'
import { smoothstep } from './utils/webgl'

const WEEKS = [1, 4, 8, 12] as const
const BEAT_IDS = ['hero', 'unified', 'freeze', 'heal', 'waitlist'] as const

const WEEK_DIGESTS: Record<number, string> = {
  1: '4 accounts synced · $1,450 rent due in 4d',
  4: 'Rent guardrail locked · $390 safe to spend',
  8: '$125/mo transit surplus identified',
  12: 'Dining pace -14% vs last month · $549 kept',
}

function formatFreezeTime(progress: number): string {
  const totalSeconds = Math.max(0, Math.round((1 - progress) * 48 * 3600))
  const h = Math.floor(totalSeconds / 3600)
  const m = Math.floor((totalSeconds % 3600) / 60)
  const s = totalSeconds % 60
  return [h, m, s].map((n) => String(n).padStart(2, '0')).join(':')
}

export function App() {
  const chapterRefs = useRef<(HTMLElement | null)[]>([])
  const chapterWeightsRef = useRef<number[]>([1, 0, 0, 0, 0])
  const waitlistInputRef = useRef<HTMLInputElement>(null)
  const [activeBeat, setActiveBeat] = useState(0)

  // Beat 2: Unified accounts
  const [week, setWeek] = useState<number>(4)

  // Beat 3: 48-hour freeze timer (Sony WH-1000XM5, $240)
  const [freezeProgress, setFreezeProgress] = useState(0)
  const [isFreezing, setIsFreezing] = useState(false)
  const [purged, setPurged] = useState(false)
  const freezeRafRef = useRef<number | null>(null)

  // Beat 4: Self-healing budgets (Dining Out $320 cap vs Transportation $150 surplus)
  const [diningSpent, setDiningSpent] = useState(285)
  const [budgetState, setBudgetState] = useState<BudgetState>('balanced')
  const healTimerRef = useRef<number | null>(null)
  const settleTimerRef = useRef<number | null>(null)

  // Sequential non-overlapping chapter transitions
  useEffect(() => {
    let rafId = 0

    const updateChapters = () => {
      const vh = Math.max(1, window.innerHeight)
      const weights = [0, 0, 0, 0, 0]
      weights[0] = 1

      let dominant = 0

      for (let i = 1; i < BEAT_IDS.length; i++) {
        const el = chapterRefs.current[i]
        if (!el) continue
        const topRatio = el.getBoundingClientRect().top / vh

        if (topRatio < 0.62) {
          const outFactor = smoothstep(0.48, 0.62, topRatio)
          for (let prev = 0; prev < i; prev++) {
            weights[prev] *= outFactor
          }
          const inFactor = 1 - smoothstep(0.34, 0.48, topRatio)
          weights[i] = inFactor

          if (topRatio <= 0.48) {
            dominant = i
          }
        }
      }

      chapterWeightsRef.current = weights
      setActiveBeat((prev) => (prev === dominant ? prev : dominant))
    }

    const onScrollOrResize = () => {
      cancelAnimationFrame(rafId)
      rafId = requestAnimationFrame(updateChapters)
    }

    updateChapters()
    window.addEventListener('scroll', onScrollOrResize, { passive: true })
    window.addEventListener('resize', onScrollOrResize, { passive: true })
    return () => {
      cancelAnimationFrame(rafId)
      window.removeEventListener('scroll', onScrollOrResize)
      window.removeEventListener('resize', onScrollOrResize)
    }
  }, [])

  const scrollToBeat = useCallback((id: string, focusWaitlist = false) => {
    const idx = BEAT_IDS.indexOf(id as (typeof BEAT_IDS)[number])
    const el = idx >= 0 ? chapterRefs.current[idx] : document.getElementById(id)
    if (!el) return

    const vh = window.innerHeight
    const dwellOffset =
      idx === 0 ? 0 : Math.min(160, Math.max(0, (el.offsetHeight - vh) * 0.38))
    const targetTop = el.offsetTop + dwellOffset

    window.scrollTo({ top: targetTop, behavior: 'smooth' })
    if (focusWaitlist) {
      window.setTimeout(() => waitlistInputRef.current?.focus(), 600)
    }
  }, [])

  const handleFastForwardFreeze = () => {
    if (purged || isFreezing || freezeProgress >= 0.99) return
    setIsFreezing(true)
    const startVal = freezeProgress
    const startTime = performance.now()
    const duration = 950

    const step = (now: number) => {
      const t = Math.min(1, (now - startTime) / duration)
      const eased = 1 - Math.pow(1 - t, 3)
      setFreezeProgress(startVal + (1 - startVal) * eased)
      if (t < 1) {
        freezeRafRef.current = requestAnimationFrame(step)
      } else {
        setFreezeProgress(1)
        setIsFreezing(false)
      }
    }
    freezeRafRef.current = requestAnimationFrame(step)
  }

  const handleResetFreeze = () => {
    if (freezeRafRef.current) cancelAnimationFrame(freezeRafRef.current)
    setIsFreezing(false)
    setPurged(false)
    setFreezeProgress(0)
  }

  const scheduleSelfHeal = useCallback(() => {
    if (healTimerRef.current) window.clearTimeout(healTimerRef.current)
    if (settleTimerRef.current) window.clearTimeout(settleTimerRef.current)

    healTimerRef.current = window.setTimeout(() => {
      setBudgetState('healing')
      settleTimerRef.current = window.setTimeout(() => {
        setBudgetState('healed')
      }, 900)
    }, 520)
  }, [])

  const triggerSimulateOverspend = useCallback(() => {
    setDiningSpent(415)
    setBudgetState('overspent')
    scheduleSelfHeal()
  }, [scheduleSelfHeal])

  const handleDiningSlider = (nextAmount: number) => {
    if (healTimerRef.current) window.clearTimeout(healTimerRef.current)
    if (settleTimerRef.current) window.clearTimeout(settleTimerRef.current)
    setDiningSpent(nextAmount)
    if (nextAmount > 320) {
      setBudgetState('overspent')
      scheduleSelfHeal()
    } else {
      setBudgetState('balanced')
    }
  }

  useEffect(() => {
    return () => {
      if (freezeRafRef.current) cancelAnimationFrame(freezeRafRef.current)
      if (healTimerRef.current) window.clearTimeout(healTimerRef.current)
      if (settleTimerRef.current) window.clearTimeout(settleTimerRef.current)
    }
  }, [])

  const freezeReady = freezeProgress >= 0.99

  return (
    <>
      <SceneCanvas
        chapterWeightsRef={chapterWeightsRef}
        week={week}
        freezeProgress={freezeProgress}
        onScrubFreeze={(next) => {
          if (freezeRafRef.current) cancelAnimationFrame(freezeRafRef.current)
          setIsFreezing(false)
          setFreezeProgress(next)
        }}
        purged={purged}
        budgetState={budgetState}
        diningSpent={diningSpent}
      />

      <Navbar activeBeat={activeBeat} onNavigate={scrollToBeat} />

      <nav className="scroll-rail" aria-label="Chapter progress">
        {BEAT_IDS.map((id, i) => (
          <button
            key={id}
            type="button"
            aria-label={`Jump to ${id}`}
            className={`scroll-dot ${activeBeat === i ? 'scroll-dot--active' : ''}`}
            onClick={() => scrollToBeat(id)}
          />
        ))}
      </nav>

      <main className="content-layer">
        {/* CHAPTER 1: HERO */}
        <section
          id="hero"
          ref={(el) => {
            chapterRefs.current[0] = el
          }}
          className="chapter-track chapter-track--hero"
        >
          <div className="chapter-sticky">
            <div className="beat-inner beat-inner--left">
              <div
                className={`beat-copy hero-stagger ${
                  activeBeat !== 0 ? 'beat-copy--hidden' : ''
                }`}
              >
                <div className="section-meta">
                  <span className="signature-dot" />
                  Personal finance advisor
                </div>
                <h1 className="headline-hero">
                  Stop finding out after you overspend
                </h1>
                <p className="subcopy">
                  Every account, upcoming bill, and budget on one page. Freezes impulse
                  buys and heals overages automatically.
                </p>

                <div style={{ display: 'flex', gap: 12, marginTop: 24, flexWrap: 'wrap' }}>
                  <button
                    type="button"
                    className="btn btn--primary"
                    onClick={() => scrollToBeat('waitlist', true)}
                  >
                    Join waitlist
                  </button>
                  <button
                    type="button"
                    className="btn btn--secondary"
                    onClick={() => scrollToBeat('unified')}
                  >
                    How it works
                    <ArrowDown size={16} strokeWidth={1.5} color="var(--text-secondary)" />
                  </button>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* CHAPTER 2: UNIFIED ACCOUNTS */}
        <section
          id="unified"
          ref={(el) => {
            chapterRefs.current[1] = el
          }}
          className="chapter-track chapter-track--feature"
        >
          <div className="chapter-sticky">
            <div className="beat-inner beat-inner--right">
              <div />
              <div className={`beat-copy ${activeBeat !== 1 ? 'beat-copy--hidden' : ''}`}>
                <div className="section-meta">
                  <span className="signature-dot" />
                  01 / Unified accounts
                </div>
                <h2 className="headline-section">Every account on one page</h2>
                <p className="subcopy">
                  Milo maps balances, bills, and weekly habits into one calm view
                </p>

                <div className="control-panel">
                  <div className="segment-track">
                    {WEEKS.map((w) => (
                      <button
                        key={w}
                        type="button"
                        className={`segment-btn ${week === w ? 'segment-btn--active' : ''}`}
                        onClick={() => setWeek(w)}
                      >
                        Week {w}
                      </button>
                    ))}
                  </div>

                  <div
                    className="inner-well"
                    style={{
                      marginTop: 12,
                      display: 'flex',
                      alignItems: 'center',
                      gap: 12,
                    }}
                  >
                    <span className="signature-dot" />
                    <span
                      className="mono-num"
                      style={{
                        fontSize: '0.8125rem',
                        color: 'var(--text-primary)',
                      }}
                    >
                      {WEEK_DIGESTS[week]}
                    </span>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* CHAPTER 3: 48-HOUR FREEZE TIMER */}
        <section
          id="freeze"
          ref={(el) => {
            chapterRefs.current[2] = el
          }}
          className="chapter-track chapter-track--feature"
        >
          <div className="chapter-sticky">
            <div className="beat-inner beat-inner--left">
              <div className={`beat-copy ${activeBeat !== 2 ? 'beat-copy--hidden' : ''}`}>
                <div className="section-meta">
                  <span className="signature-dot" />
                  02 / Freeze timer
                </div>
                <h2 className="headline-section">Outwait impulse purchases</h2>
                <div className="prompt-quote">
                  “Can I buy these $240 headphones right now?”
                </div>

                <div className="control-panel">
                  <div className="guardrail-grid">
                    <div className="guardrail-cell">
                      <span className="guardrail-label">Checking</span>
                      <span className="guardrail-val">$1,840</span>
                      <span className="guardrail-status" style={{ color: 'var(--accent)' }}>
                        Available
                      </span>
                    </div>
                    <div className="guardrail-cell">
                      <span className="guardrail-label">Rent in 4d</span>
                      <span className="guardrail-val">-$1,450</span>
                      <span className="guardrail-status" style={{ color: 'var(--warning)' }}>
                        Protected
                      </span>
                    </div>
                    <div className="guardrail-cell">
                      <span className="guardrail-label">Shopping</span>
                      <span className="guardrail-val">$60</span>
                      <span className="guardrail-status" style={{ color: 'var(--danger)' }}>
                        48h freeze
                      </span>
                    </div>
                  </div>

                  <div
                    className="inner-well"
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      gap: 16,
                      marginBottom: 16,
                    }}
                  >
                    <div>
                      <div
                        style={{
                          fontSize: '0.75rem',
                          lineHeight: '16px',
                          color: 'var(--text-muted)',
                        }}
                      >
                        {purged
                          ? 'Sony WH-1000XM5 cleared'
                          : freezeReady
                            ? 'Cart ready after 48h'
                            : 'Drag 3D dial or fast-forward'}
                      </div>
                      <div
                        className="mono-num"
                        style={{
                          fontSize: '1.75rem',
                          fontWeight: 500,
                          lineHeight: 1.15,
                          color:
                            purged || freezeReady
                              ? 'var(--accent)'
                              : 'var(--text-primary)',
                          marginTop: 4,
                        }}
                      >
                        {purged ? '$240 kept' : formatFreezeTime(freezeProgress)}
                      </div>
                    </div>

                    <span
                      className={`status-tag ${
                        purged || freezeReady ? '' : 'status-tag--neutral'
                      }`}
                    >
                      {purged ? 'Purged' : freezeReady ? 'Ready' : 'Frozen'}
                    </span>
                  </div>

                  <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                    {!purged && !freezeReady && (
                      <>
                        <button
                          type="button"
                          className="btn btn--primary btn--sm"
                          onClick={handleFastForwardFreeze}
                          disabled={isFreezing}
                        >
                          <FastForward size={16} strokeWidth={1.5} />
                          {isFreezing ? 'Completing...' : 'Fast-forward 48h'}
                        </button>
                        <button
                          type="button"
                          className="btn btn--secondary btn--sm"
                          onClick={() => setPurged(true)}
                        >
                          Purge now
                        </button>
                      </>
                    )}

                    {!purged && freezeReady && (
                      <button
                        type="button"
                        className="btn btn--accent btn--sm"
                        onClick={() => setPurged(true)}
                      >
                        Purge item
                      </button>
                    )}

                    {(purged || freezeProgress > 0) && (
                      <button
                        type="button"
                        className="btn btn--secondary btn--sm"
                        onClick={handleResetFreeze}
                      >
                        <RotateCcw size={16} strokeWidth={1.5} color="var(--text-secondary)" />
                        Reset
                      </button>
                    )}
                  </div>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* CHAPTER 4: SELF-HEALING BUDGETS */}
        <section
          id="heal"
          ref={(el) => {
            chapterRefs.current[3] = el
          }}
          className="chapter-track chapter-track--feature"
        >
          <div className="chapter-sticky">
            <div className="beat-inner beat-inner--right">
              <div />
              <div className={`beat-copy ${activeBeat !== 3 ? 'beat-copy--hidden' : ''}`}>
                <div className="section-meta">
                  <span className="signature-dot" />
                  03 / Self-healing budgets
                </div>
                <h2 className="headline-section">Budgets rebalance when you run over</h2>
                <p className="subcopy">
                  Unused room shifts from flexible categories while rent stays locked
                </p>

                <div
                  className={`control-panel ${
                    budgetState === 'healed' ? 'control-panel--healed' : ''
                  }`}
                >
                  <div
                    style={{
                      display: 'flex',
                      justifyContent: 'space-between',
                      alignItems: 'center',
                      marginBottom: 16,
                    }}
                  >
                    <div>
                      <div
                        style={{
                          fontSize: '0.75rem',
                          lineHeight: '16px',
                          color: 'var(--text-muted)',
                        }}
                      >
                        Dining out
                      </div>
                      <div
                        className="mono-num"
                        style={{
                          fontSize: '1.25rem',
                          fontWeight: 500,
                          lineHeight: 1.2,
                          marginTop: 4,
                          color:
                            budgetState === 'overspent'
                              ? 'var(--danger)'
                              : 'var(--text-primary)',
                        }}
                      >
                        ${Math.round(diningSpent)}{' '}
                        <span style={{ color: 'var(--text-muted)', fontSize: '0.9375rem' }}>
                          / $
                          {budgetState === 'healing' || budgetState === 'healed'
                            ? Math.max(415, Math.round(diningSpent))
                            : 320}
                        </span>
                      </div>
                    </div>

                    <span
                      className={`status-tag ${
                        budgetState === 'overspent'
                          ? 'status-tag--danger'
                          : budgetState === 'balanced'
                            ? 'status-tag--neutral'
                            : ''
                      }`}
                    >
                      {budgetState === 'healed' && <Check size={14} strokeWidth={1.5} />}
                      {budgetState === 'healing' && (
                        <ArrowLeftRight size={14} strokeWidth={1.5} />
                      )}
                      {budgetState === 'overspent'
                        ? `+$${Math.round(diningSpent - 320)} over`
                        : budgetState === 'healing'
                          ? 'Rerouting'
                          : budgetState === 'healed'
                            ? 'Healed'
                            : 'On track'}
                    </span>
                  </div>

                  <input
                    type="range"
                    min={220}
                    max={415}
                    step={5}
                    value={diningSpent}
                    onChange={(e) => handleDiningSlider(parseFloat(e.target.value))}
                    className="studio-slider"
                    aria-label="Dining out spend"
                  />

                  {(budgetState === 'healing' || budgetState === 'healed') && (
                    <div
                      className="inner-well"
                      style={{
                        marginTop: 12,
                        display: 'flex',
                        justifyContent: 'space-between',
                        alignItems: 'center',
                        borderColor: 'var(--accent-border)',
                      }}
                    >
                      <span style={{ fontSize: '0.8125rem', color: 'var(--text-secondary)' }}>
                        Transportation surplus to Dining out
                      </span>
                      <span
                        className="mono-num"
                        style={{
                          fontSize: '0.8125rem',
                          fontWeight: 500,
                          color: 'var(--accent)',
                        }}
                      >
                        +${Math.max(95, Math.round(diningSpent - 320))}
                      </span>
                    </div>
                  )}

                  <div style={{ display: 'flex', gap: 8, marginTop: 16, flexWrap: 'wrap' }}>
                    <button
                      type="button"
                      className={`btn btn--sm ${
                        budgetState === 'overspent' ? 'btn--danger' : 'btn--primary'
                      }`}
                      onClick={triggerSimulateOverspend}
                    >
                      Simulate +$95 overspend
                    </button>

                    {budgetState !== 'balanced' && (
                      <button
                        type="button"
                        className="btn btn--secondary btn--sm"
                        onClick={() => {
                          if (healTimerRef.current) window.clearTimeout(healTimerRef.current)
                          if (settleTimerRef.current)
                            window.clearTimeout(settleTimerRef.current)
                          setDiningSpent(285)
                          setBudgetState('balanced')
                        }}
                      >
                        <RotateCcw size={16} strokeWidth={1.5} color="var(--text-secondary)" />
                        Reset
                      </button>
                    )}
                  </div>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* CHAPTER 5: OUTRO & WAITLIST */}
        <section
          id="waitlist"
          ref={(el) => {
            chapterRefs.current[4] = el
          }}
          className="chapter-track chapter-track--outro"
        >
          <div className="chapter-sticky">
            <div className="beat-inner beat-inner--left">
              <div className={`beat-copy ${activeBeat !== 4 ? 'beat-copy--hidden' : ''}`}>
                <div style={{ marginBottom: 20 }}>
                  <MiloWordmark iconSize={32} fontSize="1.75rem" />
                </div>

                <h2 className="headline-section">
                  Learns, freezes, and heals automatically
                </h2>
                <p className="subcopy">Request early access to Milo</p>

                <div className="feature-ledger">
                  <div className="feature-ledger-row">
                    <span className="feature-ledger-name">Unified accounts</span>
                    <span className="feature-ledger-desc">Every balance and bill on one page</span>
                  </div>
                  <div className="feature-ledger-row">
                    <span className="feature-ledger-name">48-hour freeze</span>
                    <span className="feature-ledger-desc">Pause impulse buys against rent</span>
                  </div>
                  <div className="feature-ledger-row">
                    <span className="feature-ledger-name">Self-healing</span>
                    <span className="feature-ledger-desc">Reroute unused surplus automatically</span>
                  </div>
                </div>

                <WaitlistForm inputRef={waitlistInputRef} />
              </div>
            </div>
          </div>
        </section>
      </main>
    </>
  )
}

export default App
