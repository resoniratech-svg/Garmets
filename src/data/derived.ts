// Read-only helpers that work out totals and statuses from the stored data.
import { BOM_UNIT_CONVERSIONS, CHARGE_KEYS, chargeLabel, UNIT_IDS, unitChargeKey, unitInfo } from './constants'
import { cuttingsOf, isNewFormat, issuesOf, newFormatStatus, partsReadyForNext } from './flow'
import { round2, toNum } from './format'
import type {
  BomRow,
  ChargeBasis,
  ChargeKey,
  Charges,
  CuttingBatch,
  CuttingColourEntry,
  CuttingEntry,
  DB,
  Inward,
  InwardFabric,
  ManufacturingMethod,
  Measure,
  PackedCell,
  Piece,
  PieceType,
  ProcessChargeConfig,
  Production,
  ProductionTake,
  ProductionType,
  Step,
  StyleDetails,
  StyleMaster,
  UnitId,
  VendorRate,
  WorkForm,
} from './types'

export const round3 = (n: number) => Math.round(n * 1000) / 1000

export interface LaySizeRatio {
  size: string
  perLay: number
}

export interface ColourSizeBreakdown {
  size: string
  perLay: number
  totalLays: number
  prodQty: number
}

export interface CuttingColourRowSummary {
  id: string
  sNo: number
  fabricName?: string
  pieceType?: PieceType
  weightKg?: number
  unit?: Measure
  rate?: number
  inwardNo?: string
  parcelNo?: string
  remarks?: string
  laySize: string
  piecesPerLay: number
  layAvgKg: number
  hasLayAvg: boolean
  layQty: number
  prodQty: number
  consumedQty: number
  onePieceAvgKg: number
  onePieceAvgGrams: number
  rawBalanceDiff: number
  exceedsFabric: boolean
  wastageKg: number
}

export interface CuttingColourSummary {
  id: string
  colour: string
  rollCount: number
  totalFabricWeight: number
  rollLayQty: number
  laySize: string
  sizeRatios: LaySizeRatio[]
  piecesPerLay: number
  layAvgKg: number
  hasLayAvg: boolean
  layQty: number
  prodQty: number
  sizeBreakdown: ColourSizeBreakdown[]
  rows: CuttingColourRowSummary[]
  consumedQty: number
  onePieceAvgKg: number
  onePieceAvgGrams: number
  rawBalanceDiff: number
  exceedsFabric: boolean
  balanceOrWastage: number
  disposition: 'balance' | 'wastage' | 'split'
  reusableBalance: number
  scrapWastage: number
}

/**
 * Parse Lay Marking Size text with optional per-lay piece ratios:
 * - "M/3, L/3, XL/3, 2XL/3" -> [{ size: 'M', perLay: 3 }, ...]
 * - "M, L, XL" or "28-30-32-34" -> [{ size: 'M', perLay: 1 }, ...]
 */
export function parseLaySizeRatios(laySize: string): LaySizeRatio[] {
  const s = laySize.trim()
  if (!s) return []
  const hasCommaOrSemi = /[,;]/.test(s)
  const hasRatioSyntax = /[\/:*=]\s*\d/.test(s)
  const rawTokens = hasCommaOrSemi
    ? s.split(/[,;]+/)
    : hasRatioSyntax
      ? s.split(/\s+/)
      : s.split(/[-/\s]+/)
  const out: LaySizeRatio[] = []
  for (const raw of rawTokens) {
    const t = raw.trim()
    if (!t) continue
    const match = t.match(/^(.+?)\s*[\/:*=]\s*(\d+(?:\.\d+)?)$/)
    if (match) {
      const size = match[1].trim()
      const perLay = Number(match[2])
      if (size && perLay > 0) out.push({ size, perLay })
    } else {
      out.push({ size: t, perLay: 1 })
    }
  }
  return out
}

/** Parse Lay Marking Size text (e.g. "M/3, L/3, XL/3, 2XL/3", "M, L, XL", "28-30-32-34") into size names. */
export function parseLaySizes(laySize: string): string[] {
  return parseLaySizeRatios(laySize).map((r) => r.size)
}

/** Calculate colour-wise fabric weight, 7-field row values, consumed qty, 1-pc avg, and production wastage. */
export function calcCuttingColourSummary(entry: CuttingColourEntry): CuttingColourSummary {
  const sourceRows: CuttingColourEntry['rows'] =
    entry.rows && entry.rows.length > 0
      ? entry.rows
      : [
          {
            id: `${entry.id}_r1`,
            laySize: entry.laySize,
            layAvgKg: entry.layAvgKg,
            layQty: entry.layQtyOverride?.trim()
              ? entry.layQtyOverride
              : String(entry.rolls.reduce((s, r) => s + (Number(r.layQty) || 0), 0) || ''),
          },
        ]

  const hasPerRowWeight = sourceRows.some((r) => r.weightKg != null)
  const rollWeightSum = round3(entry.rolls.reduce((s, r) => s + (Number(r.weightKg) || 0), 0))
  const rowWeightSum = round3(sourceRows.reduce((s, r) => s + (Number(r.weightKg) || 0), 0))
  const totalFabricWeight = hasPerRowWeight
    ? rowWeightSum
    : entry.totalFabricWeightKg != null
      ? round3(Math.max(0, entry.totalFabricWeightKg))
      : rollWeightSum
  const rollLayQty = entry.rolls.reduce((s, r) => s + (Number(r.layQty) || 0), 0)

  let cumulativeConsumed = 0
  const rows: CuttingColourRowSummary[] = sourceRows.map((row, index) => {
    const sizeRatios = parseLaySizeRatios(row.laySize || entry.laySize)
    const piecesPerLay = sizeRatios.reduce((s, r) => s + r.perLay, 0)
    const layQty = Math.max(0, toNum(row.layQty))
    const layAvgKg = Math.max(0, toNum(row.layAvgKg || entry.layAvgKg))
    const hasLayAvg = layAvgKg > 0
    const prodQty = round2(piecesPerLay * layQty)
    const consumedQty = hasLayAvg && layQty > 0 ? round3(layQty * layAvgKg) : 0
    const onePieceAvgKg = consumedQty > 0 && prodQty > 0 ? round3(consumedQty / prodQty) : 0
    const onePieceAvgGrams = consumedQty > 0 && prodQty > 0 ? round2((consumedQty / prodQty) * 1000) : 0
    cumulativeConsumed = round3(cumulativeConsumed + consumedQty)

    const rowWeight = row.weightKg != null ? round3(Math.max(0, row.weightKg)) : undefined
    const rawBalanceDiff =
      hasLayAvg && layQty > 0
        ? round3((rowWeight != null ? rowWeight : totalFabricWeight) - (rowWeight != null ? consumedQty : cumulativeConsumed))
        : 0
    const exceedsFabric =
      hasLayAvg && layQty > 0 && (rowWeight != null ? consumedQty > rowWeight + 1e-6 : cumulativeConsumed > totalFabricWeight + 1e-6)
    const wastageKg =
      hasLayAvg && layQty > 0 ? (rowWeight != null ? rawBalanceDiff : round3(Math.max(0, rawBalanceDiff))) : 0

    return {
      id: row.id,
      sNo: index + 1,
      fabricName: row.fabricName,
      pieceType: row.pieceType,
      weightKg: rowWeight,
      unit: row.unit,
      rate: row.rate,
      inwardNo: row.inwardNo,
      parcelNo: row.parcelNo,
      remarks: row.remarks,
      laySize: row.laySize,
      piecesPerLay,
      layAvgKg,
      hasLayAvg,
      layQty,
      prodQty,
      consumedQty,
      onePieceAvgKg,
      onePieceAvgGrams,
      rawBalanceDiff,
      exceedsFabric,
      wastageKg,
    }
  })

  const firstRow = rows[0]
  const laySize = sourceRows.map((r) => r.laySize.trim()).filter(Boolean).join(' + ') || entry.laySize
  const sizeRatios = parseLaySizeRatios(firstRow?.laySize ?? entry.laySize)
  const piecesPerLay = sizeRatios.reduce((s, r) => s + r.perLay, 0)
  const layQty = round2(rows.reduce((s, r) => s + r.layQty, 0))
  const prodQty = round2(rows.reduce((s, r) => s + r.prodQty, 0))
  const consumedQty = round3(rows.reduce((s, r) => s + r.consumedQty, 0))
  const hasLayAvg = rows.some((r) => r.hasLayAvg)
  const layAvgKg = firstRow?.layAvgKg ?? 0
  const sizeBreakdown: ColourSizeBreakdown[] = rows.length === 1
    ? sizeRatios.map((r) => ({
        size: r.size,
        perLay: r.perLay,
        totalLays: layQty,
        prodQty: round2(r.perLay * layQty),
      }))
    : []
  const onePieceAvgKg = consumedQty > 0 && prodQty > 0 ? round3(consumedQty / prodQty) : 0
  const onePieceAvgGrams = consumedQty > 0 && prodQty > 0 ? round2((consumedQty / prodQty) * 1000) : 0
  const rawBalanceDiff = hasLayAvg && consumedQty > 0 ? round3(totalFabricWeight - consumedQty) : 0
  const exceedsFabric = hasLayAvg && consumedQty > totalFabricWeight + 1e-6
  const balanceOrWastage = hasLayAvg && consumedQty > 0 ? round3(Math.max(0, rawBalanceDiff)) : 0
  const disposition = entry.balanceDisposition ?? 'balance'
  let scrapWastage = 0
  let reusableBalance = balanceOrWastage
  if (!hasLayAvg || !(consumedQty > 0)) {
    scrapWastage = 0
    reusableBalance = 0
  } else if (disposition === 'wastage') {
    scrapWastage = balanceOrWastage
    reusableBalance = 0
  } else if (disposition === 'split') {
    scrapWastage = round3(Math.min(balanceOrWastage, Math.max(0, toNum(entry.scrapWastageKg ?? ''))))
    reusableBalance = round3(Math.max(0, balanceOrWastage - scrapWastage))
  }
  return {
    id: entry.id,
    colour: entry.colour.trim() || 'Unnamed Colour',
    rollCount: entry.rolls.length,
    totalFabricWeight,
    rollLayQty,
    laySize,
    sizeRatios,
    piecesPerLay,
    layAvgKg,
    hasLayAvg,
    layQty,
    prodQty,
    sizeBreakdown,
    rows,
    consumedQty,
    onePieceAvgKg,
    onePieceAvgGrams,
    rawBalanceDiff,
    exceedsFabric,
    balanceOrWastage,
    disposition,
    reusableBalance,
    scrapWastage,
  }
}

/** Combined multi-colour summary: overall average = total consumed ÷ total production qty (never average colour averages directly). */
export function summarizeColourCuttings(entries: CuttingColourEntry[]) {
  const perColour = entries.map(calcCuttingColourSummary)
  const totalFabricWeight = round3(perColour.reduce((s, c) => s + c.totalFabricWeight, 0))
  const totalLayQty = perColour.reduce((s, c) => s + c.layQty, 0)
  const totalProdQty = round2(perColour.reduce((s, c) => s + c.prodQty, 0))
  const totalConsumedQty = round3(perColour.reduce((s, c) => s + c.consumedQty, 0))
  const totalBalanceWastage = round3(perColour.reduce((s, c) => s + c.balanceOrWastage, 0))
  const totalReusableBalance = round3(perColour.reduce((s, c) => s + c.reusableBalance, 0))
  const totalScrapWastage = round3(perColour.reduce((s, c) => s + c.scrapWastage, 0))
  const overallOnePieceKg = totalConsumedQty > 0 && totalProdQty > 0 ? round3(totalConsumedQty / totalProdQty) : 0
  const overallOnePieceGrams = totalConsumedQty > 0 && totalProdQty > 0 ? round2((totalConsumedQty / totalProdQty) * 1000) : 0
  const anyExceedsFabric = perColour.some((c) => c.exceedsFabric)
  return {
    perColour,
    totalFabricWeight,
    totalLayQty,
    totalProdQty,
    totalConsumedQty,
    totalBalanceWastage,
    totalReusableBalance,
    totalScrapWastage,
    overallOnePieceKg,
    overallOnePieceGrams,
    anyExceedsFabric,
  }
}

/** One Piece Avg = Lay Marking Avg / Lay Marking Qty (up to 3 decimals). */
export function calcOnePieceAvg(layAvg: number, layQty: number): number {
  return layAvg > 0 && layQty > 0 ? round3(layAvg / layQty) : 0
}

/** Calculate whole pieces cut, garment consumed qty, and non-wastage leftover balance from raw fabric. */
export function calcCuttingFromRaw(
  rawQty: number,
  onePieceAvg: number,
  scrapWastage = 0,
): { usable: number; pieces: number; garmentConsumed: number; remainderBalance: number } {
  const usable = Math.max(0, round3(rawQty - Math.max(0, scrapWastage)))
  if (!(onePieceAvg > 0) || !(usable > 0)) {
    return { usable, pieces: 0, garmentConsumed: 0, remainderBalance: usable }
  }
  const pieces = Math.floor((usable + 1e-9) / onePieceAvg)
  const garmentConsumed = round3(pieces * onePieceAvg)
  const remainderBalance = round3(Math.max(0, usable - garmentConsumed))
  return { usable, pieces, garmentConsumed, remainderBalance }
}

/** Aggregate multiple cutting sections / lays into overall cutting totals and leftover cloth balance. */
export function summarizeCuttingBatches(batches: CuttingBatch[]) {
  const pieces = batches.reduce((s, b) => s + (b.pieces || 0), 0)
  const consumed = round3(batches.reduce((s, b) => s + (b.consumed || 0), 0))
  const scrapWastage = round3(batches.reduce((s, b) => s + (b.scrapWastage || 0), 0))
  const reusableLeftover = round3(batches.reduce((s, b) => s + (b.reusableLeftover || 0), 0))
  const rawQty = round3(
    batches.reduce((s, b) => s + (b.rawQty != null ? b.rawQty : b.consumed + b.scrapWastage + b.reusableLeftover), 0),
  )
  const avgPerPiece = pieces > 0 ? round3(consumed / pieces) : 0
  return { pieces, consumed, scrapWastage, reusableLeftover, rawQty, avgPerPiece }
}

export type Tone = 'green' | 'amber' | 'red' | 'grey' | 'indigo'

export interface PieceRow {
  piece: Piece
  inward: Inward
  takenQty: number
  rate: number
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

export const inwardUnit = (i: Pick<Inward, 'billUnit' | 'measure'>): Measure => i.billUnit ?? i.measure ?? 'kg'
export const pieceUnit = (i: Pick<Inward, 'billUnit' | 'measure'>, pc: Pick<Piece, 'unit'>): Measure => pc.unit ?? inwardUnit(i)
export const inwardDate = (i: Pick<Inward, 'grd' | 'date'>): string => i.grd || i.date || ''

export function inwardFabricOfPiece(inw: Inward, pc: Piece): InwardFabric {
  const found = (inw.fabrics ?? []).find((f) => f.id === pc.fabricId)
  if (found) return found
  if (inw.fabrics?.length) return inw.fabrics[0]
  return { id: pc.fabricId || 'f1', name: inw.fabric?.trim() || 'Fabric', price: pc.rate ?? inw.rate ?? 0 }
}

/** Persistent readable Roll / Lump ID */
export const pieceCode = (inw: Pick<Inward, 'no'>, pc: Pick<Piece, 'id' | 'code' | 'type' | 'sno'>): string =>
  pc.code?.trim() || `${inw.no}-${pc.type === 'Roll' ? 'R' : 'L'}${pc.sno}`

/** Resolved colour of a piece (piece-level override first, then its fabric's colour). */
export const pieceColour = (inw: Inward, pc: Piece): string => pc.colour?.trim() || inwardFabricOfPiece(inw, pc).colour?.trim() || ''

export function pieceUsed(pc: { qty: number; usedQty?: number; usedIn?: string }): number {
  if (typeof pc.usedQty === 'number') return round2(Math.max(0, pc.usedQty))
  return pc.usedIn ? round2(pc.qty) : 0
}

export function pieceAvailable(pc: { qty: number; usedQty?: number; usedIn?: string }): number {
  return round2(Math.max(0, pc.qty - pieceUsed(pc)))
}

export function pieceStatus(pc: { qty: number; usedQty?: number; usedIn?: string }): 'Available' | 'Partly used' | 'Used' {
  const avail = pieceAvailable(pc)
  const used = pieceUsed(pc)
  if (avail <= 0.004) return 'Used'
  if (used > 0.004) return 'Partly used'
  return 'Available'
}

/** Auto-selects pieces in order until targetQty is reached; last piece is taken partly if needed. */
export function autoTake<T extends { id: string; qty: number; usedQty?: number; usedIn?: string; rate?: number }>(
  pieces: T[],
  targetQty: number,
): { pieceId: string; qty: number; rate: number }[] {
  let rem = round2(Math.max(0, targetQty))
  if (rem <= 0) return []
  const out: { pieceId: string; qty: number; rate: number }[] = []
  for (const pc of pieces) {
    if (rem <= 0.0001) break
    const avail = pieceAvailable(pc)
    if (avail <= 0.0001) continue
    const take = round2(Math.min(avail, rem))
    out.push({ pieceId: pc.id, qty: take, rate: pc.rate ?? 0 })
    rem = round2(rem - take)
  }
  return out
}

/** Returns cutting entries of a production (or synthesizes a single entry for legacy single-cutting productions). */
export function cuttingEntriesOf(p: Production): CuttingEntry[] {
  if (p.cuttingEntries && p.cuttingEntries.length > 0) return p.cuttingEntries
  const cutStep = stepOf(p, 'cutting')
  const cuttingStatus: CuttingEntry['cuttingStatus'] =
    cutStep?.status === 'confirmed' ? 'confirmed' : cutStep?.status === 'submitted' ? 'submitted' : 'pending'
  return [
    {
      id: `legacy_${p.id}`,
      name: 'Cut #1',
      createdAt: p.createdAt,
      measure: p.measure,
      productionType: p.productionType,
      manufacturingMethod: p.manufacturingMethod ?? 'inHouse',
      takes: p.takes ?? [],
      style: p.style,
      bom: p.bom ?? [],
      charges: p.charges,
      ...(p.processCharges !== undefined ? { processCharges: p.processCharges } : {}),
      ...(cutStep?.form ? { cuttingForm: cutStep.form } : {}),
      cuttingStatus,
      ...(cutStep?.submittedAt ? { cuttingSubmittedAt: cutStep.submittedAt } : {}),
      ...(cutStep?.confirmedAt ? { cuttingConfirmedAt: cutStep.confirmedAt } : {}),
      balanceReturns: p.balanceReturns ?? [],
    },
  ]
}

export function takesPiecesOf(db: DB, takes: ProductionTake[]): PieceRow[] {
  const out: PieceRow[] = []
  for (const t of takes) {
    const inward = t.inwardId
      ? db.inwards.find((i) => i.id === t.inwardId)
      : db.inwards.find((i) => i.pieces.some((x) => x.id === t.pieceId))
    const piece = inward?.pieces.find((x) => x.id === t.pieceId)
    if (inward && piece) {
      out.push({ inward, piece, takenQty: t.qty, rate: t.rate ?? piece.rate })
    }
  }
  return out
}

export function productionTakes(db: DB, p: Production): ProductionTake[] {
  if (p.cuttingEntries && p.cuttingEntries.length > 0) {
    return p.cuttingEntries.filter((e) => !e.isEndBitsTask).flatMap((e) => e.takes ?? [])
  }
  if (p.takes?.length) return p.takes
  return (p.pieceRefs ?? []).flatMap((r) => {
    const inward = db.inwards.find((i) => i.id === r.inwardId)
    const piece = inward?.pieces.find((x) => x.id === r.pieceId)
    return inward && piece ? [{ pieceId: piece.id, inwardId: inward.id, qty: piece.qty, rate: piece.rate }] : []
  })
}

export function piecesOf(db: DB, p: Production): PieceRow[] {
  return takesPiecesOf(db, productionTakes(db, p))
}

export interface Totals {
  qty: number
  cost: number
  avg: number
}

/** Weighted average: Σ(qty × rate) ÷ Σqty */
export function totals(items: { qty: number; rate: number }[]): Totals {
  const q = items.reduce((s, p) => s + p.qty, 0)
  const cost = items.reduce((s, p) => s + p.qty * p.rate, 0)
  return { qty: round2(q), cost: round2(cost), avg: q > 0 ? cost / q : 0 }
}

/** Extracts multiplier from piece-count units like "2 pcs", "2pcs", or legacy "pcs2". Defaults to 1. */
export function pcsUnitCount(unit?: string): number {
  const s = (unit ?? '').trim()
  const m = s.match(/^(\d+(?:\.\d+)?)\s*pcs?$/i) ?? s.match(/^pcs?\s*(\d+(?:\.\d+)?)$/i)
  if (!m) return 1
  const n = Number(m[1])
  return Number.isFinite(n) && n > 0 ? n : 1
}

export function bomConversionFactor(row: Pick<BomRow, 'unit' | 'consumeUnit' | 'conversionFactor'>): number {
  if (row.conversionFactor && row.conversionFactor > 0) return row.conversionFactor
  const consume = row.consumeUnit?.trim().toLowerCase()
  const rateUnit = row.unit?.trim().toLowerCase()
  if (consume && rateUnit && consume !== rateUnit) {
    if (consume === 'pcs' || consume === 'piece' || consume === 'pieces') {
      return BOM_UNIT_CONVERSIONS[rateUnit] ?? 1
    }
    if ((consume === 'g' || consume === 'gram' || consume === 'grams') && rateUnit === 'kg') {
      return 1000
    }
  }
  return 1
}

export const bomRowAmount = (row: Pick<BomRow, 'qtyPerPiece' | 'rate'> & Partial<Pick<BomRow, 'unit' | 'consumeUnit' | 'conversionFactor'>>) => {
  const factor = bomConversionFactor({ unit: row.unit ?? 'pcs', consumeUnit: row.consumeUnit, conversionFactor: row.conversionFactor })
  return round2(((row.qtyPerPiece || 0) / factor) * (row.rate || 0))
}

export const bomPerPiece = (bom: (Pick<BomRow, 'qtyPerPiece' | 'rate'> & Partial<Pick<BomRow, 'unit' | 'consumeUnit' | 'conversionFactor'>>)[] | undefined) =>
  round2(
    (bom ?? []).reduce((s, b) => {
      const factor = bomConversionFactor({ unit: b.unit ?? 'pcs', consumeUnit: b.consumeUnit, conversionFactor: b.conversionFactor })
      return s + ((b.qtyPerPiece || 0) / factor) * (b.rate || 0)
    }, 0),
  )

export const chargesPerPiece = (charges: Partial<Charges> | undefined) =>
  round2(CHARGE_KEYS.reduce((s, k) => s + (charges?.[k] ?? 0), 0))

export const estimatePieces = (allocatedQty: number, perPiece: number): number =>
  allocatedQty > 0 && perPiece > 0 ? Math.floor(allocatedQty / perPiece) : 0

export const styleConsumptionForMethod = (
  st: Pick<StyleMaster, 'fabricPerPiece' | 'inHousePerPiece' | 'outsidePerPiece'> | undefined,
  method: ManufacturingMethod,
): number => {
  if (!st) return 0
  return (method === 'outside' ? st.outsidePerPiece : st.inHousePerPiece) ?? st.fabricPerPiece ?? 0
}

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

export const inwardCheck = (i: Inward) => {
  const u = inwardUnit(i)
  const matchingTotal = i.pieces.reduce((s, p) => (pieceUnit(i, p) === u ? s + p.qty : s), 0)
  return checkQty(matchingTotal, i.billQty)
}

export interface InwardFabricTotal {
  fabricId: string
  name: string
  price: number
  lumps: number
  rolls: number
  pieces: number
  qty: number
  qtyKg: number
  qtyM: number
  value: number
}

export interface InwardTotalsSummary {
  byFabric: InwardFabricTotal[]
  lumps: number
  rolls: number
  pieces: number
  totalQty: number
  totalKg: number
  totalM: number
  totalValue: number
}

/** Physical number of lumps/rolls represented by one Piece row (defaults to 1). */
export const piecePcsCount = (pc: Pick<Piece, 'pcsCount'>): number => {
  const n = Math.round(Number(pc.pcsCount ?? 1))
  return Number.isFinite(n) && n >= 1 ? n : 1
}

export function inwardFabricTotals(inw: Inward): InwardTotalsSummary {
  const map = new Map<string, InwardFabricTotal>()
  for (const fab of inw.fabrics ?? []) {
    map.set(fab.id, { fabricId: fab.id, name: fab.name, price: fab.price, lumps: 0, rolls: 0, pieces: 0, qty: 0, qtyKg: 0, qtyM: 0, value: 0 })
  }
  for (const pc of inw.pieces) {
    const fab = inwardFabricOfPiece(inw, pc)
    const u = pieceUnit(inw, pc)
    const count = piecePcsCount(pc)
    let entry = map.get(fab.id)
    if (!entry) {
      entry = { fabricId: fab.id, name: fab.name, price: fab.price, lumps: 0, rolls: 0, pieces: 0, qty: 0, qtyKg: 0, qtyM: 0, value: 0 }
      map.set(fab.id, entry)
    }
    entry.pieces += count
    if (pc.type === 'Lump') entry.lumps += count
    else entry.rolls += count
    entry.qty = round3(entry.qty + pc.qty)
    if (u === 'kg') entry.qtyKg = round3(entry.qtyKg + pc.qty)
    else entry.qtyM = round3(entry.qtyM + pc.qty)
    entry.value = round2(entry.value + pc.qty * fab.price)
  }
  const byFabric = [...map.values()]
  const totalKg = round3(byFabric.reduce((s, f) => s + f.qtyKg, 0))
  const totalM = round3(byFabric.reduce((s, f) => s + f.qtyM, 0))
  const billU = inwardUnit(inw)
  return {
    byFabric,
    lumps: byFabric.reduce((s, f) => s + f.lumps, 0),
    rolls: byFabric.reduce((s, f) => s + f.rolls, 0),
    pieces: byFabric.reduce((s, f) => s + f.pieces, 0),
    totalQty: round2(totalKg > 0 && totalM > 0 ? (billU === 'kg' ? totalKg : totalM) : byFabric.reduce((s, f) => s + f.qty, 0)),
    totalKg,
    totalM,
    totalValue: round2(byFabric.reduce((s, f) => s + f.value, 0)),
  }
}

export function productionTypeOf(p: Pick<Production, 'productionType' | 'measure'> & { style?: { product?: string } }): ProductionType {
  if (p.productionType === 'woven' || p.productionType === 'knitted') return p.productionType
  if (p.measure === 'm') return 'woven'
  if (p.style?.product && styleCategory(p.style.product) === 'SHIRTS') return 'woven'
  return 'knitted'
}

export interface Status {
  label: string
  tone: Tone
  sentBack?: boolean
}

export function prodStatus(p: Production): Status {
  if (isNewFormat(p)) return newFormatStatus(p)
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

export const isWaitingCheck = (p: Production) =>
  !p.closedAt &&
  (isNewFormat(p)
    ? cuttingsOf(p).some((c) => c.status === 'submitted') || issuesOf(p).some((i) => i.status === 'submitted')
    : currentStep(p)?.status === 'submitted')
export const isReadyToSend = (p: Production) =>
  !p.closedAt && (isNewFormat(p) ? partsReadyForNext(p).length > 0 || cuttingsOf(p).some((c) => c.status === 'notSent') : !p.current)
export const neverSent = (p: Production) =>
  isNewFormat(p) ? cuttingsOf(p).every((c) => c.status === 'notSent') : p.steps.every((s) => s.status === 'not_started')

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
  [...new Set([...UNIT_IDS, ...p.steps.map((s) => s.unit)])].filter(
    (u) => u !== 'dispatch' && (stepOf(p, u)?.status ?? 'not_started') === 'not_started',
  )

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
  /** fabric issued to the production (sum of its taken qty) */
  issued: number
  /** total wastage from all confirmed units */
  total: number
  /** total ÷ issued × 100 */
  pct: number
  byUnit: { unit: UnitId; wastage: number }[]
}

/** Overall wastage: sum of "Production Wastage" from every confirmed unit, against the fabric issued */
export function wastageOf(db: DB, p: Production): WastageSummary {
  const issued = fabricIssued(db, p)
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
  /** pieces still with available qty */
  pieces: number
  inwards: number
  /** weighted average rate of remaining stock (or received if 0 left) */
  avgRate: number
  /** productions that consumed this fabric, newest first */
  uses: FabricUse[]
}

/** Same fabric name in any case / spacing counts as one fabric */
export const stockKey = (fabric: string, measure: Measure) => `${measure}:${fabric.trim().toLowerCase()}`

/** Per fabric: received, used by productions, remaining, and which productions used it */
export function fabricSummaries(db: DB): FabricSummary[] {
  const map = new Map<
    string,
    FabricSummary & {
      inwardIds: Set<string>
      useMap: Map<string, FabricUse>
      availCost: number
      receivedCost: number
    }
  >()

  // Index piece usage by production from takes (and legacy pieceRefs)
  const pieceUses = new Map<string, { production: Production; qty: number }[]>()
  for (const prod of db.productions) {
    for (const take of productionTakes(db, prod)) {
      const list = pieceUses.get(take.pieceId) ?? []
      list.push({ production: prod, qty: take.qty })
      pieceUses.set(take.pieceId, list)
    }
  }

  for (const inw of db.inwards) {
    for (const pc of inw.pieces) {
      const fab = inwardFabricOfPiece(inw, pc)
      const measure = pieceUnit(inw, pc)
      const key = stockKey(fab.name, measure)
      let g = map.get(key)
      if (!g) {
        g = {
          key,
          fabric: fab.name.trim(),
          measure,
          received: 0,
          used: 0,
          left: 0,
          lumps: 0,
          rolls: 0,
          pieces: 0,
          inwards: 0,
          avgRate: 0,
          uses: [],
          inwardIds: new Set(),
          useMap: new Map(),
          availCost: 0,
          receivedCost: 0,
        }
        map.set(key, g)
      }
      const used = pieceUsed(pc)
      const avail = pieceAvailable(pc)
      const rate = fab.price || pc.rate
      g.received += pc.qty
      g.receivedCost += pc.qty * rate
      g.used += used
      g.left += avail
      g.availCost += avail * rate

      if (avail > 0.004) {
        const count = piecePcsCount(pc)
        g.pieces += count
        g.inwardIds.add(inw.id)
        if (pc.type === 'Lump') g.lumps += count
        else g.rolls += count
      }

      const uses = pieceUses.get(pc.id) ?? []
      for (const { production: prod, qty: q } of uses) {
        const u = g.useMap.get(prod.id) ?? { production: prod, qty: 0, pieces: 0 }
        u.qty += q
        u.pieces++
        g.useMap.set(prod.id, u)
      }
    }
  }

  return [...map.values()]
    .map(({ inwardIds, useMap, availCost, receivedCost, ...g }) => {
      const left = round2(g.left)
      const received = round2(g.received)
      return {
        ...g,
        received,
        used: round2(g.used),
        left,
        inwards: inwardIds.size,
        avgRate: left > 0 ? round2(availCost / left) : received > 0 ? round2(receivedCost / received) : 0,
        uses: [...useMap.values()].map((u) => ({ ...u, qty: round2(u.qty) })).sort((a, b) => b.production.createdAt.localeCompare(a.production.createdAt)),
      }
    })
    .sort((a, b) => a.fabric.localeCompare(b.fabric))
}

/** Finds average stock rate for a fabric name (matching kg/m or any) */
export function avgStockRateForFabric(db: DB, fabricName: string, preferredUnit?: Measure): number {
  const name = fabricName.trim().toLowerCase()
  if (!name) return 0
  const all = fabricSummaries(db).filter((g) => g.fabric.toLowerCase() === name)
  if (!all.length) return 0
  const match = (preferredUnit && all.find((g) => g.measure === preferredUnit)) || all[0]
  return match.avgRate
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

export const PRODUCT_CATEGORIES = ['SHIRTS', 'T-SHIRTS', 'LOWERS', 'SHORTS'] as const
export type ProductCategory = (typeof PRODUCT_CATEGORIES)[number] | 'Other'

export const CATEGORY_DEFAULT_PRODUCT: Record<Exclude<ProductCategory, 'Other'>, string> = {
  SHIRTS: 'Shirt',
  'T-SHIRTS': 'T-shirt',
  LOWERS: 'Lower',
  SHORTS: 'Short',
}

/** Maps a style's product name (with optional style code fallback) into one of the 4 Product Master categories. */
export function styleCategory(product: string, styleCode = ''): ProductCategory {
  const p = product.trim().toLowerCase()
  const code = styleCode.trim().toLowerCase()
  if (/t[-\s]?shirt|r\/n|round\s*neck|polo|henley|v[-\s]?neck/.test(p)) return 'T-SHIRTS'
  if (/\bshirts?\b/.test(p)) return 'SHIRTS'
  if (/\blowers?\b|track\s*pant|jogger|trouser|\bpants?\b/.test(p)) return 'LOWERS'
  if (/\bshorts?\b/.test(p)) return 'SHORTS'
  if (!p && /^trn\b/.test(code)) return 'T-SHIRTS'
  return 'Other'
}

export interface StyleCategoryGroup {
  category: ProductCategory
  total: number
  regular: number
  close: number
  suspense: number
  other: number
}

export function styleCategoryGroups(styles: StyleMaster[]): StyleCategoryGroup[] {
  const map = new Map<ProductCategory, StyleCategoryGroup>(
    PRODUCT_CATEGORIES.map((category) => [category, { category, total: 0, regular: 0, close: 0, suspense: 0, other: 0 }]),
  )
  for (const s of styles) {
    const category = styleCategory(s.product, currentCode(s))
    const g = map.get(category) ?? { category, total: 0, regular: 0, close: 0, suspense: 0, other: 0 }
    g.total++
    const st = s.status.trim().toLowerCase()
    if (st === 'regular') g.regular++
    else if (/^(close|closed|clouse)$/.test(st)) g.close++
    else if (st === 'suspense') g.suspense++
    else g.other++
    map.set(category, g)
  }
  return [...map.values()]
}

export interface StyleFabricGroup {
  fabric: string
  total: number
  regular: number
  close: number
  suspense: number
  other: number
}

export function styleFabricGroups(styles: StyleMaster[]): StyleFabricGroup[] {
  const map = new Map<string, StyleFabricGroup>()
  for (const s of styles) {
    const label = s.fabric.trim() || 'Other'
    const key = label.toLowerCase()
    const g = map.get(key) ?? { fabric: label, total: 0, regular: 0, close: 0, suspense: 0, other: 0 }
    g.total++
    const st = s.status.trim().toLowerCase()
    if (st === 'regular') g.regular++
    else if (/^(close|closed|clouse)$/.test(st)) g.close++
    else if (st === 'suspense') g.suspense++
    else g.other++
    map.set(key, g)
  }
  return [...map.values()].sort((a, b) => a.fabric.localeCompare(b.fabric))
}

/* ================= A. Raw Material Control ================= */

/** Fabric given to the production: sum of taken quantities (matching production's primary unit when mixed) */
export const fabricIssued = (db: DB, p: Production) => {
  if (p.cuttingEntries && p.cuttingEntries.length > 0) {
    const matching = p.cuttingEntries.filter((e) => e.measure === p.measure)
    const list = matching.length > 0 ? matching : p.cuttingEntries
    return totals(takesPiecesOf(db, list.flatMap((e) => e.takes)).map((r) => ({ qty: r.takenQty, rate: r.rate }))).qty
  }
  return totals(piecesOf(db, p).map((r) => ({ qty: r.takenQty, rate: r.rate }))).qty
}

const confirmedForms = (p: Production) => p.steps.filter((s) => s.status === 'confirmed' && s.form)

const formHasSeparateCutting = (f?: WorkForm) =>
  Boolean(f && ((f.reusableLeftover != null && f.reusableLeftover !== '') || (f.scrapWastage != null && f.scrapWastage !== '')))

const formWastageVal = (f?: WorkForm) => {
  if (!f) return 0
  const hasScrap = f.scrapWastage != null && f.scrapWastage !== ''
  return toNum(hasScrap ? f.scrapWastage! : f.wastage)
}

/** Raw material breakdown for a single CuttingEntry (strictly in that entry's unit) */
export function cuttingEntryRawMaterial(
  db: DB,
  p: Production,
  entry: CuttingEntry,
  includePending = false,
): RawMaterial {
  const issued = totals(takesPiecesOf(db, entry.takes).map((r) => ({ qty: r.takenQty, rate: r.rate }))).qty
  const cutStep = stepOf(p, 'cutting')
  const isConfirmed =
    entry.cuttingStatus === 'confirmed' ||
    (!entry.cuttingStatus && cutStep?.status === 'confirmed') ||
    (p.cuttingEntries?.length === 1 && cutStep?.status === 'confirmed')
  const isSubmitted =
    entry.cuttingStatus === 'submitted' ||
    (p.cuttingEntries?.length === 1 && cutStep?.status === 'submitted')
  const f =
    isConfirmed || (includePending && isSubmitted)
      ? (entry.cuttingForm ?? (p.cuttingEntries?.length === 1 || !p.cuttingEntries?.length ? cutStep?.form : undefined))
      : undefined
  const consumed = f ? round2(toNum(f.consumed)) : 0
  const wastage = f ? round2(formWastageVal(f)) : 0
  const reusableLeftover = f ? round2(toNum(f.reusableLeftover ?? '')) : 0
  const returned = round2((entry.balanceReturns ?? []).reduce((s, r) => s + r.qty, 0))
  const separate = formHasSeparateCutting(f)
  const balance = separate ? round2(issued - consumed - wastage - returned) : fabricBalance(issued, consumed, returned)
  const otherBalance = separate ? round2(issued - consumed - wastage - reusableLeftover) : 0
  const cutPcs = f ? toNum(f.prodQty) : 0
  const avgConsumptionPerPiece = cutPcs > 0 ? Math.round((consumed / cutPcs) * 1000) / 1000 : 0
  return {
    issued,
    consumed,
    wastage,
    reusableLeftover,
    otherBalance,
    wastagePct: issued > 0 ? round2((wastage / issued) * 100) : 0,
    returned,
    balance,
    avgConsumptionPerPiece,
  }
}

/** Unit-separated raw material summary across all cutting entries of a production (never mixes kg and m) */
export function rawMaterialByUnit(db: DB, p: Production): {
  kg: RawMaterial
  m: RawMaterial
  hasKg: boolean
  hasM: boolean
  hasMixedUnits: boolean
} {
  const entries = cuttingEntriesOf(p).filter((e) => !e.isEndBitsTask)
  const hasKg = entries.some((e) => e.measure === 'kg')
  const hasM = entries.some((e) => e.measure === 'm')
  const sumUnit = (unit: Measure): RawMaterial => {
    const sub = entries.filter((e) => e.measure === unit).map((e) => cuttingEntryRawMaterial(db, p, e))
    const issued = round2(sub.reduce((s, r) => s + r.issued, 0))
    const consumed = round2(sub.reduce((s, r) => s + r.consumed, 0))
    const wastage = round2(sub.reduce((s, r) => s + r.wastage, 0))
    const reusableLeftover = round2(sub.reduce((s, r) => s + r.reusableLeftover, 0))
    const otherBalance = round2(sub.reduce((s, r) => s + r.otherBalance, 0))
    const returned = round2(sub.reduce((s, r) => s + r.returned, 0))
    const balance = round2(sub.reduce((s, r) => s + r.balance, 0))
    const cutPcs = entries
      .filter((e) => e.measure === unit)
      .reduce((s, e) => {
        const rm = cuttingEntryRawMaterial(db, p, e)
        return rm.consumed > 0 && rm.avgConsumptionPerPiece > 0 ? s + Math.round(rm.consumed / rm.avgConsumptionPerPiece) : s
      }, 0)
    return {
      issued,
      consumed,
      wastage,
      reusableLeftover,
      otherBalance,
      wastagePct: issued > 0 ? round2((wastage / issued) * 100) : 0,
      returned,
      balance,
      avgConsumptionPerPiece: cutPcs > 0 ? Math.round((consumed / cutPcs) * 1000) / 1000 : 0,
    }
  }
  return { kg: sumUnit('kg'), m: sumUnit('m'), hasKg, hasM, hasMixedUnits: hasKg && hasM }
}

/** Sum of "Production Consumed Fabric" from confirmed stages */
export const fabricConsumed = (p: Production) => round2(confirmedForms(p).reduce((sum, s) => sum + toNum(s.form!.consumed), 0))

/** Scrap wastage from confirmed stages (excludes reusable leftover fabric) */
export const fabricWastage = (p: Production) =>
  round2(
    confirmedForms(p).reduce((sum, s) => {
      const f = s.form!
      const hasScrap = f.scrapWastage != null && f.scrapWastage !== ''
      return sum + toNum(hasScrap ? f.scrapWastage! : f.wastage)
    }, 0),
  )

/** Reusable leftover fabric recorded at cutting / confirmed stages */
export const fabricReusableLeftover = (p: Production) =>
  round2(confirmedForms(p).reduce((sum, s) => sum + toNum(s.form!.reusableLeftover ?? ''), 0))

const hasSeparateCuttingBreakdown = (p: Production) =>
  confirmedForms(p).some((s) => {
    const f = s.form!
    return (f.reusableLeftover != null && f.reusableLeftover !== '') || (f.scrapWastage != null && f.scrapWastage !== '')
  })

/** Fabric already put back in stock */
export const fabricReturned = (p: Production) => {
  if (p.cuttingEntries && p.cuttingEntries.length > 0) {
    return round2(
      p.cuttingEntries
        .filter((e) => e.measure === p.measure)
        .reduce((sum, e) => sum + (e.balanceReturns ?? []).reduce((es, r) => es + r.qty, 0), 0),
    )
  }
  return round2((p.balanceReturns ?? []).reduce((sum, r) => sum + r.qty, 0))
}

/** Issued − Consumed − already returned */
export const fabricBalance = (issued: number, consumed: number, returned = 0) => round2(issued - consumed - returned)

export interface RawMaterial {
  issued: number
  consumed: number
  wastage: number
  reusableLeftover: number
  otherBalance: number
  wastagePct: number
  returned: number
  balance: number
  avgConsumptionPerPiece: number
}

export function rawMaterial(db: DB, p: Production): RawMaterial {
  if (p.cuttingEntries && p.cuttingEntries.length > 1) {
    const byU = rawMaterialByUnit(db, p)
    return p.measure === 'm' ? byU.m : byU.kg
  }
  const issued = fabricIssued(db, p)
  const consumed = fabricConsumed(p)
  const wastage = fabricWastage(p)
  const reusableLeftover = fabricReusableLeftover(p)
  const returned = fabricReturned(p)
  const separate = hasSeparateCuttingBreakdown(p)
  const balance = separate ? round2(issued - consumed - wastage - returned) : fabricBalance(issued, consumed, returned)
  const otherBalance = separate ? round2(issued - consumed - wastage - reusableLeftover) : 0
  const cut = stepOf(p, 'cutting')
  const cutPcs = cut?.status === 'confirmed' && cut.form ? toNum(cut.form.prodQty) : 0
  const avgConsumptionPerPiece = cutPcs > 0 ? Math.round((consumed / cutPcs) * 1000) / 1000 : 0
  return {
    issued,
    consumed,
    wastage,
    reusableLeftover,
    otherBalance,
    wastagePct: issued > 0 ? round2((wastage / issued) * 100) : 0,
    returned,
    balance,
    avgConsumptionPerPiece,
  }
}

/** The balance can go back to stock once Cutting is confirmed (or, with no Cutting stage, any stage) */
export function canReturnBalance(db: DB, p: Production, cuttingEntryId?: string): boolean {
  if (cuttingEntryId && p.cuttingEntries?.length) {
    const entry = p.cuttingEntries.find((e) => e.id === cuttingEntryId)
    if (!entry) return false
    const rm = cuttingEntryRawMaterial(db, p, entry)
    const cut = stepOf(p, 'cutting')
    const entryDone = entry.cuttingStatus === 'confirmed' || (cut ? cut.status === 'confirmed' : p.steps.some((s) => s.status === 'confirmed'))
    return entryDone && rm.balance > 0
  }
  if (p.cuttingEntries && p.cuttingEntries.length > 1) {
    const cut = stepOf(p, 'cutting')
    return p.cuttingEntries.some((entry) => {
      const rm = cuttingEntryRawMaterial(db, p, entry)
      const entryDone = entry.cuttingStatus === 'confirmed' || (cut ? cut.status === 'confirmed' : p.steps.some((s) => s.status === 'confirmed'))
      return entryDone && rm.balance > 0
    })
  }
  const cut = stepOf(p, 'cutting')
  const cutDone = cut ? cut.status === 'confirmed' : p.steps.some((s) => s.status === 'confirmed')
  return cutDone && rawMaterial(db, p).balance > 0
}

/** Production QTY of the most recently confirmed stage */
export function lastConfirmedQty(p: Production): number | null {
  const last = p.steps
    .filter((s) => s.status === 'confirmed' && s.confirmedAt && s.form)
    .sort((a, b) => b.confirmedAt!.localeCompare(a.confirmedAt!) || p.steps.indexOf(b) - p.steps.indexOf(a))[0]
  return last ? toNum(last.form!.prodQty) : null
}

/** Default Issued Qty for the next send: last confirmed Production QTY, else legacy Order Qty (or 0) */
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

export function resolveVendorRate(
  db: Pick<DB, 'vendorRates'> | undefined,
  vendor: string | undefined,
  chargeKey: string,
  scope?: Partial<Pick<StyleDetails, 'styleId' | 'styleName' | 'product'>>,
): VendorRate | undefined {
  const v = vendor?.trim().toLowerCase()
  const ck = chargeKey.trim().toLowerCase()
  if (!v || !ck || !db?.vendorRates?.length) return undefined

  const styleId = scope?.styleId?.trim().toLowerCase() ?? ''
  const styleName = scope?.styleName?.trim().toLowerCase() ?? ''
  const product = scope?.product?.trim().toLowerCase() ?? ''
  const category = product || styleId || styleName ? styleCategory(scope?.product ?? '', scope?.styleId || scope?.styleName || '').toLowerCase() : ''

  let best: VendorRate | undefined
  let bestScore = 0
  for (const vr of db.vendorRates) {
    if (vr.vendor.trim().toLowerCase() !== v) continue
    if (vr.chargeKey.trim().toLowerCase() !== ck) continue
    const vrStyle = vr.style?.trim().toLowerCase() ?? ''
    const vrProd = vr.product?.trim().toLowerCase() ?? ''
    if (vrStyle) {
      if (vrStyle !== styleId && vrStyle !== styleName) continue
    }
    if (vrProd) {
      if (vrProd !== product && vrProd !== category) continue
    }
    const score = (vrStyle ? 2 : 0) + (vrProd ? 1 : 0) + 1
    if (score >= bestScore) {
      bestScore = score
      best = vr
    }
  }
  return best
}

export function effectiveStepCharge(
  db: Pick<DB, 'vendorRates'> | undefined,
  p: Pick<Production, 'charges' | 'processCharges' | 'measure' | 'style'>,
  step: Pick<Step, 'unit' | 'doneBy' | 'jobWorker' | 'rate' | 'rateBasis'>,
): { chargeKey: string | null; rate: number; basis: ChargeBasis } {
  const ck = unitChargeKey(step.unit)
  const cfg = ck ? p.processCharges?.find((c) => c.key === ck) : undefined
  if (step.doneBy === 'jobWorker' && step.rate != null) {
    return { chargeKey: ck, rate: round2(step.rate), basis: step.rateBasis ?? cfg?.basis ?? 'per_piece' }
  }
  if (step.doneBy === 'jobWorker' && step.jobWorker?.trim() && ck) {
    if (cfg && cfg.enabled && cfg.doneBy === 'jobWorker' && cfg.vendor?.trim().toLowerCase() === step.jobWorker.trim().toLowerCase() && cfg.rate > 0) {
      return { chargeKey: ck, rate: cfg.rate, basis: cfg.basis }
    }
    const vr = resolveVendorRate(db, step.jobWorker, ck, p.style)
    if (vr) {
      return { chargeKey: ck, rate: vr.rate, basis: vr.basis }
    }
  }
  if (cfg && cfg.enabled) {
    return { chargeKey: ck, rate: cfg.rate, basis: cfg.basis }
  }
  const flatRate = ck ? (p.charges?.[ck] ?? 0) : 0
  return { chargeKey: ck, rate: round2(flatRate), basis: 'per_piece' }
}

export interface JobWorkerStage {
  production: Production
  step: Step
  work: JobWork
  rate: number
  basis: ChargeBasis
  amount: number
}

export interface JobWorkerTotals extends JobWork {
  name: string
  stages: JobWorkerStage[]
  /** Total agreed/billable job work charges across stages */
  totalAmount: number
  /** days since the oldest stage with pieces still pending was sent (0 if none pending) */
  oldestPendingDays: number
}

/** Per job worker: totals over running productions (case-insensitive names) */
export function jobWorkerTotals(db: DB, today: string): JobWorkerTotals[] {
  const map = new Map<string, JobWorkerTotals>()
  for (const p of db.productions) {
    if (p.closedAt) continue
    const fabQty = Math.max(0, fabricIssued(db, p) - Math.max(fabricReturned(p), fabricReusableLeftover(p)))
    for (const s of p.steps) {
      if (!isJobWork(s) || s.status === 'not_started') continue
      const key = s.jobWorker!.trim().toLowerCase()
      const g = map.get(key) ?? {
        name: s.jobWorker!.trim(),
        issued: 0,
        received: 0,
        rejected: 0,
        pending: 0,
        totalAmount: 0,
        stages: [],
        oldestPendingDays: 0,
      }
      const work = jobWorkPending(s)
      const { rate, basis } = effectiveStepCharge(db, p, s)
      let amount = 0
      if (rate > 0) {
        if (basis === 'per_piece') {
          const billQty = work.pending === 0 && work.received > 0 ? toNum(s.form?.prodQty ?? '') || work.received : work.issued
          amount = round2(billQty * rate)
        } else if (basis === 'per_kg') {
          amount = p.measure === 'kg' ? round2(fabQty * rate) : 0
        } else if (basis === 'per_m') {
          amount = p.measure === 'm' ? round2(fabQty * rate) : 0
        } else {
          amount = round2(rate)
        }
      }
      g.issued += work.issued
      g.received += work.received
      g.rejected += work.rejected
      g.pending += work.pending
      g.totalAmount += amount
      if (work.pending > 0 && s.sentAt) g.oldestPendingDays = Math.max(g.oldestPendingDays, daysBetween(s.sentAt, today))
      g.stages.push({ production: p, step: s, work, rate, basis, amount })
      map.set(key, g)
    }
  }
  return [...map.values()]
    .map((g) => ({
      ...g,
      issued: round2(g.issued),
      received: round2(g.received),
      rejected: round2(g.rejected),
      pending: round2(g.pending),
      totalAmount: round2(g.totalAmount),
    }))
    .sort((a, b) => b.pending - a.pending || a.name.localeCompare(b.name))
}

/** Every job worker / vendor name used or saved in the rate card */
export const jobWorkerNames = (db: DB) =>
  withUsed(
    [],
    [
      ...(db.vendorRates ?? []).map((v) => v.vendor),
      ...db.styles.flatMap((s) => (s.processCharges ?? []).map((c) => (c.doneBy === 'jobWorker' ? c.vendor : undefined))),
      ...db.productions.flatMap((p) => [
        ...p.steps.map((s) => (s.doneBy === 'jobWorker' ? s.jobWorker : undefined)),
        ...(p.processCharges ?? []).map((c) => (c.doneBy === 'jobWorker' ? c.vendor : undefined)),
      ]),
    ],
  )

/* ================= D. Finished Goods Control ================= */

/** Sizes from the cutting master's lay marking, e.g. "M/3, L/3, XL/3, 2XL/3", "38-40-42-44" or "M-L-XL" */
export function cuttingSizes(p: Production): string[] {
  const entries = cuttingEntriesOf(p)
  const fromEntries = entries.flatMap((e) => {
    const f = e.cuttingForm
    if (!f) return []
    if (f.colourCuttings && f.colourCuttings.length > 0) {
      return f.colourCuttings.flatMap((c) => parseLaySizes(c.laySize))
    }
    return parseLaySizes(f.laySize ?? '')
  })
  const form = stepOf(p, 'cutting')?.form
  const fromStep = form?.colourCuttings?.length
    ? form.colourCuttings.flatMap((c) => parseLaySizes(c.laySize))
    : parseLaySizes(form?.laySize ?? '')
  return [...new Set([...fromEntries, ...fromStep])]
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
  // New format: packing receipts by colour (from the cutting) and size, once the packing issue is confirmed
  for (const p of db.productions) {
    if (!isNewFormat(p)) continue
    const cutStyle = (cid: string) => {
      const c = cuttingsOf(p).find((x) => x.id === cid)
      return { c, style: c ? [c.styleSnapshot.styleName, c.styleSnapshot.styleId].filter((x) => x?.trim()).join(' / ') : '' }
    }
    const add = (iss: (typeof p.issues & object)[number], kind: 'packed' | 'dispatched') => {
      for (const r of iss.receipts)
        for (const l of r.bySize) {
          const { c, style } = cutStyle(l.cuttingId)
          if (!c || !l.pcs) continue
          const key = `${style.toLowerCase()}|${c.colour.trim().toLowerCase()}`
          const row = map.get(key) ?? { key, style, colour: c.colour.trim(), packed: {}, dispatched: {}, inHand: {}, moves: [] }
          if (kind === 'dispatched' && !map.has(key)) continue
          row[kind][l.size] = (row[kind][l.size] ?? 0) + l.pcs
          let mv = row.moves.find((m) => m.production.id === p.id)
          if (!mv) {
            mv = { production: p, packed: {}, dispatched: {} }
            row.moves.push(mv)
          }
          mv[kind][l.size] = (mv[kind][l.size] ?? 0) + l.pcs
          if (kind === 'packed') mv.packedAt = iss.confirmedAt
          else mv.dispatchedAt = iss.confirmedAt
          map.set(key, row)
        }
    }
    const confirmed = issuesOf(p).filter((i) => i.status === 'confirmed')
    confirmed.filter((i) => i.section === 'packing').forEach((i) => add(i, 'packed'))
    confirmed.filter((i) => i.section === 'dispatch').forEach((i) => add(i, 'dispatched'))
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

/** Pieces made: Packing's Production QTY, else Cutting's confirmed/submitted Production QTY, else last confirmed stage. Null if no Cutting/Packing data yet. */
export function knownPieces(p: Production): { qty: number; source: 'packing' | 'cutting' | 'other' } | null {
  const pack = stepOf(p, 'packing')
  if (pack?.status === 'confirmed' && pack.form) return { qty: toNum(pack.form.prodQty), source: 'packing' }
  if (p.cuttingEntries && p.cuttingEntries.length > 1) {
    const cutPcs = p.cuttingEntries.reduce((s, e) => s + toNum(e.cuttingForm?.prodQty ?? ''), 0)
    if (cutPcs > 0) return { qty: cutPcs, source: 'cutting' }
  }
  const cut = stepOf(p, 'cutting')
  if (cut?.status === 'confirmed' && cut.form) return { qty: toNum(cut.form.prodQty), source: 'cutting' }
  const last = lastConfirmedQty(p)
  if (last != null) return { qty: last, source: 'other' }
  if (cut?.status === 'submitted' && cut.form && toNum(cut.form.prodQty) > 0) {
    return { qty: toNum(cut.form.prodQty), source: 'cutting' }
  }
  return null
}

/** Legacy helper kept for backward compat: Packing's Production QTY, else Cutting's, else last confirmed */
export function finalPieces(p: Production): { qty: number; estimate: boolean } {
  const kp = knownPieces(p)
  if (kp) return { qty: kp.qty, estimate: kp.source !== 'packing' && !p.closedAt }
  return { qty: 0, estimate: true }
}

export interface ChargeBreakdownItem {
  key: string
  label: string
  enabled: boolean
  rate: number
  basis: ChargeBasis
  doneBy: 'own' | 'jobWorker'
  vendor?: string
  total: number
  perPiece: number
  unitMismatch?: boolean
}

export interface ProcessChargesSummary {
  items: ChargeBreakdownItem[]
  byKey: Record<ChargeKey, ChargeBreakdownItem>
  total: number
  perPiece: number
}

/** Evaluates process charges using configured basis (per_piece, per_kg, per_m, per_design, per_batch) and any person-specific step rates without mixing kg and m. */
export function processChargesSummary(
  p: Pick<Production, 'charges' | 'processCharges' | 'measure'> & Partial<Pick<Production, 'steps' | 'style'>>,
  pieces: number,
  fabricQty: number,
  db?: Pick<DB, 'vendorRates'>,
): ProcessChargesSummary {
  const baseConfigs: ProcessChargeConfig[] =
    p.processCharges !== undefined
      ? p.processCharges.map((c) => ({ ...c }))
      : CHARGE_KEYS.map((key) => ({
          key,
          enabled: true,
          rate: p.charges?.[key] ?? 0,
          basis: 'per_piece' as ChargeBasis,
          doneBy: 'own' as const,
        }))

  // Override / include person-wise agreed job-worker rates from runtime steps
  const configs: ProcessChargeConfig[] = baseConfigs.map((c) => ({ ...c }))
  for (const s of p.steps ?? []) {
    if (s.status === 'not_started') continue
    const ck = unitChargeKey(s.unit)
    if (!ck) continue
    if (s.doneBy === 'jobWorker' && s.jobWorker?.trim()) {
      const idx = configs.findIndex((c) => c.key === ck)
      const existingCfg = idx >= 0 ? configs[idx] : undefined
      let resolvedRate: number | undefined = s.rate != null ? s.rate : undefined
      let resolvedBasis: ChargeBasis = s.rateBasis ?? existingCfg?.basis ?? 'per_piece'
      if (resolvedRate == null) {
        const vr = p.style ? resolveVendorRate(db, s.jobWorker, ck, p.style) : resolveVendorRate(db, s.jobWorker, ck)
        if (vr && (!existingCfg || existingCfg.doneBy !== 'jobWorker' || existingCfg.vendor?.trim().toLowerCase() !== s.jobWorker.trim().toLowerCase())) {
          resolvedRate = vr.rate
          resolvedBasis = vr.basis
        }
      }
      if (resolvedRate != null) {
        if (idx >= 0) {
          configs[idx] = {
            ...configs[idx],
            enabled: true,
            rate: resolvedRate,
            basis: resolvedBasis,
            doneBy: 'jobWorker',
            vendor: s.jobWorker.trim(),
          }
        } else {
          configs.push({
            key: ck,
            enabled: true,
            rate: resolvedRate,
            basis: resolvedBasis,
            doneBy: 'jobWorker',
            vendor: s.jobWorker.trim(),
          })
        }
      }
    }
  }

  const evalConfig = (cfg: ProcessChargeConfig): ChargeBreakdownItem => {
    const enabled = cfg.enabled !== false
    const basis: ChargeBasis = cfg.basis ?? 'per_piece'
    const rate = enabled ? (cfg.rate || 0) : 0
    const doneBy = cfg.doneBy ?? 'own'
    const vendor = cfg.vendor
    const label = chargeLabel(cfg.key, cfg.label)
    let total = 0
    let perPiece = 0
    let unitMismatch = false

    if (enabled && rate > 0) {
      if (basis === 'per_piece') {
        total = pieces > 0 ? round2(rate * pieces) : 0
        perPiece = round2(rate)
      } else if (basis === 'per_kg') {
        if (p.measure !== 'kg') {
          unitMismatch = true
        } else {
          total = round2(rate * fabricQty)
          perPiece = pieces > 0 ? round2(total / pieces) : 0
        }
      } else if (basis === 'per_m') {
        if (p.measure !== 'm') {
          unitMismatch = true
        } else {
          total = round2(rate * fabricQty)
          perPiece = pieces > 0 ? round2(total / pieces) : 0
        }
      } else {
        // per_design or per_batch
        total = round2(rate)
        perPiece = pieces > 0 ? round2(total / pieces) : 0
      }
    }
    return { key: cfg.key, label, enabled, rate, basis, doneBy, vendor, total, perPiece, unitMismatch }
  }

  const items: ChargeBreakdownItem[] = configs.map(evalConfig)
  const itemMap = new Map(items.map((it) => [it.key, it]))
  const byKey = Object.fromEntries(
    CHARGE_KEYS.map((key) => [
      key,
      itemMap.get(key) ?? {
        key,
        label: chargeLabel(key),
        enabled: false,
        rate: 0,
        basis: 'per_piece' as ChargeBasis,
        doneBy: 'own' as const,
        total: 0,
        perPiece: 0,
      },
    ]),
  ) as Record<ChargeKey, ChargeBreakdownItem>
  const total = round2(items.reduce((s, it) => s + it.total, 0))
  const perPiece = pieces > 0 ? round2(total / pieces) : round2(items.reduce((s, it) => s + it.perPiece, 0))
  return { items, byKey, total, perPiece }
}

/**
 * Cost per piece = fabricCost ÷ pieces + bomPerPiece + chargesPerPiece
 */
export function costPerPiece(fabricCost: number, pieces: number, bomPc = 0, chargesPc = 0): number {
  if (!(pieces > 0)) return 0
  return round2(fabricCost / pieces + bomPc + chargesPc)
}

export interface CuttingCostBreakdown {
  entryId: string
  name: string
  measure: Measure
  manufacturingMethod: ManufacturingMethod
  style: StyleDetails
  fabricName: string
  avgRate: number
  issued: number
  consumed: number
  returned: number
  reusableLeftover: number
  wastage: number
  wastagePct: number
  balance: number
  fabric: number
  fabricPerPiece: number
  fabricWithoutWastage: number
  fabricWithoutWastagePerPiece: number
  wastageCost: number
  wastagePerPiece: number
  bomPerPiece: number
  chargesPerPiece: number
  bomTotal: number
  chargesTotal: number
  chargeItems: ChargeBreakdownItem[]
  pieces: number
  perPiece: number
  perPieceWithoutWastage: number
  total: number
  totalWithoutWastage: number
}

export interface UnitCostTotals {
  issued: number
  wastage: number
  reusableLeftover: number
  returned: number
  fabric: number
  fabricWithoutWastage: number
  wastageCost: number
}

export interface CostBreakdown {
  avgRate: number
  issued: number
  returned: number
  reusableLeftover: number
  wastage: number
  wastagePct: number
  /** (taken qty − returned/reusable credit) × average rate */
  fabric: number
  fabricPerPiece: number
  /** fabric cost excluding scrap wastage */
  fabricWithoutWastage: number
  fabricWithoutWastagePerPiece: number
  /** wastage × average rate (shown as information inside fabric cost) */
  wastageCost: number
  wastagePerPiece: number
  bomPerPiece: number
  chargesPerPiece: number
  bomTotal: number
  chargesTotal: number
  chargeItems: ChargeBreakdownItem[]
  byCharge: Record<ChargeKey, ChargeBreakdownItem>
  pieces: number
  piecesSource: 'packing' | 'cutting' | 'other' | null
  perPiece: number
  perPieceWithoutWastage: number
  total: number
  totalWithoutWastage: number
  /** Separate costing for every cutting entry in the production */
  byCutting: CuttingCostBreakdown[]
  /** Unit-separated fabric & wastage totals (never mixes KG and Meters) */
  byUnit: Record<Measure, UnitCostTotals>
  hasMixedUnits: boolean
}

export function cuttingEntryCostBreakdown(
  db: DB,
  p: Production,
  entry: CuttingEntry,
  options?: { piecesOverride?: number; includeRuntimeSteps?: boolean },
): CuttingCostBreakdown {
  const rows = takesPiecesOf(db, entry.takes)
  const t = totals(rows.map((r) => ({ qty: r.takenQty, rate: r.rate })))
  const rm = cuttingEntryRawMaterial(db, p, entry, true)
  const f = entry.cuttingForm ?? (!p.cuttingEntries?.length || p.cuttingEntries.length === 1 ? stepOf(p, 'cutting')?.form : undefined)
  const formActive = Boolean(
    f &&
      (entry.cuttingForm ||
        entry.cuttingStatus === 'confirmed' ||
        entry.cuttingStatus === 'submitted' ||
        stepOf(p, 'cutting')?.status === 'confirmed' ||
        stepOf(p, 'cutting')?.status === 'submitted'),
  )
  const wastage = formActive ? round2(formWastageVal(f)) : 0
  const reusableLeftover = formActive ? round2(toNum(f?.reusableLeftover ?? '')) : 0
  const returned = rm.returned
  const wastagePct = t.qty > 0 ? round2((wastage / t.qty) * 100) : 0
  const separate = formActive && formHasSeparateCutting(f)
  const reusableCredit = separate ? Math.max(returned, reusableLeftover) : returned
  const fabric = round2(Math.max(0, t.qty - reusableCredit) * t.avg)
  const wastageCost = round2(wastage * t.avg)
  const fabricWithoutWastage = round2(Math.max(0, fabric - wastageCost))
  const bomPc = bomPerPiece(entry.bom)
  const cutPcs = formActive && f ? toNum(f.prodQty) : 0
  const pieces = options?.piecesOverride != null ? options.piecesOverride : cutPcs
  const bomTotal = pieces > 0 ? round2(bomPc * pieces) : 0
  const proc = processChargesSummary(
    {
      charges: entry.charges,
      processCharges: entry.processCharges,
      measure: entry.measure,
      style: entry.style,
      ...(options?.includeRuntimeSteps ? { steps: p.steps } : {}),
    },
    pieces,
    Math.max(0, t.qty - reusableCredit),
    db,
  )
  const chargesTotal = pieces > 0 ? proc.total : 0
  const chargesPc = proc.perPiece
  const fabricPerPiece = pieces > 0 ? round2(fabric / pieces) : 0
  const fabricWithoutWastagePerPiece = pieces > 0 ? round2(fabricWithoutWastage / pieces) : 0
  const wastagePerPiece = pieces > 0 ? round2(wastageCost / pieces) : 0
  const total = pieces > 0 ? round2(fabric + bomTotal + chargesTotal) : 0
  const totalWithoutWastage = pieces > 0 ? round2(fabricWithoutWastage + bomTotal + chargesTotal) : 0
  const perPiece = pieces > 0 ? round2(total / pieces) : 0
  const perPieceWithoutWastage = pieces > 0 ? round2(totalWithoutWastage / pieces) : 0
  const fabricName = rows[0] ? inwardFabricOfPiece(rows[0].inward, rows[0].piece).name : entry.style.fabric || '—'
  return {
    entryId: entry.id,
    name: entry.name,
    measure: entry.measure,
    manufacturingMethod: entry.manufacturingMethod,
    style: entry.style,
    fabricName,
    avgRate: t.avg,
    issued: t.qty,
    consumed: rm.consumed,
    returned,
    reusableLeftover,
    wastage,
    wastagePct,
    balance: rm.balance,
    fabric,
    fabricPerPiece,
    fabricWithoutWastage,
    fabricWithoutWastagePerPiece,
    wastageCost,
    wastagePerPiece,
    bomPerPiece: bomPc,
    chargesPerPiece: chargesPc,
    bomTotal,
    chargesTotal,
    chargeItems: proc.items,
    pieces,
    perPiece,
    perPieceWithoutWastage,
    total,
    totalWithoutWastage,
  }
}

export function costBreakdown(db: DB, p: Production): CostBreakdown {
  const entries = cuttingEntriesOf(p)
  const hasMultiple = (p.cuttingEntries?.length ?? 0) > 1
  if (!hasMultiple) {
    const rows = piecesOf(db, p)
    const t = totals(rows.map((r) => ({ qty: r.takenQty, rate: r.rate })))
    const returned = fabricReturned(p)
    const cut = stepOf(p, 'cutting')
    const singleEntry = entries[0]
    const cutPending =
      cut?.status === 'submitted' && cut.form
        ? cut.form
        : singleEntry?.cuttingStatus === 'submitted' && singleEntry.cuttingForm
          ? singleEntry.cuttingForm
          : undefined
    const cutPendingHasScrap = cutPending && cutPending.scrapWastage != null && cutPending.scrapWastage !== ''
    const cutPendingWastage = cutPending ? toNum(cutPendingHasScrap ? cutPending.scrapWastage! : cutPending.wastage) : 0
    const cutPendingReusable = cutPending ? toNum(cutPending.reusableLeftover ?? '') : 0

    const reusableLeftover = round2(fabricReusableLeftover(p) + cutPendingReusable)
    const wastage = round2(fabricWastage(p) + cutPendingWastage)
    const wastagePct = t.qty > 0 ? round2((wastage / t.qty) * 100) : 0
    const pendingSeparate = Boolean(
      cutPending && ((cutPending.reusableLeftover != null && cutPending.reusableLeftover !== '') || cutPendingHasScrap),
    )
    const reusableCredit =
      hasSeparateCuttingBreakdown(p) || pendingSeparate ? Math.max(returned, reusableLeftover) : returned
    const fabric = round2(Math.max(0, t.qty - reusableCredit) * t.avg)
    const wastageCost = round2(wastage * t.avg)
    const fabricWithoutWastage = round2(Math.max(0, fabric - wastageCost))
    const bomPc = bomPerPiece(singleEntry?.bom ?? p.bom)
    const kp = knownPieces(p)
    const pieces = kp?.qty ?? 0
    const bomTotal = pieces > 0 ? round2(bomPc * pieces) : 0
    const proc = processChargesSummary(
      {
        charges: singleEntry?.charges ?? p.charges,
        processCharges: singleEntry?.processCharges ?? p.processCharges,
        measure: singleEntry?.measure ?? p.measure,
        steps: p.steps,
        style: singleEntry?.style ?? p.style,
      },
      pieces,
      Math.max(0, t.qty - reusableCredit),
      db,
    )
    const chargesTotal = pieces > 0 ? proc.total : 0
    const chargesPc = proc.perPiece
    const fabricPerPiece = pieces > 0 ? round2(fabric / pieces) : 0
    const fabricWithoutWastagePerPiece = pieces > 0 ? round2(fabricWithoutWastage / pieces) : 0
    const wastagePerPiece = pieces > 0 ? round2(wastageCost / pieces) : 0
    const total = pieces > 0 ? round2(fabric + bomTotal + chargesTotal) : 0
    const totalWithoutWastage = pieces > 0 ? round2(fabricWithoutWastage + bomTotal + chargesTotal) : 0
    const perPiece = pieces > 0 ? round2(total / pieces) : 0
    const perPieceWithoutWastage = pieces > 0 ? round2(totalWithoutWastage / pieces) : 0
    const entryCb = singleEntry
      ? cuttingEntryCostBreakdown(db, p, singleEntry, { piecesOverride: pieces, includeRuntimeSteps: true })
      : undefined
    const zeroUnit: UnitCostTotals = { issued: 0, wastage: 0, reusableLeftover: 0, returned: 0, fabric: 0, fabricWithoutWastage: 0, wastageCost: 0 }
    const uTotals: UnitCostTotals = { issued: t.qty, wastage, reusableLeftover, returned, fabric, fabricWithoutWastage, wastageCost }
    const u = singleEntry?.measure ?? p.measure
    return {
      avgRate: t.avg,
      issued: t.qty,
      returned,
      reusableLeftover,
      wastage,
      wastagePct,
      fabric,
      fabricPerPiece,
      fabricWithoutWastage,
      fabricWithoutWastagePerPiece,
      wastageCost,
      wastagePerPiece,
      bomPerPiece: bomPc,
      chargesPerPiece: chargesPc,
      bomTotal,
      chargesTotal,
      chargeItems: proc.items,
      byCharge: proc.byKey,
      pieces,
      piecesSource: kp?.source ?? null,
      perPiece,
      perPieceWithoutWastage,
      total,
      totalWithoutWastage,
      byCutting: entryCb ? [entryCb] : [],
      byUnit: { kg: u === 'kg' ? uTotals : zeroUnit, m: u === 'm' ? uTotals : zeroUnit },
      hasMixedUnits: false,
    }
  }

  // Multi-cutting production: calculate every cutting entry independently, never mixing kg & m, then aggregate money & garment pieces
  // Exclude End Bits tasks from issued/fabric pool totals so reused end bits are never double-counted as fresh issued stock
  const byCutting = entries.map((e) => cuttingEntryCostBreakdown(db, p, e, { includeRuntimeSteps: false }))
  const freshEntries = entries.filter((e) => !e.isEndBitsTask)
  const freshIdSet = new Set(freshEntries.map((e) => e.id))
  const freshByCutting = byCutting.filter((c) => freshIdSet.has(c.entryId))
  const sumUnit = (unit: Measure): UnitCostTotals => {
    const sub = freshByCutting.filter((e) => e.measure === unit)
    return {
      issued: round2(sub.reduce((s, e) => s + e.issued, 0)),
      wastage: round2(sub.reduce((s, e) => s + e.wastage, 0)),
      reusableLeftover: round2(sub.reduce((s, e) => s + e.reusableLeftover, 0)),
      returned: round2(sub.reduce((s, e) => s + e.returned, 0)),
      fabric: round2(sub.reduce((s, e) => s + e.fabric, 0)),
      fabricWithoutWastage: round2(sub.reduce((s, e) => s + e.fabricWithoutWastage, 0)),
      wastageCost: round2(sub.reduce((s, e) => s + e.wastageCost, 0)),
    }
  }
  const byUnit = { kg: sumUnit('kg'), m: sumUnit('m') }
  const hasMixedUnits = freshByCutting.some((e) => e.measure === 'kg') && freshByCutting.some((e) => e.measure === 'm')
  const primaryUnitTotals = byUnit[p.measure]
  const cutEntries = freshByCutting.filter((e) => e.pieces > 0)
  const pieces = round2(cutEntries.reduce((s, e) => s + e.pieces, 0))
  const total = round2(cutEntries.reduce((s, e) => s + e.total, 0))
  const totalWithoutWastage = round2(cutEntries.reduce((s, e) => s + e.totalWithoutWastage, 0))
  const fabric = round2(freshByCutting.reduce((s, e) => s + e.fabric, 0))
  const fabricWithoutWastage = round2(freshByCutting.reduce((s, e) => s + e.fabricWithoutWastage, 0))
  const wastageCost = round2(freshByCutting.reduce((s, e) => s + e.wastageCost, 0))
  const bomTotal = round2(cutEntries.reduce((s, e) => s + e.bomTotal, 0))
  const chargesTotal = round2(cutEntries.reduce((s, e) => s + e.chargesTotal, 0))
  const cutFabric = round2(cutEntries.reduce((s, e) => s + e.fabric, 0))
  const cutFabricNoWaste = round2(cutEntries.reduce((s, e) => s + e.fabricWithoutWastage, 0))
  const cutWastageCost = round2(cutEntries.reduce((s, e) => s + e.wastageCost, 0))
  const perPiece = pieces > 0 ? round2(total / pieces) : 0
  const perPieceWithoutWastage = pieces > 0 ? round2(totalWithoutWastage / pieces) : 0
  const bomPc = pieces > 0 ? round2(bomTotal / pieces) : 0
  const chargesPc = pieces > 0 ? round2(chargesTotal / pieces) : 0
  const fabricPerPiece = pieces > 0 ? round2(cutFabric / pieces) : 0
  const fabricWithoutWastagePerPiece = pieces > 0 ? round2(cutFabricNoWaste / pieces) : 0
  const wastagePerPiece = pieces > 0 ? round2(cutWastageCost / pieces) : 0
  const baseProc = processChargesSummary({ charges: emptyChargesForFallback(), processCharges: [], measure: p.measure }, pieces, primaryUnitTotals.issued, db)

  return {
    avgRate: primaryUnitTotals.issued > 0 ? round2(primaryUnitTotals.fabric / Math.max(1, primaryUnitTotals.issued - Math.max(primaryUnitTotals.returned, primaryUnitTotals.reusableLeftover))) : 0,
    issued: primaryUnitTotals.issued,
    returned: primaryUnitTotals.returned,
    reusableLeftover: primaryUnitTotals.reusableLeftover,
    wastage: primaryUnitTotals.wastage,
    wastagePct: primaryUnitTotals.issued > 0 ? round2((primaryUnitTotals.wastage / primaryUnitTotals.issued) * 100) : 0,
    fabric,
    fabricPerPiece,
    fabricWithoutWastage,
    fabricWithoutWastagePerPiece,
    wastageCost,
    wastagePerPiece,
    bomPerPiece: bomPc,
    chargesPerPiece: chargesPc,
    bomTotal,
    chargesTotal,
    chargeItems: baseProc.items,
    byCharge: baseProc.byKey,
    pieces,
    piecesSource: pieces > 0 ? 'cutting' : null,
    perPiece,
    perPieceWithoutWastage,
    total,
    totalWithoutWastage,
    byCutting,
    byUnit,
    hasMixedUnits,
  }
}

const emptyChargesForFallback = (): Charges =>
  Object.fromEntries(CHARGE_KEYS.map((k) => [k, 0])) as Charges

export * from './flow'
