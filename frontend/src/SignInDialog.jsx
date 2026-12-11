import { useRef, useState } from 'react'

export default function SignInDialog({
  dialogRef,
  onSignIn,
  onRegister,
  onSuccess,
  onForgotPassword,
}) {
  const formRef = useRef(null)
  const [mode, setMode] = useState('sign-in')
  const [email, setEmail] = useState('')
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [submitting, setSubmitting] = useState(false)

  const isRegistering = mode === 'register'

  function switchMode(nextMode) {
    setMode(nextMode)
    setError('')
    setNotice('')
  }

  function resetDialog() {
    formRef.current?.reset()
    setEmail('')
    switchMode('sign-in')
  }

  async function handleSubmit(event) {
    event.preventDefault()
    setError('')
    setNotice('')

    const fields = new FormData(event.currentTarget)
    const password = String(fields.get('password'))
    const submittedEmail = email.trim()

    if (isRegistering && password !== fields.get('confirmPassword')) {
      setError('The passwords do not match.')
      return
    }

    setSubmitting(true)

    try {
      if (isRegistering) {
        const account = await onRegister({
          fullName: String(fields.get('fullName')).trim(),
          phoneNumber: String(fields.get('phoneNumber'))
            .trim()
            .replace(/[\s-]/g, ''),
          email: submittedEmail,
          password,
        })

        setEmail(account.email)
        switchMode('sign-in')
        setNotice('Account created. Sign in with your email and password.')
      } else {
        const user = await onSignIn(submittedEmail, password)
        dialogRef.current?.close()
        onSuccess(user)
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
      aria-labelledby="sign-in-title"
      onCancel={(event) => {
        if (submitting) event.preventDefault()
      }}
      onClose={resetDialog}
    >
      <header className="package-dialog-header">
        <div>
          <p className="package-kicker">E-Vent Flow Cavite</p>
          <h2 id="sign-in-title">
            {isRegistering ? 'Create an account' : 'Sign in'}
          </h2>
        </div>

        <button
          type="button"
          className="package-close"
          aria-label="Close account dialog"
          disabled={submitting}
          onClick={() => dialogRef.current?.close()}
        >
          ×
        </button>
      </header>

      <div className="package-filters" role="group" aria-label="Account actions">
        <button
          type="button"
          className="package-filter"
          aria-pressed={!isRegistering}
          disabled={submitting}
          onClick={() => switchMode('sign-in')}
        >
          Sign In
        </button>
        <button
          type="button"
          className="package-filter"
          aria-pressed={isRegistering}
          disabled={submitting}
          onClick={() => switchMode('register')}
        >
          Create Account
        </button>
      </div>

      {notice && <p className="auth-notice" role="status">{notice}</p>}

      <form
        key={mode}
        ref={formRef}
        onSubmit={handleSubmit}
        aria-busy={submitting}
      >
        <div className="event-fields">
          {isRegistering && (
            <>
              <label className="event-wide">
                Full name
                <input
                  name="fullName"
                  autoComplete="name"
                  maxLength={120}
                  required
                />
              </label>

              <label className="event-wide">
                Mobile number
                <input
                  type="tel"
                  name="phoneNumber"
                  autoComplete="tel"
                  placeholder="09171234567"
                  required
                />
              </label>
            </>
          )}

          <label className="event-wide">
            Email address
            <input
              type="email"
              name="email"
              autoComplete="username"
              maxLength={254}
              value={email}
              onChange={(event) => setEmail(event.target.value)}
              required
            />
          </label>

          <div className="event-wide">
            <label>
              Password
              <input
                type="password"
                name="password"
                autoComplete={isRegistering ? 'new-password' : 'current-password'}
                minLength={isRegistering ? 15 : undefined}
                maxLength={128}
                aria-describedby={isRegistering ? 'register-password-help' : undefined}
                required
              />
            </label>

            {isRegistering && (
              <small id="register-password-help">
                Use 15 to 128 characters.
              </small>
            )}
          </div>

          {isRegistering && (
            <label className="event-wide">
              Confirm password
              <input
                type="password"
                name="confirmPassword"
                autoComplete="new-password"
                maxLength={128}
                required
              />
            </label>
          )}
        </div>

        {error && <p className="auth-error" role="alert">{error}</p>}

        <div className="package-actions">
            {!isRegistering && (
                <button
                    type="button"
                    className="button outline"
                    disabled={submitting}
                    onClick={onForgotPassword}
                >
                    Forgot Password?
                </button>
                )}
          <button type="submit" className="button primary" disabled={submitting}>
            {submitting
              ? 'Please wait…'
              : isRegistering
                ? 'Create Account'
                : 'Sign In'}
          </button>
        </div>
      </form>
    </dialog>
  )
}