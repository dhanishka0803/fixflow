import { useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { api } from '../api/client'

type NotificationItem = {
  id: number
  kind: string
  title: string
  body: string | null
  conversation_id: number | null
  repair_id: number | null
  appointment_id: number | null
  read_at: string | null
  created_at: string
}

export default function NotificationBell() {
  const navigate = useNavigate()
  const [open, setOpen] = useState(false)
  const [items, setItems] = useState<NotificationItem[]>([])

  async function load() {
    try {
      const { data } = await api.get<NotificationItem[]>('/notifications')
      setItems(data)
    } catch {
      // The in-app bell remains available; the next poll will retry.
    }
  }

  useEffect(() => {
    void load()
    const timer = window.setInterval(() => void load(), 10000)
    return () => window.clearInterval(timer)
  }, [])

  const unread = items.filter((item) => !item.read_at).length

  async function openNotification(item: NotificationItem) {
    await api.post(`/notifications/${item.id}/read`)
    setItems((current) =>
      current.map((notification) =>
        notification.id === item.id
          ? { ...notification, read_at: new Date().toISOString() }
          : notification,
      ),
    )
    setOpen(false)
    if (item.conversation_id) {
      navigate(window.location.pathname.startsWith('/technician') ? `/technician/chat/${item.conversation_id}` : `/customer/chat/${item.conversation_id}`)
    } else if (item.repair_id) {
      navigate(window.location.pathname.startsWith('/technician') ? `/technician/requests/${item.repair_id}` : `/customer/requests/${item.repair_id}`)
    }
  }

  async function markAllRead() {
    await api.post('/notifications/read-all')
    setItems((current) =>
      current.map((item) => ({ ...item, read_at: item.read_at || new Date().toISOString() })),
    )
  }

  return (
    <div className="notification-bell">
      <button type="button" className="notification-button" aria-label="Notifications" onClick={() => setOpen((value) => !value)}>
        🔔
        {unread > 0 && <span className="notification-count">{unread}</span>}
      </button>
      {open && (
        <div className="notification-panel">
          <div className="notification-header">
            <strong>Notifications</strong>
            {unread > 0 && (
              <button type="button" className="text-button" onClick={() => void markAllRead()}>
                Mark all read
              </button>
            )}
          </div>
          {items.length === 0 ? (
            <p className="notification-empty">No notifications yet.</p>
          ) : (
            <div className="notification-list">
              {items.map((item) => (
                <button
                  type="button"
                  key={item.id}
                  className={`notification-item${item.read_at ? '' : ' unread'}`}
                  onClick={() => void openNotification(item)}
                >
                  <strong>{item.title}</strong>
                  {item.body && <span>{item.body}</span>}
                  <time>{new Date(item.created_at).toLocaleString()}</time>
                </button>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  )
}
