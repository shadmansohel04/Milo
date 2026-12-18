import { FormEvent, useState } from 'react'
import { Check } from 'lucide-react'

const WAITLIST_ENDPOINT = 'https://tmrun-h224.onrender.com/home/contact'

interface WaitlistFormProps {
  inputRef?: React.RefObject<HTMLInputElement>
}

export function WaitlistForm({ inputRef }: WaitlistFormProps) {
  const [email, setEmail] = useState('')
  const [error, setError] = useState('')
  const [submitting, setSubmitting] = useState(false)
  const [submitted, setSubmitted] = useState(false)

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault()
    if (submitting) return

    const trimmed = email.trim()
    const valid = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmed)
    if (!valid) {
      setError('Enter a valid email.')
      return
    }

    setError('')
    setSubmitting(true)

    try {
      const res = await fetch(WAITLIST_ENDPOINT, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          email: trimmed,
          subject: 'Milo Waitlist Signup',
          message: 'Joined the Milo waitlist.',
        }),
      })

      if (!res.ok) {
        throw new Error(`Request failed (${res.status})`)
      }

      try {
        const existing = JSON.parse(localStorage.getItem('milo_waitlist') || '[]')
        if (Array.isArray(existing) && !existing.includes(trimmed)) {
          localStorage.setItem('milo_waitlist', JSON.stringify([...existing, trimmed]))
        }
      } catch {
        // ignore storage errors
      }

      setSubmitted(true)
    } catch {
      setError('Could not join right now. Try again.')
    } finally {
      setSubmitting(false)
    }
  }

  if (submitted) {
    return (
      <div
        className="control-card interactive-ui"
        style={{
          display: 'inline-flex',
          alignItems: 'center',
          gap: 10,
          borderRadius: 999,
          padding: '10px 20px',
          marginTop: 22,
          borderColor: 'rgba(78, 222, 163, 0.35)',
        }}
      >
        <span
          style={{
            width: 22,
            height: 22,
            borderRadius: '50%',
            background: '#4edea3',
            color: '#00291a',
            display: 'inline-flex',
            alignItems: 'center',
            justifyContent: 'center',
          }}
        >
          <Check size={14} strokeWidth={2.75} />
        </span>
        <span style={{ fontWeight: 600, fontSize: '0.92rem', color: '#e4e8ec' }}>
          You&apos;re on the list.
        </span>
      </div>
    )
  }

  return (
    <div style={{ width: '100%' }}>
      <form className="waitlist-form interactive-ui" onSubmit={handleSubmit} noValidate>
        <input
          ref={inputRef}
          type="email"
          className="waitlist-input"
          placeholder="you@domain.com"
          aria-label="Email address"
          value={email}
          disabled={submitting}
          onChange={(e) => {
            setEmail(e.target.value)
            if (error) setError('')
          }}
        />
        <button
          type="submit"
          className="pill-btn pill-btn--emerald"
          disabled={submitting}
        >
          {submitting ? 'Joining...' : 'Join Waitlist'}
        </button>
      </form>
      {error && (
        <p
          style={{
            margin: '8px 0 0 14px',
            fontSize: '0.8125rem',
            fontWeight: 600,
            color: '#ff897d',
          }}
        >
          {error}
        </p>
      )}
    </div>
  )
}
