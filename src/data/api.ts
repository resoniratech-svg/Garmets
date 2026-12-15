// All changes to the data go through these functions. Each one takes a working
// copy of the database and changes it. To move to a real backend, replace these
// with API calls that do the same thing on the server.
import { emptyCharges, UNIT_IDS, unitInfo } from './constants'
import { canReturnBalance, gridTotal, isJobWork, jobWorkPending, nextIssueNo, rawMaterial, sendOptions, stepOf, styleCode, totals, piecesOf, usesOfStyle } from './derived'
import { finYear, nowStamp, num, round2, todayISO } from './format'
import type { BomRow, Charges, DB, DoneBy, PackedCell, SlipSettings, Step, StyleMaster, Inward, Measure, PieceRef, PieceType, Production, StyleDetails, UnitId, WorkForm } from './types'

export const uid = () => Math.random().toString(36).slice(2, 10)

/** A new, not-started stage */
export const newStep = (unit: UnitId): Step => ({ unit, status: 'not_started', sendBacks: 0, doneBy: 'own', receipts: [] })

export const nextInwardNo = (db: DB) => `KNR${db.nextInward}/${finYear(todayISO())}`
export const nextProductionNo = (db: DB) => `P-${String(db.nextProduction).padStart(4, '0')}`

function getProduction(db: DB, id: string): Production {
  const p = db.productions.find((x) => x.id === id)
  if (!p) throw new Error('Production not found')
  if (p.closedAt) throw new Error(`${p.no} is closed`)
  return p
}

export interface InwardInput {
  no: string
  date: string
  supplier: string
  billNo: string
  billDate: string
  fabric: string
  measure: Measure
  billQty: number
  rate: number
  billAmount: number
  lrNo: string
  transport: string
  location: string
  bookingDate: string
  bags: string
  pieces: { type: PieceType; qty: number; rate: number }[]
}

export function addInward(db: DB, input: InwardInput): Inward {
  if (!input.supplier.trim()) throw new Error('Enter the supplier')
  if (!input.fabric.trim()) throw new Error('Enter the fabric name')
  if (input.pieces.length === 0) throw new Error('Add at least one piece')
  const inward: Inward = {
    ...input,
    id: uid(),
    createdAt: nowStamp(),
    pieces: input.pieces.map((p, i) => ({ ...p, id: uid(), sno: i + 1 })),
  }
  db.inwards.unshift(inward)
  db.nextInward++
  return inward
}

export interface ProductionInput {
  measure: Measure
  pieceRefs: PieceRef[]
  style: StyleDetails
  bom: Omit<BomRow, 'id'>[]
  units: UnitId[]
  orderQty: number
  fabricPerPiece: number
  charges?: Charges
}

export function createProduction(db: DB, input: ProductionInput): Production {
  if (input.pieceRefs.length === 0) throw new Error('Select at least one piece')
  if (!input.style.styleName.trim()) throw new Error('Enter the style name')
  if (!(input.orderQty > 0) || !Number.isInteger(input.orderQty)) throw new Error('Enter the order qty (whole pieces)')
  const pieces = input.pieceRefs.map((r) => {
    const inward = db.inwards.find((i) => i.id === r.inwardId)
    const piece = inward?.pieces.find((p) => p.id === r.pieceId)
    if (!inward || !piece) throw new Error('A selected piece was not found')
    if (piece.usedIn) throw new Error('A selected piece is already used in another production')
    if (inward.measure !== input.measure) throw new Error('Use Kg pieces only or Metre pieces only')
    return { piece, inward }
  })
  if (new Set(pieces.map((x) => x.inward.fabric.toLowerCase())).size > 1) throw new Error('Use one fabric only')
  const n = String(db.nextProduction).padStart(4, '0')
  const units = UNIT_IDS.filter((u) => u === 'dispatch' || input.units.includes(u))
  const p: Production = {
    id: uid(),
    no: `P-${n}`,
    miId: `MI${db.nextIssue}`,
    createdAt: nowStamp(),
    measure: input.measure,
    pieceRefs: input.pieceRefs,
    style: input.style,
    bom: input.bom.map((b) => ({ ...b, id: uid() })),
    steps: units.map(newStep),
    current: null,
    orderQty: input.orderQty,
    fabricPerPiece: input.fabricPerPiece > 0 ? input.fabricPerPiece : 0,
    charges: input.charges ?? emptyCharges(),
    balanceReturns: [],
  }
  pieces.forEach((x) => (x.piece.usedIn = p.id))
  db.productions.unshift(p)
  db.nextProduction++
  db.nextIssue++
  return p
}

export interface SendInput {
  issuedQty: number
  doneBy: DoneBy
  jobWorker?: string
}

export function sendToUnit(db: DB, productionId: string, unit: UnitId, send?: SendInput): Production {
  const p = getProduction(db, productionId)
  if (send) {
    if (!(send.issuedQty > 0) || !Number.isInteger(send.issuedQty)) throw new Error('Enter the issued qty (whole pieces)')
    if (send.doneBy === 'jobWorker' && !send.jobWorker?.trim()) throw new Error("Enter the job worker's name")
  }
  if (p.current) throw new Error(`${p.no} is still at ${unitInfo(p.current).name}`)
  const opt = sendOptions(p).find((o) => o.unit === unit)
  if (!opt) throw new Error(`${unitInfo(unit).name} is not on the job card or is already done`)
  if (!opt.allowed) throw new Error(opt.reason)
  // going straight to Dispatching drops the stages not sent yet
  if (opt.skips?.length) p.steps = p.steps.filter((s) => !opt.skips!.includes(s.unit))
  const step = stepOf(p, unit)!
  step.issueNo = nextIssueNo(p)
  if (send) {
    step.issuedQty = send.issuedQty
    step.doneBy = send.doneBy
    step.jobWorker = send.doneBy === 'jobWorker' ? send.jobWorker!.trim() : undefined
  }
  step.receipts = step.receipts ?? []
  step.status = 'sent'
  step.sentAt = nowStamp()
  p.current = unit
  return p
}

function unitStep(db: DB, productionId: string, unit: UnitId) {
  const p = getProduction(db, productionId)
  const step = stepOf(p, unit)
  if (!step || p.current !== unit) throw new Error(`${p.no} is not with ${unitInfo(unit).name}`)
  return { p, step }
}

export function receive(db: DB, productionId: string, unit: UnitId) {
  const { step } = unitStep(db, productionId, unit)
  if (step.status !== 'sent') throw new Error('Already received')
  step.status = 'received'
  step.receivedAt = nowStamp()
}

/** Packed grid total must equal Production QTY */
export function checkPackedGrid(grid: PackedCell[], prodQty: string) {
  const total = gridTotal(grid)
  const want = Number(prodQty) || 0
  if (round2(total) !== round2(want)) throw new Error(`Colour & size total ${num(total)} ≠ Production QTY ${num(want)}`)
}

export function submitWork(db: DB, productionId: string, unit: UnitId, form: WorkForm, packedGrid?: PackedCell[]) {
  const { step } = unitStep(db, productionId, unit)
  if (step.status !== 'received') throw new Error('Receive the production first')
  if (!form.prodQty.trim()) throw new Error('Production QTY is required')
  if (isJobWork(step)) {
    const w = jobWorkPending(step)
    if (w.pending > 0) throw new Error(`${num(w.pending)} pcs still pending`)
  }
  if (unit === 'packing') {
    const grid = (packedGrid ?? []).filter((c) => c.colour.trim() && c.size.trim() && c.pcs > 0)
    checkPackedGrid(grid, form.prodQty)
    step.packedGrid = grid.map((c) => ({ colour: c.colour.trim(), size: c.size.trim(), pcs: c.pcs }))
  }
  step.form = { ...form }
  step.status = 'submitted'
  step.submittedAt = nowStamp()
  step.note = undefined
}

/** Owner confirms the current unit's submission. Confirming Dispatching closes the production. */
export function confirmStep(db: DB, productionId: string, pendingReason?: string): Production {
  const p = getProduction(db, productionId)
  const step = p.current && stepOf(p, p.current)
  if (!step || step.status !== 'submitted') throw new Error('Nothing to confirm')
  if (isJobWork(step) && jobWorkPending(step).pending > 0) {
    if (!pendingReason?.trim()) throw new Error('Write why you confirm with pieces still pending')
    step.pendingReason = pendingReason.trim()
  }
  step.status = 'confirmed'
  step.confirmedAt = nowStamp()
  p.current = null
  if (step.unit === 'dispatch') p.closedAt = step.confirmedAt
  return p
}

export function sendBack(db: DB, productionId: string, note: string): Production {
  if (!note.trim()) throw new Error('Write a note for the unit')
  const p = getProduction(db, productionId)
  const step = p.current && stepOf(p, p.current)
  if (!step || step.status !== 'submitted') throw new Error('Nothing to send back')
  step.status = 'received'
  step.note = note.trim()
  step.sendBacks++
  return p
}

/** Owner adds or removes stages that have not been sent yet. Dispatching always stays last. */
export function setStages(db: DB, productionId: string, units: UnitId[]): Production {
  const p = getProduction(db, productionId)
  if (p.closedAt) throw new Error(`${p.no} is closed`)
  const keep = (u: UnitId) => u === 'dispatch' || units.includes(u) || stepOf(p, u)?.status !== 'not_started'
  p.steps = UNIT_IDS.filter((u) => (stepOf(p, u) ? keep(u) : units.includes(u))).map(
    (u) => stepOf(p, u) ?? newStep(u),
  )
  return p
}

export function saveSlip(db: DB, productionId: string, slip: SlipSettings): Production {
  const p = getProduction(db, productionId)
  p.slip = { ...slip, sizes: slip.sizes.filter((r) => r.size.trim()).map((r) => ({ size: r.size.trim(), pcs: r.pcs.trim() })) }
  return p
}

/* ---------- Job work receipts ---------- */

export interface ReceiptInput {
  date: string
  received: number
  rejected: number
  note?: string
}

/** Goods back from a job worker. Received + Rejected can't go over Issued. */
export function recordReceipt(db: DB, productionId: string, unit: UnitId, r: ReceiptInput) {
  const p = getProduction(db, productionId)
  const step = stepOf(p, unit)
  if (!step || !isJobWork(step)) throw new Error('This stage is not with a job worker')
  if (step.status !== 'sent' && step.status !== 'received') throw new Error('This stage is already submitted')
  if (!(r.received >= 0) || !(r.rejected >= 0) || r.received + r.rejected <= 0) throw new Error('Enter the received or rejected qty')
  if (!Number.isInteger(r.received) || !Number.isInteger(r.rejected)) throw new Error('Use whole pieces')
  const w = jobWorkPending(step)
  if (r.received + r.rejected > w.pending) throw new Error('More than issued')
  step.receipts = [...(step.receipts ?? []), { id: uid(), date: r.date || todayISO(), received: r.received, rejected: r.rejected, note: r.note?.trim() || undefined }]
  return jobWorkPending(step)
}

/* ---------- Fabric balance back to stock ---------- */

/** Puts left-over fabric back in stock as a new piece, at the production's average rate */
export function returnBalance(db: DB, productionId: string, qty: number, type: PieceType) {
  const p = db.productions.find((x) => x.id === productionId)
  if (!p) throw new Error('Production not found')
  if (!canReturnBalance(db, p)) throw new Error('Nothing to return yet')
  const bal = rawMaterial(db, p).balance
  const q = round2(qty)
  if (!(q > 0)) throw new Error('Enter the qty to return')
  if (q > bal) throw new Error(`Only ${num(bal)} left to return`)
  const used = piecesOf(db, p)
  if (!used.length) throw new Error('This production has no fabric')
  const rate = round2(totals(used.map((r) => r.piece)).avg)
  const first = used[0].inward
  const pieceId = uid()
  const date = todayISO()
  const n = (p.balanceReturns?.length ?? 0) + 1
  const inward: Inward = {
    id: uid(),
    no: `RET/${p.no}/${n}`,
    date,
    supplier: `Balance from ${p.no}`,
    billNo: '',
    billDate: date,
    fabric: first.fabric.trim(),
    measure: p.measure,
    billQty: q,
    rate,
    billAmount: round2(q * rate),
    pieces: [{ id: pieceId, sno: 1, type, qty: q, rate, source: { kind: 'balanceReturn', productionId: p.id } }],
    createdAt: nowStamp(),
    kind: 'balanceReturn',
    productionId: p.id,
  }
  db.inwards.unshift(inward)
  p.balanceReturns = [...(p.balanceReturns ?? []), { date, qty: q, pieceId }]
  return q
}

/* ---------- Costing ---------- */

export function saveCharges(db: DB, productionId: string, charges: Charges) {
  const p = getProduction(db, productionId)
  for (const c of Object.values(charges)) if (!(c.amount >= 0)) throw new Error('Charges must be 0 or more')
  p.charges = structuredClone(charges)
  return p
}

export type StyleInput = Omit<StyleMaster, 'id' | 'createdAt'>

const cleanStyle = (x: StyleInput): StyleInput => ({
  styleName: x.styleName.trim(),
  styleNo: x.styleNo.trim(),
  styleNoRevised: x.styleNoRevised.trim(),
  product: x.product.trim(),
  sleeves: x.sleeves.trim(),
  fabric: x.fabric.trim(),
  pattern: x.pattern.trim(),
  status: x.status.trim(),
  boxMode: (x.boxMode ?? '').replace(/[^0-9]/g, ''),
  fabricPerPiece: x.fabricPerPiece && x.fabricPerPiece > 0 ? x.fabricPerPiece : undefined,
  fabricPerPieceUnit: x.fabricPerPiece && x.fabricPerPiece > 0 ? (x.fabricPerPieceUnit ?? 'kg') : undefined,
})

/** Add a style (no id) or change one */
export function saveStyle(db: DB, input: StyleInput, id?: string): StyleMaster {
  const x = cleanStyle(input)
  if (!x.styleNo && !x.styleName) throw new Error('Enter the Style No')
  if (id) {
    const st = db.styles.find((s) => s.id === id)
    if (!st) throw new Error('Style not found')
    Object.assign(st, x)
    return st
  }
  const st: StyleMaster = { ...x, id: uid(), createdAt: nowStamp() }
  db.styles.push(st)
  return st
}

export function deleteStyle(db: DB, id: string) {
  const st = db.styles.find((s) => s.id === id)
  if (!st) throw new Error('Style not found')
  if (usesOfStyle(db, st).length) throw new Error('This style is used in productions. Set its status to Close instead.')
  db.styles = db.styles.filter((s) => s.id !== id)
}

/** Rows pasted from the sheet. Same Style No + Pattern updates that row, otherwise adds a new one. */
export function importStyles(db: DB, rows: StyleInput[]): { added: number; updated: number } {
  let added = 0
  let updated = 0
  for (const r of rows.map(cleanStyle)) {
    if (!r.styleNo && !r.styleName) continue
    const same = db.styles.find(
      (s) => styleCode(s) === styleCode(r) && s.pattern.toLowerCase() === r.pattern.toLowerCase(),
    )
    if (same) {
      Object.assign(same, r)
      updated++
    } else {
      db.styles.push({ ...r, id: uid(), createdAt: nowStamp() })
      added++
    }
  }
  return { added, updated }
}
