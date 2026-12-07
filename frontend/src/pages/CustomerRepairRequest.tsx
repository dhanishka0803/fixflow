import { useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { api, getErrorMessage } from '../api/client'
import { useToast } from '../contexts/useToast'
import { APPLIANCES } from '../types/appliances'
import type { TechnicianOption } from '../types/auth'
import { formatLabel } from '../types/format'

const steps = ['Appliance', 'Details', 'Problem', 'Location & time', 'Review']

function CustomerRepairRequest() {
  const { notify } = useToast()
  const navigate = useNavigate()
  const [step, setStep] = useState(0)
  const [applianceKey, setApplianceKey] = useState('')
  const [brand, setBrand] = useState('')
  const [model, setModel] = useState('')
  const [age, setAge] = useState('')
  const [symptom, setSymptom] = useState('')
  const [description, setDescription] = useState('')
  const [photos, setPhotos] = useState<File[]>([])
  const [address, setAddress] = useState('')
  const [area, setArea] = useState('')
  const [district, setDistrict] = useState('')
  const [latitude, setLatitude] = useState<number | null>(null)
  const [longitude, setLongitude] = useState<number | null>(null)
  const [gpsStatus, setGpsStatus] = useState<'idle' | 'loading' | 'ok' | 'denied'>('idle')
  const [preferredTime, setPreferredTime] = useState('')
  const [technicians, setTechnicians] = useState<TechnicianOption[]>([])
  const [technicianId, setTechnicianId] = useState('')
  const [techSearched, setTechSearched] = useState(false)
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(false)
  const [searching, setSearching] = useState(false)

  const selectedAppliance = APPLIANCES.find((a) => a.key === applianceKey)

  function requestGps() {
    if (!navigator.geolocation) {
      setGpsStatus('denied')
      return
    }
    setGpsStatus('loading')
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setLatitude(pos.coords.latitude)
        setLongitude(pos.coords.longitude)
        setGpsStatus('ok')
      },
      () => setGpsStatus('denied'),
      { timeout: 10000 },
    )
  }

  async function searchTechnicians() {
    setError('')
    setSearching(true)
    setTechSearched(false)
    try {
      const params: Record<string, string | number> = { max_km: 100 }
      if (latitude !== null && longitude !== null) {
        params.lat = latitude
        params.lng = longitude
      } else if (district.trim()) {
        params.district = district.trim()
      } else if (area.trim()) {
        params.district = area.trim()
      } else {
        setError('Use GPS or enter your district to find nearby technicians.')
        setSearching(false)
        return
      }
      if (applianceKey) params.appliance = applianceKey
      const { data } = await api.get<TechnicianOption[]>('/technicians/search', { params })
      setTechnicians(data)
      setTechSearched(true)
      setTechnicianId('')
    } catch (err) {
      setError(getErrorMessage(err, 'Could not load technicians.'))
    } finally {
      setSearching(false)
    }
  }

  function choosePhotos(files: FileList | null) {
    if (!files) return
    const selected = Array.from(files)
    if (selected.length + photos.length > 3) { setError('Choose no more than 3 photos.'); return }
    if (selected.some((f) => !['image/jpeg', 'image/png', 'image/webp'].includes(f.type))) {
      setError('Photos must be JPEG, PNG, or WebP.'); return
    }
    if (selected.some((f) => f.size > 8 * 1024 * 1024)) { setError('Each photo must be 8 MB or smaller.'); return }
    setError('')
    setPhotos((c) => [...c, ...selected])
  }

  function validateStep() {
    if (step === 0 && !applianceKey) { setError('Choose an appliance.'); return false }
    if (step === 2 && (!symptom || description.trim().length < 10)) {
      setError('Choose a symptom and describe the problem in at least 10 characters.'); return false
    }
    if (step === 3) {
      if (!address.trim()) { setError('Enter your service address.'); return false }
      if (preferredTime && new Date(preferredTime) <= new Date()) {
        setError('Choose a preferred time in the future.'); return false
      }
    }
    setError('')
    return true
  }

  function nextStep() {
    if (validateStep()) {
      if (step === 0) setSymptom('')
      setStep((c) => Math.min(c + 1, steps.length - 1))
    }
  }

  async function handleSubmit() {
    setError('')
    setLoading(true)
    const fd = new FormData()
    fd.set('appliance_category', applianceKey)
    fd.set('symptom', symptom)
    fd.set('description', description.trim())
    fd.set('address', address.trim())
    fd.set('area', area.trim() || district.trim() || 'Not specified')
    if (brand.trim()) fd.set('brand', brand.trim())
    if (model.trim()) fd.set('model', model.trim())
    if (age) fd.set('age_years', age)
    if (preferredTime) fd.set('preferred_time', new Date(preferredTime).toISOString())
    if (technicianId) fd.set('assigned_technician_id', technicianId)
    if (latitude !== null) fd.set('latitude', String(latitude))
    if (longitude !== null) fd.set('longitude', String(longitude))
    if (district.trim()) fd.set('district', district.trim())
    photos.forEach((p) => fd.append('photos', p))
    try {
      const { data } = await api.post<{ id: number }>('/repairs', fd, {
        headers: { 'Content-Type': 'multipart/form-data' },
      })
      notify('Repair request submitted.')
      navigate(`/customer/requests/${data.id}/analysis`, { replace: true })
    } catch (err) {
      setError(getErrorMessage(err, 'Could not submit the repair request.'))
    } finally {
      setLoading(false)
    }
  }

  return (
    <section className="workspace-section request-form-section">
      <p className="eyebrow">NEW REPAIR REQUEST</p>
      <h1>Tell us what's going on.</h1>
      <p className="auth-intro">Share a few details so a suitable repair professional can follow up.</p>
      <ol className="wizard-progress" aria-label="Repair request progress">
        {steps.map((label, i) => (
          <li
            key={label}
            className={i === step ? 'wizard-current' : i < step ? 'wizard-done' : ''}
            aria-current={i === step ? 'step' : undefined}
          >
            <span>{i + 1}</span>
            <span className="wizard-label">{label}</span>
          </li>
        ))}
      </ol>

      <div className="wizard-panel">
        {step === 0 && (
          <div>
            <p className="eyebrow">STEP 1 OF 5</p>
            <h2>Which appliance needs attention?</h2>
            <div className="appliance-grid">
              {APPLIANCES.map((a) => (
                <label key={a.key} className={`appliance-choice${applianceKey === a.key ? ' selected' : ''}`}>
                  <input
                    type="radio"
                    name="appliance"
                    value={a.key}
                    checked={applianceKey === a.key}
                    onChange={() => setApplianceKey(a.key)}
                  />
                  <span className="appliance-icon">{a.icon}</span>
                  <strong>{a.label}</strong>
                </label>
              ))}
            </div>
          </div>
        )}

        {step === 1 && (
          <div>
            <p className="eyebrow">STEP 2 OF 5</p>
            <h2>{selectedAppliance?.label} details</h2>
            <div className="wizard-fields">
              <label>Brand <input value={brand} onChange={(e) => setBrand(e.target.value)} maxLength={120} /></label>
              <label>Model <input value={model} onChange={(e) => setModel(e.target.value)} maxLength={120} /></label>
              <label>
                Appliance age (years)
                <input type="number" min="0" max="100" value={age} onChange={(e) => setAge(e.target.value)} />
              </label>
            </div>
          </div>
        )}

        {step === 2 && (
          <div>
            <p className="eyebrow">STEP 3 OF 5</p>
            <h2>What problem have you noticed?</h2>
            <label className="stacked-field">
              Symptom
              <select value={symptom} onChange={(e) => setSymptom(e.target.value)} required>
                <option value="">Choose a symptom</option>
                {selectedAppliance?.symptoms.map(([val, lbl]) => (
                  <option key={val} value={val}>{lbl}</option>
                ))}
              </select>
            </label>
            <label className="stacked-field">
              Description
              <textarea
                rows={5}
                maxLength={2000}
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="Describe what you noticed and when it happens."
              />
            </label>
            <label className="stacked-field">
              Photos (optional, up to 3)
              <input
                type="file"
                accept="image/jpeg,image/png,image/webp"
                multiple
                disabled={photos.length >= 3}
                onChange={(e) => { choosePhotos(e.target.files); e.target.value = '' }}
              />
            </label>
            {photos.length > 0 && (
              <ul className="selected-photos">
                {photos.map((p, i) => (
                  <li key={`${p.name}-${i}`}>
                    {p.name}
                    <button type="button" className="text-button" onClick={() => setPhotos((c) => c.filter((_, j) => j !== i))}>
                      Remove
                    </button>
                  </li>
                ))}
              </ul>
            )}
            <p className="field-hint">Do not open electrical equipment or handle wiring. A qualified technician will inspect the appliance.</p>
          </div>
        )}

        {step === 3 && (
          <div>
            <p className="eyebrow">STEP 4 OF 5</p>
            <h2>Where and when?</h2>
            <label className="stacked-field">
              Service address
              <textarea rows={3} value={address} onChange={(e) => setAddress(e.target.value)} />
            </label>
            <label className="stacked-field">
              Area / locality
              <input value={area} onChange={(e) => setArea(e.target.value)} maxLength={160} placeholder="e.g. Anna Nagar" />
            </label>
            <label className="stacked-field">
              District
              <input value={district} onChange={(e) => setDistrict(e.target.value)} maxLength={160} placeholder="e.g. Chennai" />
            </label>

            <div className="gps-row">
              <button type="button" className="btn" onClick={requestGps} disabled={gpsStatus === 'loading'}>
                {gpsStatus === 'loading' ? 'Getting location…' : gpsStatus === 'ok' ? '✓ Location captured' : 'Use my GPS location'}
              </button>
              {gpsStatus === 'denied' && <p className="field-hint">Location permission denied. Enter district above to find technicians.</p>}
              {gpsStatus === 'ok' && <p className="field-hint">GPS: {latitude?.toFixed(4)}, {longitude?.toFixed(4)}</p>}
            </div>

            <button type="button" className="btn" onClick={() => void searchTechnicians()} disabled={searching} style={{ marginTop: 12 }}>
              {searching ? 'Searching…' : 'Find nearby technicians'}
            </button>

            {techSearched && (
              <fieldset className="technician-choices">
                <legend>Choose a technician (optional)</legend>
                <label className="technician-choice">
                  <input type="radio" name="technician" checked={technicianId === ''} onChange={() => setTechnicianId('')} />
                  <span>Any available technician</span>
                </label>
                {technicians.length === 0 ? (
                  <p>No matching technicians found nearby. You can still submit without selecting one.</p>
                ) : (
                  technicians.map((t) => (
                    <label key={t.id} className="technician-choice">
                      <input
                        type="radio"
                        name="technician"
                        value={t.id}
                        checked={technicianId === String(t.id)}
                        onChange={() => setTechnicianId(String(t.id))}
                      />
                      <span>
                        <strong>{t.name}</strong>
                        {t.distance_km !== undefined && ` · ${t.distance_km} km away`}
                        {t.experience_years ? ` · ${t.experience_years} yrs exp` : ''}
                        {t.appliances?.length ? ` · ${t.appliances.map(formatLabel).join(', ')}` : ''}
                      </span>
                    </label>
                  ))
                )}
              </fieldset>
            )}

            <label className="stacked-field" style={{ marginTop: 16 }}>
              Preferred appointment time (optional)
              <input
                type="datetime-local"
                value={preferredTime}
                onChange={(e) => setPreferredTime(e.target.value)}
              />
            </label>
          </div>
        )}

        {step === 4 && (
          <div>
            <p className="eyebrow">STEP 5 OF 5</p>
            <h2>Review your request</h2>
            <dl className="review-list">
              <div><dt>Appliance</dt><dd>{selectedAppliance?.label}</dd></div>
              <div><dt>Brand and model</dt><dd>{[brand, model].filter(Boolean).join(' · ') || 'Not provided'}</dd></div>
              <div><dt>Age</dt><dd>{age ? `${age} years` : 'Not provided'}</dd></div>
              <div><dt>Symptom</dt><dd>{selectedAppliance?.symptoms.find(([v]) => v === symptom)?.[1] || 'Not selected'}</dd></div>
              <div><dt>Description</dt><dd>{description || 'Not provided'}</dd></div>
              <div><dt>Photos</dt><dd>{photos.length ? photos.map((p) => p.name).join(', ') : 'None attached'}</dd></div>
              <div><dt>Address</dt><dd>{address}{area ? `, ${area}` : ''}{district ? `, ${district}` : ''}</dd></div>
              <div><dt>Location</dt><dd>{latitude !== null ? `GPS captured (${latitude.toFixed(4)}, ${longitude?.toFixed(4)})` : 'Not captured'}</dd></div>
              <div><dt>Preferred time</dt><dd>{preferredTime ? new Date(preferredTime).toLocaleString() : 'Flexible'}</dd></div>
              <div><dt>Technician</dt><dd>{technicians.find((t) => String(t.id) === technicianId)?.name || 'Any available technician'}</dd></div>
            </dl>
          </div>
        )}
      </div>

      {error && <p className="form-error" role="alert">{error}</p>}
      <div className="actions wizard-actions">
        {step > 0 && (
          <button type="button" className="btn" onClick={() => { setError(''); setStep((c) => c - 1) }}>Back</button>
        )}
        {step < steps.length - 1 ? (
          <button type="button" className="btn btn-fill" onClick={nextStep}>Continue</button>
        ) : (
          <button type="button" className="btn btn-fill" onClick={() => void handleSubmit()} disabled={loading}>
            {loading ? 'Submitting…' : 'Submit repair request'}
          </button>
        )}
        <Link className="btn" to="/customer">Cancel</Link>
      </div>
    </section>
  )
}

export default CustomerRepairRequest
