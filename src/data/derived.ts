// Read-only helpers that work out totals and statuses from the stored data.
import { UNIT_IDS, unitInfo } from './constants'
import { round2, toNum } from './format'
import type { Charge, ChargeKey, DB, Inward, Measure, PackedCell, Piece, Production, Step, StyleMaster, UnitId } from './types'

export type Tone = 'green' | 'amber' | 'red' | 'grey' | 'indigo'

export interface PieceRow {
  piece: Piece
  inward: Inward
}

export function stepOf(p: Production, unit: UnitId): Step | undefined {
  return p.steps.find((s) => s.unit === unit)
}

export function currentStep(p: Production): Step | undefined {
  return p.current ? stepOf(p, p.current) : undefined
}

/** Issue number the next send will get, e.g. MI209/3 */
export function nextIssueNo(p: Production): string {
  return `${p.miId}/${p.steps.filter((s) => s.issueNo).length + 1}`
}

/** Latest stage issued, e.g. MI209/2, or the plain MI ID if never sent */
export function currentIssueNo(p: Production): string {
  const sent = p.steps.filter((s) => s.issueNo)
  if (!sent.length) return p.miId
  return sent.sort((a, b) => stageOf(b) - stageOf(a))[0].issueNo!
}

const stageOf = (s: Step) => Number(s.issueNo?.split('/')[1] ?? 0)

/** Base list plus values already used, without duplicates (case-insensitive) */
export function withUsed(base: string[], used: (string | undefined)[]): string[] {
  const out = [...base]
  for (const v of used) {
    const t = v?.trim()
    if (t && !out.some((o) => o.toLowerCase() === t.toLowerCase())) out.push(t)
  }
  return out
}

export function piecesOf(db: DB, p: Production): PieceRow[] {
  return p.pieceRefs.flatMap((r) => {
    const inward = db.inwards.find((i) => i.id === r.inwardId)
    const piece = inward?.pieces.find((x) => x.id === r.pieceId)
    return inward && piece ? [{ inward, piece }] : []
  })
}

export interface Totals {
  qty: number
  cost: number
  avg: number
}

/** Weighted average: Σ(qty × rate) ÷ Σqty */
export function totals(pieces: Piece[]): Totals {
  const q = pieces.reduce((s, p) => s + p.qty, 0)
  const cost = pieces.reduce((s, p) => s + p.qty * p.rate, 0)
  return { qty: round2(q), cost: round2(cost), avg: q > 0 ? cost / q : 0 }
}

export const bomTotal = (p: { bom: { amount: number }[] }) => round2(p.bom.reduce((s, b) => s + b.amount, 0))

export interface CheckResult {
  kind: 'matched' | 'extra' | 'short'
  diff: number
  total: number
}

export function checkQty(total: number, bill: number): CheckResult {
  const diff = round2(total - bill)
  if (Math.abs(diff) < 0.005) return { kind: 'matched', diff: 0, total: round2(total) }
  return { kind: diff > 0 ? 'extra' : 'short', diff: Math.abs(diff), total: round2(total) }
}

export const inwardCheck = (i: Inward) =>
  checkQty(
    i.pieces.reduce((s, p) => s + p.qty, 0),
    i.billQty,
  )

export interface Status {
  label: string
  tone: Tone
  sentBack?: boolean
}

export function prodStatus(p: Production): Status {
  if (p.closedAt) return { label: 'Closed', tone: 'green' }
  const s = currentStep(p)
  if (s) {
    const name = unitInfo(s.unit).name
    if (s.status === 'sent') return { label: `At ${name} – not received`, tone: 'grey' }
    if (s.status === 'received')
      return s.note
        ? { label: `At ${name} – working (sent back)`, tone: 'red', sentBack: true }
        : { label: `At ${name} – working`, tone: 'indigo' }
    if (s.status === 'submitted') return { label: 'Waiting for my check', tone: 'amber' }
  }
  return { label: 'Ready to send', tone: 'amber' }
}

export const isWaitingCheck = (p: Production) => !p.closedAt && currentStep(p)?.status === 'submitted'
export const isReadyToSend = (p: Production) => !p.closedAt && !p.current
export const neverSent = (p: Production) => p.steps.every((s) => s.status === 'not_started')

export interface SendOption {
  unit: UnitId
  allowed: boolean
  reason?: string
  /** units that will be skipped (removed from the job card) if this is chosen */
  skips?: UnitId[]
}

/** Stages not sent yet. Choosing Dispatching skips any of them still left. */
export function sendOptions(p: Production): SendOption[] {
  const left = p.steps.filter((s) => s.status === 'not_started' && s.unit !== 'dispatch').map((s) => s.unit)
  return p.steps
    .filter((s) => s.status === 'not_started')
    .map((s) =>
      s.unit === 'dispatch' && left.length
        ? { unit: s.unit, allowed: true, skips: left, reason: `Skips ${left.map((u) => unitInfo(u).short).join(', ')}` }
        : { unit: s.unit, allowed: true },
    )
}

/** Stages the owner can still add or remove: everything except Dispatching and ones already sent */
export const editableUnits = (p: Production): UnitId[] =>
  UNIT_IDS.filter((u) => u !== 'dispatch' && (stepOf(p, u)?.status ?? 'not_started') === 'not_started')

export function stepStatusLabel(s: Step): { label: string; tone: Tone } {
  switch (s.status) {
    case 'not_started':
      return { label: 'Not started', tone: 'grey' }
    case 'sent':
      return { label: 'Sent', tone: 'indigo' }
    case 'received':
      return s.note ? { label: 'Sent back', tone: 'red' } : { label: 'Received', tone: 'indigo' }
    case 'submitted':
      return { label: 'Submitted', tone: 'amber' }
    case 'confirmed':
      return { label: 'Confirmed ✓', tone: 'green' }
  }
}

export interface WastageSummary {
  /** fabric issued to the production (sum of its pieces) */
  issued: number
  /** total wastage from all confirmed units */
  total: number
  /** total ÷ issued × 100 */
  pct: number
  byUnit: { unit: UnitId; wastage: number }[]
}

/** Overall wastage: sum of "Production Wastage" from every confirmed unit, against the fabric issued */
export function wastageOf(db: DB, p: Production): WastageSummary {
  const issued = totals(piecesOf(db, p).map((r) => r.piece)).qty
  const byUnit = p.steps
    .filter((s) => s.status === 'confirmed' && s.form && toNum(s.form.wastage) > 0)
    .map((s) => ({ unit: s.unit, wastage: round2(toNum(s.form!.wastage)) }))
  const total = round2(byUnit.reduce((sum, u) => sum + u.wastage, 0))
  return { issued, total, pct: issued > 0 ? round2((total / issued) * 100) : 0, byUnit }
}

export interface FabricUse {
  production: Production
  qty: number
  pieces: number
}

export interface FabricSummary {
  key: string
  fabric: string
  measure: Measure
  /** everything received in inwards */
  received: number
  /** taken by productions */
  used: number
  /** still in stock */
  left: number
  lumps: number
  rolls: number
  /** pieces still in stock */
  pieces: number
  inwards: number
  /** productions that consumed this fabric, newest first */
  uses: FabricUse[]
}

/** Same fabric name in any case / spacing counts as one fabric */
export const stockKey = (fabric: string, measure: Measure) => `${measure}:${fabric.trim().toLowerCase()}`

/** Per fabric: received, used by productions, remaining, and which productions used it */
export function fabricSummaries(db: DB): FabricSummary[] {
  const map = new Map<string, FabricSummary & { inwardIds: Set<string>; useMap: Map<string, FabricUse> }>()
  for (const inw of db.inwards)
    for (const pc of inw.pieces) {
      const key = stockKey(inw.fabric, inw.measure)
      let g = map.get(key)
      if (!g) {
        g = { key, fabric: inw.fabric.trim(), measure: inw.measure, received: 0, used: 0, left: 0, lumps: 0, rolls: 0, pieces: 0, inwards: 0, uses: [], inwardIds: new Set(), useMap: new Map() }
        map.set(key, g)
      }
      g.received += pc.qty
      if (pc.usedIn) {
        g.used += pc.qty
        const prod = db.productions.find((x) => x.id === pc.usedIn)
        if (prod) {
          const u = g.useMap.get(prod.id) ?? { production: prod, qty: 0, pieces: 0 }
          u.qty += pc.qty
          u.pieces++
          g.useMap.set(prod.id, u)
        }
      } else {
        g.left += pc.qty
        g.pieces++
        g.inwardIds.add(inw.id)
        if (pc.type === 'Lump') g.lumps++
        else g.rolls++
      }
    }
  return [...map.values()]
    .map(({ inwardIds, useMap, ...g }) => ({
      ...g,
      received: round2(g.received),
      used: round2(g.used),
      left: round2(g.left),
      inwards: inwardIds.size,
      uses: [...useMap.values()].map((u) => ({ ...u, qty: round2(u.qty) })).sort((a, b) => b.production.createdAt.localeCompare(a.production.createdAt)),
    }))
    .sort((a, b) => a.fabric.localeCompare(b.fabric))
}

/** "TRN1003" and "trn 1003" are the same code */
export const normCode = (c: string) => c.replace(/\s+/g, '').toUpperCase()

/** The code to use now: revised, else new, else old */
export const currentCode = (s: Pick<StyleMaster, 'styleName' | 'styleNo' | 'styleNoRevised'>) =>
  s.styleNoRevised.trim() || s.styleNo.trim() || s.styleName.trim()

export const styleCode = (s: Pick<StyleMaster, 'styleName' | 'styleNo' | 'styleNoRevised'>) => normCode(currentCode(s))

/** Productions made from this style (picked from it, or with a matching Style No / Name) */
export function usesOfStyle(db: DB, st: StyleMaster): Production[] {
  const codes = [st.styleName, st.styleNo, st.styleNoRevised].filter((c) => c.trim()).map(normCode)
  return db.productions
    .filter((p) =>
      p.style.masterId
        ? p.style.masterId === st.id
        : codes.includes(normCode(p.style.styleId)) && (!p.style.pattern || p.style.pattern.toLowerCase() === st.pattern.toLowerCase()),
    )
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
}

export const isStopped = (status: string) => /^(close|closed|clouse|suspense)$/i.test(status.trim())

/* ================= A. Raw Material Control ================= */

/** Fabric needed for the order: Order Qty × Fabric per piece (0 when either is unknown) */
export const fabricRequired = (p: Pick<Production, 'orderQty' | 'fabricPerPiece'>) => round2((p.orderQty || 0) * (p.fabricPerPiece || 0))

/** Fabric given to the production: all its pieces */
export const fabricIssued = (db: DB, p: Production) => totals(piecesOf(db, p).map((r) => r.piece)).qty

const confirmedForms = (p: Production) => p.steps.filter((s) => s.status === 'confirmed' && s.form)

/** Sum of "Production Consumed Fabric" from confirmed stages (wastage is part of it) */
export const fabricConsumed = (p: Production) => round2(confirmedForms(p).reduce((sum, s) => sum + toNum(s.form!.consumed), 0))

/** Sum of "Production Wastage" from confirmed stages */
export const fabricWastage = (p: Production) => round2(confirmedForms(p).reduce((sum, s) => sum + toNum(s.form!.wastage), 0))

/** Fabric already put back in stock */
export const fabricReturned = (p: Production) => round2((p.balanceReturns ?? []).reduce((sum, r) => sum + r.qty, 0))

/** Issued − Consumed − already returned */
export const fabricBalance = (issued: number, consumed: number, returned = 0) => round2(issued - consumed - returned)

export interface RawMaterial {
  required: number
  issued: number
  consumed: number
  wastage: number
  wastagePct: number
  returned: number
  balance: number
  /** issued − required (only when required is known) */
  extra: number | null
}

export function rawMaterial(db: DB, p: Production): RawMaterial {
  const required = fabricRequired(p)
  const issued = fabricIssued(db, p)
  const consumed = fabricConsumed(p)
  const wastage = fabricWastage(p)
  const returned = fabricReturned(p)
  return {
    required,
    issued,
    consumed,
    wastage,
    wastagePct: issued > 0 ? round2((wastage / issued) * 100) : 0,
    returned,
    balance: fabricBalance(issued, consumed, returned),
    extra: required > 0 ? round2(issued - required) : null,
  }
}

/** The balance can go back to stock once Cutting is confirmed (or, with no Cutting stage, any stage) */
export function canReturnBalance(db: DB, p: Production): boolean {
  const cut = stepOf(p, 'cutting')
  const cutDone = cut ? cut.status === 'confirmed' : p.steps.some((s) => s.status === 'confirmed')
  return cutDone && rawMaterial(db, p).balance > 0
}

/** Production QTY of the most recently confirmed stage */
export function lastConfirmedQty(p: Production): number | null {
  const last = p.steps.filter((s) => s.status === 'confirmed' && s.confirmedAt && s.form).sort((a, b) => b.confirmedAt!.localeCompare(a.confirmedAt!))[0]
  return last ? toNum(last.form!.prodQty) : null
}

/** Default Issued Qty for the next send: last confirmed Production QTY, else Order Qty */
export const defaultIssuedQty = (p: Production) => lastConfirmedQty(p) ?? (p.orderQty || 0)

/* ================= B. Job Work Control ================= */

export const isJobWork = (s: Step) => s.doneBy === 'jobWorker' && !!s.jobWorker?.trim()

export interface JobWork {
  issued: number
  received: number
  rejected: number
  pending: number
}

/** Pending = Issued − Received − Rejected */
export function jobWorkPending(s: Pick<Step, 'issuedQty' | 'receipts'>): JobWork {
  const issued = s.issuedQty ?? 0
  const received = round2((s.receipts ?? []).reduce((sum, r) => sum + r.received, 0))
  const rejected = round2((s.receipts ?? []).reduce((sum, r) => sum + r.rejected, 0))
  return { issued, received, rejected, pending: round2(issued - received - rejected) }
}

/** Whole days between two dates (YYYY-MM-DD…) */
export const daysBetween = (from: string, to: string) =>
  Math.max(0, Math.floor((Date.parse(to.slice(0, 10)) - Date.parse(from.slice(0, 10))) / 86_400_000))

export interface JobWorkerStage {
  production: Production
  step: Step
  work: JobWork
}

export interface JobWorkerTotals extends JobWork {
  name: string
  stages: JobWorkerStage[]
  /** days since the oldest stage with pieces still pending was sent (0 if none pending) */
  oldestPendingDays: number
}

/** Per job worker: totals over running productions (case-insensitive names) */
export function jobWorkerTotals(db: DB, today: string): JobWorkerTotals[] {
  const map = new Map<string, JobWorkerTotals>()
  for (const p of db.productions) {
    if (p.closedAt) continue
    for (const s of p.steps) {
      if (!isJobWork(s) || s.status === 'not_started') continue
      const key = s.jobWorker!.trim().toLowerCase()
      const g = map.get(key) ?? { name: s.jobWorker!.trim(), issued: 0, received: 0, rejected: 0, pending: 0, stages: [], oldestPendingDays: 0 }
      const work = jobWorkPending(s)
      g.issued += work.issued
      g.received += work.received
      g.rejected += work.rejected
      g.pending += work.pending
      if (work.pending > 0 && s.sentAt) g.oldestPendingDays = Math.max(g.oldestPendingDays, daysBetween(s.sentAt, today))
      g.stages.push({ production: p, step: s, work })
      map.set(key, g)
    }
  }
  return [...map.values()]
    .map((g) => ({ ...g, issued: round2(g.issued), received: round2(g.received), rejected: round2(g.rejected), pending: round2(g.pending) }))
    .sort((a, b) => b.pending - a.pending || a.name.localeCompare(b.name))
}

/** Every job worker name used before */
export const jobWorkerNames = (db: DB) =>
  withUsed([], db.productions.flatMap((p) => p.steps.map((s) => (s.doneBy === 'jobWorker' ? s.jobWorker : undefined))))

/* ================= D. Finished Goods Control ================= */

/** Sizes from the cutting master's lay marking, e.g. "38-40-42-44" or "M-L-XL" */
export function cuttingSizes(p: Production): string[] {
  const lay = stepOf(p, 'cutting')?.form?.laySize ?? ''
  return lay
    .split(/[-,/\s]+/)
    .map((x) => x.trim())
    .filter(Boolean)
}

export const gridTotal = (grid: PackedCell[] = []) => round2(grid.reduce((s, c) => s + c.pcs, 0))

/** Pieces per size over all colours, in first-seen order */
export function gridBySize(grid: PackedCell[] = []): { size: string; pcs: number }[] {
  const out: { size: string; pcs: number }[] = []
  for (const c of grid) {
    const r = out.find((x) => x.size === c.size)
    if (r) r.pcs += c.pcs
    else out.push({ size: c.size, pcs: c.pcs })
  }
  return out
}

/** Sort sizes: numbers by value, then letter sizes in garment order, then the rest */
const LETTER = ['XXS', 'XS', 'S', 'M', 'L', 'XL', 'XXL', '2XL', 'XXXL', '3XL', '4XL', '5XL']
export function sortSizes(sizes: string[]): string[] {
  const rank = (x: string) => {
    const n = Number(x)
    if (Number.isFinite(n) && x.trim() !== '') return [0, n]
    const i = LETTER.indexOf(x.toUpperCase())
    return i >= 0 ? [1, i] : [2, 0]
  }
  return [...sizes].sort((a, b) => {
    const [ga, va] = rank(a)
    const [gb, vb] = rank(b)
    return ga - gb || va - vb || a.localeCompare(b)
  })
}

export interface FinishedMove {
  production: Production
  /** pcs per size */
  packed: Record<string, number>
  dispatched: Record<string, number>
  packedAt?: string
  dispatchedAt?: string
}

export interface FinishedRow {
  key: string
  style: string
  colour: string
  /** pcs per size */
  packed: Record<string, number>
  dispatched: Record<string, number>
  inHand: Record<string, number>
  moves: FinishedMove[]
}

const styleLabel = (p: Production) => [p.style.styleName, p.style.styleId].filter((x) => x?.trim()).join(' / ')

/** Colour / size used for pieces packed before the colour & size grid existed */
export const NOT_SPLIT = 'Not split'

/** Stock comes in when Packing is confirmed, and goes out (all of it) when Dispatching is confirmed */
export function finishedGoods(db: DB): FinishedRow[] {
  const map = new Map<string, FinishedRow>()
  for (const p of db.productions) {
    const pack = stepOf(p, 'packing')
    if (!pack || pack.status !== 'confirmed') continue
    // Packing confirmed before the grid existed: count its Production QTY as one unsplit line.
    const grid = pack.packedGrid?.length ? pack.packedGrid : [{ colour: NOT_SPLIT, size: NOT_SPLIT, pcs: toNum(pack.form?.prodQty ?? 0) }]
    const dispatched = stepOf(p, 'dispatch')?.status === 'confirmed'
    const style = styleLabel(p)
    for (const c of grid) {
      if (!c.pcs) continue
      const key = `${style.toLowerCase()}|${c.colour.trim().toLowerCase()}`
      const row = map.get(key) ?? { key, style, colour: c.colour.trim(), packed: {}, dispatched: {}, inHand: {}, moves: [] }
      row.packed[c.size] = (row.packed[c.size] ?? 0) + c.pcs
      if (dispatched) row.dispatched[c.size] = (row.dispatched[c.size] ?? 0) + c.pcs
      let mv = row.moves.find((m) => m.production.id === p.id)
      if (!mv) {
        mv = { production: p, packed: {}, dispatched: {}, packedAt: pack.confirmedAt, dispatchedAt: dispatched ? stepOf(p, 'dispatch')!.confirmedAt : undefined }
        row.moves.push(mv)
      }
      mv.packed[c.size] = (mv.packed[c.size] ?? 0) + c.pcs
      if (dispatched) mv.dispatched[c.size] = (mv.dispatched[c.size] ?? 0) + c.pcs
      map.set(key, row)
    }
  }
  return [...map.values()]
    .map((r) => {
      for (const size of Object.keys(r.packed)) r.inHand[size] = round2(r.packed[size] - (r.dispatched[size] ?? 0))
      r.moves.sort((a, b) => (b.packedAt ?? '').localeCompare(a.packedAt ?? ''))
      return r
    })
    .sort((a, b) => a.style.localeCompare(b.style) || a.colour.localeCompare(b.colour))
}

/** Pieces in hand for one style + colour + size */
export function finishedQty(db: DB, style: string, colour: string, size: string): number {
  const row = finishedGoods(db).find((r) => r.style.toLowerCase() === style.toLowerCase() && r.colour.toLowerCase() === colour.toLowerCase())
  return row?.inHand[size] ?? 0
}

export const sumOf = (rec: Record<string, number>) => round2(Object.values(rec).reduce((s, n) => s + n, 0))

/* ================= E. Production Costing ================= */

/** ₹ for one charge row: per piece × pieces, or the total as typed */
export const chargeTotal = (c: Charge | undefined, pieces: number) => (!c ? 0 : round2(c.mode === 'perPiece' ? c.amount * pieces : c.amount))

/** Pieces made: Packing's Production QTY, else the last confirmed stage's, else Order Qty (estimate) */
export function finalPieces(p: Production): { qty: number; estimate: boolean } {
  const pack = stepOf(p, 'packing')
  if (pack?.status === 'confirmed' && pack.form) return { qty: toNum(pack.form.prodQty), estimate: false }
  const last = lastConfirmedQty(p)
  if (last != null) return { qty: last, estimate: false }
  return { qty: p.orderQty || 0, estimate: true }
}

export interface CostBreakdown {
  avgRate: number
  issued: number
  returned: number
  wastage: number
  fabric: number
  wastageCost: number
  accessories: number
  charges: Record<ChargeKey, number>
  /** pieces a "₹ per piece" charge is multiplied by (Order Qty, else final pieces) */
  chargePieces: number
  total: number
  finalPieces: number
  /** final pieces is still Order Qty */
  piecesEstimate: boolean
  /** total ÷ final pieces, 0 if no pieces */
  perPiece: number
}

/**
 * Fabric cost = (Issued − Returned − Wastage) × average rate
 * Wastage cost = Wastage × average rate
 * Total = fabric + wastage + accessories (BOM) + the 4 charges
 */
export function costBreakdown(db: DB, p: Production): CostBreakdown {
  const t = totals(piecesOf(db, p).map((r) => r.piece))
  const returned = fabricReturned(p)
  const wastage = fabricWastage(p)
  const fabric = round2((t.qty - returned - wastage) * t.avg)
  const wastageCost = round2(wastage * t.avg)
  const accessories = bomTotal(p)
  const fp = finalPieces(p)
  const chargePieces = p.orderQty || fp.qty
  const ch = p.charges
  const charges = {
    cutting: chargeTotal(ch?.cutting, chargePieces),
    stitching: chargeTotal(ch?.stitching, chargePieces),
    finishing: chargeTotal(ch?.finishing, chargePieces),
    packing: chargeTotal(ch?.packing, chargePieces),
  }
  const total = round2(fabric + wastageCost + accessories + charges.cutting + charges.stitching + charges.finishing + charges.packing)
  return {
    avgRate: t.avg,
    issued: t.qty,
    returned,
    wastage,
    fabric,
    wastageCost,
    accessories,
    charges,
    chargePieces,
    total,
    finalPieces: fp.qty,
    piecesEstimate: fp.estimate,
    perPiece: costPerPiece(total, fp.qty),
  }
}

export const costPerPiece = (total: number, pieces: number) => (pieces > 0 ? round2(total / pieces) : 0)
