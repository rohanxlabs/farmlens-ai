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
  /** Source files that supplied farmer-facing non-chemical guidance. */
  sources: z.array(z.string()).optional(),
  /** Server-selected non-chemical guidance extracted from retrieved references. */
  managementAdvice: z.array(z.string()).optional(),
})

export type DiseaseAnalysis = z.infer<typeof DiseaseAnalysisSchema>
