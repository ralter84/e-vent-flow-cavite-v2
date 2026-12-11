import { useState } from 'react'

async function submitRecovery(path, values) {
  const response = await fetch(`/api/auth/${path}`, {
    method: 'POST',
    credentials: 'same-origin',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(values),
  })

  if (response.status === 204) return null

  const result = await response.json().catch(() => null)

  if (!response.ok || !result?.message) {
    throw new Error(result?.message ?? 'The account service is unavailable.')
  }

  return result
}

export default function PasswordResetDialog({
  dialogRef,
  resetToken,
  onClose,
  onBackToSignIn,
  onPasswordChanged,
}) {
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')

  async function handleSubmit(event) {
    event.preventDefault()
    setError('')

    const fields = new FormData(event.currentTarget)
    const password = fields.get('password')

    if (resetToken && password !== fields.get('confirmPassword')) {
      setError('The passwords do not match.')
      return
    }

    setSubmitting(true)

    try {
      if (resetToken) {
        await submitRecovery('reset-password', { token: resetToken, password })
        onPasswordChanged()
        setNotice('Password updated. Sign in with your new password.')
      } else {
        const result = await submitRecovery('recover', {
          email: fields.get('email'),
        })
        setNotice(result.message)
      }
    } catch (error) {
      setError(
        error instanceof TypeError
          ? 'Could not reach the account service. Check that the API is running.'
          : error.message,
      )
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <dialog
      ref={dialogRef}
      className="info-dialog auth-dialog"
      aria-labelledby="password-reset-title"
      onCancel={(event) => {
        if (submitting) event.preventDefault()
      }}
      onClose={() => {
        setError('')
        setNotice('')
        onClose()
      }}
    >
      <header className="package-dialog-header">
        <div>
          <p className="package-kicker">E-Vent Flow Cavite</p>
          <h2 id="password-reset-title">
            {resetToken ? 'Set a new password' : 'Forgot password?'}
          </h2>
        </div>

        <button
          type="button"
          className="package-close"
          aria-label="Close password recovery"
          disabled={submitting}
          onClick={() => dialogRef.current?.close()}
        >
          ×
        </button>
      </header>

      {notice ? (
        <>
          <p className="auth-notice" role="status">{notice}</p>
          <div className="package-actions">
            <button type="button" className="button outline" onClick={onBackToSignIn}>
              Back to Sign In
            </button>
          </div>
        </>
      ) : (
        <form onSubmit={handleSubmit} aria-busy={submitting}>
          <div className="event-fields">
            {resetToken ? (
              <>
                <label className="event-wide">
                  New password (15–128 characters)
                  <input
                    name="password"
                    type="password"
                    autoComplete="new-password"
                    minLength={15}
                    maxLength={128}
                    required
                  />
                </label>
                <label className="event-wide">
                  Confirm new password
                  <input
                    name="confirmPassword"
                    type="password"
                    autoComplete="new-password"
                    maxLength={128}
                    required
                  />
                </label>
              </>
            ) : (
              <label className="event-wide">
                Email address
                <input name="email" type="email" autoComplete="username" required />
              </label>
            )}
          </div>

          {error && <p className="auth-error" role="alert">{error}</p>}

          <div className="package-actions">
            <button
              type="button"
              className="button outline"
              disabled={submitting}
              onClick={onBackToSignIn}
            >
              Back to Sign In
            </button>
            <button type="submit" className="button primary" disabled={submitting}>
              {submitting
                ? 'Please wait…'
                : resetToken ? 'Update Password' : 'Send Reset Link'}
            </button>
          </div>
        </form>
      )}
    </dialog>
  )
}