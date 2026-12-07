import { useCallback, useEffect, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { api, getErrorMessage } from '../api/client'
import { useToast } from '../contexts/useToast'
import type { AIAnalysis } from '../types/ai'
import { formatLabel } from '../types/format'

function CustomerAIAnalysis() {
  const { id } = useParams()
  const { notify } = useToast()
  const [analysis, setAnalysis] = useState<AIAnalysis | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')

  const runAnalysis = useCallback(async () => {
    if (!id) return
    setLoading(true)
    setError('')
    try {
      const { data } = await api.post<AIAnalysis>(`/ai/analyze/${id}`)
      setAnalysis(data)
    } catch (requestError) {
      const message = getErrorMessage(requestError, 'Could not analyze this request.')
      setError(message)
      notify(message, 'error')
    } finally {
      setLoading(false)
    }
  }, [id, notify])

  useEffect(() => {
    if (!id) return
    let active = true
    async function loadAnalysis() {
      try {
        const { data } = await api.get<AIAnalysis | null>(`/ai/analysis/${id}`)
        if (data) {
          if (active) setAnalysis(data)
          return
        }
        const { data: created } = await api.post<AIAnalysis>(`/ai/analyze/${id}`)
        if (active) setAnalysis(created)
      } catch (requestError) {
        if (!active) return
        const message = getErrorMessage(requestError, 'Could not load AI analysis.')
        setError(message)
        notify(message, 'error')
      } finally {
        if (active) setLoading(false)
      }
    }
    void loadAnalysis()
    return () => {
      active = false
    }
  }, [id, notify])

  if (loading) return <p className="workspace-message">Preparing AI analysis…</p>
  if (error) {
    return (
      <section className="workspace-section">
        <p className="eyebrow">AI ANALYSIS</p>
        <h1>Analysis could not be loaded.</h1>
        <p className="form-error" role="alert">{error}</p>
        <button className="btn btn-fill" type="button" onClick={() => void runAnalysis()}>
          Try again
        </button>
      </section>
    )
  }
  if (!analysis) return <p className="workspace-error" role="alert">AI analysis unavailable.</p>

  const prediction = analysis.symptom_analysis
  return (
    <>
      <p className="eyebrow">REPAIR REQUEST #{analysis.request_id}</p>
      <h1 className="detail-title">AI analysis</h1>
      <p className="detail-subtitle">
        Suggestions to help describe the reported issue. They do not confirm a fault.
      </p>
      <section className="workspace-section">
        <h2>Observed information</h2>
        <dl className="review-list">
          <div><dt>Appliance</dt><dd>{formatLabel(analysis.observed.appliance_category)}</dd></div>
          <div><dt>Brand and model</dt><dd>{[analysis.observed.brand, analysis.observed.model].filter(Boolean).join(' · ') || 'Not provided'}</dd></div>
          <div><dt>Appliance age</dt><dd>{analysis.observed.age_years === null ? 'Not provided' : `${analysis.observed.age_years} years`}</dd></div>
          <div><dt>Reported symptom</dt><dd>{formatLabel(analysis.observed.reported_symptom)}</dd></div>
          <div><dt>Description</dt><dd>{analysis.observed.description}</dd></div>
          <div><dt>Photos supplied</dt><dd>{analysis.observed.photo_count}</dd></div>
        </dl>
      </section>

      <section className="workspace-section ai-suggestion-section">
        <p className="eyebrow">MODEL OUTPUT · NOT A DIAGNOSIS</p>
        <h2>Symptom suggestion</h2>
        {!prediction.available ? (
          <p className="workspace-message">
            {prediction.message || 'AI analysis unavailable. The symptom model is not trained or installed.'}
          </p>
        ) : (
          <>
            <p className="ai-prediction">
              Possible symptom: <strong>{formatLabel(prediction.label || '')}</strong>
              {prediction.confidence !== undefined && (
                <span> · {Math.round(prediction.confidence * 100)}% model confidence</span>
              )}
            </p>
            <ul className="ai-top-predictions">
              {prediction.top_3?.map((item) => (
                <li key={item.label}>
                  <span>{formatLabel(item.label)}</span>
                  <span>{Math.round(item.confidence * 100)}%</span>
                </li>
              ))}
            </ul>
          </>
        )}
      </section>

      <section className="workspace-section">
        <h2>Appliance image classification</h2>
        {analysis.image_analysis.length === 0 ? (
          <p>No photos were submitted for image classification.</p>
        ) : (
          <ul className="ai-top-predictions">
            {analysis.image_analysis.map((image, index) => (
              <li key={index}>
                <span>Photo {index + 1}</span>
                {image.available ? (
                  <span>
                    {image.label === 'uncertain' ? 'Uncertain' : formatLabel(image.label || '')}
                    {image.confidence !== undefined && ` · ${Math.round(image.confidence * 100)}%`}
                  </span>
                ) : <span>AI analysis unavailable</span>}
              </li>
            ))}
          </ul>
        )}
        <p className="field-hint">This model classifies appliance category only, not the physical fault.</p>
      </section>

      <section className="workspace-section">
        <h2>Similar Repair Experiences</h2>
        <p>These are anonymized historical references, not a confirmed diagnosis.</p>
        {analysis.similar_cases.length === 0 ? (
          <p>No completed repair records in this appliance category are available for comparison yet.</p>
        ) : (
          <div className="ai-case-list">
            {analysis.similar_cases.map((item) => (
              <article className="ai-case" key={item.case_reference}>
                <p className="eyebrow">COMPLETED CASE{item.brand ? ` · ${item.brand}` : ''}</p>
                <h3>{item.case_reference} · {Math.round(item.similarity * 100)}% text similarity</h3>
                <p>{formatLabel(item.appliance_category)} · {formatLabel(item.symptom)}</p>
                <p>Recorded fault: {item.diagnosis}</p>
                <p>Recorded work: {item.work_performed}</p>
                {item.parts_used && <p>Recorded parts: {item.parts_used}</p>}
              </article>
            ))}
          </div>
        )}
      </section>

      <section className="workspace-section">
        <h2>Safe external checks</h2>
        {analysis.safe_checks.length ? (
          <ul className="safe-check-list">
            {analysis.safe_checks.map((check) => <li key={check}>{check}</li>)}
          </ul>
        ) : <p>No automated checks are available for this symptom.</p>}
        <p className="ai-disclaimer">{analysis.disclaimer}</p>
      </section>
      <div className="ai-page-actions">
        <button className="btn" type="button" onClick={() => void runAnalysis()}>Run analysis again</button>
        <Link to={`/customer/requests/${analysis.request_id}`} className="btn btn-fill">Back to repair request</Link>
      </div>
    </>
  )
}

export default CustomerAIAnalysis
