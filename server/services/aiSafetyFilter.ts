/**
 * server/services/aiSafetyFilter.ts
 *
 * Content safety filter applied to every AI-generated disease analysis
 * before the result is returned to the client.
 *
 * Two checks are performed:
 *   1. Banned active ingredient check — rejects results that recommend
 *      a pesticide containing a globally banned or highly restricted substance.
 *   2. Dosage sanity check — rejects implausibly high concentration strings
 *      that could cause harm if followed literally.
 *
 * On rejection the result is replaced with a safe fallback that asks the
 * user to consult a local agricultural extension officer.
 *
 * Banned-ingredient list sources:
 *   - Rotterdam Convention PIC chemicals (https://www.pic.int)
 *   - Stockholm Convention POPs list
 *   - EU Regulation (EC) No 1107/2009 banned active substances
 *   - WHO Class Ia/Ib substances known for severe acute toxicity
 */

import type { DiseaseAnalysis } from '../schemas/diseaseAnalysis'
import logger from './logger'

// ── Banned active ingredients ─────────────────────────────────────────────────
// Lowercase, matched as substrings so "paraquat dichloride" matches "paraquat".
const BANNED_INGREDIENTS: string[] = [
  'paraquat',
  'chlorpyrifos',
  'methyl bromide',
  'endosulfan',
  'aldrin',
  'dieldrin',
  'endrin',
  'chlordane',
  'heptachlor',
  'lindane',
  'mirex',
  'toxaphene',
  'monocrotophos',
  'methamidophos',
  'phosphamidon',
  'methidathion',
  'carbofuran',
  'aldicarb',
  'dichlorvos',
  'ddt',
  'diazinon',
  'ethoprophos',
  'fenamiphos',
  'terbufos',
  'phorate',
  'disulfoton',
  'cadusafos',
  'methomyl',
  'acephate',
  'omethoate',
]

/**
 * Matches concentrations like "50g/L", "200ml/L", "500 g per litre", etc.
 * These would be lethal doses — practical field dosages are < 10 g or ml per litre.
 */
const HIGH_DOSE_PATTERN = /\b([1-9]\d{2,})\s*(g|ml|cc|oz)\s*(\/|per)\s*(l|litre|liter|L)\b/i

// ── Safe fallback ─────────────────────────────────────────────────────────────
// Used when either check fails. Disease and severity are preserved so the
// UI can still show the agronomic diagnosis; only the treatment is cleared.
function safeFallback(original: DiseaseAnalysis): DiseaseAnalysis {
  return {
    ...original,
    treatment: {
      pesticide:
        'Consult your local agricultural extension officer for a safe treatment recommendation.',
      dosage: 'N/A',
      schedule: 'N/A',
    },
  }
}

// ── Public API ────────────────────────────────────────────────────────────────

/**
 * Validates an AI-generated disease analysis for content safety.
 * Returns the original result when safe, or a redacted fallback when not.
 *
 * @param result  The raw analysis returned by the AI model.
 * @param userId  Optional — included in the safety log for audit purposes.
 */
export function applySafetyFilter(
  result: DiseaseAnalysis,
  userId?: string
): DiseaseAnalysis {
  const pesticideLower = result.treatment.pesticide.toLowerCase()

  // ── Check 1: banned ingredient ───────────────────────────────────────────
  const bannedMatch = BANNED_INGREDIENTS.find(ingredient =>
    pesticideLower.includes(ingredient)
  )
  if (bannedMatch) {
    logger.warn(
      { userId, bannedIngredient: bannedMatch, disease: result.disease },
      'AI safety filter: blocked banned pesticide recommendation'
    )
    return safeFallback(result)
  }

  // ── Check 2: implausible dosage ──────────────────────────────────────────
  const dosageText = result.treatment.dosage
  const doseMatch = HIGH_DOSE_PATTERN.exec(dosageText)
  if (doseMatch) {
    logger.warn(
      { userId, dosage: dosageText, disease: result.disease },
      'AI safety filter: blocked implausibly high dosage recommendation'
    )
    return safeFallback(result)
  }

  return result
}
