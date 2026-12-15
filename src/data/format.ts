import type { Measure } from './types'

const nf0 = new Intl.NumberFormat('en-IN', { maximumFractionDigits: 0 })
const nf2 = new Intl.NumberFormat('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })

export const round2 = (n: number) => Math.round((n + Number.EPSILON) * 100) / 100

/** Indian grouping; whole numbers without decimals, otherwise 2 decimals. */
export function num(n: number): string {
  const r = round2(n)
  return Number.isInteger(r) ? nf0.format(r) : nf2.format(r)
}

/** ₹1,05,350.40 */
export const money = (n: number) => `₹${num(n)}`

export const measureLabel = (m: Measure) => (m === 'kg' ? 'kg' : 'm')
export const measureName = (m: Measure) => (m === 'kg' ? 'Kg' : 'Metre')

export const qty = (n: number, m: Measure) => `${num(n)} ${measureLabel(m)}`

/** YYYY-MM-DD[...] → DD-MM-YYYY */
export function fmtDate(iso?: string): string {
  if (!iso) return '—'
  const [y, m, d] = iso.slice(0, 10).split('-')
  return `${d}-${m}-${y}`
}

/** Parses typed text into a number (blank → 0). */
export const toNum = (s: string | number) => {
  const n = typeof s === 'number' ? s : parseFloat(s)
  return Number.isFinite(n) ? n : 0
}

/** Keeps only digits and one dot, for number-keypad fields. */
export function cleanNumber(s: string): string {
  const only = s.replace(/[^0-9.]/g, '')
  const i = only.indexOf('.')
  return i === -1 ? only : only.slice(0, i + 1) + only.slice(i + 1).replace(/\./g, '')
}

const pad = (n: number) => String(n).padStart(2, '0')

/** Local date-time stamp, YYYY-MM-DDTHH:mm */
export function nowStamp(): string {
  const d = new Date()
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`
}

export const todayISO = () => nowStamp().slice(0, 10)

/** Indian financial year for a date, e.g. 2026-12-12 → "26-27" */
export function finYear(dateISO: string): string {
  const [y, m] = dateISO.split('-').map(Number)
  const start = m >= 4 ? y : y - 1
  return `${pad(start % 100)}-${pad((start + 1) % 100)}`
}
