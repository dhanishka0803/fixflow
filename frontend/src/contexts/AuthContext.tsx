import { useCallback, useEffect, useMemo, useState } from 'react'
import type { ReactNode } from 'react'
import { api } from '../api/client'
import type { AuthResponse, AuthUser } from '../types/auth'
import { AuthContext } from './AuthStore'

function saveSession(data: AuthResponse) {
  localStorage.setItem('fixflow_token', data.access_token)
  localStorage.setItem('fixflow_user', JSON.stringify(data.user))
  return data.user
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<AuthUser | null>(null)
  const [loading, setLoading] = useState(() => Boolean(localStorage.getItem('fixflow_token')))

  useEffect(() => {
    const clearSession = () => {
      setUser(null)
      setLoading(false)
    }
    window.addEventListener('fixflow:session-expired', clearSession)
    const token = localStorage.getItem('fixflow_token')
    if (!token) {
      return () => window.removeEventListener('fixflow:session-expired', clearSession)
    }

    api
      .get<AuthUser>('/auth/me')
      .then(({ data }) => {
        setUser(data)
        localStorage.setItem('fixflow_user', JSON.stringify(data))
      })
      .catch(() => {
        localStorage.removeItem('fixflow_token')
        localStorage.removeItem('fixflow_user')
        setUser(null)
      })
      .finally(() => setLoading(false))

    return () => window.removeEventListener('fixflow:session-expired', clearSession)
  }, [])

  const signIn = useCallback(async (email: string, password: string) => {
    const { data } = await api.post<AuthResponse>('/auth/login', { email, password })
    const signedInUser = saveSession(data)
    setUser(signedInUser)
    return signedInUser
  }, [])

  const register = useCallback(
    async (
      name: string,
      email: string,
      password: string,
      role: 'customer' | 'technician',
      phone?: string,
      area?: string,
      extra?: Record<string, unknown>,
    ) => {
      await api.post('/auth/register', { name, email, password, role, phone, area, ...extra })
      const { data } = await api.post<AuthResponse>('/auth/login', { email, password })
      const registeredUser = saveSession(data)
      setUser(registeredUser)
      return registeredUser
    },
    [],
  )

  const signOut = useCallback(() => {
    localStorage.removeItem('fixflow_token')
    localStorage.removeItem('fixflow_user')
    setUser(null)
  }, [])

  const value = useMemo(
    () => ({ user, loading, signIn, register, signOut }),
    [user, loading, signIn, register, signOut],
  )

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}
