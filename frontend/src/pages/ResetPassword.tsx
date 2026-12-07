import { useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { api, getErrorMessage } from '../api/client'
import FormField from '../components/FormField'

function ResetPassword() {
  const [searchParams] = useSearchParams()
  const token = searchParams.get('token') || ''
  const [password, setPassword] = useState('')
  const [confirmPassword, setConfirmPassword] = useState('')
  const [message, setMessage] = useState('')
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(false)

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setMessage('')
    setError('')
    if (password !== confirmPassword) {
      setError('Passwords do not match.')
      return
    }
    setLoading(true)
    try {
      const { data } = await api.post<{ message: string }>('/auth/reset-password', {
        token,
        password,
      })
      setMessage(data.message)
    } catch (requestError) {
      setError(getErrorMessage(requestError, 'Could not reset your password. Request a new link and try again.'))
    } finally {
      setLoading(false)
    }
  }

  return (
    <main className="auth-page">
      <section className="auth-card" aria-labelledby="reset-password-title">
        <Link className="logo" to="/">FIXFLOW <i>ai</i></Link>
        <p className="eyebrow">ACCOUNT RECOVERY</p>
        <h1 id="reset-password-title">Choose a new password.</h1>
        {!token ? (
          <>
            <p className="form-error" role="alert">This password reset link is invalid or expired.</p>
            <p className="auth-switch"><Link to="/forgot-password">Request another reset link</Link></p>
          </>
        ) : (
          <>
            <p className="auth-intro">Choose a password with at least 8 characters.</p>
            <form onSubmit={handleSubmit}>
              <FormField
                label="New password"
                name="password"
                type="password"
                autoComplete="new-password"
                value={password}
                onChange={(event) => setPassword(event.target.value)}
                minLength={8}
                maxLength={72}
                required
              />
              <FormField
                label="Confirm new password"
                name="confirm-password"
                type="password"
                autoComplete="new-password"
                value={confirmPassword}
                onChange={(event) => setConfirmPassword(event.target.value)}
                minLength={8}
                maxLength={72}
                required
              />
              {error && <p className="form-error" role="alert">{error}</p>}
              {message && <p className="form-success" role="status">{message}</p>}
              {!message && (
                <button className="btn btn-fill auth-submit" type="submit" disabled={loading}>
                  {loading ? 'Updating…' : 'Reset password'}
                </button>
              )}
            </form>
            {message && <p className="auth-switch"><Link to="/login">Sign in with your new password</Link></p>}
          </>
        )}
      </section>
    </main>
  )
}

export default ResetPassword
