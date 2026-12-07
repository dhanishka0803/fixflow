import { useState } from 'react'
import { Link, Navigate, useNavigate } from 'react-router-dom'
import { getErrorMessage } from '../api/client'
import { roleHome } from '../types/roles'
import FormField from '../components/FormField'
import { useAuth } from '../contexts/useAuth'
import { useToast } from '../contexts/useToast'
import { APPLIANCES } from '../types/appliances'

type RegisterProps = { role: 'customer' | 'technician' }

const DAYS = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday']

function Register({ role }: RegisterProps) {
  const { user, register } = useAuth()
  const { notify } = useToast()
  const navigate = useNavigate()

  const [name, setName] = useState('')
  const [email, setEmail] = useState('')
  const [phone, setPhone] = useState('')
  const [password, setPassword] = useState('')
  const [confirmPassword, setConfirmPassword] = useState('')

  // Technician-specific
  const [district, setDistrict] = useState('')
  const [town, setTown] = useState('')
  const [latitude, setLatitude] = useState<number | null>(null)
  const [longitude, setLongitude] = useState<number | null>(null)
  const [gpsStatus, setGpsStatus] = useState<'idle' | 'loading' | 'ok' | 'denied'>('idle')
  const [selectedAppliances, setSelectedAppliances] = useState<string[]>([])
  const [experienceYears, setExperienceYears] = useState('')
  const [bio, setBio] = useState('')
  const [availableDays, setAvailableDays] = useState<string[]>([])

  const [error, setError] = useState('')
  const [accountAlreadyExists, setAccountAlreadyExists] = useState(false)
  const [loading, setLoading] = useState(false)
  const [touched, setTouched] = useState(false)

  const validEmail = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)
  const passwordError = touched && password.length < 8 ? 'Use at least 8 characters.' : undefined
  const confirmError = touched && password !== confirmPassword ? 'Passwords do not match.' : undefined

  if (user) return <Navigate to={roleHome(user.role)} replace />

  function requestGps() {
    if (!navigator.geolocation) { setGpsStatus('denied'); return }
    setGpsStatus('loading')
    navigator.geolocation.getCurrentPosition(
      (pos) => { setLatitude(pos.coords.latitude); setLongitude(pos.coords.longitude); setGpsStatus('ok') },
      () => setGpsStatus('denied'),
      { timeout: 10000 },
    )
  }

  function toggleAppliance(key: string) {
    setSelectedAppliances((prev) =>
      prev.includes(key) ? prev.filter((k) => k !== key) : [...prev, key],
    )
  }

  function toggleDay(day: string) {
    setAvailableDays((prev) => prev.includes(day) ? prev.filter((d) => d !== day) : [...prev, day])
  }

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setTouched(true)
    setError('')
    setAccountAlreadyExists(false)

    if (!name.trim() || !validEmail || password.length < 8 || password !== confirmPassword) {
      setError('Review the highlighted fields and try again.')
      return
    }
    if (role === 'technician') {
      if (!district.trim() || !town.trim()) { setError('District and town are required.'); return }
      if (selectedAppliances.length === 0) { setError('Select at least one appliance you can repair.'); return }
    }

    setLoading(true)
    try {
      const extra: Record<string, unknown> = {}
      if (role === 'technician') {
        extra.district = district.trim()
        extra.town = town.trim()
        extra.appliances = selectedAppliances
        extra.experience_years = experienceYears ? Number(experienceYears) : undefined
        extra.service_radius_km = 50
        extra.bio = bio.trim() || undefined
        extra.available_days = availableDays
        if (latitude !== null) { extra.latitude = latitude; extra.longitude = longitude }
      }
      const newUser = await register(name.trim(), email.trim(), password, role, phone.trim() || undefined, undefined, extra)
      notify(role === 'technician' ? 'Technician account created.' : 'Your account is ready.')
      navigate(roleHome(newUser.role), { replace: true })
    } catch (err) {
      const message = getErrorMessage(err, 'Registration failed. Please try again.')
      if (message.toLowerCase().includes('account with this email already exists')) {
        setAccountAlreadyExists(true)
        setError('This email is already registered. Try signing in or resetting your password.')
      } else {
        setError(message)
      }
    } finally {
      setLoading(false)
    }
  }

  return (
    <main className="auth-page">
      <section className="auth-card" aria-labelledby="register-title">
        <Link className="logo" to="/">FIXFLOW <i>ai</i></Link>
        <p className="eyebrow">{role === 'technician' ? 'TECHNICIAN ACCOUNT' : 'CUSTOMER ACCOUNT'}</p>
        <h1 id="register-title">
          {role === 'technician' ? 'Create your technician account.' : 'Create your account.'}
        </h1>
        <p className="auth-intro">
          {role === 'technician'
            ? 'Fill in your details and start taking service requests from nearby customers.'
            : 'A simpler way to coordinate your appliance repair.'}
        </p>
        <form onSubmit={handleSubmit} noValidate>
          <FormField label="Full name" name="name" autoComplete="name" value={name}
            onChange={(e) => setName(e.target.value)} required
            error={touched && !name.trim() ? 'Enter your name.' : undefined} />
          <FormField label="Email" name="email" type="email" autoComplete="email" value={email}
            onChange={(e) => setEmail(e.target.value)} required
            error={touched && !validEmail ? 'Enter a valid email address.' : undefined} />
          <FormField label="Phone number" name="phone" type="tel" autoComplete="tel" value={phone}
            onChange={(e) => setPhone(e.target.value)} />

          {role === 'technician' && (
            <>
              <FormField label="District" name="district" value={district}
                onChange={(e) => setDistrict(e.target.value)} required
                error={touched && !district.trim() ? 'Enter your district.' : undefined} />
              <FormField label="Town / City" name="town" value={town}
                onChange={(e) => setTown(e.target.value)} required
                error={touched && !town.trim() ? 'Enter your town or city.' : undefined} />

              <div className="stacked-field">
                <label>Current location (optional)</label>
                <button type="button" className="btn" onClick={requestGps} disabled={gpsStatus === 'loading'} style={{ marginTop: 6 }}>
                  {gpsStatus === 'loading' ? 'Getting location…' : gpsStatus === 'ok' ? `✓ Captured (${latitude?.toFixed(4)}, ${longitude?.toFixed(4)})` : 'Capture GPS location'}
                </button>
                {gpsStatus === 'denied' && <p className="field-hint">Location permission denied. You can add it later from your profile.</p>}
              </div>

              <div className="stacked-field">
                <label>Appliances you can repair <span className="required-mark">*</span></label>
                <div className="appliance-check-grid">
                  {APPLIANCES.map((a) => (
                    <label key={a.key} className={`appliance-check${selectedAppliances.includes(a.key) ? ' checked' : ''}`}>
                      <input type="checkbox" checked={selectedAppliances.includes(a.key)} onChange={() => toggleAppliance(a.key)} />
                      {a.icon} {a.label}
                    </label>
                  ))}
                </div>
                {touched && selectedAppliances.length === 0 && <p className="field-error">Select at least one appliance.</p>}
              </div>

              <FormField label="Years of experience" name="experience_years" type="number" value={experienceYears}
                onChange={(e) => setExperienceYears(e.target.value)} />

              <div className="stacked-field">
                <label>Availability</label>
                <div className="day-check-grid">
                  {DAYS.map((day) => (
                    <label key={day} className={`day-check${availableDays.includes(day) ? ' checked' : ''}`}>
                      <input type="checkbox" checked={availableDays.includes(day)} onChange={() => toggleDay(day)} />
                      {day.slice(0, 3)}
                    </label>
                  ))}
                </div>
              </div>

              <div className="stacked-field">
                <label htmlFor="bio">Short professional description (optional)</label>
                <textarea id="bio" rows={3} maxLength={500} value={bio} onChange={(e) => setBio(e.target.value)}
                  placeholder="e.g. 5 years repairing home appliances in Chennai." />
              </div>
            </>
          )}

          <FormField label="Password" name="password" type="password" autoComplete="new-password"
            value={password} maxLength={72} onChange={(e) => setPassword(e.target.value)}
            onBlur={() => setTouched(true)} minLength={8} required error={passwordError} />
          <FormField label="Confirm password" name="confirm-password" type="password" autoComplete="new-password"
            value={confirmPassword} maxLength={72} onChange={(e) => setConfirmPassword(e.target.value)}
            onBlur={() => setTouched(true)} required error={confirmError} />

          {error && <p className="form-error" role="alert">{error}</p>}
          {accountAlreadyExists && (
            <p className="auth-switch">
              <Link to="/login">Sign in</Link>{' or '}<Link to="/forgot-password">reset your password</Link>
            </p>
          )}
          <button className="btn btn-fill auth-submit" type="submit" disabled={loading}>
            {loading
              ? 'Creating account…'
              : role === 'technician'
              ? 'Create technician account'
              : 'Create account'}
          </button>
        </form>
        <p className="auth-switch">Already have an account? <Link to="/login">Sign in</Link></p>
      </section>
    </main>
  )
}

export default Register
