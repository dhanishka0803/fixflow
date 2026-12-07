import type { UserRole } from './auth'

export function roleHome(role: UserRole) {
  if (role === 'technician') return '/technician'
  return '/customer'
}
