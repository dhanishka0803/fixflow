import { useCallback, useEffect, useState, type FormEvent } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { api, getErrorMessage } from '../api/client'
import ProtectedRepairPhoto from '../components/ProtectedRepairPhoto'
import StatusTracker from '../components/StatusTracker'
import LoadingSkeleton from '../components/LoadingSkeleton'
import { useToast } from '../contexts/useToast'
import type { SimilarRepairCase } from '../types/ai'
import type { RepairRequest, SparePart } from '../types/auth'
import { formatLabel } from '../types/format'

function TechnicianRepairDetail() {
  const { id } = useParams()
  const { notify } = useToast()
  const navigate = useNavigate()
  const [repair, setRepair] = useState<RepairRequest | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [appointment, setAppointment] = useState('')
  const [note, setNote] = useState('')
  const [similarCases, setSimilarCases] = useState<SimilarRepairCase[]>([])
  const [similarCasesLoading, setSimilarCasesLoading] = useState(true)
  const [similarCasesError, setSimilarCasesError] = useState('')
  const [partQuery, setPartQuery] = useState('')
  const [partResults, setPartResults] = useState<SparePart[]>([])
  const [partsLoading, setPartsLoading] = useState(false)
  const [partsError, setPartsError] = useState('')
  const [selectedParts, setSelectedParts] = useState<{ part: SparePart; quantity: number }[]>([])
  const [record, setRecord] = useState({
    diagnosis: '',
    work_performed: '',
    parts_used: '',
    labor_cost: '0',
    parts_cost: '0',
    customer_notes: '',
    warranty_days: '0',
  })

  const loadRepair = useCallback(async () => {
    if (!id) return
    try {
      const { data } = await api.get<RepairRequest>(`/repairs/${id}`)
      setRepair(data)
    } catch (requestError) {
      setError(getErrorMessage(requestError, 'Could not load this repair request.'))
    }
  }, [id])

  useEffect(() => {
    // Load protected request data when the route identifier changes.
    // oxlint-disable-next-line react/set-state-in-effect
    void loadRepair()
  }, [loadRepair])

  useEffect(() => {
    if (!id) return
    let active = true
    api.get<{ cases: SimilarRepairCase[] }>(`/ai/similar-cases/${id}`)
      .then(({ data }) => {
        if (active) setSimilarCases(data.cases)
      })
      .catch((requestError: unknown) => {
        if (active) setSimilarCasesError(getErrorMessage(requestError, 'Could not load similar completed cases.'))
      })
      .finally(() => {
        if (active) setSimilarCasesLoading(false)
      })
    return () => {
      active = false
    }
  }, [id])

  async function acceptRequest() {
    if (!id) return
    setBusy(true)
    setError('')
    try {
      await api.post(`/repairs/${id}/accept`)
      notify('Request accepted.')
      await loadRepair()
    } catch (requestError) {
      notify(getErrorMessage(requestError, 'Could not accept this request.'), 'error')
    } finally {
      setBusy(false)
    }
  }

  async function declineRequest() {
    if (!id) return
    setBusy(true)
    const body = new FormData()
    body.set('note', note || 'Technician declined this request.')
    try {
      await api.post(`/repairs/${id}/decline`, body, {
        headers: { 'Content-Type': 'multipart/form-data' },
      })
      notify('Request declined and returned to the area pool.')
      navigate('/technician', { replace: true })
    } catch (requestError) {
      notify(getErrorMessage(requestError, 'Could not decline this request.'), 'error')
    } finally {
      setBusy(false)
    }
  }

  async function updateStatus(nextStatus: string) {
    if (!id) return
    setBusy(true)
    const body = new FormData()
    body.set('status', nextStatus)
    body.set('note', note)
    if (nextStatus === 'scheduled') {
      if (!appointment) {
        setError('Choose a proposed appointment time.')
        setBusy(false)
        return
      }
      body.set('appointment_time', new Date(appointment).toISOString())
    }
    if (nextStatus === 'completed') {
      if (!record.diagnosis.trim() || !record.work_performed.trim()) {
        setError('Diagnosis and work performed are required to complete the repair.')
        setBusy(false)
        return
      }
      Object.entries(record).forEach(([key, value]) => body.set(key, value))
      body.set(
        'part_selections',
        JSON.stringify(selectedParts.map(({ part, quantity }) => ({ part_id: part.id, quantity }))),
      )
    }
    setError('')
    try {
      await api.patch(`/repairs/${id}/status`, body, {
        headers: { 'Content-Type': 'multipart/form-data' },
      })
      notify(`Repair marked ${nextStatus.replaceAll('_', ' ')}.`)
      await loadRepair()
    } catch (requestError) {
      setError(getErrorMessage(requestError, 'Could not update this repair.'))
    } finally {
      setBusy(false)
    }
  }

  async function searchParts(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!id) return
    setPartsLoading(true)
    setPartsError('')
    try {
      const { data } = await api.get<SparePart[]>('/parts/search', {
        params: { query: partQuery, repair_id: id },
      })
      setPartResults(data)
    } catch (requestError) {
      setPartsError(getErrorMessage(requestError, 'Could not search the spare-parts catalogue.'))
    } finally {
      setPartsLoading(false)
    }
  }

  function addPart(part: SparePart) {
    setSelectedParts((current) => {
      const existing = current.find((item) => item.part.id === part.id)
      if (existing) {
        return current.map((item) =>
          item.part.id === part.id ? { ...item, quantity: Math.min(item.quantity + 1, 100) } : item,
        )
      }
      return [...current, { part, quantity: 1 }]
    })
  }

  if (!repair && !error) return <LoadingSkeleton label="Loading repair request" />
  if (error && !repair) return <p className="workspace-error" role="alert">{error}</p>
  if (!repair) return <p className="workspace-error" role="alert">Repair request not found.</p>

  const isAssigned = repair.assigned_technician_id !== null && repair.assigned_technician_id !== undefined

  return (
    <>
      <p className="eyebrow">REQUEST #{repair.id} · {repair.area}</p>
      <h1 className="detail-title">{formatLabel(repair.appliance_category)}</h1>
      <StatusTracker status={repair.status} />
      <section className="workspace-section">
        <h2>Customer request</h2>
        <dl className="review-list">
          <div><dt>Customer</dt><dd>{repair.customer_name || 'Customer'}</dd></div>
          <div><dt>Brand and model</dt><dd>{[repair.brand, repair.model].filter(Boolean).join(' · ') || 'Not provided'}</dd></div>
          <div><dt>Age</dt><dd>{repair.age_years !== null && repair.age_years !== undefined ? `${repair.age_years} years` : 'Not provided'}</dd></div>
          <div><dt>Symptom</dt><dd>{repair.symptom ? formatLabel(repair.symptom) : ''}</dd></div>
          <div><dt>Description</dt><dd>{repair.description}</dd></div>
          <div><dt>Address</dt><dd>{repair.address}</dd></div>
          <div><dt>Area</dt><dd>{repair.area}</dd></div>
          <div><dt>Preferred time</dt><dd>{repair.preferred_time ? new Date(repair.preferred_time).toLocaleString() : 'Flexible'}</dd></div>
          <div><dt>Appointment</dt><dd>{repair.appointment_time ? new Date(repair.appointment_time).toLocaleString() : 'Not proposed'}</dd></div>
        </dl>
        {!!repair.photos?.length && (
          <div className="repair-photos">
            {repair.photos.map((photo) => (
              <ProtectedRepairPhoto key={photo} src={photo} />
            ))}
          </div>
        )}
        <section className="workspace-section">
          <h2>Similar completed repair cases</h2>
          {similarCasesLoading ? <p>Loading real repair records…</p> : null}
          {similarCasesError && <p className="workspace-error" role="alert">{similarCasesError}</p>}
          {!similarCasesLoading && !similarCasesError && similarCases.length === 0 && (
            <p>No completed repair records are available for comparison yet.</p>
          )}
          {!!similarCases.length && (
            <div className="ai-case-list">
              {similarCases.map((item) => (
                <article className="ai-case" key={item.case_reference}>
                  <p className="eyebrow">REAL COMPLETED CASE{item.brand ? ` · ${item.brand}` : ''}</p>
                  <h3>{item.case_reference} · {Math.round(item.similarity * 100)}% similar</h3>
                  <p>{formatLabel(item.appliance_category)} · {formatLabel(item.symptom)}</p>
                  <p><strong>Matched words:</strong> {item.matched_words.join(', ') || 'No shared keywords'}</p>
                  <p><strong>Recorded diagnosis:</strong> {item.diagnosis}</p>
                  <p><strong>Work recorded:</strong> {item.work_performed}</p>
                  {item.parts_used && <p><strong>Parts recorded:</strong> {item.parts_used}</p>}
                </article>
              ))}
            </div>
          )}
          <p className="ai-disclaimer">AI suggestions are preliminary. A qualified technician must verify the actual fault.</p>
        </section>
      </section>
      {error && <p className="form-error" role="alert">{error}</p>}
      {repair.status === 'submitted' && (
        <section className="workspace-section workflow-actions">
          <h2>Respond to this request</h2>
          <button className="btn btn-fill" type="button" onClick={() => void acceptRequest()} disabled={busy}>
            {busy ? 'Saving…' : 'Accept request'}
          </button>
          <p>Declining is available after accepting, so the request is attributed to the technician who handled it.</p>
        </section>
      )}
      {isAssigned && repair.status !== 'submitted' && repair.status !== 'completed' && (
        <section className="workspace-section workflow-actions">
          <h2>Update repair</h2>
          <label className="stacked-field">
            Service note (optional)
            <textarea rows={3} value={note} onChange={(event) => setNote(event.target.value)} />
          </label>
          {repair.status === 'accepted' && (
            <div className="workflow-row">
              <label className="stacked-field">
                Propose appointment time
                <input type="datetime-local" value={appointment} onChange={(event) => setAppointment(event.target.value)} />
              </label>
              <button className="btn btn-fill" type="button" onClick={() => void updateStatus('scheduled')} disabled={busy}>
                Propose time
              </button>
            </div>
          )}
          {(repair.status === 'accepted' || repair.status === 'scheduled') && (
            <button className="btn btn-fill" type="button" onClick={() => void updateStatus('in_progress')} disabled={busy}>
              Start repair
            </button>
          )}
          {repair.status === 'in_progress' && (
            <div className="repair-record-form">
              <section className="parts-picker" aria-labelledby="parts-picker-title">
                <h3 id="parts-picker-title">Search the spare-parts catalogue</h3>
                <p>Compatibility labels are based on the catalogue fields and do not replace technician verification.</p>
                <form className="parts-search-form" onSubmit={(event) => void searchParts(event)}>
                  <label>
                    Search by name, part number, brand, or model
                    <input value={partQuery} onChange={(event) => setPartQuery(event.target.value)} minLength={2}
                      placeholder="e.g. drain pump or part number" />
                  </label>
                  <button className="btn" type="submit" disabled={partsLoading || partQuery.trim().length < 2}>
                    {partsLoading ? 'Searching…' : 'Search parts'}
                  </button>
                </form>
                {partsError && <p className="form-error" role="alert">{partsError}</p>}
                {!partsLoading && !partsError && partQuery.trim().length >= 2 && partResults.length === 0 && (
                  <p className="empty-state">No catalogue parts matched that search.</p>
                )}
                {!!partResults.length && (
                  <ul className="parts-search-results">
                    {partResults.map((part) => (
                      <li key={part.id}>
                        <div>
                          <strong>{part.name}</strong>
                          <span>{part.part_number} · {part.brand} · {part.model}</span>
                          <span className="compatibility-label">{part.compatibility}</span>
                        </div>
                        <button className="btn" type="button" onClick={() => addPart(part)}>Add</button>
                      </li>
                    ))}
                  </ul>
                )}
                {!!selectedParts.length && (
                  <div className="selected-parts">
                    <h4>Parts for this repair record</h4>
                    {selectedParts.map(({ part, quantity }) => (
                      <div className="selected-part" key={part.id}>
                        <span>{part.name} · {part.part_number} × {quantity}</span>
                        <div className="actions">
                          <button className="text-button" type="button" onClick={() => addPart(part)}
                            disabled={quantity >= 100} aria-label={`Add one more ${part.name}`}>Add one</button>
                          <button className="text-button" type="button"
                            onClick={() => setSelectedParts((current) => current.filter((item) => item.part.id !== part.id))}>
                            Remove
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </section>
              <h3>Repair record — required to complete</h3>
              <label className="stacked-field">
                Diagnosis *
                <textarea rows={3} value={record.diagnosis} onChange={(event) => setRecord((old) => ({ ...old, diagnosis: event.target.value }))} required />
              </label>
              <label className="stacked-field">
                Work performed *
                <textarea rows={3} value={record.work_performed} onChange={(event) => setRecord((old) => ({ ...old, work_performed: event.target.value }))} required />
              </label>
              <label className="stacked-field">
                Parts used
                <textarea rows={2} value={record.parts_used} onChange={(event) => setRecord((old) => ({ ...old, parts_used: event.target.value }))} />
              </label>
              <div className="workflow-row">
                <label className="stacked-field">
                  Labor cost
                  <input type="number" min="0" step="0.01" value={record.labor_cost} onChange={(event) => setRecord((old) => ({ ...old, labor_cost: event.target.value }))} />
                </label>
                <label className="stacked-field">
                  Parts cost
                  <input type="number" min="0" step="0.01" value={record.parts_cost} onChange={(event) => setRecord((old) => ({ ...old, parts_cost: event.target.value }))} />
                </label>
                <label className="stacked-field">
                  Warranty days
                  <input type="number" min="0" max="3650" value={record.warranty_days} onChange={(event) => setRecord((old) => ({ ...old, warranty_days: event.target.value }))} />
                </label>
              </div>
              <label className="stacked-field">
                Customer notes
                <textarea rows={2} value={record.customer_notes} onChange={(event) => setRecord((old) => ({ ...old, customer_notes: event.target.value }))} />
              </label>
              <button className="btn btn-fill" type="button" onClick={() => void updateStatus('completed')} disabled={busy}>
                {busy ? 'Saving…' : 'Save repair record and complete'}
              </button>
            </div>
          )}
          {repair.status === 'accepted' && (
            <button className="btn" type="button" onClick={() => void declineRequest()} disabled={busy}>
              Decline and return to area pool
            </button>
          )}
        </section>
      )}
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
                    {repair.record.parts.map((part) => (
                      <li key={part.part_id}>
                        {part.name} ({part.part_number}) × {part.quantity} · {part.compatibility}
                      </li>
                    ))}
                  </ul>
                </dd>
              </div>
            )}
            <div><dt>Labor cost</dt><dd>{repair.record.labor_cost.toFixed(2)}</dd></div>
            <div><dt>Parts cost</dt><dd>{repair.record.parts_cost.toFixed(2)}</dd></div>
            <div><dt>Customer notes</dt><dd>{repair.record.customer_notes || 'None recorded'}</dd></div>
            <div><dt>Warranty</dt><dd>{repair.record.warranty_days} days</dd></div>
          </dl>
        </section>
      )}
      <section className="workspace-section">
        <h2>Status history</h2>
        <ol className="service-history">
          {repair.history?.map((event) => (
            <li key={event.id}>
              <div><strong>{event.status.replaceAll('_', ' ')}</strong>{event.note && <p>{event.note}</p>}</div>
              <time dateTime={event.created_at}>{new Date(event.created_at).toLocaleString()}</time>
            </li>
          ))}
        </ol>
      </section>
      <Link to="/technician" className="btn">Back to requests</Link>
    </>
  )
}

export default TechnicianRepairDetail
