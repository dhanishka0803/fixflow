import { useCallback, useState } from 'react'
import type { ReactNode } from 'react'
import { ToastContext } from './ToastStore'
import type { ToastKind, ToastMessage } from './ToastStore'

export function ToastProvider({ children }: { children: ReactNode }) {
  const [toasts, setToasts] = useState<ToastMessage[]>([])
  const notify = useCallback(
    (message: string, kind: ToastKind = 'success') => {
      const id = Date.now() + Math.random()
      setToasts((current) => [...current, { id, message, kind }])
      window.setTimeout(
        () => setToasts((current) => current.filter((toast) => toast.id !== id)),
        4500,
      )
    },
    [],
  )

  return (
    <ToastContext.Provider value={{ notify }}>
      {children}
      <div className="toast-stack" aria-live="polite" aria-atomic="false">
        {toasts.map((toast) => (
          <div
            className={`toast toast-${toast.kind}`}
            key={toast.id}
            role={toast.kind === 'error' ? 'alert' : 'status'}
          >
            {toast.message}
          </div>
        ))}
      </div>
    </ToastContext.Provider>
  )
}
