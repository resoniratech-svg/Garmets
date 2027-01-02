import type { Measure } from './types'

const nf0 = new Intl.NumberFormat('en-IN', { maximumFractionDigits: 0 })
const nf2 = new Intl.NumberFormat('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
const nf3 = new Intl.NumberFormat('en-IN', { minimumFractionDigits: 3, maximumFractionDigits: 3 })

export const round2 = (n: number) => Math.round((n + Number.EPSILON) * 100) / 100
export const round3 = (n: number) => Math.round((n + Number.EPSILON) * 1000) / 1000

/** Indian grouping; whole numbers without decimals, otherwise 2 decimals. */
export function num(n: number): string {
  const r = round2(n)
  return Number.isInteger(r) ? nf0.format(r) : nf2.format(r)
}

/** Roll weights/lengths formatted to 3 decimal places (e.g. 26.000, 128.000). */
export const num3 = (n: number) => nf3.format(round3(n))
export const qty3 = (n: number, m: Measure) => `${num3(n)} ${m === 'kg' ? 'KG' : 'MTR'}`

/** ₹1,05,350.40 */
export const money = (n: number) => `₹${num(n)}`

/** Always shows 2 decimal places (paise), e.g. ₹2.00, ₹1.50, ₹0.00 */
export const money2 = (n: number) => `₹${nf2.format(round2(n))}`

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

const ONES = [
  '',
  'One',
  'Two',
  'Three',
  'Four',
  'Five',
  'Six',
  'Seven',
  'Eight',
  'Nine',
  'Ten',
  'Eleven',
  'Twelve',
  'Thirteen',
  'Fourteen',
  'Fifteen',
  'Sixteen',
  'Seventeen',
  'Eighteen',
  'Nineteen',
]
const TENS = ['', '', 'Twenty', 'Thirty', 'Forty', 'Fifty', 'Sixty', 'Seventy', 'Eighty', 'Ninety']

function twoDigits(n: number): string {
  if (n < 20) return ONES[n]
  return [TENS[Math.floor(n / 10)], ONES[n % 10]].filter(Boolean).join(' ')
}

function intWordsIN(n: number): string {
  if (n === 0) return 'Zero'
  const parts: string[] = []
  const crore = Math.floor(n / 10_000_000)
  n %= 10_000_000
  const lakh = Math.floor(n / 100_000)
  n %= 100_000
  const thousand = Math.floor(n / 1000)
  n %= 1000
  const hundred = Math.floor(n / 100)
  const rest = n % 100
  if (crore > 0) parts.push(`${intWordsIN(crore)} Crore`)
  if (lakh > 0) parts.push(`${twoDigits(lakh)} Lakh`)
  if (thousand > 0) parts.push(`${twoDigits(thousand)} Thousand`)
  if (hundred > 0) parts.push(`${ONES[hundred]} Hundred`)
  if (rest > 0) parts.push(twoDigits(rest))
  return parts.join(' ')
}

/** Converts an amount to Indian Rupees words, e.g. "Rupees Fifty One Thousand Two Hundred Seventy Only". */
export function inWordsINR(amount: number): string {
  const r = round2(Math.max(0, amount))
  const rupees = Math.floor(r)
  const paise = Math.round((r - rupees) * 100)
  if (paise > 0) {
    return `Rupees ${intWordsIN(rupees)} And ${twoDigits(paise)} Paise Only`
  }
  return `Rupees ${intWordsIN(rupees)} Only`
}
