export type SimilarRepairCase = {
  case_reference: string
  appliance_category: string
  brand: string | null
  symptom: string
  similarity: number
  matched_words: string[]
  diagnosis: string
  work_performed: string
  parts_used: string | null
}

export type ModelPrediction = {
  available: boolean
  message?: string
  label?: string
  confidence?: number
  top_3?: { label: string; confidence: number }[]
}

export type ImagePrediction = {
  available: boolean
  label?: string
  confidence?: number
}

export type AIAnalysis = {
  id: number
  request_id: number
  available: boolean
  created_at: string
  observed: {
    appliance_category: string
    brand: string | null
    model: string | null
    age_years: number | null
    reported_symptom: string
    description: string
    photo_count: number
  }
  symptom_analysis: ModelPrediction
  image_analysis: ImagePrediction[]
  similar_cases: SimilarRepairCase[]
  safe_checks: string[]
  disclaimer: string
}
