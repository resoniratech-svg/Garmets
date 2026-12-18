// All changes to the data go through these functions. Each one takes a working
// copy of the database and changes it. To move to a real backend, replace these
// with API calls that do the same thing on the server.
import { CHARGE_KEYS, emptyCharges, UNIT_IDS, unitInfo } from './constants'
import {
  canReturnBalance,
  gridTotal,
  inwardFabricOfPiece,
  inwardUnit,
  isJobWork,
  jobWorkPending,
  nextIssueNo,
  pieceAvailable,
  pieceUsed,
  piecesOf,
  productionTakes,
  rawMaterial,
  sendOptions,
  stepOf,
  styleCode,
  totals,
  usesOfStyle,
} from './derived'
import { finYear, nowStamp, num, round2, todayISO } from './format'
import type {
  BomRow,
  Charges,
  DB,
  DoneBy,
  Inward,
  InwardFabric,
  ManufacturingMethod,
  Measure,
  PackedCell,
  PieceType,
  ProcessChargeConfig,
  Production,
  ProductionType,
  RawMaterialItem,
  SizeGroup,
  SlipSettings,
  Step,
  StyleDetails,
  StyleMaster,
  UnitId,
  WorkForm,
} from './types'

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
  grd: string
  no: string
  supplier: string
  supplierLocation: string
  transport: string
  lrNo: string
  lot?: number
  billNo: string
  billDate: string
  billAmount: number
  billUnit: Measure
  billQty: number
  fabrics: InwardFabric[]
  pieces: { id?: string; fabricId: string; type: PieceType; qty: number; parcelNo?: string; altQty?: number; altMeasure?: Measure; remarks?: string }[]
}

export function addInward(db: DB, input: InwardInput): Inward {
  if (!input.grd.trim()) throw new Error('Enter the Goods Received Date')
  if (!input.no.trim()) throw new Error('Enter the Inward No')
  if (!input.supplier.trim()) throw new Error('Enter the supplier')
  if (!(input.billQty > 0)) throw new Error('Enter the bill quantity')
  const fabrics = input.fabrics
    .map((f) => ({
      id: f.id || uid(),
      name: f.name.trim(),
      price: round2(f.price || 0),
      ...(f.colour?.trim() ? { colour: f.colour.trim() } : {}),
      ...(f.gsm?.trim() ? { gsm: f.gsm.trim() } : {}),
      ...(f.width?.trim() ? { width: f.width.trim() } : {}),
    }))
    .filter((f) => f.name)
  if (fabrics.length === 0) throw new Error('Add at least one fabric')
  if (input.pieces.length === 0) throw new Error('Add at least one piece')

  const pieces = input.pieces.map((p, i) => {
    const fab = fabrics.find((f) => f.id === p.fabricId)
    if (!fab) throw new Error(`Piece ${i + 1} needs a Particular (fabric)`)
    if (!(p.qty > 0)) throw new Error(`Piece ${i + 1} needs a quantity`)
    return {
      id: uid(),
      sno: i + 1,
      fabricId: fab.id,
      type: p.type,
      qty: round2(p.qty),
      usedQty: 0,
      rate: fab.price,
      ...(p.parcelNo?.trim() ? { parcelNo: p.parcelNo.trim() } : {}),
      ...(p.altQty && p.altQty > 0 ? { altQty: round2(p.altQty), altMeasure: p.altMeasure ?? (input.billUnit === 'kg' ? 'm' : 'kg') } : {}),
      ...(p.remarks?.trim() ? { remarks: p.remarks.trim() } : {}),
    }
  })

  const inward: Inward = {
    id: uid(),
    no: input.no.trim(),
    grd: input.grd,
    date: input.grd,
    supplier: input.supplier.trim(),
    supplierLocation: input.supplierLocation.trim() || undefined,
    transport: input.transport.trim() || undefined,
    lrNo: input.lrNo.trim() || undefined,
    lot: input.lot && input.lot > 0 ? Math.round(input.lot) : undefined,
    billNo: input.billNo.trim(),
    billDate: input.billDate,
    billAmount: round2(input.billAmount || 0),
    billUnit: input.billUnit,
    billQty: round2(input.billQty),
    fabrics,
    pieces,
    createdAt: nowStamp(),
    // legacy fields synced for convenience
    fabric: fabrics.map((f) => f.name).join(', '),
    measure: input.billUnit,
    rate: fabrics[0].price,
  }
  db.inwards.unshift(inward)
  db.nextInward++
  return inward
}

export function updateInward(db: DB, id: string, input: InwardInput): Inward {
  const existing = db.inwards.find((i) => i.id === id)
  if (!existing) throw new Error('Inward not found')
  if (!input.grd.trim()) throw new Error('Enter the Goods Received Date')
  if (!input.no.trim()) throw new Error('Enter the Inward No')
  if (!input.supplier.trim()) throw new Error('Enter the supplier')
  if (!(input.billQty > 0)) throw new Error('Enter the bill quantity')

  const curUnit = inwardUnit(existing)
  const anyUsed = existing.pieces.some((p) => pieceUsed(p) > 0.004 || Boolean(p.usedIn))
  if (anyUsed && input.billUnit !== curUnit) {
    throw new Error('Cannot change unit because pieces from this inward are already used in production.')
  }

  const fabrics = input.fabrics
    .map((f) => ({
      id: f.id || uid(),
      name: f.name.trim(),
      price: round2(f.price || 0),
      ...(f.colour?.trim() ? { colour: f.colour.trim() } : {}),
      ...(f.gsm?.trim() ? { gsm: f.gsm.trim() } : {}),
      ...(f.width?.trim() ? { width: f.width.trim() } : {}),
    }))
    .filter((f) => f.name)
  if (fabrics.length === 0) throw new Error('Add at least one fabric')
  if (input.pieces.length === 0) throw new Error('Add at least one piece')

  const prevById = new Map(existing.pieces.map((p) => [p.id, p]))
  const keptIds = new Set(input.pieces.map((p) => p.id).filter(Boolean))
  for (const prev of existing.pieces) {
    if ((pieceUsed(prev) > 0.004 || prev.usedIn) && !keptIds.has(prev.id)) {
      throw new Error(`Cannot remove piece #${prev.sno} because it is already used in production.`)
    }
  }

  const pieces = input.pieces.map((p, i) => {
    const fab = fabrics.find((f) => f.id === p.fabricId)
    if (!fab) throw new Error(`Piece ${i + 1} needs a Particular (fabric)`)
    if (!(p.qty > 0)) throw new Error(`Piece ${i + 1} needs a quantity`)
    const prev = p.id ? prevById.get(p.id) : undefined
    const used = prev ? pieceUsed(prev) : 0
    if (prev && round2(p.qty) < used - 0.004) {
      throw new Error(`Piece #${prev.sno} already used ${num(used)} ${curUnit} in production; quantity cannot be less.`)
    }
    return {
      id: prev?.id ?? p.id ?? uid(),
      sno: i + 1,
      fabricId: fab.id,
      type: p.type,
      qty: round2(p.qty),
      usedQty: prev?.usedQty ?? 0,
      ...(prev?.usedIn ? { usedIn: prev.usedIn } : {}),
      rate: fab.price,
      ...(p.parcelNo?.trim() ? { parcelNo: p.parcelNo.trim() } : {}),
      ...(p.altQty && p.altQty > 0 ? { altQty: round2(p.altQty), altMeasure: p.altMeasure ?? (input.billUnit === 'kg' ? 'm' : 'kg') } : {}),
      ...(p.remarks?.trim() ? { remarks: p.remarks.trim() } : {}),
    }
  })

  Object.assign(existing, {
    no: input.no.trim(),
    grd: input.grd,
    date: input.grd,
    supplier: input.supplier.trim(),
    supplierLocation: input.supplierLocation.trim() || undefined,
    transport: input.transport.trim() || undefined,
    lrNo: input.lrNo.trim() || undefined,
    lot: input.lot && input.lot > 0 ? Math.round(input.lot) : undefined,
    billNo: input.billNo.trim(),
    billDate: input.billDate,
    billAmount: round2(input.billAmount || 0),
    billUnit: input.billUnit,
    billQty: round2(input.billQty),
    fabrics,
    pieces,
    fabric: fabrics.map((f) => f.name).join(', '),
    measure: input.billUnit,
    rate: fabrics[0].price,
  })
  return existing
}

export function deleteInward(db: DB, id: string) {
  const existing = db.inwards.find((i) => i.id === id)
  if (!existing) throw new Error('Inward not found')
  const pieceIds = new Set(existing.pieces.map((p) => p.id))
  const usedInProd =
    existing.pieces.some((p) => pieceUsed(p) > 0.004 || Boolean(p.usedIn)) ||
    db.productions.some((pr) => productionTakes(db, pr).some((t) => t.inwardId === existing.id || pieceIds.has(t.pieceId)))
  if (usedInProd) {
    throw new Error('Cannot delete: fabric from this inward has already been used in production.')
  }
  db.inwards = db.inwards.filter((i) => i.id !== id)
}

export interface ProductionInput {
  no?: string
  productionType?: ProductionType
  manufacturingMethod?: ManufacturingMethod
  colour?: string
  sizeGroups?: SizeGroup[]
  measure: Measure
  takes: { inwardId: string; pieceId: string; qty: number }[]
  style: StyleDetails
  bom: Omit<BomRow, 'id'>[]
  charges?: Charges
  processCharges?: ProcessChargeConfig[]
  units: UnitId[]
}

export function createProduction(db: DB, input: ProductionInput): Production {
  if (input.takes.length === 0) throw new Error('Select at least one piece')
  if (!input.style.styleName.trim()) throw new Error('Enter the style name')

  const resolved = input.takes.map((t) => {
    const inward = db.inwards.find((i) => i.id === t.inwardId)
    const piece = inward?.pieces.find((p) => p.id === t.pieceId)
    if (!inward || !piece) throw new Error('A selected piece was not found')
    if (inwardUnit(inward) !== input.measure) throw new Error('Use Kgs pieces only or Meters pieces only')
    const avail = pieceAvailable(piece)
    const q = round2(t.qty)
    if (!(q > 0)) throw new Error('Taken quantity must be more than 0')
    if (q > avail + 0.004) throw new Error(`Only ${num(avail)} left on piece #${piece.sno}`)
    const fab = inwardFabricOfPiece(inward, piece)
    return { inward, piece, takeQty: Math.min(q, avail), fab }
  })

  if (new Set(resolved.map((x) => x.fab.name.trim().toLowerCase())).size > 1) {
    throw new Error('Use one fabric only')
  }

  const n = String(db.nextProduction).padStart(4, '0')
  const customNo = input.no?.trim()
  const units = UNIT_IDS.filter((u) => u === 'dispatch' || input.units.includes(u))
  const processCharges = normalizeProcessCharges(input.processCharges, input.charges, input.measure)
  const p: Production = {
    id: uid(),
    no: customNo || `P-${n}`,
    miId: `MI${db.nextIssue}`,
    createdAt: nowStamp(),
    productionType: input.productionType ?? (input.measure === 'm' ? 'woven' : 'knitted'),
    manufacturingMethod: input.manufacturingMethod ?? 'inHouse',
    ...(input.colour?.trim() ? { colour: input.colour.trim() } : {}),
    ...(input.sizeGroups?.length ? { sizeGroups: normalizeSizeGroups(input.sizeGroups) } : {}),
    measure: input.measure,
    takes: resolved.map((x) => ({
      inwardId: x.inward.id,
      pieceId: x.piece.id,
      qty: round2(x.takeQty),
      rate: x.fab.price || x.piece.rate,
    })),
    pieceRefs: resolved.map((x) => ({ inwardId: x.inward.id, pieceId: x.piece.id })),
    style: input.style,
    bom: normalizeBom(input.bom),
    steps: units.map(newStep),
    current: null,
    charges: syncFlatCharges(input.charges, processCharges),
    ...(processCharges ? { processCharges } : {}),
    balanceReturns: [],
  }

  for (const x of resolved) {
    const nextUsed = round2((x.piece.usedQty ?? 0) + x.takeQty)
    x.piece.usedQty = nextUsed >= x.piece.qty - 0.004 ? x.piece.qty : nextUsed
    if (x.piece.usedQty >= x.piece.qty) x.piece.usedIn = p.id
  }

  db.productions.unshift(p)
  db.nextProduction++
  db.nextIssue++
  return p
}

export interface SendInput {
  issuedQty?: number
  doneBy: DoneBy
  jobWorker?: string
}

export function sendToUnit(db: DB, productionId: string, unit: UnitId, send?: SendInput): Production {
  const p = getProduction(db, productionId)
  if (send) {
    const optionalQty = unit === 'cutting' && send.doneBy === 'own'
    if (send.issuedQty != null && send.issuedQty > 0) {
      if (!Number.isInteger(send.issuedQty)) throw new Error('Enter the issued qty (whole pieces)')
    } else if (!optionalQty) {
      throw new Error('Enter the issued qty (whole pieces)')
    }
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
    step.issuedQty = send.issuedQty && send.issuedQty > 0 ? send.issuedQty : undefined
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
  const goodQty = Number(form.prodQty) || 0
  const rejectedQty = Number(form.rejectedQty ?? '') || 0
  const receivedQty = Number(form.receivedQty ?? '') || step.issuedQty || 0
  if (goodQty < 0 || rejectedQty < 0) throw new Error('Quantities must be 0 or more')
  if (unit !== 'cutting' && receivedQty > 0 && goodQty + rejectedQty > receivedQty) {
    throw new Error(`Completed (${num(goodQty)}) + Rejected (${num(rejectedQty)}) exceeds Received (${num(receivedQty)})`)
  }
  if (isJobWork(step)) {
    const w = jobWorkPending(step)
    if (w.pending > 0) throw new Error(`${num(w.pending)} pcs still pending`)
  }
  if (unit === 'packing') {
    const grid = (packedGrid ?? []).filter((c) => c.colour.trim() && c.size.trim() && c.pcs > 0)
    checkPackedGrid(grid, form.prodQty)
    step.packedGrid = grid.map((c) => ({ colour: c.colour.trim(), size: c.size.trim(), pcs: c.pcs }))
  }
  const normalizedForm: WorkForm = { ...form }
  if (unit === 'cutting' && form.scrapWastage != null && form.scrapWastage !== '') {
    normalizedForm.wastage = form.scrapWastage
  }
  step.form = normalizedForm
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
  p.steps = UNIT_IDS.filter((u) => (stepOf(p, u) ? keep(u) : units.includes(u))).map((u) => stepOf(p, u) ?? newStep(u))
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
  const rate = round2(totals(used.map((r) => ({ qty: r.takenQty, rate: r.rate }))).avg)
  const firstInward = used[0].inward
  const firstFab = inwardFabricOfPiece(firstInward, used[0].piece)
  const pieceId = uid()
  const fabId = uid()
  const date = todayISO()
  const n = (p.balanceReturns?.length ?? 0) + 1
  const inward: Inward = {
    id: uid(),
    no: `RET/${p.no}/${n}`,
    grd: date,
    date,
    supplier: `Balance from ${p.no}`,
    billNo: '',
    billDate: date,
    billUnit: p.measure,
    billQty: q,
    billAmount: round2(q * rate),
    fabrics: [{ id: fabId, name: firstFab.name.trim(), price: rate }],
    pieces: [{ id: pieceId, sno: 1, fabricId: fabId, type, qty: q, usedQty: 0, rate, source: { kind: 'balanceReturn', productionId: p.id } }],
    createdAt: nowStamp(),
    kind: 'balanceReturn',
    productionId: p.id,
    fabric: firstFab.name.trim(),
    measure: p.measure,
    rate,
  }
  db.inwards.unshift(inward)
  p.balanceReturns = [...(p.balanceReturns ?? []), { date, qty: q, pieceId }]
  return q
}

/* ---------- Costing: BOM & Charges ---------- */

export function normalizeCharges(c?: Partial<Charges>): Charges {
  const out = emptyCharges()
  if (!c) return out
  for (const k of CHARGE_KEYS) {
    const v = Number(c[k] ?? 0)
    out[k] = Number.isFinite(v) && v >= 0 ? round2(v) : 0
  }
  return out
}

export function normalizeSizeGroups(groups?: SizeGroup[]): SizeGroup[] {
  return (groups ?? [])
    .filter((g) => g.label.trim() || g.sizes.length > 0)
    .map((g) => ({
      id: g.id || uid(),
      label: g.label.trim() || g.sizes.join('/'),
      sizes: g.sizes.map((s) => s.trim()).filter(Boolean),
      fabricPerPiece: g.fabricPerPiece >= 0 ? g.fabricPerPiece : 0,
      ...(g.makingRate != null && g.makingRate >= 0 ? { makingRate: round2(g.makingRate) } : {}),
    }))
}

export function normalizeProcessCharges(
  list?: ProcessChargeConfig[],
  fallbackCharges?: Partial<Charges>,
  measure?: Measure,
): ProcessChargeConfig[] | undefined {
  if (!list?.length) return undefined
  return CHARGE_KEYS.map((key) => {
    const found = list.find((x) => x.key === key)
    const basis = found?.basis ?? 'per_piece'
    const rate = found ? (Number.isFinite(found.rate) && found.rate >= 0 ? round2(found.rate) : 0) : round2(fallbackCharges?.[key] ?? 0)
    if (found?.enabled !== false && rate > 0 && measure) {
      if (basis === 'per_kg' && measure !== 'kg') throw new Error(`Cannot use Per KG charge on a Meter production (${key})`)
      if (basis === 'per_m' && measure !== 'm') throw new Error(`Cannot use Per Meter charge on a KG production (${key})`)
    }
    return {
      key,
      enabled: found ? found.enabled : true,
      rate,
      basis,
      doneBy: found?.doneBy ?? 'own',
      ...(found?.vendor?.trim() ? { vendor: found.vendor.trim() } : {}),
      ...(found?.effectiveDate?.trim() ? { effectiveDate: found.effectiveDate.trim() } : {}),
    }
  })
}

function syncFlatCharges(charges?: Partial<Charges>, processCharges?: ProcessChargeConfig[]): Charges {
  if (!processCharges?.length) return normalizeCharges(charges)
  const out = emptyCharges()
  for (const pc of processCharges) {
    out[pc.key] = pc.enabled && pc.basis === 'per_piece' ? pc.rate : round2(charges?.[pc.key] ?? 0)
  }
  return out
}

export function normalizeBom(rows?: (Omit<BomRow, 'id'> & { id?: string })[]): BomRow[] {
  return (rows ?? [])
    .filter((b) => b.item.trim())
    .map((b) => ({
      id: b.id || uid(),
      item: b.item.trim(),
      qtyPerPiece: b.qtyPerPiece >= 0 ? b.qtyPerPiece : 0,
      unit: b.unit.trim() || 'pcs',
      rate: b.rate >= 0 ? b.rate : 0,
      ...(b.consumeUnit?.trim() ? { consumeUnit: b.consumeUnit.trim() } : {}),
      ...(b.conversionFactor && b.conversionFactor > 0 ? { conversionFactor: b.conversionFactor } : {}),
      ...(b.availableStock != null && b.availableStock >= 0 ? { availableStock: b.availableStock } : {}),
    }))
}

export function saveCharges(db: DB, productionId: string, charges: Charges) {
  const p = getProduction(db, productionId)
  for (const k of CHARGE_KEYS) if (!(charges[k] >= 0)) throw new Error('Charges must be 0 or more')
  p.charges = normalizeCharges(charges)
  return p
}

export function saveBomAndCharges(
  db: DB,
  productionId: string,
  bom: Omit<BomRow, 'id'>[] | BomRow[],
  charges: Charges,
  processCharges?: ProcessChargeConfig[],
) {
  const p = getProduction(db, productionId)
  if (bom.some((b) => !b.item.trim() && (b.qtyPerPiece > 0 || b.rate > 0))) {
    throw new Error('Every BOM row needs an item name')
  }
  for (const k of CHARGE_KEYS) if (!(charges[k] >= 0)) throw new Error('Charges must be 0 or more')
  const normProc = normalizeProcessCharges(processCharges, charges, p.measure)
  p.bom = normalizeBom(bom)
  p.charges = syncFlatCharges(charges, normProc)
  if (normProc) p.processCharges = normProc
  return p
}

export type StyleInput = Omit<StyleMaster, 'id' | 'createdAt'>

const cleanStyle = (x: StyleInput): StyleInput => {
  const processCharges = normalizeProcessCharges(x.processCharges, x.charges)
  return {
    styleName: x.styleName.trim(),
    styleNo: x.styleNo.trim(),
    styleNoRevised: x.styleNoRevised.trim(),
    product: x.product.trim(),
    sleeves: x.sleeves.trim(),
    fabric: x.fabric.trim(),
    ...(x.colour?.trim() ? { colour: x.colour.trim() } : {}),
    ...(x.gsm?.trim() ? { gsm: x.gsm.trim() } : {}),
    ...(x.width?.trim() ? { width: x.width.trim() } : {}),
    pattern: x.pattern.trim(),
    status: x.status.trim(),
    boxMode: (x.boxMode ?? '').replace(/[^0-9]/g, ''),
    fabricPerPiece: x.fabricPerPiece && x.fabricPerPiece > 0 ? x.fabricPerPiece : undefined,
    fabricPerPieceUnit: x.fabricPerPiece && x.fabricPerPiece > 0 ? (x.fabricPerPieceUnit ?? 'kg') : undefined,
    ...(x.defaultMethod ? { defaultMethod: x.defaultMethod } : {}),
    ...(x.inHousePerPiece && x.inHousePerPiece > 0 ? { inHousePerPiece: x.inHousePerPiece } : {}),
    ...(x.outsidePerPiece && x.outsidePerPiece > 0 ? { outsidePerPiece: x.outsidePerPiece } : {}),
    ...(x.sizeGroups?.length ? { sizeGroups: normalizeSizeGroups(x.sizeGroups) } : {}),
    ...(x.applicableUnits?.length ? { applicableUnits: x.applicableUnits } : {}),
    bom: normalizeBom(x.bom),
    charges: syncFlatCharges(x.charges, processCharges),
    ...(processCharges ? { processCharges } : {}),
  }
}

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

export function saveMaterial(db: DB, input: Omit<RawMaterialItem, 'id'>, id?: string): RawMaterialItem {
  const name = input.name.trim()
  if (!name) throw new Error('Enter material name')
  if (!(input.rate >= 0)) throw new Error('Rate must be 0 or more')
  const list = (db.materials ??= [])
  const clean: Omit<RawMaterialItem, 'id'> = {
    name,
    unit: input.unit.trim() || 'pcs',
    rate: round2(input.rate),
    ...(input.stockQty != null && input.stockQty >= 0 ? { stockQty: round2(input.stockQty) } : {}),
  }
  if (id) {
    const existing = list.find((m) => m.id === id)
    if (!existing) throw new Error('Material not found')
    Object.assign(existing, clean)
    return existing
  }
  const existingByName = list.find((m) => m.name.toLowerCase() === name.toLowerCase())
  if (existingByName) {
    Object.assign(existingByName, clean)
    return existingByName
  }
  const item: RawMaterialItem = { id: uid(), ...clean }
  list.push(item)
  return item
}

export function deleteMaterial(db: DB, id: string) {
  db.materials = (db.materials ?? []).filter((m) => m.id !== id)
}

export type SheetStyleInput = Omit<StyleInput, 'bom' | 'charges'> & { bom?: BomRow[]; charges?: Charges }

/** Rows pasted from the sheet. Same Style No + Pattern updates that row, otherwise adds a new one. */
export function importStyles(db: DB, rows: SheetStyleInput[]): { added: number; updated: number } {
  let added = 0
  let updated = 0
  for (const raw of rows) {
    if (!raw.styleNo.trim() && !raw.styleName.trim()) continue
    const existing = db.styles.find(
      (s) => styleCode(s) === styleCode(raw) && s.pattern.toLowerCase() === raw.pattern.trim().toLowerCase(),
    )
    const cleaned = cleanStyle({
      ...raw,
      bom: raw.bom ?? existing?.bom ?? [],
      charges: raw.charges ?? existing?.charges ?? emptyCharges(),
    })
    if (existing) {
      Object.assign(existing, cleaned)
      updated++
    } else {
      db.styles.push({ ...cleaned, id: uid(), createdAt: nowStamp() })
      added++
    }
  }
  return { added, updated }
}
