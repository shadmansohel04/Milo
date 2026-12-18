import { MiloWordmark } from './MiloLogo'

const CHAPTERS = [
  { id: 'hero', label: 'Overview' },
  { id: 'unified', label: 'Accounts' },
  { id: 'freeze', label: 'Freeze Timer' },
  { id: 'heal', label: 'Self-Heal' },
]

interface NavbarProps {
  activeBeat: number
  onNavigate: (id: string, focusWaitlist?: boolean) => void
}

export function Navbar({ activeBeat, onNavigate }: NavbarProps) {
  return (
    <header className="navbar">
      <a
        href="#hero"
        className="navbar-brand"
        onClick={(e) => {
          e.preventDefault()
          onNavigate('hero')
        }}
      >
        <MiloWordmark iconSize={28} fontSize="1.3rem" />
      </a>

      <nav className="navbar-pills" aria-label="Features">
        {CHAPTERS.map((ch, idx) => (
          <button
            key={ch.id}
            type="button"
            className={`nav-tab ${activeBeat === idx ? 'nav-tab--active' : ''}`}
            onClick={() => onNavigate(ch.id)}
          >
            {ch.label}
          </button>
        ))}
      </nav>

      <button
        type="button"
        className="pill-btn pill-btn--emerald"
        onClick={() => onNavigate('waitlist', true)}
      >
        Join Waitlist
      </button>
    </header>
  )
}
