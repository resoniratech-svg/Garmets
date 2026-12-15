// Unsaved 7-field forms, kept so a refresh does not lose what the unit typed.
import type { UnitId, WorkForm } from './types'
import { DRAFT_PREFIX as PREFIX } from './storageMigration'
const key = (productionId: string, unit: UnitId) => `${PREFIX}${productionId}:${unit}`

export function loadDraft(productionId: string, unit: UnitId): WorkForm | null {
  try {
    const raw = localStorage.getItem(key(productionId, unit))
    return raw ? (JSON.parse(raw) as WorkForm) : null
  } catch {
    return null
  }
}

export function saveDraft(productionId: string, unit: UnitId, form: WorkForm) {
  localStorage.setItem(key(productionId, unit), JSON.stringify(form))
}

export function clearDraft(productionId: string, unit: UnitId) {
  localStorage.removeItem(key(productionId, unit))
  localStorage.removeItem(`${key(productionId, unit)}:grid`)
}

/** Packing's colour & size grid, kept like the form */
export function loadGridDraft<T>(productionId: string, unit: UnitId): T | null {
  try {
    const raw = localStorage.getItem(`${key(productionId, unit)}:grid`)
    return raw ? (JSON.parse(raw) as T) : null
  } catch {
    return null
  }
}

export function saveGridDraft(productionId: string, unit: UnitId, grid: unknown) {
  localStorage.setItem(`${key(productionId, unit)}:grid`, JSON.stringify(grid))
}

export function clearAllDrafts() {
  Object.keys(localStorage)
    .filter((k) => k.startsWith(PREFIX))
    .forEach((k) => localStorage.removeItem(k))
}
