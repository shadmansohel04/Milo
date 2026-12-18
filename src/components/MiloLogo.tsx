interface MiloWordmarkProps {
  iconSize?: number
  fontSize?: string
}

export function MiloWordmark({
  iconSize = 30,
  fontSize = '1.35rem',
}: MiloWordmarkProps) {
  return (
    <span style={{ display: 'inline-flex', alignItems: 'center', gap: 10 }}>
      <img
        src="/milo-logo.png"
        alt="Milo"
        width={iconSize}
        height={iconSize}
        style={{
          display: 'block',
          objectFit: 'contain',
          filter: 'drop-shadow(0 0 14px rgba(78, 222, 163, 0.35))',
        }}
      />
      <span
        style={{
          fontFamily: "'Plus Jakarta Sans', 'Inter', sans-serif",
          fontSize,
          fontWeight: 800,
          letterSpacing: '-0.04em',
          color: '#e4e8ec',
          lineHeight: 1,
        }}
      >
        milo<span style={{ color: '#4edea3' }}>.</span>
      </span>
    </span>
  )
}
