import { useState, useEffect, useCallback } from 'react'
import type { AnalysisResult } from '../components/ResultCard'

export interface Field {
  id: string
  user_id: string
  name: string
  crop: string
  acreage: number | null
  created_at: string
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

  // When initialFields changes (parent fetches them), sync state
  useEffect(() => {
    setFields(initialFields)
    if (!selectedFieldId && initialFields.length > 0) {
      setSelectedFieldId(initialFields[0].id)
    }
  }, [initialFields]) // eslint-disable-line react-hooks/exhaustive-deps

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
      const token = localStorage.getItem('farmlens_token')
      const response = await fetch('/api/analyze', {
        method: 'POST',
        headers: token ? { Authorization: `Bearer ${token}` } : {},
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
