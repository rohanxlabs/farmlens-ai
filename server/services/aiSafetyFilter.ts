import type { DiseaseAnalysis } from '../schemas/diseaseAnalysis'
import logger from './logger'

const CHEMICAL_ADVICE_PATTERN = /\b(?:pesticide|fungicide|insecticide|herbicide|spray|active ingredient|dosage|dose|pre-harvest|re-entry|mancozeb|chlorothalonil|azoxystrobin|propiconazole|copper oxychloride|copper hydroxide|carbendazim|metalaxyl|tricyclazole|tebuconazole|sulfur|paraquat|chlorpyrifos|methyl bromide|endosulfan|aldrin|dieldrin|endrin|chlordane|heptachlor|lindane|mirex|toxaphene|monocrotophos|methamidophos|phosphamidon|methidathion|carbofuran|aldicarb|dichlorvos|ddt|diazinon|ethoprophos|fenamiphos|terbufos|phorate|disulfoton|cadusafos|methomyl|acephate|omethoate)\b|\b\d+(?:\.\d+)?\s*(?:g|ml|cc|oz)\s*(?:\/|per)\s*(?:l|litre|liter|ha|acre)\b/i

function safeDescription(description: string): string {
  return CHEMICAL_ADVICE_PATTERN.test(description)
    ? 'Chemical application content was removed. Review the visible symptoms with a local agricultural extension specialist.'
    : description
}

export function sanitizeChemicalAdviceText(text: string): string {
  return CHEMICAL_ADVICE_PATTERN.test(text)
    ? 'FarmLens does not provide chemical product names, application rates, or spray schedules. Please consult a local agricultural extension specialist for current, crop-specific guidance.'
    : text
}

/**
 * Enforces the FarmLens advice boundary: vision may describe candidate
 * symptoms, but it cannot provide chemical product or application guidance.
 */
export function applySafetyFilter(
  result: DiseaseAnalysis,
  userId?: string
): DiseaseAnalysis {
  const disease = result.disease.trim().toLowerCase()

  if (disease === 'healthy') {
    return {
      ...result,
      description: safeDescription(result.description),
      treatment: { pesticide: 'None required', dosage: 'N/A', schedule: 'N/A' },
    }
  }

  if (disease === 'not a crop image') {
    return {
      ...result,
      description: safeDescription(result.description),
      treatment: { pesticide: 'N/A', dosage: 'N/A', schedule: 'N/A' },
      managementAdvice: [],
      sources: [],
    }
  }

  const suppliedChemicalText = [
    result.treatment.pesticide,
    result.treatment.dosage,
    result.treatment.schedule,
  ].some(value => value && !['not provided', 'n/a'].includes(value.trim().toLowerCase()))
  const descriptionIncludesChemicalAdvice = CHEMICAL_ADVICE_PATTERN.test(result.description)

  if (suppliedChemicalText) {
    logger.warn({ userId, disease: result.disease }, 'Chemical advice removed from vision result')
  }
  if (descriptionIncludesChemicalAdvice) {
    logger.warn({ userId, disease: result.disease }, 'Chemical instructions removed from vision description')
  }

  return {
    ...result,
    description: safeDescription(result.description),
    treatment: {
      pesticide: 'Chemical recommendations are not provided by FarmLens.',
      dosage: 'N/A',
      schedule: 'N/A',
    },
  }
}
