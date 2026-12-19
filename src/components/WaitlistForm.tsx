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
      setError('Enter a valid email address')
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
      setError('Could not join right now, please try again')
    } finally {
      setSubmitting(false)
    }
  }

  if (submitted) {
    return (
      <div
        className="interactive-ui"
        style={{
          display: 'inline-flex',
          alignItems: 'center',
          gap: 12,
          marginTop: 24,
          padding: '12px 16px',
          borderRadius: 10,
          backgroundColor: 'var(--bg-card)',
          border: '1px solid var(--accent-border)',
        }}
      >
        <Check size={16} strokeWidth={1.5} color="var(--accent)" />
        <span style={{ fontWeight: 500, fontSize: '0.875rem', color: 'var(--text-primary)' }}>
          You&apos;re on the waitlist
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
          className="btn btn--primary"
          style={{ height: 40 }}
          disabled={submitting}
        >
          {submitting ? 'Joining...' : 'Join waitlist'}
        </button>
      </form>
      {error && (
        <p
          style={{
            margin: '8px 0 0 4px',
            fontSize: '0.8125rem',
            fontWeight: 400,
            color: 'var(--danger)',
          }}
        >
          {error}
        </p>
      )}
    </div>
  )
}
