import { MiloWordmark } from './MiloLogo'

const CHAPTERS = [
  { id: 'hero', label: 'Overview' },
  { id: 'unified', label: 'Accounts' },
  { id: 'freeze', label: 'Freeze timer' },
  { id: 'heal', label: 'Self-heal' },
]

interface NavbarProps {
  activeBeat: number
  onNavigate: (id: string, focusWaitlist?: boolean) => void
}

export function Navbar({ activeBeat, onNavigate }: NavbarProps) {
  return (
    <header className="navbar">
      <div className="navbar-inner">
        <a
          href="#hero"
          className="navbar-brand"
          onClick={(e) => {
            e.preventDefault()
            onNavigate('hero')
          }}
        >
          <MiloWordmark iconSize={24} fontSize="1.125rem" />
        </a>

        <nav className="navbar-links" aria-label="Sections">
          {CHAPTERS.map((ch, idx) => (
            <button
              key={ch.id}
              type="button"
              className={`nav-link ${activeBeat === idx ? 'nav-link--active' : ''}`}
              onClick={() => onNavigate(ch.id)}
            >
              {ch.label}
            </button>
          ))}
        </nav>

        <button
          type="button"
          className="btn btn--primary btn--sm"
          onClick={() => onNavigate('waitlist', true)}
        >
          Join waitlist
        </button>
      </div>
    </header>
  )
}
