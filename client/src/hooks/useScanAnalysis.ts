import { useState, useEffect, useCallback } from 'react'
import type { AnalysisResult } from '../components/ResultCard'
import { authFetch } from '../lib/api'

export interface Field {
  id: string
  user_id: string
  name: string
  crop: string
  acreage: number | null
  created_at: string
  /** Computed health score (0–100) updated after each scan. Null until first scan. */
  health_score: number | null
  /** Previous health score used to compute the trend delta. Null when no history. */
  previous_health_score: number | null
}

interface UseScanAnalysisResult {
  fields: Field[]
  selectedFieldId: string | null
  setSelectedFieldId: (id: string) => void
  result: AnalysisResult | null
  isLoading: boolean
  error: string | null
  handleAnalyze: (file: File) => Promise<void>
  clearResult: () => void
}

export function useScanAnalysis(initialFields: Field[] = []): UseScanAnalysisResult {
  const [fields, setFields] = useState<Field[]>(initialFields)
  const [selectedFieldId, setSelectedFieldId] = useState<string | null>(
    initialFields[0]?.id ?? null
  )
  const [result, setResult] = useState<AnalysisResult | null>(null)
  const [isLoading, setIsLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)

  // When initialFields changes (parent fetches them), sync state.
  // selectedFieldId is intentionally omitted: we only want to auto-select
  // the first field when no field has been chosen yet. Including it in deps
  // would reset a user's manual selection every time the field list re-renders.
  // The condition `!selectedFieldId` makes this safe without the full dep.
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- syncing derived state from a prop change is the correct pattern here
    setFields(initialFields)
    if (!selectedFieldId && initialFields.length > 0) {
       
      setSelectedFieldId(initialFields[0].id)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initialFields])

  const handleAnalyze = useCallback(async (file: File) => {
    setIsLoading(true)
    setError(null)
    setResult(null)

    const formData = new FormData()
    formData.append('image', file)
    if (selectedFieldId) {
      formData.append('fieldId', selectedFieldId)
    }

    try {
      const response = await authFetch('/api/analyze', {
        method: 'POST',
        body: formData,
      })

      if (!response.ok) {
        throw new Error('Analysis failed. Please try again.')
      }

      const data = await response.json()
      setResult(data)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Something went wrong')
    } finally {
      setIsLoading(false)
    }
  }, [selectedFieldId])

  const clearResult = useCallback(() => {
    setResult(null)
    setError(null)
  }, [])

  return {
    fields,
    selectedFieldId,
    setSelectedFieldId,
    result,
    isLoading,
    error,
    handleAnalyze,
    clearResult,
  }
}
