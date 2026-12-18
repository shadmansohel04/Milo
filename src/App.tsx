import { useCallback, useEffect, useRef, useState } from 'react'
import {
  ArrowDown,
  FastForward,
  RotateCcw,
  ShieldCheck,
  Sparkles,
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
  1: '4 accounts unified · Baseline rhythm mapped',
  4: '$1,450 Rent guardrail locked 4 days ahead',
  8: '$125/mo Transportation surplus learned',
  12: 'Pacing +14% sharper · $549 saved from freezes',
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

  // Beat 2: Unified Intelligence
  const [week, setWeek] = useState<number>(4)

  // Beat 3: 48h Freeze Timer (Sony WH-1000XM5 · $240)
  const [freezeProgress, setFreezeProgress] = useState(0)
  const [isFreezing, setIsFreezing] = useState(false)
  const [purged, setPurged] = useState(false)
  const freezeRafRef = useRef<number | null>(null)

  // Beat 4: Self-Healing Budgets (Dining Out $320 cap vs Transportation $150 surplus)
  const [diningSpent, setDiningSpent] = useState(285)
  const [budgetState, setBudgetState] = useState<BudgetState>('balanced')
  const healTimerRef = useRef<number | null>(null)
  const settleTimerRef = useRef<number | null>(null)

  // Sequential non-overlapping chapter transitions: old chapter exits completely before new enters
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
          // 0.62 -> 0.48: fade out previous chapters to 0
          const outFactor = smoothstep(0.48, 0.62, topRatio)
          for (let prev = 0; prev < i; prev++) {
            weights[prev] *= outFactor
          }
          // 0.48 -> 0.34: fade in new chapter from 0 -> 1 only AFTER previous is gone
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
      window.setTimeout(() => waitlistInputRef.current?.focus(), 650)
    }
  }, [])

  const handleFastForwardFreeze = () => {
    if (purged || isFreezing || freezeProgress >= 0.99) return
    setIsFreezing(true)
    const startVal = freezeProgress
    const startTime = performance.now()
    const duration = 1050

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
      }, 950)
    }, 540)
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
              <div className={`beat-copy hero-stagger ${activeBeat !== 0 ? 'beat-copy--hidden' : ''}`}>
                <div className="eyebrow-badge">
                  <img src="/milo-logo.png" alt="" width={16} height={16} style={{ display: 'block' }} />
                  Personal Finance Advisor
                </div>
                <h1 className="headline">
                  Learns. Freezes. <br />
                  Heals.
                </h1>
                <p className="subcopy">
                  Every account on one page. Zero overspend spiral.
                </p>

                <div style={{ display: 'flex', gap: 10, marginTop: 26, flexWrap: 'wrap' }}>
                  <button
                    type="button"
                    className="pill-btn pill-btn--emerald"
                    onClick={() => scrollToBeat('waitlist', true)}
                  >
                    Join Waitlist
                  </button>
                  <button
                    type="button"
                    className="pill-btn pill-btn--soft"
                    onClick={() => scrollToBeat('unified')}
                  >
                    See How It Works <ArrowDown size={15} />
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
                <div className="eyebrow-badge">All Your Accounts · One Page</div>
                <h2 className="headline headline--section">
                  Every account <br />
                  on one page.
                </h2>
                <p className="subcopy">Adapts quietly over time. Smarter advice every week.</p>

                <div className="control-card">
                  <div className="tick-group">
                    {WEEKS.map((w) => (
                      <button
                        key={w}
                        type="button"
                        className={`tick-btn ${week === w ? 'tick-btn--active' : ''}`}
                        onClick={() => setWeek(w)}
                      >
                        Week {w}
                      </button>
                    ))}
                  </div>

                  <div
                    className="inner-dark-box"
                    style={{
                      marginTop: 12,
                      display: 'flex',
                      alignItems: 'center',
                      gap: 10,
                    }}
                  >
                    <img src="/milo-logo.png" alt="" width={20} height={20} style={{ display: 'block' }} />
                    <span
                      style={{
                        fontSize: '0.84rem',
                        fontWeight: 600,
                        color: '#e4e8ec',
                        letterSpacing: '-0.01em',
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
                <div className="eyebrow-badge">48-Hour Freeze Timer</div>
                <h2 className="headline headline--section">
                  Most urges fade <br />
                  in a few days.
                </h2>
                <div className="quote-pill">
                  “Can I buy these $240 headphones right now?”
                </div>

                <div className="control-card">
                  <div className="guardrail-strip">
                    <div className="guardrail-chip">
                      <span className="guardrail-chip-label">Checking</span>
                      <span className="guardrail-chip-val">$1,840</span>
                      <span className="guardrail-chip-tag" style={{ color: '#4edea3' }}>
                        Looks fine
                      </span>
                    </div>
                    <div className="guardrail-chip">
                      <span className="guardrail-chip-label">Rent · 4d</span>
                      <span className="guardrail-chip-val">−$1,450</span>
                      <span className="guardrail-chip-tag" style={{ color: '#fbbf24' }}>
                        Protected
                      </span>
                    </div>
                    <div className="guardrail-chip">
                      <span className="guardrail-chip-label">Shopping</span>
                      <span className="guardrail-chip-val">$60 left</span>
                      <span className="guardrail-chip-tag" style={{ color: '#ff897d' }}>
                        48h Freeze
                      </span>
                    </div>
                  </div>

                  <div
                    className="inner-dark-box"
                    style={{
                      textAlign: 'center',
                      marginBottom: 14,
                    }}
                  >
                    <div
                      style={{
                        fontSize: '0.68rem',
                        fontWeight: 700,
                        letterSpacing: '0.07em',
                        textTransform: 'uppercase',
                        color: purged || freezeReady ? '#4edea3' : '#7f8d84',
                      }}
                    >
                      {purged
                        ? 'PURGED · SONY WH-1000XM5 CLEARED'
                        : freezeReady
                          ? 'AMAZON CART PRIMED & READY'
                          : 'FREEZE TIMER · DRAG 3D RING OR FAST-FORWARD'}
                    </div>
                    <div
                      style={{
                        fontSize: '2.1rem',
                        fontWeight: 800,
                        fontVariantNumeric: 'tabular-nums',
                        letterSpacing: '-0.03em',
                        color: purged || freezeReady ? '#4edea3' : '#e4e8ec',
                        marginTop: 2,
                      }}
                    >
                      {purged ? 'Poof. Urge gone.' : formatFreezeTime(freezeProgress)}
                    </div>
                  </div>

                  <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                    {!purged && !freezeReady && (
                      <>
                        <button
                          type="button"
                          className="pill-btn pill-btn--emerald"
                          onClick={handleFastForwardFreeze}
                          disabled={isFreezing}
                        >
                          <FastForward size={15} />
                          {isFreezing ? 'Completing...' : 'Simulate Timer End'}
                        </button>
                        <button
                          type="button"
                          className="pill-btn pill-btn--soft"
                          onClick={() => setPurged(true)}
                        >
                          Purge now
                        </button>
                      </>
                    )}

                    {!purged && freezeReady && (
                      <button
                        type="button"
                        className="pill-btn"
                        onClick={() => setPurged(true)}
                      >
                        Purge Item · Keep $240
                      </button>
                    )}

                    {(purged || freezeProgress > 0) && (
                      <button
                        type="button"
                        className="pill-btn pill-btn--soft"
                        onClick={handleResetFreeze}
                      >
                        <RotateCcw size={14} /> Reset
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
                <div className="eyebrow-badge">Self-Healing Budgets</div>
                <h2 className="headline headline--section">
                  Overspent? Budgets <br />
                  heal themselves.
                </h2>
                <p className="subcopy">
                  Unused room reroutes automatically without touching Rent.
                </p>

                <div
                  className={`control-card ${
                    budgetState === 'healed' ? 'control-card--healed' : ''
                  }`}
                >
                  <div
                    style={{
                      display: 'flex',
                      justifyContent: 'space-between',
                      alignItems: 'center',
                      marginBottom: 12,
                    }}
                  >
                    <div>
                      <div
                        style={{
                          fontSize: '0.75rem',
                          fontWeight: 600,
                          color: '#7f8d84',
                        }}
                      >
                        Dining Out Budget
                      </div>
                      <div
                        style={{
                          fontSize: '1.15rem',
                          fontWeight: 800,
                          fontVariantNumeric: 'tabular-nums',
                          color: budgetState === 'overspent' ? '#ff897d' : '#e4e8ec',
                        }}
                      >
                        ${Math.round(diningSpent)}{' '}
                        <span style={{ fontWeight: 600, color: '#7f8d84', fontSize: '0.92rem' }}>
                          / ${budgetState === 'healing' || budgetState === 'healed' ? Math.max(415, Math.round(diningSpent)) : 320}
                        </span>
                      </div>
                    </div>

                    <span
                      className={`status-pill ${
                        budgetState === 'overspent'
                          ? 'status-pill--coral'
                          : budgetState === 'balanced'
                            ? 'status-pill--neutral'
                            : ''
                      }`}
                    >
                      {budgetState === 'healed' && <ShieldCheck size={13} />}
                      {budgetState === 'healing' && <Sparkles size={13} />}
                      {budgetState === 'overspent'
                        ? `+$${Math.round(diningSpent - 320)} Over limit`
                        : budgetState === 'healing'
                          ? 'Rerouting surplus...'
                          : budgetState === 'healed'
                            ? 'Healed ✓'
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
                    aria-label="Dining Out spend"
                  />

                  {(budgetState === 'healing' || budgetState === 'healed') && (
                    <div
                      className="inner-dark-box"
                      style={{
                        marginTop: 12,
                        display: 'flex',
                        justifyContent: 'space-between',
                        alignItems: 'center',
                        borderColor: 'rgba(78, 222, 163, 0.25)',
                      }}
                    >
                      <span style={{ fontSize: '0.82rem', fontWeight: 600, color: '#e4e8ec' }}>
                        Transportation surplus → Dining Out
                      </span>
                      <span
                        style={{
                          fontSize: '0.82rem',
                          fontWeight: 700,
                          color: '#4edea3',
                          fontVariantNumeric: 'tabular-nums',
                        }}
                      >
                        +${Math.max(95, Math.round(diningSpent - 320))} covered
                      </span>
                    </div>
                  )}

                  <div style={{ display: 'flex', gap: 8, marginTop: 14, flexWrap: 'wrap' }}>
                    <button
                      type="button"
                      className={`pill-btn ${
                        budgetState === 'overspent' ? 'pill-btn--coral' : 'pill-btn--emerald'
                      }`}
                      onClick={triggerSimulateOverspend}
                    >
                      Simulate +$95 Overspend
                    </button>

                    {budgetState !== 'balanced' && (
                      <button
                        type="button"
                        className="pill-btn pill-btn--soft"
                        onClick={() => {
                          if (healTimerRef.current) window.clearTimeout(healTimerRef.current)
                          if (settleTimerRef.current) window.clearTimeout(settleTimerRef.current)
                          setDiningSpent(285)
                          setBudgetState('balanced')
                        }}
                      >
                        <RotateCcw size={14} /> Reset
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
                <div style={{ marginBottom: 18 }}>
                  <MiloWordmark iconSize={38} fontSize="2.35rem" />
                </div>

                <h2 className="headline headline--section">
                  Learns. Freezes. <br />
                  Heals automatically.
                </h2>
                <p className="subcopy">Join the waitlist today.</p>

                <div className="pillars-grid">
                  <div className="pillar-tile">
                    <div className="pillar-tile-title">Freeze Timer</div>
                    <div className="pillar-tile-desc">Outwait impulse urges</div>
                  </div>
                  <div className="pillar-tile">
                    <div className="pillar-tile-title">Self-Healing</div>
                    <div className="pillar-tile-desc">Auto-reroute surplus</div>
                  </div>
                  <div className="pillar-tile">
                    <div className="pillar-tile-title">Advisor</div>
                    <div className="pillar-tile-desc">Learns as you live</div>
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
