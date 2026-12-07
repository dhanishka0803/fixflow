export type UserRole = 'customer' | 'technician'

export type AuthUser = {
  id: number | string
  name: string
  email: string
  role: UserRole
  technician_status?: 'pending' | 'approved' | 'rejected'
  district?: string | null
  town?: string | null
  latitude?: number | null
  longitude?: number | null
  service_radius_km?: number | null
  bio?: string | null
  available_days?: string[]
  languages?: string[]
  experience_years?: number | null
  appliances?: string[]
  is_active?: boolean
  phone?: string | null
  area?: string | null
}

export type AuthResponse = {
  access_token: string
  token_type: string
  user: AuthUser
}

export type RepairRequest = {
  id: number | string
  customer_id?: number
  assigned_technician_id?: number | null
  appliance_category: string
  brand?: string | null
  model?: string | null
  age_years?: number | null
  symptom?: string
  description: string
  photos?: string[]
  address?: string | null
  area?: string
  district?: string | null
  town?: string | null
  latitude?: number | null
  longitude?: number | null
  customer_phone?: string | null
  contact_details_available?: boolean
  preferred_time?: string | null
  appointment_time?: string | null
  status: string
  created_at: string
  customer_name?: string | null
  technician_name?: string | null
  history?: RepairStatusEvent[]
  record?: RepairRecord | null
}

export type RepairStatusEvent = {
  id: number
  status: string
  note?: string | null
  actor_id: number
  created_at: string
}

export type RepairRecord = {
  diagnosis: string
  work_performed: string
  parts_used?: string | null
  labor_cost: number
  parts_cost: number
  customer_notes?: string | null
  warranty_days: number
  parts?: RepairRecordPart[]
}

export type RepairRecordPart = {
  part_id: number
  name: string
  part_number: string
  brand: string
  model: string
  quantity: number
  compatibility: string
}

export type TechnicianOption = {
  id: number
  name: string
  area?: string | null
  district?: string | null
  town?: string | null
  distance_km?: number
  experience_years?: number | null
  bio?: string | null
  jobs_completed?: number
  service_radius_km?: number | null
  inside_service_radius?: boolean | null
  available_days?: string[]
  appliances?: string[]
  avg_rating?: number | null
  technician_status?: string | null
  relevant_completed_repairs?: number
  relevant_avg_rating?: number | null
  match_reasons?: string[]
  evidence_level?: 'limited' | 'recorded'
}

export type Feedback = {
  id: number
  repair_id: number
  customer_id: number
  technician_id: number | null
  rating: number
  title: string | null
  comment: string | null
  experience_category: string | null
  created_at: string
  updated_at: string | null
}

export type PendingTechnician = {
  id: number | string
  name: string
  email: string
  phone?: string | null
  area?: string | null
  created_at?: string
}

export type AdminUser = {
  id: number | string
  name: string
  email: string
  role: UserRole
  is_active: boolean
  area?: string | null
  technician_status?: string | null
}

export type AdminRepairRequest = RepairRequest & {
  customer_name: string | null
  technician_name: string | null
}

export type SparePart = {
  id: number
  name: string
  part_number: string
  brand: string
  model: string
  appliance_category: string
  description: string | null
  compatibility?: string
}
