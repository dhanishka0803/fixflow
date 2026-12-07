import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { api, getErrorMessage } from '../api/client'
import { useAuth } from '../contexts/useAuth'
import { useToast } from '../contexts/useToast'
import LoadingSkeleton from '../components/LoadingSkeleton'
import type { RepairRequest } from '../types/auth'
import { formatLabel } from '../types/format'

type Tab = 'requests' | 'conversations' | 'skills' | 'feedback'

type SkillCategory = {
  appliance_category: string
  completed_repairs: number
  feedback_count: number
  average_rating: number | null
  evidence_sufficient_for_trend: boolean
}

type SkillIntelligence = {
  declared_experience_years: number | null
  declared_appliances: string[]
  available_days: string[]
  categories: SkillCategory[]
  message: string
}

type CustomerFeedback = {
  id: number
  rating: number
  title: string | null
  comment: string | null
  experience_category: string | null
  created_at: string
  customer_name: string
}

type FeedbackSummary = {
  avg_rating: number | null
  review_count: number
  rating_distribution: Record<string, number>
  reviews: CustomerFeedback[]
}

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

const requestTabs = [
  { label: 'New', status: 'new', empty: 'New service requests will appear here when they are available.' },
  { label: 'Accepted', status: 'accepted', empty: 'Requests you accept will be listed here.' },
  { label: 'Active', status: 'active', empty: 'Your in-progress repairs will be listed here.' },
  { label: 'Completed', status: 'completed', empty: 'Completed repairs will be listed here.' },
]

function TechnicianHome() {
  const { user } = useAuth()
  const { notify } = useToast()
  const [mainTab, setMainTab] = useState<Tab>('requests')
  const [activeStatus, setActiveStatus] = useState(requestTabs[0].status)
  const [requests, setRequests] = useState<RepairRequest[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [convs, setConvs] = useState<ConvSummary[]>([])
  const [convsLoading, setConvsLoading] = useState(false)
  const [showArchivedConversations, setShowArchivedConversations] = useState(false)
  const [skill, setSkill] = useState<SkillIntelligence | null>(null)
  const [skillLoading, setSkillLoading] = useState(false)
  const [skillError, setSkillError] = useState('')
  const [feedback, setFeedback] = useState<FeedbackSummary | null>(null)
  const [feedbackLoading, setFeedbackLoading] = useState(false)
  const [feedbackError, setFeedbackError] = useState('')
  const visibleConversations = convs
    .filter((conversation) => Boolean(conversation.archived) === showArchivedConversations)
    .sort((left, right) => Number(Boolean(right.pinned)) - Number(Boolean(left.pinned)))

  const selectedTab = requestTabs.find((t) => t.status === activeStatus) ?? requestTabs[0]

  useEffect(() => {
    setLoading(true)
    setError('')
    api
      .get<RepairRequest[]>('/repairs/technician', { params: { status: activeStatus } })
      .then(({ data }) => setRequests(data))
      .catch((err: unknown) => {
        const message = getErrorMessage(err, 'Could not load your work requests.')
        setError(message)
        notify(message, 'error')
      })
      .finally(() => setLoading(false))
  }, [activeStatus, notify])

  useEffect(() => {
    if (mainTab !== 'conversations') return
    setConvsLoading(true)
    api
      .get<ConvSummary[]>('/conversations')
      .then(({ data }) => setConvs(data))
      .catch(() => {})
      .finally(() => setConvsLoading(false))
  }, [mainTab])

  useEffect(() => {
    if (mainTab !== 'skills') return
    setSkillLoading(true)
    setSkillError('')
    api.get<SkillIntelligence>('/technicians/me/skill-intelligence')
      .then(({ data }) => setSkill(data))
      .catch((err: unknown) => setSkillError(getErrorMessage(err, 'Could not load skill intelligence.')))
      .finally(() => setSkillLoading(false))
  }, [mainTab])

  useEffect(() => {
    if (mainTab !== 'feedback') return
    setFeedbackLoading(true)
    setFeedbackError('')
    api.get<FeedbackSummary>('/technicians/me/feedback')
      .then(({ data }) => setFeedback(data))
      .catch((err: unknown) => setFeedbackError(getErrorMessage(err, 'Could not load customer feedback.')))
      .finally(() => setFeedbackLoading(false))
  }, [mainTab])

  return (
    <>
      <section className="workspace-welcome">
        <p className="eyebrow">TECHNICIAN SPACE</p>
        <h1>Your work, {user?.name}.</h1>
        <p>Review incoming service requests and keep your repairs moving.</p>
      </section>

      <section className="workspace-section">
          {/* Main tab bar */}
          <div className="tabs" role="tablist" aria-label="Technician sections">
            <button
              type="button"
              role="tab"
              aria-selected={mainTab === 'requests'}
              onClick={() => setMainTab('requests')}
            >
              Work Requests
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={mainTab === 'conversations'}
              onClick={() => setMainTab('conversations')}
            >
              Messages
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={mainTab === 'skills'}
              onClick={() => setMainTab('skills')}
            >
              My Skill Intelligence
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={mainTab === 'feedback'}
              onClick={() => setMainTab('feedback')}
            >
              My Customer Feedback
            </button>
          </div>

          {mainTab === 'requests' && (
            <>
              <div className="tabs" role="tablist" aria-label="Repair request status">
                {requestTabs.map((tab) => (
                  <button
                    key={tab.status}
                    type="button"
                    role="tab"
                    id={`tab-${tab.status}`}
                    aria-selected={activeStatus === tab.status}
                    aria-controls="technician-request-panel"
                    onClick={() => {
                      if (activeStatus === tab.status) return
                      setLoading(true)
                      setError('')
                      setActiveStatus(tab.status)
                    }}
                  >
                    {tab.label}
                  </button>
                ))}
              </div>
              <div
                id="technician-request-panel"
                className="tab-panel"
                role="tabpanel"
                aria-labelledby={`tab-${activeStatus}`}
              >
                {loading ? (
                  <LoadingSkeleton label={`Loading ${selectedTab.label.toLowerCase()} requests`} />
                ) : error ? (
                  <p className="workspace-error" role="alert">{error}</p>
                ) : requests.length === 0 ? (
                  <div className="empty-state">
                    <h3>No {selectedTab.label.toLowerCase()} requests</h3>
                    <p>{selectedTab.empty}</p>
                  </div>
                ) : (
                  <div className="request-list">
                    {requests.map((request) => (
                      <article className="request-item" key={request.id}>
                        <div>
                          <p className="eyebrow">REQUEST #{request.id}</p>
                          <h3>
                            <Link to={`/technician/requests/${request.id}`}>
                              {formatLabel(request.appliance_category)}
                            </Link>
                          </h3>
                          <p>{request.description}</p>
                        </div>
                        <span className="status-pill">{formatLabel(request.status)}</span>
                      </article>
                    ))}
                  </div>
                )}
              </div>
            </>
          )}

          {mainTab === 'conversations' && (
            <div className="tab-panel">
              <div className="ch-section-header">
                <h2 className="ch-section-title">{showArchivedConversations ? 'Archived conversations' : 'Customer messages'}</h2>
                <button type="button" className="btn" onClick={() => setShowArchivedConversations((current) => !current)}>
                  {showArchivedConversations ? 'Active conversations' : 'Archived'}
                </button>
              </div>
              {convsLoading ? (
                <LoadingSkeleton label="Loading conversations" />
              ) : visibleConversations.length === 0 ? (
                <div className="empty-state">
                  <h3>{showArchivedConversations ? 'No archived conversations' : 'No conversations yet'}</h3>
                  {!showArchivedConversations && <p>Customer messages will appear here once they contact you.</p>}
                </div>
              ) : (
                <div className="ch-conv-list">
                  {visibleConversations.map((c) => (
                    <Link key={c.id} to={`/technician/chat/${c.id}`} className="ch-conv-item">
                      <div className="ch-conv-avatar">{c.customer_name.charAt(0)}</div>
                      <div className="ch-conv-body">
                        <div className="ch-conv-header">
                          <strong>{c.customer_name}</strong>
                          {c.pinned && <span className="chat-list-label">Pinned</span>}
                          {c.muted && <span className="chat-list-label">Muted</span>}
                          {c.unread_count > 0 && (
                            <span className="ch-unread">{c.unread_count}</span>
                          )}
                        </div>
                        <p className="ch-conv-preview">
                          {c.last_message?.body ?? 'No messages yet'}
                        </p>
                      </div>
                      <time className="ch-conv-time">
                        {c.last_message
                          ? new Date(c.last_message.created_at).toLocaleDateString()
                          : ''}
                      </time>
                    </Link>
                  ))}
                </div>
              )}
            </div>
          )}
          {mainTab === 'skills' && (
            <div className="tab-panel">
              <h2>My Skill Intelligence</h2>
              {skillLoading && <LoadingSkeleton label="Loading recorded repair skills" />}
              {skillError && <p className="workspace-error" role="alert">{skillError}</p>}
              {skill && !skillLoading && (
                <>
                  <p>{skill.message}</p>
                  <p className="field-hint">
                    Declared experience: {skill.declared_experience_years == null
                      ? 'Not provided'
                      : `${skill.declared_experience_years} years`}
                    {skill.declared_appliances.length > 0
                      ? ` · Profile categories: ${skill.declared_appliances.map(formatLabel).join(', ')}`
                      : ''}
                  </p>
                  <div className="ch-tech-grid">
                    {skill.categories.map((category) => (
                      <article className="ch-tech-card" key={category.appliance_category}>
                        <h3>{formatLabel(category.appliance_category)}</h3>
                        <p>{category.completed_repairs} recorded completed repairs</p>
                        <p>
                          {category.feedback_count > 0
                            ? `${category.feedback_count} customer rating(s) · ${category.average_rating}/5`
                            : 'No customer ratings recorded'}
                        </p>
                        {!category.evidence_sufficient_for_trend && (
                          <p className="field-hint">Not enough platform history for a reliable trend.</p>
                        )}
                      </article>
                    ))}
                  </div>
                </>
              )}
            </div>
          )}
          {mainTab === 'feedback' && (
            <div className="tab-panel">
              <h2>My Customer Feedback</h2>
              {feedbackLoading && <LoadingSkeleton label="Loading customer feedback" />}
              {feedbackError && <p className="workspace-error" role="alert">{feedbackError}</p>}
              {feedback && !feedbackLoading && (
                feedback.review_count === 0 ? (
                  <p>No customer reviews yet. Reviews will appear after customers complete and rate their repair experience.</p>
                ) : (
                  <>
                    <div className="tp-rating-summary">
                      <strong>{feedback.avg_rating?.toFixed(1)} / 5</strong>
                      <p>Based on {feedback.review_count} customer review{feedback.review_count !== 1 ? 's' : ''}.</p>
                    </div>
                    <div className="tp-rating-distribution" aria-label="Rating distribution">
                      {[5, 4, 3, 2, 1].map((star) => {
                        const count = feedback.rating_distribution[String(star)] ?? 0
                        return (
                          <div className="tp-rating-row" key={star}>
                            <span>{star} star{star !== 1 ? 's' : ''}</span>
                            <div className="tp-rating-track">
                              <div className="tp-rating-fill" style={{ width: `${count / feedback.review_count * 100}%` }} />
                            </div>
                            <span>{count}</span>
                          </div>
                        )
                      })}
                    </div>
                    <h3>Recent reviews</h3>
                    <div className="tp-reviews">
                      {feedback.reviews.map((review) => (
                        <article className="tp-review" key={review.id}>
                          <div className="tp-review-header">
                            <span className="tp-stars" aria-label={`${review.rating} out of 5 stars`}>
                              {'★'.repeat(review.rating)}{'☆'.repeat(5 - review.rating)}
                            </span>
                            <span className="tp-reviewer">{review.customer_name}</span>
                            <time dateTime={review.created_at}>{new Date(review.created_at).toLocaleDateString()}</time>
                          </div>
                          {review.title && <h3>{review.title}</h3>}
                          {review.comment && <p>{review.comment}</p>}
                          {review.experience_category && <p className="field-hint">Repair category: {formatLabel(review.experience_category)}</p>}
                        </article>
                      ))}
                    </div>
                  </>
                )
              )}
            </div>
          )}
        </section>
    </>
  )
}

export default TechnicianHome
