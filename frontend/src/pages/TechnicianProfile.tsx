import { useEffect, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { api, getErrorMessage } from '../api/client'
import { useToast } from '../contexts/useToast'
import LoadingSkeleton from '../components/LoadingSkeleton'
import { formatLabel } from '../types/format'

type TechProfile = {
  id: number
  name: string
  bio: string | null
  district: string | null
  town: string | null
  experience_years: number | null
  appliances: string[]
  available_days: string[]
  service_radius_km: number | null
  jobs_completed: number
  avg_rating: number | null
  review_count: number
  rating_distribution: Record<string, number>
  distance_km: number | null
  technician_status: string | null
  reviews: {
    id: number
    rating: number
    title: string | null
    comment: string | null
    experience_category: string | null
    created_at: string
    customer_name: string
  }[]
}

export default function TechnicianProfile() {
  const { id } = useParams()
  const { notify } = useToast()
  const navigate = useNavigate()
  const [profile, setProfile] = useState<TechProfile | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [starting, setStarting] = useState(false)
  const [saving, setSaving] = useState(false)

  useEffect(() => {
    if (!id) return
    api.get<TechProfile>(`/technicians/${id}/profile`)
      .then(({ data }) => setProfile(data))
      .catch((err: unknown) => setError(getErrorMessage(err, 'Could not load technician profile.')))
      .finally(() => setLoading(false))
  }, [id])

  async function startChat() {
    if (!id) return
    setStarting(true)
    try {
      const { data } = await api.post<{ id: number }>('/conversations/direct', null, {
        params: { technician_id: Number(id) },
      })
      navigate(`/customer/chat/${data.id}`)
    } catch (err) {
      notify(getErrorMessage(err, 'Could not start conversation.'), 'error')
    } finally {
      setStarting(false)
    }
  }

  async function saveTechnician() {
    if (!id) return
    setSaving(true)
    try {
      await api.post(`/technicians/${id}/save`)
      notify('Technician saved to your list.')
    } catch (err) {
      notify(getErrorMessage(err, 'Could not save technician.'), 'error')
    } finally {
      setSaving(false)
    }
  }

  if (loading) return <LoadingSkeleton label="Loading technician profile" />
  if (error) return <p className="workspace-error" role="alert">{error}</p>
  if (!profile) return <p className="workspace-error">Technician not found.</p>

  return (
    <div className="tp-root">
      <Link to="/customer" className="tp-back">← Back to search</Link>

      <div className="tp-header">
        <div className="tp-avatar">{profile.name.charAt(0).toUpperCase()}</div>
        <div className="tp-header-info">
          <div className="tp-name-row">
            <h1 className="tp-name">{profile.name}</h1>
          </div>
          {(profile.town || profile.district) && (
            <p className="tp-location">📍 {[profile.town, profile.district].filter(Boolean).join(', ')}</p>
          )}
          {profile.distance_km != null && (
            <p className="tp-meta">{profile.distance_km} km from your location</p>
          )}
          {profile.avg_rating != null && (
            <p className="tp-meta">⭐ {profile.avg_rating.toFixed(1)} / 5 · Based on {profile.review_count} customer review{profile.review_count !== 1 ? 's' : ''}</p>
          )}
          {profile.jobs_completed > 0 && (
            <p className="tp-meta">✅ {profile.jobs_completed} completed jobs</p>
          )}
        </div>
      </div>

      <div className="tp-actions">
        <button type="button" className="btn btn-fill" onClick={() => void startChat()} disabled={starting}>
          {starting ? 'Opening chat…' : 'Chat with technician'}
        </button>
        <Link to="/customer/request" className="btn">Request a service</Link>
        <button type="button" className="btn" onClick={() => void saveTechnician()} disabled={saving}>
          {saving ? '…' : '🔖 Save technician'}
        </button>
      </div>

      {profile.bio && (
        <section className="tp-section">
          <h2>About</h2>
          <p>{profile.bio}</p>
        </section>
      )}

      <section className="tp-section">
        <h2>Specialisations</h2>
        {profile.appliances.length > 0 ? (
          <div className="tp-tags">
            {profile.appliances.map(a => <span key={a} className="tp-tag">{formatLabel(a)}</span>)}
          </div>
        ) : <p>Not specified.</p>}
      </section>

      <section className="tp-section">
        <h2>Experience &amp; availability</h2>
        <dl className="review-list">
          {profile.experience_years != null && (
            <div><dt>Experience</dt><dd>{profile.experience_years} years</dd></div>
          )}
          {profile.service_radius_km != null && (
            <div><dt>Service radius</dt><dd>{profile.service_radius_km} km</dd></div>
          )}
          {profile.available_days.length > 0 && (
            <div><dt>Available days</dt><dd>{profile.available_days.join(', ')}</dd></div>
          )}
        </dl>
      </section>

      <section className="tp-section">
        <h2>Customer reviews</h2>
        {profile.review_count === 0 ? (
          <p className="ch-empty-text">No customer reviews yet. Reviews will appear after customers complete and rate their repair experience.</p>
        ) : (
          <>
            <div className="tp-rating-summary">
              <strong>{profile.avg_rating?.toFixed(1)} / 5</strong>
              <p>Based on {profile.review_count} genuine customer review{profile.review_count !== 1 ? 's' : ''}.</p>
            </div>
            <div className="tp-rating-distribution" aria-label="Rating distribution">
              {[5, 4, 3, 2, 1].map((star) => {
                const count = profile.rating_distribution[String(star)] ?? 0
                return (
                  <div className="tp-rating-row" key={star}>
                    <span>{star} star{star !== 1 ? 's' : ''}</span>
                    <div className="tp-rating-track">
                      <div className="tp-rating-fill" style={{ width: `${count / profile.review_count * 100}%` }} />
                    </div>
                    <span>{count}</span>
                  </div>
                )
              })}
            </div>
            <h3>Recent reviews</h3>
            <div className="tp-reviews">
              {profile.reviews.map((review) => (
                <article key={review.id} className="tp-review">
                  <div className="tp-review-header">
                    <span className="tp-stars" aria-label={`${review.rating} out of 5 stars`}>
                      {'★'.repeat(review.rating)}{'☆'.repeat(5 - review.rating)}
                    </span>
                    <span className="tp-reviewer">{review.customer_name}</span>
                    <time dateTime={review.created_at}>{new Date(review.created_at).toLocaleDateString()}</time>
                  </div>
                  {review.title && <h3>{review.title}</h3>}
                  <p>{review.comment}</p>
                  {review.experience_category && <p className="field-hint">Repair category: {formatLabel(review.experience_category)}</p>}
                </article>
              ))}
            </div>
            {profile.review_count > profile.reviews.length && (
              <p className="field-hint">Showing the latest {profile.reviews.length} of {profile.review_count} reviews.</p>
            )}
          </>
        )}
      </section>
    </div>
  )
}
