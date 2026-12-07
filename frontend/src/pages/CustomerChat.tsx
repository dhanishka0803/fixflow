import { useEffect, useRef, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { api, getErrorMessage } from '../api/client'
import { useAuth } from '../contexts/useAuth'
import { useToast } from '../contexts/useToast'
import LoadingSkeleton from '../components/LoadingSkeleton'

type Message = {
  id: number
  conversation_id: number
  sender_id: number
  body: string
  kind: string
  created_at: string
  read_at: string | null
  delivered_at: string | null
  edited_at: string | null
  deleted_for_everyone_at: string | null
  reply_to_message_id: number | null
  reply_preview: string | null
  forwarded: boolean
  reactions: { user_id: number; emoji: string }[]
  attachments: {
    id: number
    kind: string
    name: string
    mime_type: string
    size_bytes: number
    duration_seconds: number | null
    url: string
  }[]
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function normalizeMessage(value: unknown, fallbackConversationId: number): Message | null {
  if (!isRecord(value)) return null
  const id = Number(value.id)
  if (!Number.isInteger(id) || id < 1) return null
  const attachments = Array.isArray(value.attachments)
    ? value.attachments.flatMap((item) => {
      if (!isRecord(item) || !Number.isInteger(Number(item.id)) || typeof item.url !== 'string') return []
      return [{
        id: Number(item.id),
        kind: typeof item.kind === 'string' ? item.kind : 'file',
        name: typeof item.name === 'string' ? item.name : 'Attachment',
        mime_type: typeof item.mime_type === 'string' ? item.mime_type : '',
        size_bytes: Number.isFinite(Number(item.size_bytes)) ? Number(item.size_bytes) : 0,
        duration_seconds: item.duration_seconds != null && Number.isFinite(Number(item.duration_seconds))
          ? Number(item.duration_seconds)
          : null,
        url: item.url,
      }]
    })
    : []
  const reactions = Array.isArray(value.reactions)
    ? value.reactions.flatMap((item) => {
      if (!isRecord(item) || typeof item.emoji !== 'string') return []
      return [{
        user_id: Number.isFinite(Number(item.user_id)) ? Number(item.user_id) : 0,
        emoji: item.emoji,
      }]
    })
    : []
  const nullableString = (item: unknown) => typeof item === 'string' ? item : null
  const nullableId = (item: unknown) => Number.isInteger(Number(item)) && Number(item) > 0 ? Number(item) : null
  return {
    id,
    conversation_id: Number.isInteger(Number(value.conversation_id)) ? Number(value.conversation_id) : fallbackConversationId,
    sender_id: Number.isInteger(Number(value.sender_id)) ? Number(value.sender_id) : 0,
    body: typeof value.body === 'string' ? value.body : '',
    kind: typeof value.kind === 'string' ? value.kind : 'text',
    created_at: typeof value.created_at === 'string' ? value.created_at : '',
    read_at: nullableString(value.read_at),
    delivered_at: nullableString(value.delivered_at),
    edited_at: nullableString(value.edited_at),
    deleted_for_everyone_at: nullableString(value.deleted_for_everyone_at),
    reply_to_message_id: nullableId(value.reply_to_message_id),
    reply_preview: nullableString(value.reply_preview),
    forwarded: value.forwarded === true || nullableId(value.forwarded_from_message_id) !== null,
    reactions,
    attachments,
  }
}

function normalizeMessages(value: unknown, conversationId: number) {
  if (!Array.isArray(value)) throw new Error('The server returned an invalid conversation response.')
  const messages = value.flatMap((item) => {
    const message = normalizeMessage(item, conversationId)
    return message ? [message] : []
  })
  return { messages, skipped: value.length - messages.length }
}

function formatMessageTime(value: string) {
  const date = new Date(value)
  return Number.isNaN(date.getTime())
    ? 'Time unavailable'
    : date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
}

type ConvMeta = {
  id: number
  customer_name: string
  technician_name: string
  customer_id: number
  technician_id: number
  status: string | null
  request_id: number | null
  muted?: boolean
  pinned?: boolean
  archived?: boolean
  read_receipts?: boolean
  action_window_minutes?: number
}

type ConversationOption = {
  id: number
  customer_name: string
  technician_name: string
}

const REACTION_OPTIONS = ['👍', '❤️', '😂', '😮', '🙏', '👎']

function SecureMedia({
  attachment,
  onOpen,
}: {
  attachment: Message['attachments'][number]
  onOpen: (media: { url: string; kind: string; name: string }) => void
}) {
  const [objectUrl, setObjectUrl] = useState('')
  const [loading, setLoading] = useState(true)
  const [failed, setFailed] = useState(false)

  useEffect(() => {
    let active = true
    let createdUrl = ''
    setLoading(true)
    setFailed(false)
    api
      .get(attachment.url, { responseType: 'blob' })
      .then(({ data }) => {
        if (!active) return
        createdUrl = URL.createObjectURL(data)
        setObjectUrl(createdUrl)
      })
      .catch(() => {
        if (active) setFailed(true)
      })
      .finally(() => {
        if (active) setLoading(false)
      })
    return () => {
      active = false
      if (createdUrl) URL.revokeObjectURL(createdUrl)
    }
  }, [attachment.url])

  if (loading) return <div className="chat-media-loading">Loading media…</div>
  if (failed || !objectUrl) return <div className="chat-media-error">Media unavailable.</div>

  if (attachment.kind === 'image') {
    return (
      <button
        type="button"
        className="chat-image-link"
        aria-label={`Open ${attachment.name} in a larger viewer`}
        onClick={() => onOpen({ url: objectUrl, kind: attachment.kind, name: attachment.name })}
      >
        <img src={objectUrl} alt={attachment.name} loading="lazy" className="chat-image" />
      </button>
    )
  }
  if (attachment.kind === 'video') {
    return (
      <button
        type="button"
        className="chat-video-link"
        aria-label={`Open ${attachment.name} in a larger viewer`}
        onClick={() => onOpen({ url: objectUrl, kind: attachment.kind, name: attachment.name })}
      >
        <video src={objectUrl} preload="metadata" muted className="chat-video" />
      </button>
    )
  }
  if (attachment.kind === 'voice') {
    return <VoicePlayer src={objectUrl} durationSeconds={attachment.duration_seconds} name={attachment.name} />
  }
  return <audio src={objectUrl} controls preload="metadata" className="chat-audio" />
}

function formatSeconds(value: number) {
  if (!Number.isFinite(value) || value < 0) return '0:00'
  const rounded = Math.max(0, Math.round(value))
  return `${Math.floor(rounded / 60)}:${String(rounded % 60).padStart(2, '0')}`
}

function VoicePlayer({
  src,
  durationSeconds,
  name,
  onDuration,
  onPlayable,
}: {
  src: string
  durationSeconds: number | null
  name: string
  onDuration?: (duration: number) => void
  onPlayable?: () => void
}) {
  const audioRef = useRef<HTMLAudioElement>(null)
  const [playing, setPlaying] = useState(false)
  const [currentTime, setCurrentTime] = useState(0)
  const [duration, setDuration] = useState(durationSeconds && durationSeconds > 0 ? durationSeconds : 0)
  const [failed, setFailed] = useState(false)

  function recoverDuration(audio: HTMLAudioElement) {
    if (Number.isFinite(audio.duration) && audio.duration > 0) {
      setDuration(audio.duration)
      onDuration?.(audio.duration)
      return
    }
    if (durationSeconds && durationSeconds > 0) setDuration(durationSeconds)
  }

  useEffect(() => {
    const audio = audioRef.current
    if (!audio) return
    const handleLoadedMetadata = () => {
      if (audio.duration === Infinity) {
        audio.currentTime = 1e10
      } else {
        recoverDuration(audio)
      }
    }
    const handleDurationChange = () => recoverDuration(audio)
    const handleTimeUpdate = () => setCurrentTime(audio.currentTime)
    const handleEnded = () => {
      setPlaying(false)
      setCurrentTime(audio.duration && Number.isFinite(audio.duration) ? 0 : 0)
    }
    const handleCanPlay = () => {
      setFailed(false)
      onPlayable?.()
    }
    const handleLoadedData = () => {
      recoverDuration(audio)
      setFailed(false)
      onPlayable?.()
    }
    audio.addEventListener('loadedmetadata', handleLoadedMetadata)
    audio.addEventListener('durationchange', handleDurationChange)
    audio.addEventListener('timeupdate', handleTimeUpdate)
    audio.addEventListener('ended', handleEnded)
    audio.addEventListener('canplay', handleCanPlay)
    audio.addEventListener('loadeddata', handleLoadedData)
    audio.addEventListener('error', () => setFailed(true))
    return () => {
      audio.removeEventListener('loadedmetadata', handleLoadedMetadata)
      audio.removeEventListener('durationchange', handleDurationChange)
      audio.removeEventListener('timeupdate', handleTimeUpdate)
      audio.removeEventListener('ended', handleEnded)
      audio.removeEventListener('canplay', handleCanPlay)
      audio.removeEventListener('loadeddata', handleLoadedData)
    }
  }, [src, durationSeconds])

  async function togglePlayback() {
    const audio = audioRef.current
    if (!audio) return
    audio.muted = false
    audio.volume = 1
    audio.playbackRate = 1
    document.querySelectorAll('audio[data-fixflow-voice]').forEach((element) => {
      if (element !== audio) (element as HTMLAudioElement).pause()
    })
    if (audio.paused) {
      try {
        await audio.play()
        setPlaying(true)
      } catch {
        setFailed(true)
      }
    } else {
      audio.pause()
      setPlaying(false)
    }
  }

  if (failed) return <div className="chat-media-error">Voice could not be played.</div>

  return (
    <div className="voice-player" aria-label={`Voice message ${name}`}>
      <button type="button" className="voice-play" onClick={() => void togglePlayback()} aria-label={playing ? 'Pause voice message' : 'Play voice message'}>
        {playing ? 'Ⅱ' : '▶'}
      </button>
      <input
        className="voice-progress"
        type="range"
        min={0}
        max={duration || 0}
        step={0.1}
        value={Math.min(currentTime, duration || 0)}
        aria-label="Seek voice message"
        onChange={(event) => {
          const next = Number(event.target.value)
          if (audioRef.current) audioRef.current.currentTime = next
          setCurrentTime(next)
        }}
      />
      <span className="voice-time">{formatSeconds(currentTime)} / {formatSeconds(duration)}</span>
      <audio
        ref={audioRef}
        src={src}
        preload="metadata"
        data-fixflow-voice
        onPlay={() => setPlaying(true)}
        onPause={() => setPlaying(false)}
        onError={() => setFailed(true)}
      />
    </div>
  )
}

export default function CustomerChat() {
  const { id } = useParams()
  const navigate = useNavigate()
  const { user } = useAuth()
  const { notify } = useToast()
  const [messages, setMessages] = useState<Message[]>([])
  const [meta, setMeta] = useState<ConvMeta | null>(null)
  const [conversationOptions, setConversationOptions] = useState<ConversationOption[]>([])
  const [loading, setLoading] = useState(true)
  const [body, setBody] = useState('')
  const [sending, setSending] = useState(false)
  const [error, setError] = useState('')
  const [messageWarning, setMessageWarning] = useState('')
  const [uploading, setUploading] = useState(false)
  const [uploadProgress, setUploadProgress] = useState(0)
  const [pendingFile, setPendingFile] = useState<File | null>(null)
  const [pendingPreviewUrl, setPendingPreviewUrl] = useState('')
  const [voiceDraft, setVoiceDraft] = useState<Blob | null>(null)
  const [voicePreviewUrl, setVoicePreviewUrl] = useState('')
  const [voiceDraftDuration, setVoiceDraftDuration] = useState(0)
  const [voicePreviewPlayable, setVoicePreviewPlayable] = useState(false)
  const recordingSecondsRef = useRef(0)
  const [recordingSeconds, setRecordingSeconds] = useState(0)
  const [recording, setRecording] = useState(false)
  const [mediaViewer, setMediaViewer] = useState<{ url: string; kind: string; name: string } | null>(null)
  const [activeMenu, setActiveMenu] = useState<number | null>(null)
  const [replyTarget, setReplyTarget] = useState<Message | null>(null)
  const [editingMessageId, setEditingMessageId] = useState<number | null>(null)
  const [forwardTarget, setForwardTarget] = useState<Message | null>(null)
  const [searchOpen, setSearchOpen] = useState(false)
  const [searchQuery, setSearchQuery] = useState('')
  const [searchResults, setSearchResults] = useState<Message[]>([])
  const [remoteTyping, setRemoteTyping] = useState(false)
  const recorderRef = useRef<MediaRecorder | null>(null)
  const voiceChunksRef = useRef<Blob[]>([])
  const streamRef = useRef<MediaStream | null>(null)
  const recordingTimerRef = useRef<ReturnType<typeof setInterval> | null>(null)
  const meterTimerRef = useRef<ReturnType<typeof setInterval> | null>(null)
  const audioContextRef = useRef<AudioContext | null>(null)
  const voicePeakRef = useRef(0)
  const bottomRef = useRef<HTMLDivElement>(null)
  const pollRef = useRef<ReturnType<typeof setInterval> | null>(null)
  const typingTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const typingActiveRef = useRef(false)

  async function loadMessages(showError = false) {
    const conversationId = Number(id)
    if (!Number.isInteger(conversationId) || conversationId < 1) {
      if (showError) setError('This conversation link is invalid.')
      return
    }
    try {
      const { data } = await api.get<unknown>(`/conversations/${conversationId}/messages`)
      const normalized = normalizeMessages(data, conversationId)
      setMessages(normalized.messages)
      setMessageWarning(normalized.skipped > 0
        ? `${normalized.skipped} malformed message${normalized.skipped === 1 ? ' was' : 's were'} skipped.`
        : '')
      if (showError) setError('')
    } catch (err) {
      if (showError) setError(getErrorMessage(err, 'Could not load messages.'))
    }
    try {
      const { data } = await api.get<{ typing: boolean }>(`/conversations/${conversationId}/typing`)
      setRemoteTyping(data.typing)
    } catch {
      setRemoteTyping(false)
    }
  }

  async function loadConversationMeta(): Promise<ConvMeta[] | null> {
    try {
      const { data } = await api.get<unknown>('/conversations')
      if (!Array.isArray(data)) throw new Error('The server returned an invalid conversations response.')
      const conversations = data.flatMap((item) => {
        if (!isRecord(item) || !Number.isInteger(Number(item.id))) return []
        const customerName = typeof item.customer_name === 'string' && item.customer_name.trim()
          ? item.customer_name
          : 'Customer'
        const technicianName = typeof item.technician_name === 'string' && item.technician_name.trim()
          ? item.technician_name
          : 'Technician'
        return [{
          id: Number(item.id),
          customer_id: Number.isInteger(Number(item.customer_id)) ? Number(item.customer_id) : 0,
          technician_id: Number.isInteger(Number(item.technician_id)) ? Number(item.technician_id) : 0,
          customer_name: customerName,
          technician_name: technicianName,
          status: typeof item.status === 'string' ? item.status : null,
          request_id: Number.isInteger(Number(item.request_id)) && Number(item.request_id) > 0
            ? Number(item.request_id)
            : null,
          muted: item.muted === true,
          pinned: item.pinned === true,
          archived: item.archived === true,
          read_receipts: item.read_receipts !== false,
          action_window_minutes: Number.isInteger(Number(item.action_window_minutes)) && Number(item.action_window_minutes) > 0
            ? Number(item.action_window_minutes)
            : 15,
        }]
      })
      setConversationOptions(conversations)
      setMeta(conversations.find((conversation) => String(conversation.id) === id) ?? null)
      return conversations
    } catch {
      setConversationOptions([])
      setMeta(null)
      return null
    }
  }

  async function retryLoading() {
    setError('')
    setLoading(true)
    const conversations = await loadConversationMeta()
    const matchingRequest = conversations?.filter((conversation) => String(conversation.request_id) === id) ?? []
    if (conversations && !conversations.some((conversation) => String(conversation.id) === id) && matchingRequest.length === 1) {
      setLoading(false)
      navigate(`/${user?.role === 'technician' ? 'technician' : 'customer'}/chat/${matchingRequest[0].id}`, { replace: true })
      return
    }
    await loadMessages(true)
    setLoading(false)
  }

  function appendMessage(message: Message) {
    setMessages((current) => current.some((item) => item.id === message.id)
      ? current
      : [...current, message])
  }

  useEffect(() => {
    if (!id || !Number.isInteger(Number(id)) || Number(id) < 1) {
      setError('This conversation link is invalid.')
      setLoading(false)
      return
    }
    setLoading(true)
    setError('')
    let active = true
    void (async () => {
      const conversations = await loadConversationMeta()
      if (!active) return
      const conversationExists = conversations?.some((conversation) => String(conversation.id) === id) ?? false
      const matchingRequest = conversations?.filter((conversation) => String(conversation.request_id) === id) ?? []
      if (!conversationExists && matchingRequest.length === 1) {
        setLoading(false)
        navigate(`/${user?.role === 'technician' ? 'technician' : 'customer'}/chat/${matchingRequest[0].id}`, { replace: true })
        return
      }
      await loadMessages(true)
      if (!active) return
      setLoading(false)
      pollRef.current = setInterval(() => void loadMessages(), 4000)
    })()
    return () => {
      active = false
      if (pollRef.current) clearInterval(pollRef.current)
    }
  }, [id, navigate, user?.role])

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' })
  }, [messages])

  useEffect(() => {
    if (!mediaViewer) return
    const previousOverflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') closeMediaViewer()
    }
    const handlePopState = () => setMediaViewer(null)
    window.addEventListener('keydown', handleKeyDown)
    window.addEventListener('popstate', handlePopState)
    return () => {
      document.body.style.overflow = previousOverflow
      window.removeEventListener('keydown', handleKeyDown)
      window.removeEventListener('popstate', handlePopState)
    }
  }, [mediaViewer])

  useEffect(() => {
    return () => {
      if (recordingTimerRef.current) clearInterval(recordingTimerRef.current)
      if (meterTimerRef.current) clearInterval(meterTimerRef.current)
      if (typingTimerRef.current) clearTimeout(typingTimerRef.current)
      recorderRef.current?.stop()
      streamRef.current?.getTracks().forEach((track) => track.stop())
      void audioContextRef.current?.close()
      if (pendingPreviewUrl) URL.revokeObjectURL(pendingPreviewUrl)
      if (voicePreviewUrl) URL.revokeObjectURL(voicePreviewUrl)
    }
  }, [])

  async function sendMessage(e: React.FormEvent) {
    e.preventDefault()
    if (!body.trim() || !id) return
    setSending(true)
    try {
      if (editingMessageId !== null) {
        const { data } = await api.patch<unknown>(
          `/conversations/${id}/messages/${editingMessageId}`,
          { body: body.trim() },
        )
        const message = normalizeMessage(data, Number(id))
        if (!message) throw new Error('The server returned an invalid message.')
        setMessages((prev) => prev.map((item) => item.id === message.id ? message : item))
        setEditingMessageId(null)
      } else {
        const { data } = await api.post<unknown>(`/conversations/${id}/messages`, {
          body: body.trim(),
          reply_to_message_id: replyTarget?.id ?? null,
        })
        const message = normalizeMessage(data, Number(id))
        if (!message) throw new Error('The server returned an invalid message.')
        appendMessage(message)
        setReplyTarget(null)
      }
      setBody('')
      if (typingTimerRef.current) clearTimeout(typingTimerRef.current)
      typingActiveRef.current = false
      void setTyping(false)
    } catch (err) {
      notify(getErrorMessage(err, 'Could not send message.'), 'error')
    } finally {
      setSending(false)
    }
  }

  async function setTyping(value: boolean) {
    if (!id) return
    try {
      await api.post(`/conversations/${id}/typing`, { typing: value })
    } catch {
      // Typing indicators are transient; message sending remains unaffected.
    }
  }

  function handleMessageInput(value: string) {
    setBody(value)
    if (!typingActiveRef.current) {
      typingActiveRef.current = true
      void setTyping(true)
    }
    if (typingTimerRef.current) clearTimeout(typingTimerRef.current)
    typingTimerRef.current = setTimeout(() => {
      typingActiveRef.current = false
      void setTyping(false)
    }, 3500)
  }

  async function deleteMessage(message: Message, everyone: boolean) {
    if (!id) return
    try {
      await api.post(
        `/conversations/${id}/messages/${message.id}/${everyone ? 'delete-for-everyone' : 'delete-for-me'}`,
      )
      await loadMessages()
      setActiveMenu(null)
    } catch (err) {
      notify(getErrorMessage(err, 'Could not delete the message.'), 'error')
    }
  }

  function startEditing(message: Message) {
    setEditingMessageId(message.id)
    setReplyTarget(null)
    setBody(message.body)
    setActiveMenu(null)
  }

  function startReply(message: Message) {
    setReplyTarget(message)
    setEditingMessageId(null)
    setActiveMenu(null)
    document.querySelector<HTMLInputElement>('.chat-input')?.focus()
  }

  async function copyMessage(message: Message) {
    try {
      await navigator.clipboard.writeText(message.body)
      notify('Copied', 'success')
    } catch {
      notify('Unable to copy this message.', 'error')
    }
    setActiveMenu(null)
  }

  async function reactToMessage(message: Message, emoji: string) {
    if (!id) return
    try {
      const { data } = await api.put<unknown>(
        `/conversations/${id}/messages/${message.id}/reaction`,
        { emoji },
      )
      const updatedMessage = normalizeMessage(data, Number(id))
      if (!updatedMessage) throw new Error('The server returned an invalid message.')
      setMessages((prev) => prev.map((item) => item.id === message.id ? updatedMessage : item))
    } catch (err) {
      notify(getErrorMessage(err, 'Could not update the reaction.'), 'error')
    }
    setActiveMenu(null)
  }

  async function forwardMessage(destinationId: number) {
    if (!id || !forwardTarget) return
    try {
      await api.post(
        `/conversations/${id}/messages/${forwardTarget.id}/forward`,
        { destination_conversation_id: destinationId },
      )
      notify('Message forwarded.', 'success')
      setForwardTarget(null)
    } catch (err) {
      notify(getErrorMessage(err, 'Could not forward the message.'), 'error')
    }
  }

  async function searchMessages(query: string) {
    setSearchQuery(query)
    if (!id || query.trim().length < 2) {
      setSearchResults([])
      return
    }
    try {
      const { data } = await api.get<unknown>(`/conversations/${id}/search`, {
        params: { q: query.trim() },
      })
      setSearchResults(normalizeMessages(data, Number(id)).messages)
    } catch (err) {
      setSearchResults([])
      notify(getErrorMessage(err, 'Could not search messages.'), 'error')
    }
  }

  async function updatePreference(key: 'muted' | 'pinned' | 'archived' | 'read_receipts') {
    if (!id || !meta) return
    const next = !meta[key]
    try {
      await api.patch(`/conversations/${id}/preferences`, { [key]: next })
      setMeta({ ...meta, [key]: next })
      notify(`${key.charAt(0).toUpperCase()}${key.slice(1)} ${next ? 'enabled' : 'disabled'}.`, 'success')
    } catch (err) {
      notify(getErrorMessage(err, 'Could not update conversation settings.'), 'error')
    }
  }

  async function clearChatForMe() {
    if (!id || !window.confirm('Clear this chat from your view? The other participant will keep their messages.')) return
    try {
      await api.post(`/conversations/${id}/clear-for-me`)
      setMessages([])
    } catch (err) {
      notify(getErrorMessage(err, 'Could not clear this chat.'), 'error')
    }
  }

  async function markUnread() {
    if (!id) return
    if (pollRef.current) clearInterval(pollRef.current)
    try {
      await api.post(`/conversations/${id}/mark-unread`)
      navigate(backLink)
    } catch (err) {
      notify(getErrorMessage(err, 'Could not mark this conversation unread.'), 'error')
    }
  }

  async function sendAttachment(file: File, durationOverride?: number) {
    if (!id) return
    setUploading(true)
    setUploadProgress(0)
    try {
      const form = new FormData()
      form.append('file', file)
      form.append('body', body.trim())
      if (replyTarget) form.append('reply_to_message_id', String(replyTarget.id))
      if (file.type.startsWith('audio/')) {
        const voiceDuration = durationOverride ?? voiceDraftDuration
        if (!voiceDuration || voiceDuration <= 0) {
          throw new Error('The voice recording has no detectable duration.')
        }
        form.append('duration_seconds', String(Math.ceil(voiceDuration)))
      }
      const { data } = await api.post<unknown>(`/conversations/${id}/attachments`, form, {
        headers: { 'Content-Type': 'multipart/form-data' },
        onUploadProgress: (event) => {
          if (event.total) setUploadProgress(Math.round((event.loaded * 100) / event.total))
        },
      })
      const message = normalizeMessage(data, Number(id))
      if (!message) throw new Error('The server returned an invalid attachment message.')
      appendMessage(message)
      setBody('')
      setReplyTarget(null)
      clearPendingMedia()
    } catch (err) {
      const message = err instanceof Error && err.message
        ? err.message
        : getErrorMessage(err, 'Could not upload the attachment.')
      notify(message, 'error')
    } finally {
      setUploading(false)
      setUploadProgress(0)
    }
  }

  function clearPendingMedia() {
    if (pendingPreviewUrl) URL.revokeObjectURL(pendingPreviewUrl)
    if (voicePreviewUrl) URL.revokeObjectURL(voicePreviewUrl)
    setPendingFile(null)
    setPendingPreviewUrl('')
    setVoiceDraft(null)
    setVoicePreviewUrl('')
    setVoiceDraftDuration(0)
    setVoicePreviewPlayable(false)
  }

  function chooseRecordingMimeType() {
    const candidates = ['audio/webm;codecs=opus', 'audio/ogg;codecs=opus', 'audio/mp4']
    return candidates.find((mime) => MediaRecorder.isTypeSupported(mime)) || ''
  }

  async function validateRecordedBlob(blob: Blob) {
    if (blob.size < 500) return { usable: false, duration: 0 }
    try {
      const context = new AudioContext()
      const buffer = await context.decodeAudioData(await blob.arrayBuffer())
      await context.close()
      return {
        usable: buffer.duration >= 0.2,
        duration: buffer.duration,
      }
    } catch {
      return { usable: false, duration: 0 }
    }
  }

  async function toggleVoiceRecording() {
    if (recording) {
      const recorder = recorderRef.current
      if (recorder && recorder.state !== 'inactive') {
        try {
          recorder.requestData()
        } catch {
          // requestData is optional; stop() still emits the final chunk.
        }
        window.setTimeout(() => {
          if (recorder.state !== 'inactive') recorder.stop()
        }, 50)
      }
      return
    }
    if (!('MediaRecorder' in window)) {
      notify('Voice recording is not supported in this browser.', 'error')
      return
    }
    if (!navigator.mediaDevices?.getUserMedia || !id) {
      notify('Microphone access was denied. You can still send text messages and photos.', 'error')
      return
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          echoCancellation: true,
          noiseSuppression: true,
          autoGainControl: true,
          channelCount: 1,
        },
        video: false,
      })
      streamRef.current = stream
      const audioTracks = stream.getAudioTracks()
      if (audioTracks.length === 0 || audioTracks.some((track) => track.readyState !== 'live')) {
        stream.getTracks().forEach((track) => track.stop())
        notify('No usable microphone was found. Please check your microphone and try again.', 'error')
        return
      }
      audioTracks.forEach((track) => {
        track.enabled = true
      })
      const context = new AudioContext()
      audioContextRef.current = context
      const source = context.createMediaStreamSource(stream)
      const analyser = context.createAnalyser()
      analyser.fftSize = 2048
      analyser.smoothingTimeConstant = 0.5
      source.connect(analyser)
      const meterData = new Uint8Array(analyser.fftSize)
      voicePeakRef.current = 0
      meterTimerRef.current = setInterval(() => {
        analyser.getByteTimeDomainData(meterData)
        let sumSquares = 0
        for (let index = 0; index < meterData.length; index += 1) {
          const value = (meterData[index] - 128) / 128
          sumSquares += value * value
        }
        const rms = Math.sqrt(sumSquares / meterData.length)
        voicePeakRef.current = Math.max(voicePeakRef.current, rms)
      }, 100)
      const mimeType = chooseRecordingMimeType()
      const recorder = new MediaRecorder(stream, mimeType ? { mimeType } : undefined)
      voiceChunksRef.current = []
      setRecordingSeconds(0)
      recordingSecondsRef.current = 0
      recorder.ondataavailable = (event) => {
        if (event.data.size > 0) voiceChunksRef.current.push(event.data)
      }
      recorder.onerror = () => {
        stream.getTracks().forEach((track) => track.stop())
        streamRef.current = null
        if (recordingTimerRef.current) clearInterval(recordingTimerRef.current)
        if (meterTimerRef.current) clearInterval(meterTimerRef.current)
        void audioContextRef.current?.close()
        setRecording(false)
        notify('Recording failed. Please try again.', 'error')
      }
      recorder.onstop = () => {
        stream.getTracks().forEach((track) => track.stop())
        streamRef.current = null
        if (recordingTimerRef.current) clearInterval(recordingTimerRef.current)
        if (meterTimerRef.current) clearInterval(meterTimerRef.current)
        setRecording(false)
        void audioContextRef.current?.close()
        window.setTimeout(async () => {
          const finalChunks = [...voiceChunksRef.current]
          if (finalChunks.length === 0) {
            notify('No voice was captured. Please check your microphone and try again.', 'error')
            return
          }
          const blob = new Blob(finalChunks, { type: recorder.mimeType || 'audio/webm' })
          if (blob.size < 500) {
            notify('The recording is empty or too short. Please record again.', 'error')
            return
          }
          const validation = await validateRecordedBlob(blob)
          if (!validation.usable) {
            notify('Unable to decode the recording as audible voice. Please record again.', 'error')
            return
          }
          if (voicePreviewUrl) URL.revokeObjectURL(voicePreviewUrl)
          setVoicePreviewPlayable(false)
          setVoiceDraft(blob)
          setVoicePreviewUrl(URL.createObjectURL(blob))
          setVoiceDraftDuration(validation.duration || recordingSecondsRef.current)
        }, 50)
      }
      recorder.start(250)
      recorderRef.current = recorder
      setRecording(true)
      recordingTimerRef.current = setInterval(() => {
        setRecordingSeconds((seconds) => {
          recordingSecondsRef.current = seconds + 1
          return seconds + 1
        })
      }, 1000)
    } catch (err) {
      if (err instanceof DOMException && (err.name === 'NotAllowedError' || err.name === 'PermissionDeniedError')) {
        notify('Microphone access was denied. You can still send text messages and photos.', 'error')
      } else {
        notify('Microphone access is unavailable. You can still send text messages and photos.', 'error')
      }
    }

  }

  function openMediaViewer(media: { url: string; kind: string; name: string }) {
    window.history.pushState(
      { ...(window.history.state || {}), fixflowMediaViewer: true, conversationId: id },
      '',
    )
    setMediaViewer(media)
  }

  function closeMediaViewer() {
    if (window.history.state?.fixflowMediaViewer) {
      window.history.back()
    } else {
      setMediaViewer(null)
    }
  }

  async function sendVoiceDraft() {
    if (!voiceDraft) return
    if (!voicePreviewPlayable) {
      notify('The voice preview could not be played. Please record it again.', 'error')
      return
    }
    if (!voiceDraftDuration || voiceDraftDuration <= 0) {
      notify('The voice recording duration is unavailable. Please record it again.', 'error')
      return
    }
    const extension = voiceDraft.type.includes('ogg') ? 'ogg' : voiceDraft.type.includes('mp4') ? 'm4a' : 'webm'
    const file = new File([voiceDraft], `voice-message.${extension}`, { type: voiceDraft.type })
    await sendAttachment(file, voiceDraftDuration)
  }

  function discardVoiceDraft() {
    if (voicePreviewUrl) URL.revokeObjectURL(voicePreviewUrl)
    setVoiceDraft(null)
    setVoicePreviewUrl('')
    setVoiceDraftDuration(0)
    setVoicePreviewPlayable(false)
  }

  const otherName = meta
    ? (user?.role === 'customer'
      ? meta.technician_name || 'Technician'
      : meta.customer_name || 'Customer')
    : user?.role === 'customer' ? 'Technician' : 'Customer'
  const actionWindowMinutes = meta?.action_window_minutes ?? 15

  const backLink = user?.role === 'technician' ? '/technician' : '/customer'

  if (loading) return <LoadingSkeleton label="Loading conversation" />
  if (error) {
    return (
      <div className="workspace-error" role="alert">
        <p>{error}</p>
        <button type="button" className="btn btn-fill" onClick={() => void retryLoading()}>
          Retry
        </button>
        <Link to={backLink} className="btn">Back to Messages</Link>
      </div>
    )
  }

  return (
    <div className="chat-root">
      <div className="chat-header">
        <Link to={backLink} className="chat-back">←</Link>
        <div className="chat-avatar">{otherName.charAt(0)}</div>
        <div>
          <strong className="chat-name">{otherName}</strong>
          {meta?.status && <p className="chat-status">{meta.status.replaceAll('_', ' ')}</p>}
          <p className="chat-status">Edit/delete for everyone within {actionWindowMinutes} minutes.</p>
        </div>
        {meta?.request_id && (
          <Link
            to={user?.role === 'technician'
              ? `/technician/requests/${meta.request_id}`
              : `/customer/requests/${meta.request_id}`}
            className="btn chat-repair-link"
          >
            View repair
          </Link>
        )}
        <div className="chat-header-actions">
          <button type="button" className="btn chat-header-action" onClick={() => setSearchOpen((open) => !open)}>
            Search
          </button>
          <button type="button" className="btn chat-header-action" onClick={() => void updatePreference('muted')}>
            {meta?.muted ? 'Unmute' : 'Mute'}
          </button>
          <button type="button" className="btn chat-header-action" onClick={() => void updatePreference('pinned')}>
            {meta?.pinned ? 'Unpin' : 'Pin'}
          </button>
          <button type="button" className="btn chat-header-action" onClick={() => void updatePreference('archived')}>
            {meta?.archived ? 'Unarchive' : 'Archive'}
          </button>
          <button type="button" className="btn chat-header-action" onClick={() => void updatePreference('read_receipts')}>
            {meta?.read_receipts === false ? 'Enable receipts' : 'Disable receipts'}
          </button>
          <button type="button" className="btn chat-header-action" onClick={() => void clearChatForMe()}>
            Clear chat
          </button>
          <button type="button" className="btn chat-header-action" onClick={() => void markUnread()}>
            Mark unread
          </button>
        </div>
      </div>

      {searchOpen && (
        <div className="chat-search-panel">
          <input
            aria-label="Search messages"
            placeholder="Search messages…"
            value={searchQuery}
            onChange={(event) => void searchMessages(event.target.value)}
          />
          <div className="chat-search-results">
            {searchResults.map((result) => (
              <button
                type="button"
                key={result.id}
                onClick={() => {
                  document.getElementById(`chat-message-${result.id}`)?.scrollIntoView({ behavior: 'smooth', block: 'center' })
                  setSearchOpen(false)
                }}
              >
                <span>{result.body}</span>
                <time>{new Date(result.created_at).toLocaleString()}</time>
              </button>
            ))}
            {searchQuery.trim().length >= 2 && searchResults.length === 0 && <span>No matching messages.</span>}
          </div>
        </div>
      )}

      <div className="chat-messages">
        {messageWarning && <p className="chat-message-warning" role="status">{messageWarning}</p>}
        {messages.length === 0 && (
          <div className="chat-empty">
            <p>No messages yet. Say hello!</p>
          </div>
        )}
        {messages.map(m => {
          const mine = m.sender_id === Number(user?.id)
          const canEditOrDelete = mine && !m.deleted_for_everyone_at
            && Date.now() - new Date(m.created_at).getTime() <= actionWindowMinutes * 60 * 1000
          const replyMessage = m.reply_to_message_id
            ? messages.find((message) => message.id === m.reply_to_message_id)
            : null
          return (
            <div id={`chat-message-${m.id}`} key={m.id} className={`chat-bubble-row${mine ? ' mine' : ''}`}>
              <div className="chat-message-content">
                <div className={`chat-bubble${mine ? ' chat-bubble-mine' : ' chat-bubble-theirs'}`}>
                  {m.forwarded && <div className="chat-forwarded">Forwarded</div>}
                  {(m.reply_to_message_id || replyMessage) && (
                    <button
                      type="button"
                      className="chat-reply-reference"
                      onClick={() => {
                        if (replyMessage) document.getElementById(`chat-message-${replyMessage.id}`)?.scrollIntoView({ behavior: 'smooth', block: 'center' })
                      }}
                    >
                      {m.reply_preview || replyMessage?.body || 'Original message'}
                    </button>
                  )}
                  {m.kind === 'appointment' ? (
                    <span className="chat-appointment">📅 {m.body}</span>
                  ) : (
                    <span>{m.body}</span>
                  )}
                  {m.attachments?.map((attachment) => (
                    <div className="chat-attachment" key={attachment.id}>
                      <SecureMedia attachment={attachment} onOpen={openMediaViewer} />
                    </div>
                  ))}
                </div>
                {(m.reactions?.length ?? 0) > 0 && (
                  <div className="chat-reactions">
                    {(m.reactions ?? []).map((reaction) => (
                      <button
                        type="button"
                        key={`${reaction.user_id}-${reaction.emoji}`}
                        aria-label={`React with ${reaction.emoji}`}
                        onClick={() => void reactToMessage(m, reaction.emoji)}
                      >
                        {reaction.emoji}
                      </button>
                    ))}
                  </div>
                )}
                <div className="chat-message-meta">
                  <time className="chat-time">{formatMessageTime(m.created_at)}</time>
                  {m.edited_at && <span className="chat-edited">Edited</span>}
                  {mine && <span className="chat-delivery" aria-label={m.read_at ? 'Read' : m.delivered_at ? 'Delivered' : 'Sent'}>{m.read_at ? '✓✓' : m.delivered_at ? '✓✓' : '✓'}</span>}
                  <div className="chat-options">
                    <button type="button" className="chat-options-trigger" aria-label="Message options" onClick={() => setActiveMenu(activeMenu === m.id ? null : m.id)}>⋯</button>
                    {activeMenu === m.id && (
                      <div className="chat-options-menu">
                        <button type="button" onClick={() => startReply(m)} disabled={Boolean(m.deleted_for_everyone_at)}>Reply</button>
                        {m.kind === 'text' && !m.deleted_for_everyone_at && <button type="button" onClick={() => void copyMessage(m)}>Copy</button>}
                        {canEditOrDelete && m.kind === 'text' && <button type="button" onClick={() => startEditing(m)}>Edit</button>}
                        <button type="button" onClick={() => { setForwardTarget(m); setActiveMenu(null) }} disabled={Boolean(m.deleted_for_everyone_at)}>Forward</button>
                        {REACTION_OPTIONS.map((emoji) => (
                          <button type="button" key={emoji} onClick={() => void reactToMessage(m, emoji)}>
                            {emoji} React
                          </button>
                        ))}
                        <button type="button" onClick={() => void deleteMessage(m, false)}>Delete for me</button>
                        {canEditOrDelete && <button type="button" onClick={() => void deleteMessage(m, true)}>Delete for everyone</button>}
                      </div>
                    )}
                  </div>
                </div>
              </div>
            </div>
          )
        })}
        {remoteTyping && <div className="chat-typing" role="status">{otherName} is typing…</div>}
        <div ref={bottomRef} />
      </div>

      {pendingFile && (
        <div className="chat-media-preview">
          {pendingFile.type.startsWith('image/') ? (
            <img src={pendingPreviewUrl} alt="Selected media preview" />
          ) : (
            <video src={pendingPreviewUrl} controls preload="metadata" />
          )}
          <div className="chat-media-preview-actions">
            <button type="button" className="btn" onClick={clearPendingMedia}>Remove</button>
            <button
              type="button"
              className="btn btn-fill"
              onClick={() => void sendAttachment(pendingFile)}
              disabled={uploading}
            >
              {uploading ? `Uploading ${uploadProgress}%` : 'Send'}
            </button>
          </div>
        </div>
      )}

      {voiceDraft && voicePreviewUrl && (
        <div className="chat-media-preview chat-voice-preview">
          <VoicePlayer
            src={voicePreviewUrl}
            durationSeconds={voiceDraftDuration}
            name="your voice recording"
            onDuration={(duration) => setVoiceDraftDuration(Math.max(1, Math.round(duration)))}
            onPlayable={() => setVoicePreviewPlayable(true)}
          />
          <div className="chat-media-preview-actions">
            <button type="button" className="btn" onClick={discardVoiceDraft}>Delete</button>
            <button type="button" className="btn btn-fill" onClick={() => void sendVoiceDraft()} disabled={uploading}>
              {uploading ? `Uploading ${uploadProgress}%` : 'Send voice'}
            </button>
          </div>
        </div>
      )}

      {recording && (
        <div className="chat-recording" role="status">
          <span className="recording-dot" aria-hidden="true" />
          Recording {Math.floor(recordingSeconds / 60)}:{String(recordingSeconds % 60).padStart(2, '0')}
          <button type="button" className="btn btn-danger" onClick={() => void toggleVoiceRecording()}>
            Stop
          </button>
        </div>
      )}

      {(replyTarget || editingMessageId !== null) && (
        <div className="chat-compose-context">
          <span>
            {editingMessageId !== null
              ? `Editing message · ${actionWindowMinutes}-minute edit window`
              : `Replying to: ${replyTarget?.body || `${replyTarget?.kind} message`}`}
          </span>
          <button
            type="button"
            aria-label="Cancel reply or edit"
            onClick={() => {
              setReplyTarget(null)
              setEditingMessageId(null)
              setBody('')
            }}
          >
            Cancel
          </button>
        </div>
      )}

      <form className="chat-input-row" onSubmit={e => void sendMessage(e)}>
        <label className="chat-attachment-button" aria-label="Attach photo or video">
          📎
          <input
            type="file"
            accept="image/jpeg,image/png,image/webp,video/mp4,video/webm"
            onChange={(event) => {
              const file = event.target.files?.[0]
              if (file) {
                if (pendingPreviewUrl) URL.revokeObjectURL(pendingPreviewUrl)
                setPendingFile(file)
                setPendingPreviewUrl(URL.createObjectURL(file))
              }
              event.target.value = ''
            }}
            disabled={uploading}
            hidden
          />
        </label>
        <button
          type="button"
          className={`chat-voice-button${recording ? ' recording' : ''}`}
          onClick={() => void toggleVoiceRecording()}
          aria-label={recording ? 'Stop recording voice message' : 'Record voice message'}
        >
          {recording ? '■' : '🎙'}
        </button>
        <input
          className="chat-input"
          placeholder="Type a message…"
          value={body}
          onChange={e => handleMessageInput(e.target.value)}
          maxLength={2000}
          autoFocus
        />
        <button type="submit" className="btn btn-fill chat-send" disabled={sending || !body.trim()}>
          {sending ? '…' : editingMessageId !== null ? 'Save' : 'Send'}
        </button>
      </form>

      {forwardTarget && (
        <div className="chat-forward-dialog" role="dialog" aria-modal="true" aria-label="Forward message">
          <div className="chat-forward-card">
            <strong>Forward message</strong>
            <button type="button" className="chat-forward-close" onClick={() => setForwardTarget(null)}>×</button>
            <p>{forwardTarget.body || `${forwardTarget.kind} message`}</p>
            <div>
              {conversationOptions.map((conversation) => (
                <button type="button" key={conversation.id} onClick={() => void forwardMessage(conversation.id)}>
                  {conversation.customer_name} · {conversation.technician_name}
                </button>
              ))}
            </div>
          </div>
        </div>
      )}

      {mediaViewer && (
        <div
          className="media-viewer"
          role="dialog"
          aria-modal="true"
          aria-label={mediaViewer.name}
          onMouseDown={(event) => {
            if (event.target === event.currentTarget) closeMediaViewer()
          }}
        >
          <button
            type="button"
            className="media-viewer-close"
            onClick={closeMediaViewer}
            aria-label="Back to chat"
          >
            <span aria-hidden="true">←</span>
            <span>Back</span>
          </button>
          <div className="media-viewer-content">
            {mediaViewer.kind === 'image' ? (
              <img src={mediaViewer.url} alt={mediaViewer.name} className="media-viewer-image" />
            ) : (
              <video src={mediaViewer.url} controls autoPlay={false} className="media-viewer-video" />
            )}
          </div>
        </div>
      )}
    </div>
  )
}
