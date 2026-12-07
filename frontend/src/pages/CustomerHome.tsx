import { useEffect, useRef, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { api, getErrorMessage } from '../api/client'
import { useAuth } from '../contexts/useAuth'
import { useToast } from '../contexts/useToast'
import LoadingSkeleton from '../components/LoadingSkeleton'
import { APPLIANCES } from '../types/appliances'
import type { RepairRequest, TechnicianOption } from '../types/auth'
import { formatLabel } from '../types/format'

type Tab = 'find' | 'conversations' | 'bookings' | 'history' | 'saved'

type ConvSummary = {
  id: number
  technician_name: string
  customer_name: string
  status: string | null
  unread_count: number
  archived?: boolean
  pinned?: boolean
  muted?: boolean
  last_message: { body: string; created_at: string } | null
  created_at: string
}

export default function CustomerHome() {
  const { user } = useAuth()
  const { notify } = useToast()
  const navigate = useNavigate()
  const [tab, setTab] = useState<Tab>('find')

  // ── Find tab state ──
  const [selectedAppliance, setSelectedAppliance] = useState('')
  const [lat, setLat] = useState<number | null>(null)
  const [lng, setLng] = useState<number | null>(null)
  const [district, setDistrict] = useState('')
  const [town, setTown] = useState('')
  const [gpsStatus, setGpsStatus] = useState<'idle' | 'loading' | 'ok' | 'denied'>('idle')
  const [technicians, setTechnicians] = useState<TechnicianOption[]>([])
  const [searching, setSearching] = useState(false)
  const [searched, setSearched] = useState(false)
  const [searchError, setSearchError] = useState('')
  const [savingId, setSavingId] = useState<number | null>(null)
  const [startingChatId, setStartingChatId] = useState<number | null>(null)
  const startingChatRef = useRef(false)

  // ── Conversations tab ──
  const [convs, setConvs] = useState<ConvSummary[]>([])
  const [convsLoading, setConvsLoading] = useState(false)
  const [showArchivedConversations, setShowArchivedConversations] = useState(false)

  // ── Bookings / history ──
  const [repairs, setRepairs] = useState<RepairRequest[]>([])
  const [repairsLoading, setRepairsLoading] = useState(false)

  // ── Saved ──
  const [saved, setSaved] = useState<TechnicianOption[]>([])
  const [savedLoading, setSavedLoading] = useState(false)

  const didSearch = useRef(false)

  function requestGps() {
    if (!navigator.geolocation) { setGpsStatus('denied'); return }
    setGpsStatus('loading')
    navigator.geolocation.getCurrentPosition(
      (pos) => { setLat(pos.coords.latitude); setLng(pos.coords.longitude); setGpsStatus('ok') },
      () => setGpsStatus('denied'),
      { timeout: 10000 },
    )
  }

  async function searchTechnicians() {
    setSearchError('')
    setSearching(true)
    setSearched(false)
    try {
      const params: Record<string, string | number> = { max_km: 100 }
      if (lat !== null && lng !== null) { params.lat = lat; params.lng = lng }
      else if (district.trim()) params.district = district.trim()
      else if (town.trim()) params.town = town.trim()
      else {
        setSearchError('Allow location access or enter your district to find technicians.')
        setSearching(false)
        return
      }
      if (selectedAppliance) params.appliance = selectedAppliance
      const { data } = await api.get<TechnicianOption[]>('/technicians/search', { params })
      setTechnicians(data)
      setSearched(true)
    } catch (err) {
      setSearchError(getErrorMessage(err, 'Could not search technicians.'))
    } finally {
      setSearching(false)
    }
  }

  async function startChat(techId: number) {
    if (startingChatRef.current) return
    startingChatRef.current = true
    setStartingChatId(techId)
    try {
      const { data } = await api.post<{ id: number }>('/conversations/direct', null, { params: { technician_id: techId } })
      navigate(`/customer/chat/${data.id}`)
    } catch (err) {
      notify(getErrorMessage(err, 'Could not start conversation.'), 'error')
    } finally {
      startingChatRef.current = false
      setStartingChatId(null)
    }
  }

  async function toggleSave(techId: number, isSaved: boolean) {
    setSavingId(techId)
    try {
      if (isSaved) await api.delete(`/technicians/${techId}/save`)
      else await api.post(`/technicians/${techId}/save`)
      notify(isSaved ? 'Removed from saved.' : 'Technician saved.')
      if (tab === 'saved') loadSaved()
    } catch (err) {
      notify(getErrorMessage(err, 'Could not update saved technicians.'), 'error')
    } finally {
      setSavingId(null)
    }
  }

  function loadConversations() {
    setConvsLoading(true)
    api.get<ConvSummary[]>('/conversations')
      .then(({ data }) => setConvs(data))
      .catch(() => {})
      .finally(() => setConvsLoading(false))
  }

  function loadRepairs() {
    setRepairsLoading(true)
    api.get<RepairRequest[]>('/repairs/my-requests')
      .then(({ data }) => setRepairs(data))
      .catch(() => {})
      .finally(() => setRepairsLoading(false))
  }

  function loadSaved() {
    setSavedLoading(true)
    api.get<TechnicianOption[]>('/technicians/saved')
      .then(({ data }) => setSaved(data))
      .catch(() => {})
      .finally(() => setSavedLoading(false))
  }

  useEffect(() => {
    if (tab === 'conversations') loadConversations()
    if (tab === 'bookings' || tab === 'history') loadRepairs()
    if (tab === 'saved') loadSaved()
  }, [tab])

  // Auto-search when appliance selected and location available
  useEffect(() => {
    if (selectedAppliance && (lat !== null || district.trim()) && !didSearch.current) {
      didSearch.current = true
      void searchTechnicians()
    }
  }, [selectedAppliance, lat, district])

  const activeRepairs = repairs.filter(r => !['completed', 'cancelled'].includes(r.status))
  const completedRepairs = repairs.filter(r => r.status === 'completed')
  const visibleConversations = convs
    .filter((conversation) => Boolean(conversation.archived) === showArchivedConversations)
    .sort((left, right) => Number(Boolean(right.pinned)) - Number(Boolean(left.pinned)))

  return (
    <div className="ch-root">
      {/* ── Hero ── */}
      <section className="ch-hero">
        <div className="wrap">
          <p className="eyebrow">WELCOME BACK, {user?.name?.split(' ')[0].toUpperCase()}</p>
          <h1 className="ch-heading">What needs fixing today?</h1>
          <p className="ch-sub">Find experienced appliance repair technicians near you. Connect directly, discuss your problem and get the right help.</p>

          {/* Location bar */}
          <div className="ch-location-bar">
            <div className="ch-location-info">
              {gpsStatus === 'ok'
                ? <span className="ch-loc-active">📍 Location detected</span>
                : <span className="ch-loc-idle">📍 {district || town || 'Set your location'}</span>
              }
            </div>
            <div className="ch-location-actions">
              {gpsStatus !== 'ok' && (
                <button className="btn btn-fill" onClick={requestGps} disabled={gpsStatus === 'loading'} type="button">
                  {gpsStatus === 'loading' ? 'Detecting…' : 'Use my location'}
                </button>
              )}
              {gpsStatus === 'ok' && (
                <button className="btn" onClick={() => { setGpsStatus('idle'); setLat(null); setLng(null) }} type="button">
                  Change location
                </button>
              )}
            </div>
          </div>

          {/* Manual location */}
          {gpsStatus !== 'ok' && (
            <div className="ch-manual-loc">
              <input
                placeholder="District (e.g. Chennai)"
                value={district}
                onChange={e => { setDistrict(e.target.value); didSearch.current = false }}
                className="ch-loc-input"
              />
              <input
                placeholder="Town (optional)"
                value={town}
                onChange={e => setTown(e.target.value)}
                className="ch-loc-input"
              />
            </div>
          )}
        </div>
      </section>

      {/* ── Tabs ── */}
      <div className="ch-tabs-bar wrap">
        {([
          ['find', 'Find Technicians'],
          ['conversations', 'Messages'],
          ['bookings', 'Active Repairs'],
          ['history', 'History'],
          ['saved', 'Saved'],
        ] as [Tab, string][]).map(([key, label]) => (
          <button
            key={key}
            type="button"
            className={`ch-tab${tab === key ? ' ch-tab-active' : ''}`}
            onClick={() => setTab(key)}
          >
            {label}
          </button>
        ))}
      </div>

      <div className="wrap ch-body">

        {/* ── FIND TAB ── */}
        {tab === 'find' && (
          <div>
            <p className="eyebrow" style={{ marginBottom: 16 }}>SELECT AN APPLIANCE</p>
            <div className="ch-appliance-grid">
              {APPLIANCES.map(a => (
                <button
                  key={a.key}
                  type="button"
                  className={`ch-appliance-card${selectedAppliance === a.key ? ' ch-appliance-active' : ''}`}
                  onClick={() => { setSelectedAppliance(a.key); didSearch.current = false; setSearched(false) }}
                >
                  <span className="ch-appliance-icon">{a.icon}</span>
                  <span className="ch-appliance-label">{a.label}</span>
                </button>
              ))}
            </div>

            {selectedAppliance && (
              <div className="ch-search-row">
                <button
                  type="button"
                  className="btn btn-fill"
                  onClick={() => void searchTechnicians()}
                  disabled={searching}
                >
                  {searching ? 'Searching…' : `Find ${APPLIANCES.find(a => a.key === selectedAppliance)?.label} technicians`}
                </button>
              </div>
            )}

            {searchError && <p className="form-error" role="alert">{searchError}</p>}

            {searching && <LoadingSkeleton label="Finding technicians near you" />}

            {searched && !searching && (
              <div className="ch-results">
                <p className="eyebrow" style={{ marginBottom: 16 }}>
                  {technicians.length === 0
                    ? 'NO MATCHING TECHNICIANS FOUND'
                    : selectedAppliance
                      ? 'RECOMMENDED EXPERTS FOR YOUR PROBLEM'
                    : `${technicians.length} TECHNICIAN${technicians.length !== 1 ? 'S' : ''} FOUND`}
                </p>

                {technicians.length === 0 ? (
                  <div className="ch-empty">
                    <p>No matching technicians found nearby.</p>
                    <p>Try expanding your search radius or changing your location.</p>
                    <div className="actions" style={{ marginTop: 16 }}>
                      <button type="button" className="btn" onClick={() => { setDistrict(''); setTown(''); setSearched(false) }}>
                        Change location
                      </button>
                    </div>
                  </div>
                ) : (
                  <div className="ch-tech-grid">
                    {technicians.map(t => (
                      <div key={t.id} className="ch-tech-card">
                        <div className="ch-tech-avatar">
                          {t.name.charAt(0).toUpperCase()}
                        </div>
                        <div className="ch-tech-info">
                          <div className="ch-tech-header">
                            <h3 className="ch-tech-name">{t.name}</h3>
                          </div>
                          {t.distance_km !== undefined && (
                            <p className="ch-tech-meta">📍 {t.distance_km} km away</p>
                          )}
                          {(t.district || t.town) && (
                            <p className="ch-tech-meta">{[t.town, t.district].filter(Boolean).join(', ')}</p>
                          )}
                          {t.experience_years != null && (
                            <p className="ch-tech-meta">🔧 {t.experience_years} years experience</p>
                          )}
                          {t.avg_rating != null && (
                            <p className="ch-tech-meta">⭐ {t.avg_rating.toFixed(1)} / 5</p>
                          )}
                          {!!t.appliances?.length && (
                            <p className="ch-tech-meta ch-appliances">
                              {t.appliances.map(formatLabel).join(' · ')}
                            </p>
                          )}
                          {!!t.available_days?.length && (
                            <p className="ch-tech-meta">🗓 {t.available_days.slice(0, 3).join(', ')}{t.available_days.length > 3 ? '…' : ''}</p>
                          )}
                          {t.jobs_completed != null && t.jobs_completed > 0 && (
                            <p className="ch-tech-meta">✅ {t.jobs_completed} completed jobs</p>
                          )}
                          {!!t.match_reasons?.length && (
                            <ul className="ch-tech-meta" aria-label="Why this technician matches">
                              {t.match_reasons.map((reason) => <li key={reason}>{reason}</li>)}
                            </ul>
                          )}
                        </div>
                        <div className="ch-tech-actions">
                          <Link to={`/customer/technician/${t.id}`} className="btn">View profile</Link>
                          <button type="button" className="btn btn-fill" onClick={() => void startChat(t.id)} disabled={startingChatId !== null}>
                            {startingChatId === t.id ? 'Opening chat…' : 'Chat now'}
                          </button>
                          <button
                            type="button"
                            className="btn ch-save-btn"
                            onClick={() => void toggleSave(t.id, false)}
                            disabled={savingId === t.id}
                          >
                            {savingId === t.id ? '…' : '🔖 Save'}
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}
          </div>
        )}

        {/* ── CONVERSATIONS TAB ── */}
        {tab === 'conversations' && (
          <div>
            <div className="ch-section-header">
              <h2 className="ch-section-title">{showArchivedConversations ? 'Archived conversations' : 'My conversations'}</h2>
              <button type="button" className="btn" onClick={() => setShowArchivedConversations((current) => !current)}>
                {showArchivedConversations ? 'Active conversations' : 'Archived'}
              </button>
            </div>
            {convsLoading ? <LoadingSkeleton label="Loading conversations" /> : visibleConversations.length === 0 ? (
              <div className="ch-empty">
                <p>{showArchivedConversations ? 'No archived conversations.' : 'No conversations yet.'}</p>
                {!showArchivedConversations && <p>Find a technician and tap <strong>Chat now</strong> to start one.</p>}
              </div>
            ) : (
              <div className="ch-conv-list">
                {visibleConversations.map(c => (
                  <Link key={c.id} to={`/customer/chat/${c.id}`} className="ch-conv-item">
                    <div className="ch-conv-avatar">{c.technician_name.charAt(0)}</div>
                    <div className="ch-conv-body">
                      <div className="ch-conv-header">
                        <strong>{c.technician_name}</strong>
                        {c.pinned && <span className="chat-list-label">Pinned</span>}
                        {c.muted && <span className="chat-list-label">Muted</span>}
                        {c.unread_count > 0 && <span className="ch-unread">{c.unread_count}</span>}
                      </div>
                      <p className="ch-conv-preview">{c.last_message?.body ?? 'No messages yet'}</p>
                    </div>
                    <time className="ch-conv-time">
                      {c.last_message ? new Date(c.last_message.created_at).toLocaleDateString() : ''}
                    </time>
                  </Link>
                ))}
              </div>
            )}
          </div>
        )}

        {/* ── BOOKINGS TAB ── */}
        {tab === 'bookings' && (
          <div>
            <div className="ch-section-header">
              <h2 className="ch-section-title">Active repairs</h2>
              <Link to="/customer/request" className="btn btn-fill">+ New request</Link>
            </div>
            {repairsLoading ? <LoadingSkeleton label="Loading repairs" /> : activeRepairs.length === 0 ? (
              <div className="ch-empty">
                <p>No active repairs.</p>
                <Link to="/customer/request" className="btn btn-fill" style={{ marginTop: 12 }}>Request a repair</Link>
              </div>
            ) : (
              <div className="ch-repair-list">
                {activeRepairs.map(r => (
                  <Link key={r.id} to={`/customer/requests/${r.id}`} className="ch-repair-item">
                    <div>
                      <p className="eyebrow">#{r.id}</p>
                      <h3>{formatLabel(r.appliance_category)}</h3>
                      <p>{r.description.slice(0, 80)}{r.description.length > 80 ? '…' : ''}</p>
                      <p className="ch-tech-meta">{r.technician_name ?? 'Awaiting technician'}</p>
                    </div>
                    <span className="status-pill">{formatLabel(r.status)}</span>
                  </Link>
                ))}
              </div>
            )}
          </div>
        )}

        {/* ── HISTORY TAB ── */}
        {tab === 'history' && (
          <div>
            <h2 className="ch-section-title">Repair history</h2>
            {repairsLoading ? <LoadingSkeleton label="Loading history" /> : completedRepairs.length === 0 ? (
              <div className="ch-empty"><p>No completed repairs yet.</p></div>
            ) : (
              <div className="ch-repair-list">
                {completedRepairs.map(r => (
                  <Link key={r.id} to={`/customer/requests/${r.id}`} className="ch-repair-item">
                    <div>
                      <p className="eyebrow">#{r.id} · {new Date(r.created_at).toLocaleDateString()}</p>
                      <h3>{formatLabel(r.appliance_category)}</h3>
                      <p>{r.technician_name ?? 'Technician'}</p>
                    </div>
                    <span className="status-pill">{formatLabel(r.status)}</span>
                  </Link>
                ))}
              </div>
            )}
          </div>
        )}

        {/* ── SAVED TAB ── */}
        {tab === 'saved' && (
          <div>
            <h2 className="ch-section-title">Saved technicians</h2>
            {savedLoading ? <LoadingSkeleton label="Loading saved technicians" /> : saved.length === 0 ? (
              <div className="ch-empty"><p>No saved technicians yet. Tap <strong>🔖 Save</strong> on any technician card.</p></div>
            ) : (
              <div className="ch-tech-grid">
                {saved.map(t => (
                  <div key={t.id} className="ch-tech-card">
                    <div className="ch-tech-avatar">{t.name.charAt(0)}</div>
                    <div className="ch-tech-info">
                      <h3 className="ch-tech-name">{t.name}</h3>
                      {(t.district || t.town) && <p className="ch-tech-meta">{[t.town, t.district].filter(Boolean).join(', ')}</p>}
                      {!!t.appliances?.length && <p className="ch-tech-meta">{t.appliances.map(formatLabel).join(' · ')}</p>}
                    </div>
                    <div className="ch-tech-actions">
                      <Link to={`/customer/technician/${t.id}`} className="btn">View profile</Link>
                      <button type="button" className="btn btn-fill" onClick={() => void startChat(t.id)} disabled={startingChatId !== null}>
                        {startingChatId === t.id ? 'Opening chat…' : 'Chat now'}
                      </button>
                      <button type="button" className="btn ch-save-btn" onClick={() => void toggleSave(t.id, true)} disabled={savingId === t.id}>
                        {savingId === t.id ? '…' : '🗑 Remove'}
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

      </div>
    </div>
  )
}
