import { useCallback, useEffect, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { api, getErrorMessage } from '../api/client'
import ProtectedRepairPhoto from '../components/ProtectedRepairPhoto'
import StatusTracker from '../components/StatusTracker'
import LoadingSkeleton from '../components/LoadingSkeleton'
import { useToast } from '../contexts/useToast'
import type { Feedback, RepairRequest } from '../types/auth'
import { formatLabel } from '../types/format'

type RepairHistoryMatch = {
  date: string
  appliance_category: string
  symptom: string
  status: string
  similarity: number
  confirmed_fault: string | null
}

function CustomerRepairDetail() {
  const { id } = useParams()
  const { notify } = useToast()
  const [repair, setRepair] = useState<RepairRequest | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [cancelling, setCancelling] = useState(false)
  const [feedback, setFeedback] = useState<Feedback | null | undefined>(undefined)
  const [rating, setRating] = useState(5)
  const [comment, setComment] = useState('')
  const [reviewTitle, setReviewTitle] = useState('')
  const [submittingFeedback, setSubmittingFeedback] = useState(false)
  const [feedbackError, setFeedbackError] = useState('')
  const [feedbackLoadError, setFeedbackLoadError] = useState('')
  const [historyMatches, setHistoryMatches] = useState<RepairHistoryMatch[]>([])
  const [historyMessage, setHistoryMessage] = useState('')
  const [historyError, setHistoryError] = useState('')
  const [historyLoading, setHistoryLoading] = useState(false)

  const loadFeedback = useCallback(async () => {
    if (!id) return
    setFeedback(undefined)
    setFeedbackLoadError('')
    try {
      const { data } = await api.get<Feedback | null>(`/repairs/${id}/feedback`)
      setFeedback(data)
    } catch (err) {
      setFeedbackLoadError(getErrorMessage(err, 'Could not load your existing review.'))
    }
  }, [id])

  useEffect(() => {
    if (!id) return
    api.get<RepairRequest>(`/repairs/${id}`)
      .then(({ data }) => setRepair(data))
      .catch((err: unknown) => {
        const msg = getErrorMessage(err, 'Could not load this repair request.')
        setError(msg); notify(msg, 'error')
      })
      .finally(() => setLoading(false))
  }, [id, notify])

  useEffect(() => {
    if (!id) return
    setHistoryLoading(true)
    setHistoryError('')
    api.get<{ matches: RepairHistoryMatch[]; message: string }>(`/repairs/${id}/history-matches`)
      .then(({ data }) => {
        setHistoryMatches(data.matches)
        setHistoryMessage(data.message)
      })
      .catch((err: unknown) => setHistoryError(getErrorMessage(err, 'Could not load repair history.')))
      .finally(() => setHistoryLoading(false))
  }, [id])

  useEffect(() => {
    if (!id || repair?.status !== 'completed') return
    void loadFeedback()
  }, [id, repair?.status, loadFeedback])

  async function handleCancel() {
    if (!id || !window.confirm('Cancel this repair request?')) return
    setCancelling(true)
    try {
      const { data } = await api.post<RepairRequest>(`/repairs/${id}/cancel`)
      setRepair(data)
      notify('Repair request cancelled.')
    } catch (err) {
      notify(getErrorMessage(err, 'Could not cancel this request.'), 'error')
    } finally {
      setCancelling(false)
    }
  }

  async function handleFeedback(e: React.FormEvent) {
    e.preventDefault()
    if (!id) return
    setFeedbackError('')
    setSubmittingFeedback(true)
    try {
      const { data } = await api.post<Feedback>(`/repairs/${id}/feedback`, {
        rating,
        title: reviewTitle.trim() || null,
        comment: comment.trim(),
        experience_category: repair?.appliance_category,
      })
      setFeedback(data)
      notify('Thank you for your feedback!')
    } catch (err) {
      setFeedbackError(getErrorMessage(err, 'Could not submit feedback.'))
    } finally {
      setSubmittingFeedback(false)
    }
  }

  if (loading) return <LoadingSkeleton label="Loading repair details" />
  if (error) return <p className="workspace-error" role="alert">{error}</p>
  if (!repair) return <p className="workspace-error" role="alert">Repair request not found.</p>

  const canCancel = repair.status === 'submitted' || repair.status === 'accepted'

  return (
    <>
      <p className="eyebrow">REPAIR REQUEST #{repair.id}</p>
      <h1 className="detail-title">{formatLabel(repair.appliance_category)}</h1>
      <p className="detail-subtitle">Submitted {new Date(repair.created_at).toLocaleString()}</p>
      <StatusTracker status={repair.status} />

      <div className="detail-actions">
        <Link to={`/customer/requests/${repair.id}/analysis`} className="btn">View AI analysis</Link>
        {canCancel && (
          <button type="button" className="btn btn-danger" onClick={() => void handleCancel()} disabled={cancelling}>
            {cancelling ? 'Cancelling…' : 'Cancel request'}
          </button>
        )}
      </div>

      {repair.status === 'submitted' && repair.history?.some((e) => e.status === 'declined') && (
        <p className="status-notice">A technician declined this request. It is available for another suitable technician.</p>
      )}

      <section className="workspace-section">
        <h2>Request details</h2>
        <dl className="review-list">
          <div><dt>Appliance</dt><dd>{formatLabel(repair.appliance_category)}</dd></div>
          <div><dt>Brand and model</dt><dd>{[repair.brand, repair.model].filter(Boolean).join(' · ') || 'Not provided'}</dd></div>
          <div><dt>Age</dt><dd>{repair.age_years != null ? `${repair.age_years} years` : 'Not provided'}</dd></div>
          <div><dt>Symptom</dt><dd>{repair.symptom ? formatLabel(repair.symptom) : ''}</dd></div>
          <div><dt>Description</dt><dd>{repair.description}</dd></div>
          <div><dt>Service address</dt><dd>{repair.address}, {repair.area}</dd></div>
          <div><dt>Technician</dt><dd>{repair.technician_name || 'Any available technician'}</dd></div>
          <div><dt>Appointment</dt><dd>{repair.appointment_time ? new Date(repair.appointment_time).toLocaleString() : repair.preferred_time ? `Preferred: ${new Date(repair.preferred_time).toLocaleString()}` : 'To be arranged'}</dd></div>
        </dl>
        {!!repair.photos?.length && (
          <div className="repair-photos">
            {repair.photos.map((photo) => <ProtectedRepairPhoto key={photo} src={photo} />)}
          </div>
        )}
      </section>

      <section className="workspace-section">
        <h2>Your Appliance Repair History</h2>
        {historyLoading && <p>Checking your earlier reports…</p>}
        {historyError && <p className="workspace-error" role="alert">{historyError}</p>}
        {!historyLoading && !historyError && historyMatches.length === 0 && (
          <p>{historyMessage || 'No similar previous reports were found.'}</p>
        )}
        {!!historyMatches.length && (
          <>
            <p>{historyMessage}</p>
            <div className="ai-case-list">
              {historyMatches.map((match, index) => (
                <article className="ai-case" key={`${match.date}-${index}`}>
                  <p className="eyebrow">POSSIBLY SIMILAR REPORT · {Math.round(match.similarity * 100)}% text similarity</p>
                  <p>{formatLabel(match.appliance_category)} · {formatLabel(match.symptom)}</p>
                  <p>{new Date(match.date).toLocaleDateString()} · {formatLabel(match.status)}</p>
                  {match.confirmed_fault && <p>Recorded fault: {match.confirmed_fault}</p>}
                </article>
              ))}
            </div>
            <p className="ai-disclaimer">Text similarity is only a reference; it does not confirm the same appliance or fault.</p>
          </>
        )}
      </section>

      {repair.record && (
        <section className="workspace-section">
          <h2>Repair record</h2>
          <dl className="review-list">
            <div><dt>Diagnosis</dt><dd>{repair.record.diagnosis}</dd></div>
            <div><dt>Work performed</dt><dd>{repair.record.work_performed}</dd></div>
            <div><dt>Parts used</dt><dd>{repair.record.parts_used || 'None recorded'}</dd></div>
            {!!repair.record.parts?.length && (
              <div>
                <dt>Catalogue parts</dt>
                <dd>
                  <ul className="repair-parts-list">
                    {repair.record.parts.map((p) => (
                      <li key={p.part_id}>{p.name} ({p.part_number}) × {p.quantity} · {p.compatibility}</li>
                    ))}
                  </ul>
                </dd>
              </div>
            )}
            <div><dt>Total cost</dt><dd>₹{(repair.record.labor_cost + repair.record.parts_cost).toFixed(2)}</dd></div>
            <div><dt>Technician notes</dt><dd>{repair.record.customer_notes || 'None'}</dd></div>
            <div><dt>Warranty</dt><dd>{repair.record.warranty_days} days</dd></div>
          </dl>
        </section>
      )}

      {repair.status === 'completed' && repair.assigned_technician_id != null && (
        <section className="workspace-section">
          <h2>How was your experience with this technician?</h2>
          {feedback ? (
            <div className="feedback-submitted">
              <p>{'★'.repeat(feedback.rating)}{'☆'.repeat(5 - feedback.rating)} ({feedback.rating}/5)</p>
              {feedback.title && <h3>{feedback.title}</h3>}
              {feedback.comment && <p>{feedback.comment}</p>}
              <p className="field-hint">Category: {formatLabel(feedback.experience_category || repair.appliance_category)}</p>
              <p className="field-hint">Submitted {new Date(feedback.created_at).toLocaleString()}</p>
            </div>
          ) : feedbackLoadError ? (
            <div>
              <p className="form-error" role="alert">{feedbackLoadError}</p>
              <button type="button" className="btn" onClick={() => void loadFeedback()}>Retry</button>
            </div>
          ) : feedback === null ? (
            <form onSubmit={(e) => void handleFeedback(e)} className="feedback-form">
              <div>
                <p>Rating</p>
                <div className="review-rating-input" role="group" aria-label="Choose a rating from 1 to 5 stars">
                  {[1, 2, 3, 4, 5].map((star) => (
                    <button
                      type="button"
                      key={star}
                      aria-label={`${star} star${star !== 1 ? 's' : ''}`}
                      aria-pressed={rating === star}
                      className={star <= rating ? 'review-star selected' : 'review-star'}
                      onClick={() => setRating(star)}
                    >
                      {star <= rating ? '★' : '☆'}
                    </button>
                  ))}
                </div>
              </div>
              <label className="stacked-field">
                Review title (optional)
                <input value={reviewTitle} onChange={(e) => setReviewTitle(e.target.value)} maxLength={160} />
              </label>
              <label className="stacked-field">
                Written feedback
                <textarea rows={3} minLength={3} maxLength={2000} required value={comment} onChange={(e) => setComment(e.target.value)} />
              </label>
              <p className="field-hint">Repair category: {formatLabel(repair.appliance_category)}</p>
              {feedbackError && <p className="form-error" role="alert">{feedbackError}</p>}
              <button type="submit" className="btn btn-fill" disabled={submittingFeedback}>
                {submittingFeedback ? 'Submitting…' : 'Submit review'}
              </button>
            </form>
          ) : <p>Checking whether you have already reviewed this completed repair…</p>}
        </section>
      )}

      <section className="workspace-section">
        <h2>Status timeline</h2>
        {repair.history?.length ? (
          <ol className="service-history">
            {repair.history.map((event) => (
              <li key={event.id}>
                <div>
                  <strong>{formatLabel(event.status)}</strong>
                  {event.note && <p>{event.note}</p>}
                </div>
                <time dateTime={event.created_at}>{new Date(event.created_at).toLocaleString()}</time>
              </li>
            ))}
          </ol>
        ) : <p>No status updates yet.</p>}
      </section>

      <Link to="/customer" className="btn">Back to my repairs</Link>
    </>
  )
}

export default CustomerRepairDetail
