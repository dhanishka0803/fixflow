import { createContext } from 'react'
import type { AuthUser } from '../types/auth'

export type AuthContextValue = {
  user: AuthUser | null
  loading: boolean
  signIn: (email: string, password: string) => Promise<AuthUser>
  register: (
    name: string,
    email: string,
    password: string,
    role: 'customer' | 'technician',
    phone?: string,
    area?: string,
    extra?: Record<string, unknown>,
  ) => Promise<AuthUser>
  signOut: () => void
}

export const AuthContext = createContext<AuthContextValue | null>(null)
