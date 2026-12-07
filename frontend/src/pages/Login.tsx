import { useState } from 'react'
import { Link, Navigate, useLocation, useNavigate } from 'react-router-dom'
import { getErrorMessage } from '../api/client'
import FormField from '../components/FormField'
import { useAuth } from '../contexts/useAuth'
import { useToast } from '../contexts/useToast'
import { roleHome } from '../types/roles'

function Login() {
  const { user, signIn } = useAuth()
  const { notify } = useToast()
  const navigate = useNavigate()
  const location = useLocation()
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(false)

  if (user) return <Navigate to={roleHome(user.role)} replace />

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setError('')
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim()) || !password) {
      setError('Enter a valid email address and password.')
      return
    }
    setLoading(true)
    try {
      const signedInUser = await signIn(email.trim(), password)
      notify('You’re signed in.')
      const from = location.state?.from?.pathname as string | undefined
      navigate(from || roleHome(signedInUser.role), { replace: true })
    } catch (requestError) {
      setError(getErrorMessage(requestError, 'Sign in failed. Check your details and try again.'))
    } finally {
      setLoading(false)
    }
  }

  return (
    <main className="auth-page">
      <section className="auth-card" aria-labelledby="login-title">
        <Link className="logo" to="/">
          FIXFLOW <i>ai</i>
        </Link>
        <p className="eyebrow">WELCOME BACK</p>
        <h1 id="login-title">Sign in to FixFlow.</h1>
        <p className="auth-intro">Continue to your repair workspace.</p>
        <form onSubmit={handleSubmit} noValidate>
          <FormField
            label="Email"
            name="email"
            type="email"
            autoComplete="email"
            value={email}
            onChange={(event) => setEmail(event.target.value)}
            required
            error={email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) ? 'Enter a valid email address.' : undefined}
          />
          <FormField
            label="Password"
            name="password"
            type="password"
            autoComplete="current-password"
            value={password}
            onChange={(event) => setPassword(event.target.value)}
            required
            minLength={8}
          />
          <p className="auth-switch auth-forgot-password">
            <Link to="/forgot-password">Forgot password?</Link>
          </p>
          {error && <p className="form-error" role="alert">{error}</p>}
          <button className="btn btn-fill auth-submit" type="submit" disabled={loading}>
            {loading ? 'Signing in…' : 'Sign in'}
          </button>
        </form>
        <p className="auth-switch">
          New to FixFlow? <Link to="/register">Create a customer account</Link>
        </p>
        <p className="auth-switch">
          Repair professional? <Link to="/register-technician">Register as a technician</Link>
        </p>
      </section>
    </main>
  )
}

export default Login
