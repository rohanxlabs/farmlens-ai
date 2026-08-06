import { z } from 'zod'

export const DiseaseAnalysisSchema = z.object({
  disease: z.string(),
  confidence: z.number().min(0).max(100),
  severity: z.enum(['Low', 'Medium', 'High', 'None']),
  affectedArea: z.string(),
  treatment: z.object({
    pesticide: z.string(),
    dosage: z.string(),
    schedule: z.string(),
  }),
  description: z.string(),
})

export type DiseaseAnalysis = z.infer<typeof DiseaseAnalysisSchema>
