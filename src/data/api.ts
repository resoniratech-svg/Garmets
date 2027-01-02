// All changes to the data go through these functions. Each one takes a working
// copy of the database and changes it. To move to a real backend, replace these
// with API calls that do the same thing on the server.
import { allSectionOrder, CHARGE_KEYS, chargeKeyUnit, chargeLabel, emptyCharges, unitChargeKey, unitInfo } from './constants'
import {
  canReturnBalance,
  cuttingEntriesOf,
  cuttingEntryRawMaterial,
  gridTotal,
  inwardFabricOfPiece,
  inwardUnit,
  isJobWork,
  jobWorkPending,
  nextIssueNo,
  pieceAvailable,
  pieceUnit,
  pieceUsed,
  piecesOf,
  round3,
  productionTakes,
  rawMaterial,
  sendOptions,
  stepOf,
  styleCode,
  takesPiecesOf,
  totals,
  usesOfStyle,
} from './derived'
import { finYear, nowStamp, num, round2, todayISO, toNum } from './format'
import type {
  AssignmentHistoryItem,
  BomRow,
  BomTemplate,
  BomTemplateSizeRow,
  ChargeBasis,
  ChargeKey,
  Charges,
  ConditionalRoute,
  CustomField,
  CustomerMaster,
  CuttingEntry,
  CuttingMasterStatus,
  CuttingSizePlanItem,
  DB,
  DepartmentAssignment,
  DepartmentStatus,
  DoneBy,
  EndBitsSource,
  FabricMaster,
  Inward,
  InwardFabric,
  JobUnitMaster,
  LayMarkingGridItem,
  ManufacturingMethod,
  MastersData,
  Measure,
  PackedCell,
  Piece,
  PieceType,
  ProcessChargeConfig,
  ProductMasterConfig,
  Production,
  ProductionTake,
  ProductionType,
  PurchaseOrder,
  PurchaseOrderItem,
  PurchaseOrderStatus,
  RawMaterialItem,
  SizeGroup,
  SlipSettings,
  Step,
  StyleDetails,
  StyleMaster,
  SupplierMaster,
  TransportMaster,
  UnitId,
  VendorRate,
  WorkForm,
} from './types'
import { ensureMasters } from './mastersSeed'

export const uid = () => Math.random().toString(36).slice(2, 10)

/** A new, not-started stage */
export const newStep = (unit: UnitId): Step => ({ unit, status: 'not_started', sendBacks: 0, doneBy: 'own', receipts: [] })

export const nextInwardNo = (db: DB) => `KNR${db.nextInward}/${finYear(todayISO())}`
export const nextProductionNo = (db: DB) => `P-${String(db.nextProduction).padStart(4, '0')}`
export const nextPoNo = (db: DB) => {
  const m = getMasters(db)
  const existingMax = (m.purchaseOrders ?? []).reduce((max, po) => {
    const numMatch = po.poNo.match(/(\d+)$/)
    return numMatch ? Math.max(max, parseInt(numMatch[1], 10)) : max
  }, 0)
  const n = Math.max(db.nextPo ?? 1, existingMax + 1)
  return `PO-${String(n).padStart(4, '0')}`
}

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
  transportFreight?: number
  transportFreightPaid?: boolean
  lrNo: string
  lot?: number
  billNo: string
  billDate: string
  billAmount: number
  billUnit: Measure
  billQty: number
  fabrics: InwardFabric[]
  pieces: { id?: string; code?: string; fabricId: string; type: PieceType; qty: number; pcsCount?: number; unit?: Measure; colour?: string; parcelNo?: string; altQty?: number; altMeasure?: Measure; remarks?: string }[]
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
      ...(f.image ? { image: f.image } : {}),
    }))
    .filter((f) => f.name)
  if (fabrics.length === 0) throw new Error('Add at least one fabric')
  if (input.pieces.length === 0) throw new Error('Add at least one piece')

  const inwNo = input.no.trim()
  const pieces = input.pieces.map((p, i) => {
    const fab = fabrics.find((f) => f.id === p.fabricId)
    if (!fab) throw new Error(`Piece ${i + 1} needs a Particular (fabric)`)
    if (!(p.qty > 0)) throw new Error(`Piece ${i + 1} needs a quantity`)
    const pcsCount = p.pcsCount != null && Number.isFinite(p.pcsCount) ? Math.max(1, Math.round(p.pcsCount)) : 1
    return {
      id: uid(),
      code: p.code?.trim() || `${inwNo}-${p.type === 'Roll' ? 'R' : 'L'}${i + 1}`,
      sno: i + 1,
      fabricId: fab.id,
      type: p.type,
      qty: round3(p.qty),
      ...(pcsCount > 1 ? { pcsCount } : {}),
      ...(p.unit ? { unit: p.unit } : {}),
      usedQty: 0,
      rate: fab.price,
      ...(p.colour?.trim() ? { colour: p.colour.trim() } : {}),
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
    ...(input.transportFreight != null && input.transportFreight > 0 ? { transportFreight: round2(input.transportFreight) } : {}),
    ...(input.transportFreightPaid !== undefined ? { transportFreightPaid: input.transportFreightPaid } : {}),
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
      ...(f.image ? { image: f.image } : {}),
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

  const inwNo = input.no.trim()
  const pieces = input.pieces.map((p, i) => {
    const fab = fabrics.find((f) => f.id === p.fabricId)
    if (!fab) throw new Error(`Piece ${i + 1} needs a Particular (fabric)`)
    if (!(p.qty > 0)) throw new Error(`Piece ${i + 1} needs a quantity`)
    const prev = p.id ? prevById.get(p.id) : undefined
    const used = prev ? pieceUsed(prev) : 0
    if (prev && round2(p.qty) < used - 0.004) {
      throw new Error(`Piece #${prev.sno} already used ${num(used)} ${curUnit} in production; quantity cannot be less.`)
    }
    const pcsCount = p.pcsCount != null && Number.isFinite(p.pcsCount) ? Math.max(1, Math.round(p.pcsCount)) : 1
    return {
      id: prev?.id ?? p.id ?? uid(),
      code: p.code?.trim() || prev?.code || `${inwNo}-${p.type === 'Roll' ? 'R' : 'L'}${i + 1}`,
      sno: i + 1,
      fabricId: fab.id,
      type: p.type,
      qty: round3(p.qty),
      ...(pcsCount > 1 ? { pcsCount } : {}),
      ...(p.unit ? { unit: p.unit } : {}),
      usedQty: prev?.usedQty ?? 0,
      ...(prev?.usedIn ? { usedIn: prev.usedIn } : {}),
      rate: fab.price,
      ...(p.colour?.trim() ? { colour: p.colour.trim() } : {}),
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
    ...(input.transportFreight != null && input.transportFreight > 0 ? { transportFreight: round2(input.transportFreight) } : {}),
    ...(input.transportFreightPaid !== undefined ? { transportFreightPaid: input.transportFreightPaid } : {}),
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

export interface CuttingEntryInput {
  id?: string
  name?: string
  measure: Measure
  productionType?: ProductionType
  manufacturingMethod?: ManufacturingMethod
  colour?: string
  productCategory?: string
  productType?: string
  colours?: string[]
  sizePlan?: CuttingSizePlanItem[]
  layMarkingGrid?: LayMarkingGridItem[]
  colourLayAvgs?: Record<string, string>
  assignedMaster?: string
  ownerInstructions?: string
  applicableUnits?: UnitId[]
  status?: CuttingMasterStatus
  isEndBitsTask?: boolean
  endBitsSource?: EndBitsSource
  takes: { inwardId: string; pieceId: string; qty: number }[]
  style: StyleDetails
  bom: (Omit<BomRow, 'id'> & { id?: string })[]
  charges?: Charges
  processCharges?: ProcessChargeConfig[]
}

export interface ProductionInput {
  no?: string
  productionType?: ProductionType
  manufacturingMethod?: ManufacturingMethod
  colour?: string
  sizeGroups?: SizeGroup[]
  measure?: Measure
  takes?: { inwardId: string; pieceId: string; qty: number }[]
  style?: StyleDetails
  bom?: Omit<BomRow, 'id'>[]
  charges?: Charges
  processCharges?: ProcessChargeConfig[]
  units: UnitId[]
  cuttingEntries?: CuttingEntryInput[]
}

interface ResolvedTake {
  inward: Inward
  piece: Piece
  takeQty: number
  fab: InwardFabric
}

function allocateEntryTakes(
  db: DB,
  takes: { inwardId: string; pieceId: string; qty: number }[],
  measure: Measure,
  stagingUsed: Map<string, number>,
  releasedByPiece?: Map<string, number>,
): ResolvedTake[] {
  if (takes.length === 0) throw new Error('Select at least one piece')
  const resolved = takes.map((t) => {
    const inward = db.inwards.find((i) => i.id === t.inwardId)
    const piece = inward?.pieces.find((p) => p.id === t.pieceId)
    if (!inward || !piece) throw new Error('A selected piece was not found')
    if (pieceUnit(inward, piece) !== measure) {
      throw new Error('Use Kgs pieces only or Meters pieces only')
    }
    const released = releasedByPiece?.get(piece.id) ?? 0
    const extraStaged = stagingUsed.get(piece.id) ?? 0
    const avail = round2(Math.max(0, pieceAvailable(piece) + released - extraStaged))
    const q = round2(t.qty)
    if (!(q > 0)) throw new Error('Taken quantity must be more than 0')
    if (q > avail + 0.004) throw new Error(`Only ${num(avail)} left on piece #${piece.sno}`)
    const takeQty = Math.min(q, avail)
    stagingUsed.set(piece.id, round2(extraStaged + takeQty))
    const fab = inwardFabricOfPiece(inward, piece)
    return { inward, piece, takeQty, fab }
  })
  if (new Set(resolved.map((x) => x.fab.name.trim().toLowerCase())).size > 1) {
    throw new Error('Use one fabric only')
  }
  return resolved
}

function buildCuttingEntry(
  input: CuttingEntryInput,
  resolved: ResolvedTake[],
  index: number,
): CuttingEntry {
  if (!input.style.styleName.trim() && !input.style.styleId.trim()) {
    throw new Error(`Enter the style name for ${input.name?.trim() || `Cut #${index + 1}`}`)
  }
  const processCharges = normalizeProcessCharges(input.processCharges, input.charges, input.measure)
  const master = input.assignedMaster?.trim() || undefined
  const cleanGrid = (input.layMarkingGrid ?? [])
    .map((g) => ({ id: g.id || uid(), size: g.size.trim(), qty: Math.max(0, Number(g.qty) || 0) }))
    .filter((g) => g.size)
  const cleanSizePlan = (input.sizePlan ?? [])
    .map((s) => ({ id: s.id || uid(), label: s.label.trim(), qty: Math.max(0, Number(s.qty) || 0) }))
    .filter((s) => s.label)
  const cleanColours = (input.colours ?? []).map((c) => c.trim()).filter(Boolean)
  const cleanAvgs: Record<string, string> = {}
  for (const [k, v] of Object.entries(input.colourLayAvgs ?? {})) {
    if (k.trim() && String(v).trim()) cleanAvgs[k.trim().toLowerCase()] = String(v).trim()
  }
  const initialHistory: AssignmentHistoryItem[] = master
    ? [{ id: uid(), at: nowStamp(), to: master, department: 'cutting', note: 'Initial assignment' }]
    : []
  return {
    id: input.id || uid(),
    name: input.name?.trim() || `Cut #${index + 1}`,
    createdAt: nowStamp(),
    measure: input.measure,
    productionType: input.productionType ?? (input.measure === 'm' ? 'woven' : 'knitted'),
    manufacturingMethod: input.manufacturingMethod ?? 'inHouse',
    takes: resolved.map((x) => ({
      inwardId: x.inward.id,
      pieceId: x.piece.id,
      qty: round2(x.takeQty),
      rate: x.fab.price || x.piece.rate,
    })),
    style: {
      ...input.style,
      ...(input.colour?.trim() && !input.style.colour?.trim() ? { colour: input.colour.trim() } : {}),
      ...(input.style.hiddenFields?.length ? { hiddenFields: input.style.hiddenFields } : {}),
      ...(normalizeCustomFields(input.style.customFields) ? { customFields: normalizeCustomFields(input.style.customFields) } : {}),
    },
    ...(input.productCategory?.trim() ? { productCategory: input.productCategory.trim() } : {}),
    ...(input.productType?.trim() ? { productType: input.productType.trim() } : {}),
    ...(cleanColours.length > 0 ? { colours: cleanColours } : {}),
    ...(cleanSizePlan.length > 0 ? { sizePlan: cleanSizePlan } : {}),
    ...(cleanGrid.length > 0 ? { layMarkingGrid: cleanGrid } : {}),
    ...(Object.keys(cleanAvgs).length > 0 ? { colourLayAvgs: cleanAvgs } : {}),
    ...(master ? { assignedMaster: master, assignmentHistory: initialHistory } : {}),
    ...(input.ownerInstructions?.trim() ? { ownerInstructions: input.ownerInstructions.trim() } : {}),
    ...(input.applicableUnits?.length ? { applicableUnits: input.applicableUnits } : {}),
    ...(input.isEndBitsTask ? { isEndBitsTask: true } : {}),
    ...(input.endBitsSource ? { endBitsSource: input.endBitsSource } : {}),
    status: input.status ?? (master ? 'assigned' : 'draft'),
    bom: normalizeBom(input.bom),
    charges: syncFlatCharges(input.charges, processCharges),
    ...(processCharges !== undefined ? { processCharges } : {}),
    cuttingStatus: 'pending',
    balanceReturns: [],
  }
}

function applyPieceDeductions(resolved: ResolvedTake[], productionId: string) {
  for (const x of resolved) {
    const nextUsed = round2((x.piece.usedQty ?? 0) + x.takeQty)
    x.piece.usedQty = nextUsed >= x.piece.qty - 0.004 ? x.piece.qty : nextUsed
    if (x.piece.usedQty >= x.piece.qty) x.piece.usedIn = productionId
  }
}

function releasePieceTakes(db: DB, takes: ProductionTake[], productionId: string) {
  for (const t of takes) {
    const inward = t.inwardId
      ? db.inwards.find((i) => i.id === t.inwardId)
      : db.inwards.find((i) => i.pieces.some((x) => x.id === t.pieceId))
    const piece = inward?.pieces.find((x) => x.id === t.pieceId)
    if (!piece) continue
    const nextUsed = round2(Math.max(0, (piece.usedQty ?? 0) - t.qty))
    piece.usedQty = nextUsed <= 0.004 ? 0 : nextUsed
    if (piece.usedIn === productionId && piece.usedQty < piece.qty - 0.004) {
      delete piece.usedIn
    }
  }
}

function syncProductionFromCuttingEntries(p: Production) {
  const entries = p.cuttingEntries
  if (!entries || entries.length === 0) return
  const allTakes = entries.flatMap((e) => e.takes)
  p.takes = allTakes
  p.pieceRefs = allTakes.map((t) => ({ inwardId: t.inwardId ?? '', pieceId: t.pieceId }))
  const first = entries[0]
  p.measure = first.measure
  p.productionType = first.productionType
  p.manufacturingMethod = first.manufacturingMethod
  p.style = first.style
  p.bom = first.bom
  p.charges = first.charges
  if (first.processCharges !== undefined) p.processCharges = first.processCharges
}

export function createProduction(db: DB, input: ProductionInput): Production {
  const entryInputs: CuttingEntryInput[] =
    input.cuttingEntries && input.cuttingEntries.length > 0
      ? input.cuttingEntries
      : [
          {
            name: 'Cut #1',
            measure: input.measure ?? 'kg',
            productionType: input.productionType,
            manufacturingMethod: input.manufacturingMethod,
            colour: input.colour,
            takes: input.takes ?? [],
            style: input.style ?? {
              styleName: '',
              styleId: '',
              product: '',
              gender: '',
              model: '',
              boxMode: '',
              status: '',
              sleeves: '',
              fabric: '',
            },
            bom: input.bom ?? [],
            charges: input.charges,
            processCharges: input.processCharges,
          },
        ]

  if (entryInputs.length === 0) throw new Error('Add at least one cutting entry')
  const stagingUsed = new Map<string, number>()
  const resolvedPerEntry = entryInputs.map((e) => allocateEntryTakes(db, e.takes, e.measure, stagingUsed))
  const entries = entryInputs.map((e, idx) => buildCuttingEntry(e, resolvedPerEntry[idx], idx))

  const n = String(db.nextProduction).padStart(4, '0')
  const customNo = input.no?.trim()
  const units = allSectionOrder(db).filter((u) => u === 'dispatch' || input.units.includes(u))
  const first = entries[0]
  const allTakes = entries.flatMap((e) => e.takes)
  const p: Production = {
    id: uid(),
    no: customNo || `P-${n}`,
    miId: `MI${db.nextIssue}`,
    createdAt: nowStamp(),
    productionType: first.productionType ?? (first.measure === 'm' ? 'woven' : 'knitted'),
    manufacturingMethod: first.manufacturingMethod ?? 'inHouse',
    ...(input.colour?.trim() ? { colour: input.colour.trim() } : {}),
    ...(input.sizeGroups?.length ? { sizeGroups: normalizeSizeGroups(input.sizeGroups) } : {}),
    measure: first.measure,
    takes: allTakes,
    pieceRefs: allTakes.map((t) => ({ inwardId: t.inwardId ?? '', pieceId: t.pieceId })),
    style: first.style,
    bom: first.bom,
    steps: units.map(newStep),
    current: null,
    charges: first.charges,
    ...(first.processCharges !== undefined ? { processCharges: first.processCharges } : {}),
    balanceReturns: [],
    cuttingEntries: entries,
  }

  for (const res of resolvedPerEntry) {
    applyPieceDeductions(res, p.id)
  }
  for (const e of entries) {
    rememberVendorRatesFromProcessCharges(db, e.processCharges)
  }
  db.productions.unshift(p)
  db.nextProduction++
  db.nextIssue++
  return p
}

export function addCuttingEntry(db: DB, productionId: string, input: CuttingEntryInput): CuttingEntry {
  const p = getProduction(db, productionId)
  if (p.closedAt) throw new Error(`${p.no} is closed`)
  if (!p.cuttingEntries || p.cuttingEntries.length === 0) {
    p.cuttingEntries = cuttingEntriesOf(p).map((e) => ({ ...e, id: e.id.startsWith('legacy_') ? uid() : e.id }))
  }
  const stagingUsed = new Map<string, number>()
  const resolved = allocateEntryTakes(db, input.takes, input.measure, stagingUsed)
  const entry = buildCuttingEntry(input, resolved, p.cuttingEntries.length)
  applyPieceDeductions(resolved, p.id)
  p.cuttingEntries.push(entry)
  syncProductionFromCuttingEntries(p)
  rememberVendorRatesFromProcessCharges(db, entry.processCharges)
  return entry
}

export function updateCuttingEntry(db: DB, productionId: string, entryId: string, input: CuttingEntryInput): CuttingEntry {
  const p = getProduction(db, productionId)
  if (p.closedAt) throw new Error(`${p.no} is closed`)
  if (!p.cuttingEntries || p.cuttingEntries.length === 0) {
    p.cuttingEntries = cuttingEntriesOf(p)
  }
  const idx = p.cuttingEntries.findIndex((e) => e.id === entryId)
  if (idx < 0) throw new Error('Cutting entry not found')
  const existing = p.cuttingEntries[idx]
  if ((existing.balanceReturns?.length ?? 0) > 0) {
    throw new Error('Cannot change fabric allocation after balance has been returned')
  }
  const releasedByPiece = new Map<string, number>()
  for (const t of existing.takes) {
    releasedByPiece.set(t.pieceId, round2((releasedByPiece.get(t.pieceId) ?? 0) + t.qty))
  }
  const stagingUsed = new Map<string, number>()
  const resolved = allocateEntryTakes(db, input.takes, input.measure, stagingUsed, releasedByPiece)
  const updated = buildCuttingEntry({ ...input, id: existing.id, name: input.name?.trim() || existing.name }, resolved, idx)
  updated.createdAt = existing.createdAt
  updated.cuttingForm = existing.cuttingForm
  updated.cuttingStatus = existing.cuttingStatus
  updated.cuttingSubmittedAt = existing.cuttingSubmittedAt
  updated.cuttingConfirmedAt = existing.cuttingConfirmedAt
  updated.cuttingNotes = existing.cuttingNotes
  updated.balanceReturns = existing.balanceReturns
  updated.departmentAssignments = existing.departmentAssignments
  updated.conditionalRoutes = existing.conditionalRoutes
  updated.isEndBitsTask = existing.isEndBitsTask ?? updated.isEndBitsTask
  updated.endBitsSource = existing.endBitsSource ?? updated.endBitsSource
  const prevMaster = existing.assignedMaster?.trim()
  const nextMaster = input.assignedMaster?.trim()
  if (nextMaster && nextMaster !== prevMaster) {
    updated.assignmentHistory = [
      ...(existing.assignmentHistory ?? []),
      { id: uid(), at: nowStamp(), from: prevMaster, to: nextMaster, department: 'cutting', note: prevMaster ? 'Reassigned during edit' : 'Assigned during edit' },
    ]
  } else {
    updated.assignmentHistory = existing.assignmentHistory
  }
  if (!input.status && existing.status && existing.status !== 'draft') {
    updated.status = existing.status
  }

  releasePieceTakes(db, existing.takes, p.id)
  applyPieceDeductions(resolved, p.id)
  p.cuttingEntries[idx] = updated
  syncProductionFromCuttingEntries(p)
  rememberVendorRatesFromProcessCharges(db, updated.processCharges)
  return updated
}

export function deleteCuttingEntry(db: DB, productionId: string, entryId: string) {
  const p = getProduction(db, productionId)
  if (p.closedAt) throw new Error(`${p.no} is closed`)
  if (!p.cuttingEntries || p.cuttingEntries.length <= 1) {
    throw new Error('A production must keep at least one cutting entry')
  }
  const idx = p.cuttingEntries.findIndex((e) => e.id === entryId)
  if (idx < 0) throw new Error('Cutting entry not found')
  const existing = p.cuttingEntries[idx]
  if (existing.cuttingStatus === 'confirmed') {
    throw new Error('Cannot delete a confirmed cutting entry')
  }
  if ((existing.balanceReturns?.length ?? 0) > 0) {
    throw new Error('Cannot delete a cutting entry with returned balance')
  }
  releasePieceTakes(db, existing.takes, p.id)
  p.cuttingEntries.splice(idx, 1)
  syncProductionFromCuttingEntries(p)
}

export function saveCuttingEntryBomAndCharges(
  db: DB,
  productionId: string,
  entryId: string,
  bom: Omit<BomRow, 'id'>[] | BomRow[],
  charges: Charges,
  processCharges?: ProcessChargeConfig[],
) {
  const p = getProduction(db, productionId)
  if (bom.some((b) => !b.item.trim() && (b.qtyPerPiece > 0 || b.rate > 0))) {
    throw new Error('Every BOM row needs an item name')
  }
  for (const k of CHARGE_KEYS) if (!(charges[k] >= 0)) throw new Error('Charges must be 0 or more')
  if (!p.cuttingEntries || p.cuttingEntries.length === 0) {
    p.cuttingEntries = cuttingEntriesOf(p)
  }
  const entry = p.cuttingEntries.find((e) => e.id === entryId)
  if (!entry) throw new Error('Cutting entry not found')
  const normProc = normalizeProcessCharges(processCharges, charges, entry.measure)
  entry.bom = normalizeBom(bom)
  entry.charges = syncFlatCharges(charges, normProc)
  if (normProc !== undefined) {
    entry.processCharges = normProc
    rememberVendorRatesFromProcessCharges(db, normProc)
  }
  if (p.cuttingEntries[0]?.id === entry.id) {
    saveBomAndCharges(db, productionId, bom, charges, processCharges)
  }
  return entry
}

export function saveCuttingEntryForm(
  db: DB,
  productionId: string,
  entryId: string,
  form: WorkForm,
  status: 'pending' | 'submitted' | 'confirmed' = 'confirmed',
) {
  const p = getProduction(db, productionId)
  if (p.closedAt) throw new Error(`${p.no} is closed`)
  if (!p.cuttingEntries || p.cuttingEntries.length === 0) {
    p.cuttingEntries = cuttingEntriesOf(p)
  }
  const entry = p.cuttingEntries.find((e) => e.id === entryId)
  if (!entry) throw new Error('Cutting entry not found')
  const normalized: WorkForm = { ...form }
  if (form.scrapWastage != null && form.scrapWastage !== '') {
    normalized.wastage = form.scrapWastage
  }
  entry.cuttingForm = normalized
  entry.cuttingStatus = status
  const ts = nowStamp()
  if (status === 'submitted') entry.cuttingSubmittedAt = ts
  if (status === 'confirmed') {
    entry.cuttingSubmittedAt = entry.cuttingSubmittedAt ?? ts
    entry.cuttingConfirmedAt = ts
  }
  // Keep Cutting step summary in sync if there is a cutting step on the job card
  const cutStep = stepOf(p, 'cutting')
  if (cutStep && (p.cuttingEntries.length === 1 || cutStep.status === 'submitted' || cutStep.status === 'confirmed')) {
    const totalProdQty = p.cuttingEntries.reduce((s, e) => s + toNum(e.cuttingForm?.prodQty ?? ''), 0)
    const sameMeasure = p.cuttingEntries.filter((e) => e.measure === p.measure)
    const totalConsumed = round2(sameMeasure.reduce((s, e) => s + toNum(e.cuttingForm?.consumed ?? ''), 0))
    const totalWastage = round2(
      sameMeasure.reduce((s, e) => s + toNum(e.cuttingForm?.scrapWastage || e.cuttingForm?.wastage || ''), 0),
    )
    const totalLeftover = round2(sameMeasure.reduce((s, e) => s + toNum(e.cuttingForm?.reusableLeftover ?? ''), 0))
    cutStep.form = {
      ...(cutStep.form ?? normalized),
      prodQty: totalProdQty > 0 ? String(totalProdQty) : normalized.prodQty,
      consumed: totalConsumed > 0 ? String(totalConsumed) : normalized.consumed,
      wastage: String(totalWastage),
      scrapWastage: String(totalWastage),
      reusableLeftover: String(totalLeftover),
    }
  }
  return entry
}

export interface SendInput {
  issuedQty?: number
  doneBy: DoneBy
  jobWorker?: string
  rate?: number
  rateBasis?: ChargeBasis
  saveRate?: boolean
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
    if (send.rate != null) {
      if (!Number.isFinite(send.rate) || send.rate < 0) throw new Error('Rate must be 0 or more')
      const basis = send.rateBasis ?? 'per_piece'
      if (send.rate > 0) {
        if (basis === 'per_kg' && p.measure !== 'kg') throw new Error('Cannot use Per KG charge on a Meter production')
        if (basis === 'per_m' && p.measure !== 'm') throw new Error('Cannot use Per Meter charge on a KG production')
      }
    }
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
    if (send.doneBy === 'jobWorker' && send.rate != null) {
      const ck = unitChargeKey(unit)
      const basis = send.rateBasis ?? (ck ? p.processCharges?.find((c) => c.key === ck)?.basis : undefined) ?? 'per_piece'
      step.rate = round2(send.rate)
      step.rateBasis = basis
      if (ck && p.processCharges) {
        const idx = p.processCharges.findIndex((c) => c.key === ck)
        const patch: ProcessChargeConfig = {
          key: ck,
          enabled: true,
          rate: step.rate,
          basis,
          doneBy: 'jobWorker',
          vendor: step.jobWorker,
        }
        if (idx >= 0) p.processCharges[idx] = { ...p.processCharges[idx], ...patch }
        else p.processCharges.push(patch)
        p.charges = syncFlatCharges(p.charges, p.processCharges)
      } else if (ck && basis === 'per_piece') {
        p.charges = { ...(p.charges ?? emptyCharges()), [ck]: step.rate }
      }
      if (ck && send.saveRate !== false && step.jobWorker && step.rate > 0) {
        const label = p.processCharges?.find((c) => c.key === ck)?.label
        saveVendorRate(db, { vendor: step.jobWorker, chargeKey: ck, ...(label ? { label } : {}), rate: step.rate, basis })
      }
    } else if (send.doneBy === 'own') {
      step.rate = undefined
      step.rateBasis = undefined
    }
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

/** Packed grid total must equal Cutting Quantity */
export function checkPackedGrid(grid: PackedCell[], prodQty: string) {
  const total = gridTotal(grid)
  const want = Number(prodQty) || 0
  if (round2(total) !== round2(want)) throw new Error(`Colour & size total ${num(total)} ≠ Cutting Quantity ${num(want)}`)
}

export function submitWork(
  db: DB,
  productionId: string,
  unit: UnitId,
  form: WorkForm,
  packedGrid?: PackedCell[],
  cuttingFormsByEntry?: Record<string, WorkForm>,
) {
  const { p, step } = unitStep(db, productionId, unit)
  if (step.status !== 'received') throw new Error('Receive the production first')
  if (!form.prodQty.trim()) throw new Error('Cutting Quantity is required')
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
  if (unit === 'cutting' && p.cuttingEntries?.length) {
    const ts = step.submittedAt
    if (cuttingFormsByEntry) {
      for (const entry of p.cuttingEntries) {
        const ef = cuttingFormsByEntry[entry.id]
        if (!ef) continue
        const normEf: WorkForm = { ...ef }
        if (ef.scrapWastage != null && ef.scrapWastage !== '') normEf.wastage = ef.scrapWastage
        entry.cuttingForm = normEf
        entry.cuttingStatus = 'submitted'
        entry.cuttingSubmittedAt = ts
      }
    } else if (p.cuttingEntries.length === 1) {
      p.cuttingEntries[0].cuttingForm = normalizedForm
      p.cuttingEntries[0].cuttingStatus = 'submitted'
      p.cuttingEntries[0].cuttingSubmittedAt = ts
    }
  }
}

/** Reopen a unit's own submitted work for editing before owner confirmation. */
export function reopenSubmittedWork(db: DB, productionId: string, unit: UnitId) {
  const { p, step } = unitStep(db, productionId, unit)
  if (step.status !== 'submitted') throw new Error('Only submitted work can be edited')
  step.status = 'received'
  if (unit === 'cutting' && p.cuttingEntries?.length) {
    for (const entry of p.cuttingEntries) {
      if (entry.cuttingStatus === 'submitted') entry.cuttingStatus = 'pending'
    }
  }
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
  if (step.unit === 'cutting' && p.cuttingEntries?.length) {
    for (const entry of p.cuttingEntries) {
      if (entry.cuttingForm || p.cuttingEntries.length === 1) {
        entry.cuttingStatus = 'confirmed'
        entry.cuttingConfirmedAt = step.confirmedAt
      }
    }
  }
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
  p.steps = allSectionOrder(db).filter((u) => (stepOf(p, u) ? keep(u) : units.includes(u))).map((u) => stepOf(p, u) ?? newStep(u))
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

export interface ReturnBalanceItem {
  qty: number
  type?: PieceType
  batchId?: string
  label?: string
}

/** Puts left-over fabric back in stock as one or more traceable pieces, at the cutting entry's (or production's) average rate and exact unit/fabric */
export function returnBalance(
  db: DB,
  productionId: string,
  qtyOrItems: number | ReturnBalanceItem[],
  type: PieceType = 'Lump',
  options?: { cuttingEntryId?: string },
) {
  const p = db.productions.find((x) => x.id === productionId)
  if (!p) throw new Error('Production not found')
  const entries = p.cuttingEntries?.length ? p.cuttingEntries : undefined
  const targetEntry = options?.cuttingEntryId && entries
    ? entries.find((e) => e.id === options.cuttingEntryId)
    : entries?.length === 1
      ? entries[0]
      : entries?.find((e) => canReturnBalance(db, p, e.id))

  if (options?.cuttingEntryId && entries && !targetEntry) {
    throw new Error('Cutting entry not found')
  }
  if (!canReturnBalance(db, p, targetEntry?.id)) throw new Error('Nothing to return yet')

  const targetMeasure: Measure = targetEntry?.measure ?? p.measure
  const bal = targetEntry ? cuttingEntryRawMaterial(db, p, targetEntry).balance : rawMaterial(db, p).balance
  const rawItems: ReturnBalanceItem[] = Array.isArray(qtyOrItems)
    ? qtyOrItems.map((it) => ({ ...it, qty: round3(it.qty) })).filter((it) => it.qty > 0)
    : [{ qty: round3(qtyOrItems), type }]
  const q = round3(rawItems.reduce((s, it) => s + it.qty, 0))
  if (!(q > 0)) throw new Error('Enter the qty to return')
  if (q > round3(bal + 0.0001)) throw new Error(`Only ${num(bal)} left to return`)
  const used = targetEntry ? takesPiecesOf(db, targetEntry.takes) : piecesOf(db, p)
  if (!used.length) throw new Error('This production has no fabric')
  const rate = round2(totals(used.map((r) => ({ qty: r.takenQty, rate: r.rate }))).avg)
  const firstInward = used[0].inward
  const firstPiece = used[0].piece
  const firstFab = inwardFabricOfPiece(firstInward, firstPiece)
  const uniqueColours = [...new Set(used.map((r) => r.piece.colour?.trim() || inwardFabricOfPiece(r.inward, r.piece).colour?.trim() || '').filter(Boolean))]
  const colour = uniqueColours.length === 1 ? uniqueColours[0] : targetEntry?.style.colour?.trim() || firstFab.colour?.trim() || undefined
  const uniqueParcels = [...new Set(used.map((r) => r.piece.parcelNo?.trim() || '').filter(Boolean))]
  const parcelNo = uniqueParcels.length === 1 ? uniqueParcels[0] : undefined
  const fabId = uid()
  const date = todayISO()
  const n = (p.balanceReturns?.length ?? 0) + 1
  const retNo = targetEntry && entries && entries.length > 1 ? `RET/${p.no}/${targetEntry.name.replace(/\s+/g, '')}/${n}` : `RET/${p.no}/${n}`
  const pieces: Piece[] = rawItems.map((it, idx) => {
    const pieceType = it.type ?? type
    return {
      id: uid(),
      code: `${retNo}-${pieceType === 'Roll' ? 'R' : 'L'}${idx + 1}`,
      sno: idx + 1,
      fabricId: fabId,
      type: pieceType,
      qty: it.qty,
      unit: targetMeasure,
      usedQty: 0,
      rate,
      ...(colour ? { colour } : {}),
      ...(parcelNo ? { parcelNo } : {}),
      ...(it.label ? { remarks: it.label } : {}),
      source: { kind: 'balanceReturn', productionId: p.id, ...(targetEntry ? { cuttingEntryId: targetEntry.id } : {}) },
    }
  })
  const inward: Inward = {
    id: uid(),
    no: retNo,
    grd: date,
    date,
    supplier: targetEntry && entries && entries.length > 1 ? `Balance from ${p.no} (${targetEntry.name})` : `Balance from ${p.no}`,
    billNo: '',
    billDate: date,
    billUnit: targetMeasure,
    billQty: q,
    billAmount: round2(q * rate),
    fabrics: [{ id: fabId, name: firstFab.name.trim(), price: rate, ...(colour ? { colour } : {}) }],
    pieces,
    createdAt: nowStamp(),
    kind: 'balanceReturn',
    productionId: p.id,
    ...(targetEntry ? { cuttingEntryId: targetEntry.id } : {}),
    fabric: firstFab.name.trim(),
    measure: targetMeasure,
    rate,
  }
  db.inwards.unshift(inward)
  const newReturns = pieces.map((pc, idx) => ({
    date,
    qty: pc.qty,
    pieceId: pc.id,
    ...(targetEntry ? { cuttingEntryId: targetEntry.id } : {}),
    ...(rawItems[idx]?.batchId ? { batchId: rawItems[idx].batchId } : {}),
    ...(rawItems[idx]?.label ? { label: rawItems[idx].label } : {}),
  }))
  if (targetEntry) {
    targetEntry.balanceReturns = [...(targetEntry.balanceReturns ?? []), ...newReturns]
  }
  p.balanceReturns = [...(p.balanceReturns ?? []), ...newReturns]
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

export function normalizeCustomFields(fields?: CustomField[]): CustomField[] | undefined {
  const clean = (fields ?? [])
    .filter((f) => f.label.trim())
    .map((f) => ({
      id: f.id || uid(),
      label: f.label.trim(),
      value: (f.value ?? '').trim(),
    }))
  return clean.length ? clean : undefined
}

export function normalizeProcessCharges(
  list?: ProcessChargeConfig[],
  _fallbackCharges?: Partial<Charges>,
  measure?: Measure,
): ProcessChargeConfig[] | undefined {
  if (list === undefined) return undefined
  return list
    .filter((found) => !(!CHARGE_KEYS.includes(found.key as ChargeKey) && !found.label?.trim() && !(Number(found.rate) > 0)))
    .map((found) => {
    const basis = found.basis ?? 'per_piece'
    const rate = Number.isFinite(found.rate) && found.rate >= 0 ? round2(found.rate) : 0
    if (found.enabled !== false && rate > 0 && measure) {
      if (basis === 'per_kg' && measure !== 'kg') throw new Error(`Cannot use Per KG charge on a Meter production (${chargeLabel(found.key, found.label)})`)
      if (basis === 'per_m' && measure !== 'm') throw new Error(`Cannot use Per Meter charge on a KG production (${chargeLabel(found.key, found.label)})`)
    }
    const label = found.label?.trim()
    return {
      key: found.key || `custom_${uid()}`,
      ...(label ? { label } : {}),
      enabled: found.enabled !== false,
      rate,
      basis,
      doneBy: found.doneBy ?? 'own',
      ...(found.vendor?.trim() ? { vendor: found.vendor.trim() } : {}),
      ...(found.effectiveDate?.trim() ? { effectiveDate: found.effectiveDate.trim() } : {}),
    }
  })
}

function syncFlatCharges(charges?: Partial<Charges>, processCharges?: ProcessChargeConfig[]): Charges {
  if (processCharges === undefined) return normalizeCharges(charges)
  const out = emptyCharges()
  for (const pc of processCharges) {
    if (CHARGE_KEYS.includes(pc.key as ChargeKey)) {
      out[pc.key as ChargeKey] = pc.enabled && pc.basis === 'per_piece' ? pc.rate : round2(charges?.[pc.key as ChargeKey] ?? 0)
    }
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
  if (p.cuttingEntries?.length === 1) p.cuttingEntries[0].charges = p.charges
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
  if (p.cuttingEntries?.length === 1) {
    p.cuttingEntries[0].bom = p.bom
    p.cuttingEntries[0].charges = p.charges
    if (normProc !== undefined) p.cuttingEntries[0].processCharges = normProc
  }
  if (normProc !== undefined) {
    p.processCharges = normProc
    for (const cfg of normProc) {
      const unitId = chargeKeyUnit(cfg.key)
      if (!unitId) continue
      const st = stepOf(p, unitId)
      if (st && st.status !== 'not_started' && st.doneBy === 'jobWorker' && cfg.doneBy === 'jobWorker' && st.jobWorker?.trim().toLowerCase() === cfg.vendor?.trim().toLowerCase()) {
        st.rate = cfg.rate
        st.rateBasis = cfg.basis
      }
    }
    rememberVendorRatesFromProcessCharges(db, normProc)
  }
  return p
}

export type StyleInput = Omit<StyleMaster, 'id' | 'createdAt'>

const cleanStyle = (x: StyleInput): StyleInput => {
  const processCharges = normalizeProcessCharges(x.processCharges, x.charges)
  const hiddenFields = x.hiddenFields?.length ? x.hiddenFields : undefined
  const customFields = normalizeCustomFields(x.customFields)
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
    ...(hiddenFields ? { hiddenFields } : {}),
    ...(customFields ? { customFields } : {}),
    fabricPerPiece: x.fabricPerPiece && x.fabricPerPiece > 0 ? x.fabricPerPiece : undefined,
    fabricPerPieceUnit: x.fabricPerPiece && x.fabricPerPiece > 0 ? (x.fabricPerPieceUnit ?? 'kg') : undefined,
    ...(x.defaultMethod ? { defaultMethod: x.defaultMethod } : {}),
    ...(x.inHousePerPiece && x.inHousePerPiece > 0 ? { inHousePerPiece: x.inHousePerPiece } : {}),
    ...(x.outsidePerPiece && x.outsidePerPiece > 0 ? { outsidePerPiece: x.outsidePerPiece } : {}),
    ...(x.sizeGroups?.length ? { sizeGroups: normalizeSizeGroups(x.sizeGroups) } : {}),
    ...(x.applicableUnits?.length ? { applicableUnits: x.applicableUnits } : {}),
    bom: normalizeBom(x.bom),
    charges: syncFlatCharges(x.charges, processCharges),
    ...(processCharges !== undefined ? { processCharges } : {}),
  }
}

/** Add a style (no id) or change one */
export function saveStyle(db: DB, input: StyleInput, id?: string): StyleMaster {
  const x = cleanStyle(input)
  if (!x.styleNo && !x.styleName) throw new Error('Enter the Style No')
  rememberVendorRatesFromProcessCharges(db, x.processCharges)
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

export function saveVendorRate(db: DB, input: Omit<VendorRate, 'id'>, id?: string): VendorRate {
  const vendor = input.vendor.trim()
  const chargeKey = input.chargeKey.trim()
  if (!vendor) throw new Error('Enter vendor / job worker name')
  if (!chargeKey) throw new Error('Choose a process charge')
  if (!Number.isFinite(input.rate) || input.rate < 0) throw new Error('Rate must be 0 or more')
  const list = (db.vendorRates ??= [])
  const style = input.style?.trim() || undefined
  const product = input.product?.trim() || undefined
  const label = input.label?.trim() || undefined
  const clean: Omit<VendorRate, 'id'> = {
    vendor,
    chargeKey,
    ...(label ? { label } : {}),
    rate: round2(input.rate),
    basis: input.basis ?? 'per_piece',
    ...(style ? { style } : {}),
    ...(product ? { product } : {}),
    updatedAt: nowStamp(),
  }
  if (id) {
    const existing = list.find((r) => r.id === id)
    if (!existing) throw new Error('Vendor rate not found')
    existing.vendor = clean.vendor
    existing.chargeKey = clean.chargeKey
    existing.label = clean.label
    existing.rate = clean.rate
    existing.basis = clean.basis
    existing.style = clean.style
    existing.product = clean.product
    existing.updatedAt = clean.updatedAt
    return existing
  }
  const match = list.find(
    (r) =>
      r.vendor.trim().toLowerCase() === vendor.toLowerCase() &&
      r.chargeKey.trim().toLowerCase() === chargeKey.toLowerCase() &&
      (r.style?.trim().toLowerCase() ?? '') === (style?.toLowerCase() ?? '') &&
      (r.product?.trim().toLowerCase() ?? '') === (product?.toLowerCase() ?? ''),
  )
  if (match) {
    Object.assign(match, clean)
    return match
  }
  const created: VendorRate = { id: uid(), ...clean }
  list.push(created)
  return created
}

export function deleteVendorRate(db: DB, id: string) {
  db.vendorRates = (db.vendorRates ?? []).filter((r) => r.id !== id)
}

export function saveColourImage(db: DB, colour: string, imageDataUrl: string) {
  const key = colour.trim().toLowerCase()
  if (!key) return
  const map = (db.colourImages ??= {})
  if (imageDataUrl.trim()) {
    map[key] = imageDataUrl.trim()
  } else {
    delete map[key]
  }
}

function rememberVendorRatesFromProcessCharges(db: DB, list?: ProcessChargeConfig[]) {
  if (!list?.length) return
  for (const pc of list) {
    if (pc.doneBy === 'jobWorker' && pc.vendor?.trim() && pc.rate > 0) {
      saveVendorRate(db, {
        vendor: pc.vendor.trim(),
        chargeKey: pc.key,
        ...(pc.label?.trim() ? { label: pc.label.trim() } : {}),
        rate: pc.rate,
        basis: pc.basis,
      })
    }
  }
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

/* ==================== Masters CRUD ==================== */

function getMasters(db: DB): MastersData {
  db.masters = ensureMasters(db.masters)
  return db.masters
}

export function saveProductConfig(db: DB, config: ProductMasterConfig): ProductMasterConfig {
  const m = getMasters(db)
  m.productConfig = {
    styleFields: config.styleFields.map((s) => s.trim()).filter(Boolean),
    categories: config.categories
      .map((c) => ({
        id: c.id || uid(),
        name: c.name.trim(),
        types: c.types.map((t) => t.trim()).filter(Boolean),
      }))
      .filter((c) => c.name),
    sizes: config.sizes.map((s) => s.trim()).filter(Boolean),
  }
  return m.productConfig
}

export function saveSupplier(db: DB, input: Omit<SupplierMaster, 'id'>, id?: string): SupplierMaster {
  const name = input.name.trim()
  if (!name) throw new Error('Enter supplier name')
  const m = getMasters(db)
  const transportName = input.transportName.trim()
  const extraTransports: string[] = []
  const seenTr = new Set<string>()
  for (const t of [transportName, ...(input.transports ?? [])]) {
    const cleanT = t.trim()
    if (!cleanT) continue
    const k = cleanT.toLowerCase()
    if (!seenTr.has(k)) {
      seenTr.add(k)
      extraTransports.push(cleanT)
    }
  }
  const clean: Omit<SupplierMaster, 'id'> = {
    name,
    mobile: input.mobile.trim(),
    category: input.category.trim(),
    address: input.address.trim(),
    city: input.city.trim(),
    pinNo: input.pinNo.trim(),
    state: input.state.trim(),
    gstNo: input.gstNo.trim().toUpperCase(),
    ...(input.gstStateCode?.trim() ? { gstStateCode: input.gstStateCode.trim() } : {}),
    transportName,
    crossingTransport: input.crossingTransport.trim(),
    ...(extraTransports.length ? { transports: extraTransports } : {}),
  }
  if (id) {
    const existing = m.suppliers.find((s) => s.id === id)
    if (!existing) throw new Error('Supplier not found')
    const oldLower = existing.name.trim().toLowerCase()
    Object.assign(existing, clean)
    if (!extraTransports.length) delete existing.transports
    if (!input.gstStateCode?.trim()) delete existing.gstStateCode
    if (oldLower && oldLower !== name.toLowerCase()) {
      for (const inw of db.inwards) {
        if (inw.supplier.trim().toLowerCase() === oldLower) inw.supplier = name
      }
      for (const fab of m.fabrics) {
        if (fab.supplierName.trim().toLowerCase() === oldLower) fab.supplierName = name
      }
      for (const po of m.purchaseOrders ?? []) {
        if (po.supplierName.trim().toLowerCase() === oldLower) po.supplierName = name
      }
    }
    return existing
  }
  const row: SupplierMaster = { id: uid(), ...clean }
  m.suppliers.push(row)
  return row
}

/** Attach a transport name to an existing supplier so it shows in that supplier's transport dropdown. */
export function linkTransportToSupplier(db: DB, supplierName: string, transportName: string) {
  const sKey = supplierName.trim().toLowerCase()
  const tName = transportName.trim()
  if (!sKey || !tName) return
  const m = getMasters(db)
  const sup = m.suppliers.find((s) => s.name.trim().toLowerCase() === sKey)
  if (!sup) return
  const tKey = tName.toLowerCase()
  const list = sup.transports ? [...sup.transports] : sup.transportName.trim() ? [sup.transportName.trim()] : []
  if (!list.some((x) => x.trim().toLowerCase() === tKey)) {
    list.push(tName)
  }
  sup.transports = list
  if (!sup.transportName.trim()) sup.transportName = tName
}

export function deleteSupplier(db: DB, id: string) {
  const m = getMasters(db)
  const target = m.suppliers.find((s) => s.id === id)
  if (!target) return
  const key = target.name.trim().toLowerCase()
  const usedInwards = db.inwards.filter((i) => i.kind !== 'balanceReturn' && i.supplier.trim().toLowerCase() === key)
  if (usedInwards.length) {
    const sample = usedInwards.slice(0, 3).map((i) => i.no).join(', ')
    throw new Error(`Cannot delete "${target.name}" — used in ${usedInwards.length} inward bill${usedInwards.length === 1 ? '' : 's'} (${sample}).`)
  }
  const usedPos = (m.purchaseOrders ?? []).filter((po) => po.supplierName.trim().toLowerCase() === key)
  if (usedPos.length) {
    const sample = usedPos.slice(0, 3).map((po) => po.poNo).join(', ')
    throw new Error(`Cannot delete "${target.name}" — used in ${usedPos.length} purchase order${usedPos.length === 1 ? '' : 's'} (${sample}).`)
  }
  m.suppliers = m.suppliers.filter((s) => s.id !== id)
}

export function saveCustomer(db: DB, input: Omit<CustomerMaster, 'id'>, id?: string): CustomerMaster {
  const name = input.name.trim()
  if (!name) throw new Error('Enter customer name')
  const m = getMasters(db)
  const clean: Omit<CustomerMaster, 'id'> = {
    name,
    mobile: input.mobile.trim(),
    address: input.address.trim(),
    city: input.city.trim(),
    gstNo: input.gstNo.trim().toUpperCase(),
    state: input.state.trim(),
    transport: input.transport.trim(),
    crossingTransport: input.crossingTransport.trim(),
  }
  if (id) {
    const existing = m.customers.find((c) => c.id === id)
    if (!existing) throw new Error('Customer not found')
    Object.assign(existing, clean)
    return existing
  }
  const row: CustomerMaster = { id: uid(), ...clean }
  m.customers.push(row)
  return row
}

export function deleteCustomer(db: DB, id: string) {
  const m = getMasters(db)
  m.customers = m.customers.filter((c) => c.id !== id)
}

export function saveJobUnit(db: DB, input: Omit<JobUnitMaster, 'id'>, id?: string): JobUnitMaster {
  const unitName = input.unitName.trim()
  if (!unitName) throw new Error('Enter job work unit name')
  const m = getMasters(db)
  const clean: Omit<JobUnitMaster, 'id'> = {
    code: input.code.trim(),
    unitName,
    workerName: input.workerName.trim(),
    mobile: input.mobile.trim(),
    address: input.address.trim(),
    city: input.city.trim(),
    gstNo: input.gstNo.trim().toUpperCase(),
    workTypes: input.workTypes.map((w) => w.trim()).filter(Boolean),
  }
  if (id) {
    const existing = m.jobUnits.find((j) => j.id === id)
    if (!existing) throw new Error('Job unit not found')
    Object.assign(existing, clean)
    return existing
  }
  const row: JobUnitMaster = { id: uid(), ...clean }
  m.jobUnits.push(row)
  return row
}

export function deleteJobUnit(db: DB, id: string) {
  const m = getMasters(db)
  m.jobUnits = m.jobUnits.filter((j) => j.id !== id)
}

export function saveTransport(db: DB, input: Omit<TransportMaster, 'id'>, id?: string): TransportMaster {
  const name = input.name.trim()
  if (!name) throw new Error('Enter transport name')
  const m = getMasters(db)
  const clean: Omit<TransportMaster, 'id'> = {
    name,
    code: input.code.trim(),
    address: input.address.trim(),
    city: input.city.trim(),
    gstNo: input.gstNo.trim().toUpperCase(),
    ...(input.gstStateCode?.trim() ? { gstStateCode: input.gstStateCode.trim() } : {}),
    transportType: input.transportType.trim(),
    contactPerson: input.contactPerson.trim(),
    mobile: input.mobile.trim(),
    bookingLocation: input.bookingLocation.trim(),
    deliveryLocation: input.deliveryLocation.trim(),
    crossingDelivery: input.crossingDelivery.trim(),
    chargePerKg: input.chargePerKg.trim(),
    fixedParcelRate: input.fixedParcelRate.trim(),
  }
  if (id) {
    const existing = m.transports.find((t) => t.id === id)
    if (!existing) throw new Error('Transport not found')
    const oldLower = existing.name.trim().toLowerCase()
    Object.assign(existing, clean)
    if (!input.gstStateCode?.trim()) delete existing.gstStateCode
    if (oldLower && oldLower !== name.toLowerCase()) {
      for (const inw of db.inwards) {
        if ((inw.transport ?? '').trim().toLowerCase() === oldLower) inw.transport = name
      }
      for (const sup of m.suppliers) {
        if (sup.transportName.trim().toLowerCase() === oldLower) sup.transportName = name
        if (sup.crossingTransport.trim().toLowerCase() === oldLower) sup.crossingTransport = name
      }
      for (const po of m.purchaseOrders ?? []) {
        if ((po.transportName ?? '').trim().toLowerCase() === oldLower) po.transportName = name
      }
    }
    return existing
  }
  const row: TransportMaster = { id: uid(), ...clean }
  m.transports.push(row)
  return row
}

export function deleteTransport(db: DB, id: string) {
  const m = getMasters(db)
  const target = m.transports.find((t) => t.id === id)
  if (!target) return
  const key = target.name.trim().toLowerCase()
  const usedInwards = db.inwards.filter((i) => i.kind !== 'balanceReturn' && (i.transport ?? '').trim().toLowerCase() === key)
  if (usedInwards.length) {
    const sample = usedInwards.slice(0, 3).map((i) => i.no).join(', ')
    throw new Error(`Cannot delete "${target.name}" — used in ${usedInwards.length} inward bill${usedInwards.length === 1 ? '' : 's'} (${sample}).`)
  }
  const usedPos = (m.purchaseOrders ?? []).filter((po) => (po.transportName ?? '').trim().toLowerCase() === key)
  if (usedPos.length) {
    const sample = usedPos.slice(0, 3).map((po) => po.poNo).join(', ')
    throw new Error(`Cannot delete "${target.name}" — used in ${usedPos.length} purchase order${usedPos.length === 1 ? '' : 's'} (${sample}).`)
  }
  m.transports = m.transports.filter((t) => t.id !== id)
}

export function saveFabricMaster(db: DB, input: Omit<FabricMaster, 'id'>, id?: string): FabricMaster {
  const name = input.name.trim()
  if (!name) throw new Error('Enter fabric name')
  const m = getMasters(db)
  const clean: Omit<FabricMaster, 'id'> = {
    name,
    fabricType: input.fabricType.trim(),
    category: input.category.trim(),
    description: input.description.trim(),
    supplierName: input.supplierName.trim(),
    purchaseUnit: input.purchaseUnit.trim() || 'kgs',
    purchaseRate: round2(input.purchaseRate || 0),
    gsm: input.gsm.trim(),
    width: input.width.trim(),
    composition: input.composition.trim(),
    fabricMode: input.fabricMode.trim(),
    ...(input.image ? { image: input.image } : {}),
  }
  if (id) {
    const existing = m.fabrics.find((f) => f.id === id)
    if (!existing) throw new Error('Fabric not found')
    const oldLower = existing.name.trim().toLowerCase()
    Object.assign(existing, clean)
    if (!input.image) delete existing.image
    if (oldLower && oldLower !== name.toLowerCase()) {
      for (const inw of db.inwards) {
        if ((inw.fabric ?? '').trim().toLowerCase() === oldLower) inw.fabric = name
        for (const fab of inw.fabrics ?? []) {
          if (fab.name.trim().toLowerCase() === oldLower) fab.name = name
        }
      }
      for (const po of m.purchaseOrders ?? []) {
        for (const item of po.items) {
          if (item.fabricName.trim().toLowerCase() === oldLower) item.fabricName = name
        }
      }
    }
    return existing
  }
  const row: FabricMaster = { id: uid(), ...clean }
  m.fabrics.push(row)
  return row
}

export function deleteFabricMaster(db: DB, id: string) {
  const m = getMasters(db)
  const target = m.fabrics.find((f) => f.id === id)
  if (!target) return
  const key = target.name.trim().toLowerCase()
  const usedInwards = db.inwards.filter(
    (i) =>
      i.kind !== 'balanceReturn' &&
      ((i.fabric ?? '').trim().toLowerCase() === key || (i.fabrics ?? []).some((x) => x.name.trim().toLowerCase() === key)),
  )
  if (usedInwards.length) {
    const sample = usedInwards.slice(0, 3).map((i) => i.no).join(', ')
    throw new Error(`Cannot delete "${target.name}" — used in ${usedInwards.length} inward bill${usedInwards.length === 1 ? '' : 's'} (${sample}).`)
  }
  const usedPos = (m.purchaseOrders ?? []).filter((po) => po.items.some((x) => x.fabricName.trim().toLowerCase() === key))
  if (usedPos.length) {
    const sample = usedPos.slice(0, 3).map((po) => po.poNo).join(', ')
    throw new Error(`Cannot delete "${target.name}" — used in ${usedPos.length} purchase order${usedPos.length === 1 ? '' : 's'} (${sample}).`)
  }
  m.fabrics = m.fabrics.filter((f) => f.id !== id)
}

export interface PurchaseOrderInput {
  poNo: string
  poDate: string
  expectedDate?: string
  supplierId?: string
  supplierName: string
  supplierLocation?: string
  gstStateCode?: string
  transportId?: string
  transportName?: string
  crossingTransport?: string
  status: PurchaseOrderStatus
  notes?: string
  linkedInwardId?: string
  linkedInwardNo?: string
  items: PurchaseOrderItem[]
}

export function savePurchaseOrder(db: DB, input: PurchaseOrderInput, id?: string): PurchaseOrder {
  const supplierName = input.supplierName.trim()
  if (!supplierName) throw new Error('Enter or select a supplier')
  const poNo = input.poNo.trim() || nextPoNo(db)
  if (!input.poDate.trim()) throw new Error('Select a PO date')
  const items = input.items
    .map((x) => ({
      id: x.id || uid(),
      ...(x.fabricMasterId ? { fabricMasterId: x.fabricMasterId } : {}),
      fabricName: x.fabricName.trim(),
      ...(x.image ? { image: x.image } : {}),
      ...(x.colour?.trim() ? { colour: x.colour.trim() } : {}),
      ...(x.gsm?.trim() ? { gsm: x.gsm.trim() } : {}),
      ...(x.width?.trim() ? { width: x.width.trim() } : {}),
      qty: round3(x.qty || 0),
      unit: x.unit,
      rate: round2(x.rate || 0),
    }))
    .filter((x) => x.fabricName && x.qty > 0)
  if (!items.length) throw new Error('Add at least one fabric row with quantity > 0')

  const m = getMasters(db)
  m.purchaseOrders ??= []
  const matchedSup = m.suppliers.find((s) => s.name.trim().toLowerCase() === supplierName.toLowerCase())
  const matchedTr = input.transportName?.trim()
    ? m.transports.find((t) => t.name.trim().toLowerCase() === input.transportName!.trim().toLowerCase())
    : undefined

  const clean: Omit<PurchaseOrder, 'id' | 'createdAt'> = {
    poNo,
    poDate: input.poDate,
    ...(input.expectedDate?.trim() ? { expectedDate: input.expectedDate.trim() } : {}),
    ...(input.supplierId || matchedSup?.id ? { supplierId: input.supplierId || matchedSup?.id } : {}),
    supplierName,
    ...(input.supplierLocation?.trim() ? { supplierLocation: input.supplierLocation.trim() } : {}),
    ...(input.gstStateCode?.trim() ? { gstStateCode: input.gstStateCode.trim() } : {}),
    ...(input.transportId || matchedTr?.id ? { transportId: input.transportId || matchedTr?.id } : {}),
    ...(input.transportName?.trim() ? { transportName: input.transportName.trim() } : {}),
    ...(input.crossingTransport?.trim() ? { crossingTransport: input.crossingTransport.trim() } : {}),
    status: input.status,
    ...(input.notes?.trim() ? { notes: input.notes.trim() } : {}),
    ...(input.linkedInwardId ? { linkedInwardId: input.linkedInwardId } : {}),
    ...(input.linkedInwardNo ? { linkedInwardNo: input.linkedInwardNo } : {}),
    items: items.map((x) => {
      const fab = m.fabrics.find((f) => f.name.trim().toLowerCase() === x.fabricName.toLowerCase())
      return fab ? { ...x, fabricMasterId: fab.id } : x
    }),
  }

  if (id) {
    const existing = m.purchaseOrders.find((po) => po.id === id)
    if (!existing) throw new Error('Purchase Order not found')
    Object.keys(existing).forEach((k) => {
      if (k !== 'id' && k !== 'createdAt') delete (existing as unknown as Record<string, unknown>)[k]
    })
    Object.assign(existing, clean)
    return existing
  }
  const row: PurchaseOrder = { id: uid(), createdAt: nowStamp(), ...clean }
  m.purchaseOrders.unshift(row)
  db.nextPo = Math.max(db.nextPo ?? 1, 1) + 1
  return row
}

export function deletePurchaseOrder(db: DB, id: string) {
  const m = getMasters(db)
  m.purchaseOrders = (m.purchaseOrders ?? []).filter((po) => po.id !== id)
}

export function markPurchaseOrderReceived(db: DB, poId: string, inwardId: string, inwardNo: string) {
  const m = getMasters(db)
  const po = (m.purchaseOrders ?? []).find((x) => x.id === poId)
  if (!po) return
  po.status = 'Received'
  po.linkedInwardId = inwardId
  po.linkedInwardNo = inwardNo
}

export function saveBomTemplate(db: DB, input: Omit<BomTemplate, 'id'>, id?: string): BomTemplate {
  const name = input.name.trim() || [input.productCategory, input.productType].filter(Boolean).join(' — ') || 'Untitled BOM'
  const m = getMasters(db)
  const clean: Omit<BomTemplate, 'id'> = {
    name,
    styleName: input.styleName.trim(),
    styleNo: input.styleNo.trim(),
    brand: input.brand.trim(),
    productCategory: input.productCategory.trim(),
    productType: input.productType.trim(),
    fabricType: input.fabricType.trim(),
    fabricRate: round2(input.fabricRate || 0),
    materials: input.materials
      .map((r) => ({ id: r.id || uid(), name: r.name.trim(), qty: round2(r.qty || 0), unit: r.unit.trim() || 'pcs', rate: round2(r.rate || 0) }))
      .filter((r) => r.name),
    jobWorkCharges: input.jobWorkCharges
      .map((r) => ({ id: r.id || uid(), name: r.name.trim(), qty: round2(r.qty || 0), rate: round2(r.rate || 0) }))
      .filter((r) => r.name),
    additionalCharges: input.additionalCharges
      .map((r) => ({ id: r.id || uid(), name: r.name.trim(), qty: round2(r.qty || 0), rate: round2(r.rate || 0) }))
      .filter((r) => r.name),
    sizePrices: input.sizePrices
      .map((s) => {
        const row: BomTemplateSizeRow = {
          id: s.id || uid(),
          sizeLabel: s.sizeLabel.trim(),
          fabAvg: Number((s.fabAvg || 0).toFixed(4)),
        }
        if (s.rmCost != null && Number.isFinite(s.rmCost)) row.rmCost = round2(s.rmCost)
        if (s.abcAmount != null && Number.isFinite(s.abcAmount)) row.abcAmount = round2(s.abcAmount)
        if (s.landingPrice != null && Number.isFinite(s.landingPrice)) row.landingPrice = round2(s.landingPrice)
        return row
      })
      .filter((s) => s.sizeLabel),
  }
  if (id) {
    const existing = m.boms.find((b) => b.id === id)
    if (!existing) throw new Error('BOM not found')
    Object.assign(existing, clean)
    return existing
  }
  const row: BomTemplate = { id: uid(), ...clean }
  m.boms.push(row)
  return row
}

export function deleteBomTemplate(db: DB, id: string) {
  const m = getMasters(db)
  m.boms = m.boms.filter((b) => b.id !== id)
}

/* ==================== Cutting Assignments, End Bits & Downstream Routing ==================== */

function ensureCuttingEntriesArray(p: Production): CuttingEntry[] {
  if (!p.cuttingEntries || p.cuttingEntries.length === 0) {
    p.cuttingEntries = cuttingEntriesOf(p).map((e) => ({ ...e, id: e.id.startsWith('legacy_') ? uid() : e.id }))
  }
  return p.cuttingEntries
}

export function assignCuttingMaster(
  db: DB,
  productionId: string,
  entryId: string,
  masterName: string,
  note?: string,
): CuttingEntry {
  const p = getProduction(db, productionId)
  const worker = masterName.trim()
  if (!worker) throw new Error('Enter Cutting Master name')
  const entries = ensureCuttingEntriesArray(p)
  const entry = entries.find((e) => e.id === entryId)
  if (!entry) throw new Error('Cutting entry not found')
  const prev = entry.assignedMaster?.trim()
  if (prev !== worker) {
    entry.assignmentHistory = [
      ...(entry.assignmentHistory ?? []),
      {
        id: uid(),
        at: nowStamp(),
        ...(prev ? { from: prev } : {}),
        to: worker,
        department: 'cutting',
        ...(note?.trim() ? { note: note.trim() } : { note: prev ? 'Reassigned' : 'Assigned' }),
      },
    ]
  }
  entry.assignedMaster = worker
  if (!entry.status || entry.status === 'draft') entry.status = 'assigned'
  return entry
}

export function saveCuttingNotes(db: DB, productionId: string, entryId: string, notes: string): CuttingEntry {
  const p = getProduction(db, productionId)
  const entries = ensureCuttingEntriesArray(p)
  const entry = entries.find((e) => e.id === entryId)
  if (!entry) throw new Error('Cutting entry not found')
  entry.cuttingNotes = notes
  return entry
}

export function setCuttingStatus(
  db: DB,
  productionId: string,
  entryId: string,
  status: CuttingMasterStatus,
): CuttingEntry {
  const p = getProduction(db, productionId)
  const entries = ensureCuttingEntriesArray(p)
  const entry = entries.find((e) => e.id === entryId)
  if (!entry) throw new Error('Cutting entry not found')
  entry.status = status
  if (status === 'completed') {
    entry.cuttingStatus = 'submitted'
    entry.cuttingSubmittedAt = entry.cuttingSubmittedAt ?? nowStamp()
  } else if (status === 'approved') {
    entry.cuttingStatus = 'confirmed'
    entry.cuttingConfirmedAt = nowStamp()
  }
  return entry
}

export interface EndBitsCuttingInput {
  name?: string
  measure: Measure
  sourceEntryIds: string[]
  qty: number
  style: StyleDetails
  productCategory?: string
  productType?: string
  colours?: string[]
  sizePlan?: CuttingSizePlanItem[]
  layMarkingGrid?: LayMarkingGridItem[]
  colourLayAvgs?: Record<string, string>
  assignedMaster?: string
  manufacturingMethod?: ManufacturingMethod
  ownerInstructions?: string
  applicableUnits?: UnitId[]
  bom: (Omit<BomRow, 'id'> & { id?: string })[]
  charges?: Charges
  processCharges?: ProcessChargeConfig[]
}

/**
 * Creates a new "End Bits Cutting" task reusing remaining reusable end bits from completed cuttings
 * WITHOUT creating duplicate inward stock or treating end bits as scrap.
 */
export function createEndBitsCuttingTask(
  db: DB,
  productionId: string,
  input: EndBitsCuttingInput,
): CuttingEntry {
  const p = getProduction(db, productionId)
  const entries = ensureCuttingEntriesArray(p)
  if (!(input.qty > 0)) throw new Error('End bits quantity must be more than 0')
  if (!input.style.styleName.trim() && !input.style.styleId.trim()) {
    throw new Error('Select a style or enter a style name for End Bits Cutting')
  }
  const sourceEntries = entries.filter((e) => input.sourceEntryIds.includes(e.id))
  if (sourceEntries.length === 0) throw new Error('Select at least one source cutting with reusable end bits')
  if (sourceEntries.some((e) => e.measure !== input.measure)) {
    throw new Error('Cannot mix KG and Meter end bits in one End Bits Cutting task')
  }

  // Calculate total available reusable end bits across selected source entries
  // (count each overlapping End Bits task once so multi-source tasks are never double-subtracted)
  const sourceIdSet = new Set(sourceEntries.map((e) => e.id))
  const totalPool = round3(sourceEntries.reduce((sum, e) => sum + toNum(e.cuttingForm?.reusableLeftover ?? ''), 0))
  const alreadyUsedByTasks = round3(
    entries
      .filter((x) => x.isEndBitsTask && x.endBitsSource?.cuttingEntryIds.some((cid) => sourceIdSet.has(cid)))
      .reduce((s, x) => s + (x.endBitsSource?.qty ?? 0), 0),
  )
  const availableEndBits = round3(Math.max(0, totalPool - alreadyUsedByTasks))
  const reqQty = round3(input.qty)
  if (reqQty > availableEndBits + 0.005) {
    throw new Error(`Requested ${reqQty} exceeds available reusable end bits (${availableEndBits})`)
  }

  // Trace back to original pieceIds and weighted average rate (no fresh stock deduction!)
  const sourceTakes = sourceEntries.flatMap((e) => e.takes)
  const totalTakeQty = sourceTakes.reduce((s, t) => s + t.qty, 0)
  const avgRate =
    totalTakeQty > 0 ? round2(sourceTakes.reduce((s, t) => s + t.qty * t.rate, 0) / totalTakeQty) : 0
  const firstTake = sourceTakes[0]
  const pieceIds = [...new Set(sourceTakes.map((t) => t.pieceId))]

  const master = input.assignedMaster?.trim() || undefined
  const processCharges = normalizeProcessCharges(input.processCharges, input.charges, input.measure)
  const cleanGrid = (input.layMarkingGrid ?? [])
    .map((g) => ({ id: g.id || uid(), size: g.size.trim(), qty: Math.max(0, Number(g.qty) || 0) }))
    .filter((g) => g.size)
  const cleanSizePlan = (input.sizePlan ?? [])
    .map((s) => ({ id: s.id || uid(), label: s.label.trim(), qty: Math.max(0, Number(s.qty) || 0) }))
    .filter((s) => s.label)

  const newEntry: CuttingEntry = {
    id: uid(),
    name: input.name?.trim() || 'End Bits Cutting',
    createdAt: nowStamp(),
    measure: input.measure,
    productionType: input.measure === 'm' ? 'woven' : 'knitted',
    manufacturingMethod: input.manufacturingMethod ?? 'inHouse',
    // Reference original piece rate without mutating inward stock.usedQty!
    takes: firstTake
      ? [{ inwardId: firstTake.inwardId, pieceId: firstTake.pieceId, qty: reqQty, rate: avgRate }]
      : [],
    style: { ...input.style },
    ...(input.productCategory?.trim() ? { productCategory: input.productCategory.trim() } : {}),
    ...(input.productType?.trim() ? { productType: input.productType.trim() } : {}),
    ...(input.colours?.length ? { colours: input.colours.map((c) => c.trim()).filter(Boolean) } : {}),
    ...(cleanSizePlan.length ? { sizePlan: cleanSizePlan } : {}),
    ...(cleanGrid.length ? { layMarkingGrid: cleanGrid } : {}),
    ...(input.colourLayAvgs ? { colourLayAvgs: input.colourLayAvgs } : {}),
    ...(master
      ? {
          assignedMaster: master,
          assignmentHistory: [{ id: uid(), at: nowStamp(), to: master, department: 'cutting', note: 'Assigned End Bits Cutting' }],
        }
      : {}),
    ...(input.ownerInstructions?.trim() ? { ownerInstructions: input.ownerInstructions.trim() } : {}),
    ...(input.applicableUnits?.length ? { applicableUnits: input.applicableUnits } : {}),
    status: master ? 'assigned' : 'draft',
    isEndBitsTask: true,
    endBitsSource: {
      productionId: p.id,
      cuttingEntryIds: sourceEntries.map((e) => e.id),
      pieceIds,
      qty: reqQty,
      measure: input.measure,
    },
    bom: normalizeBom(input.bom),
    charges: syncFlatCharges(input.charges, processCharges),
    ...(processCharges !== undefined ? { processCharges } : {}),
    cuttingStatus: 'pending',
    balanceReturns: [],
  }
  entries.push(newEntry)
  return newEntry
}

/**
 * Assigns one or more COMPLETE cutting entries to a single employee in a department.
 * Never splits one cutting entry between two different employees in the same department.
 */
export function assignDepartmentCuttings(
  db: DB,
  productionId: string,
  unit: UnitId,
  cuttingEntryIds: string[],
  worker: string,
  issuedQtyByEntry?: Record<string, number>,
): DepartmentAssignment[] {
  const p = getProduction(db, productionId)
  const cleanWorker = worker.trim()
  if (!cleanWorker) throw new Error('Enter employee / worker name')
  if (cuttingEntryIds.length === 0) throw new Error('Select at least one cutting entry')
  const entries = ensureCuttingEntriesArray(p)
  const results: DepartmentAssignment[] = []
  for (const eid of cuttingEntryIds) {
    const entry = entries.find((e) => e.id === eid)
    if (!entry) throw new Error('Cutting entry not found')
    if (entry.applicableUnits && entry.applicableUnits.length > 0 && !entry.applicableUnits.includes(unit)) {
      throw new Error(`${entry.name} skips ${unitInfo(unit).short}`)
    }
    const list = (entry.departmentAssignments ??= [])
    const existing = list.find((a) => a.unit === unit)
    const cutQty = toNum(entry.cuttingForm?.prodQty ?? '')
    const issuedQty = issuedQtyByEntry?.[eid] ?? existing?.issuedQty ?? (cutQty > 0 ? cutQty : undefined)
    if (existing) {
      const prev = existing.worker
      if (prev !== cleanWorker) {
        existing.history = [
          ...(existing.history ?? []),
          { id: uid(), at: nowStamp(), from: prev, to: cleanWorker, department: unit, note: 'Reassigned' },
        ]
      }
      existing.worker = cleanWorker
      if (issuedQty != null) existing.issuedQty = issuedQty
      if (existing.status === 'waiting_assignment') existing.status = 'assigned'
      results.push(existing)
    } else {
      const a: DepartmentAssignment = {
        cuttingEntryId: eid,
        unit,
        worker: cleanWorker,
        assignedAt: nowStamp(),
        status: 'assigned',
        ...(issuedQty != null ? { issuedQty } : {}),
        history: [{ id: uid(), at: nowStamp(), to: cleanWorker, department: unit, note: 'Assigned' }],
      }
      list.push(a)
      results.push(a)
    }
  }
  return results
}

export function recordDepartmentWork(
  db: DB,
  productionId: string,
  unit: UnitId,
  cuttingEntryId: string,
  input: {
    issuedQty?: number
    receivedQty: number
    rejectedQty?: number
    remarks?: string
    status?: DepartmentStatus
  },
): DepartmentAssignment {
  const p = getProduction(db, productionId)
  const entries = ensureCuttingEntriesArray(p)
  const entry = entries.find((e) => e.id === cuttingEntryId)
  if (!entry) throw new Error('Cutting entry not found')
  const list = (entry.departmentAssignments ??= [])
  const existing = list.find((a) => a.unit === unit)
  if (!existing) throw new Error(`${entry.name} is not assigned in ${unitInfo(unit).short} yet`)
  const issued = input.issuedQty ?? existing.issuedQty ?? 0
  const received = Math.max(0, round2(input.receivedQty))
  const rejected = Math.max(0, round2(input.rejectedQty ?? 0))
  if (issued > 0 && received + rejected > issued + 0.001) {
    throw new Error(`Received (${received}) + Rejected (${rejected}) cannot exceed Issued (${issued})`)
  }
  if (input.issuedQty != null) existing.issuedQty = input.issuedQty
  existing.receivedQty = received
  existing.rejectedQty = rejected
  if (input.remarks !== undefined) existing.remarks = input.remarks.trim()
  existing.status =
    input.status ??
    (issued > 0 && received + rejected >= issued
      ? 'completed'
      : received > 0 || rejected > 0
        ? 'partially_completed'
        : existing.status)
  return existing
}

export function addConditionalRoute(
  db: DB,
  productionId: string,
  input: {
    cuttingEntryId: string
    groupLabel: string
    sizes?: string[]
    qty: number
    fromUnit: UnitId
    toUnit: UnitId
    skippedUnits: UnitId[]
    worker?: string
    remarks?: string
  },
): ConditionalRoute {
  const p = getProduction(db, productionId)
  const entries = ensureCuttingEntriesArray(p)
  const entry = entries.find((e) => e.id === input.cuttingEntryId)
  if (!entry) throw new Error('Cutting entry not found')
  const groupLabel = input.groupLabel.trim()
  if (!groupLabel) throw new Error('Enter product / size group label (e.g. Boys pieces)')
  const qtyVal = round2(input.qty)
  if (!(qtyVal > 0)) throw new Error('Routed quantity must be more than 0')
  const routes = (entry.conditionalRoutes ??= [])
  const cutQty = toNum(entry.cuttingForm?.prodQty ?? '')
  const alreadyRouted = routes
    .filter((r) => r.fromUnit === input.fromUnit)
    .reduce((s, r) => s + r.qty, 0)
  if (cutQty > 0 && alreadyRouted + qtyVal > cutQty + 0.001) {
    throw new Error(
      `Routed total (${alreadyRouted + qtyVal}) exceeds ${entry.name} cutting quantity (${cutQty})`,
    )
  }
  const route: ConditionalRoute = {
    id: uid(),
    cuttingEntryId: entry.id,
    groupLabel,
    ...(input.sizes?.length ? { sizes: input.sizes } : {}),
    qty: qtyVal,
    fromUnit: input.fromUnit,
    toUnit: input.toUnit,
    skippedUnits: input.skippedUnits,
    ...(input.worker?.trim() ? { worker: input.worker.trim() } : {}),
    status: input.worker?.trim() ? 'assigned' : 'waiting_assignment',
    ...(input.remarks?.trim() ? { remarks: input.remarks.trim() } : {}),
    createdAt: nowStamp(),
  }
  routes.push(route)
  return route
}

export function updateConditionalRouteProgress(
  db: DB,
  productionId: string,
  cuttingEntryId: string,
  routeId: string,
  input: { receivedQty: number; rejectedQty?: number; remarks?: string; status?: DepartmentStatus },
): ConditionalRoute {
  const p = getProduction(db, productionId)
  const entries = ensureCuttingEntriesArray(p)
  const entry = entries.find((e) => e.id === cuttingEntryId)
  if (!entry) throw new Error('Cutting entry not found')
  const route = (entry.conditionalRoutes ?? []).find((r) => r.id === routeId)
  if (!route) throw new Error('Route not found')
  const rec = Math.max(0, round2(input.receivedQty))
  const rej = Math.max(0, round2(input.rejectedQty ?? 0))
  if (rec + rej > route.qty + 0.001) {
    throw new Error(`Received (${rec}) + Rejected (${rej}) cannot exceed routed qty (${route.qty})`)
  }
  route.receivedQty = rec
  route.rejectedQty = rej
  if (input.remarks !== undefined) route.remarks = input.remarks.trim()
  route.status =
    input.status ?? (rec + rej >= route.qty ? 'completed' : rec > 0 || rej > 0 ? 'partially_completed' : route.status)
  return route
}
