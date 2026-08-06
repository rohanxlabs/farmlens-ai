/**
 * Shared scan display utilities.
 * Used by Dashboard, FieldDetail, and ScanHistoryPage.
 */

export function formatDate(iso: string): string {
  return new Date(iso).toLocaleDateString('en-IN', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  })
}

export function severityToPillVariant(severity: string): 'low' | 'medium' | 'high' {
  if (severity === 'High')   return 'high'
  if (severity === 'Medium') return 'medium'
  return 'low'
}
