interface MiloWordmarkProps {
  iconSize?: number
  fontSize?: string
}

export function MiloWordmark({
  iconSize = 24,
  fontSize = '1.125rem',
}: MiloWordmarkProps) {
  return (
    <span style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}>
      <img
        src="/milo-logo.png"
        alt="Milo"
        width={iconSize}
        height={iconSize}
        style={{
          display: 'block',
          objectFit: 'contain',
        }}
      />
      <span
        style={{
          fontFamily: "'Inter', -apple-system, BlinkMacSystemFont, sans-serif",
          fontSize,
          fontWeight: 600,
          letterSpacing: '-0.02em',
          color: 'var(--text-primary)',
          lineHeight: 1,
        }}
      >
        milo<span style={{ color: 'var(--accent)' }}>.</span>
      </span>
    </span>
  )
}
