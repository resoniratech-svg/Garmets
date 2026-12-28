// New format changes: people, productions as fabric pools, cuttings C1…Cn, issues to persons.
// Each function takes a working copy of the database and changes it (see api.ts).
import { allSectionOrder, customSectionLabel, emptyCharges, isCustomSection, makeCustomSectionId, SECTION_ORDER, unitInfo } from './constants'
import { normalizeBom, normalizeCharges, uid } from './api'
import {
  allocatedColoursOf,
  canCloseNewFormat,
  canSend,
  cuttingFormError,
  cuttingLabel,
  cuttingShort,
  cuttingSummary,
  inwardFabricOfPiece,
  isNewFormat,
  piecesPerLay,
  pieceAvailable,
  pieceUnit,
  sizeStates,
  totals,
} from './derived'
import { nowStamp, num, round2, todayISO } from './format'
import type {
  BomRow,
  Charges,
  Cutting,
  CuttingForm,
  CutSizeGroup,
  DB,
  Inward,
  Issue,
  IssueReceiptLine,
  JobCard,
  Measure,
  Person,
  Piece,
  PieceType,
  Production,
  SectionId,
  SizeCell,
  StyleDetails,
  StyleMaster,
} from './types'

const r3 = (n: number) => Math.round((n + Number.EPSILON) * 1000) / 1000

export const blankStyle = (): StyleDetails => ({
  styleName: '',
  styleId: '',
  product: '',
  gender: '',
  model: '',
  boxMode: '',
  status: '',
  sleeves: '',
  fabric: '',
})

/** The style as saved on a cutting */
export const snapshotOf = (s: StyleMaster, colour?: string): StyleDetails => ({
  styleName: s.styleName,
  styleId: s.styleNo,
  product: s.product,
  gender: '',
  model: '',
  boxMode: s.boxMode ?? '',
  status: s.status,
  sleeves: s.sleeves,
  fabric: s.fabric,
  ...(s.pattern ? { pattern: s.pattern } : {}),
  ...(colour ? { colour } : {}),
  masterId: s.id,
})

function prod(db: DB, id: string): Production {
  const p = db.productions.find((x) => x.id === id)
  if (!p) throw new Error('Production not found')
  if (!isNewFormat(p)) throw new Error(`${p.no} is in the old format (read-only)`)
  if (p.closedAt) throw new Error(`${p.no} is closed`)
  p.cuttings ??= []
  p.issues ??= []
  return p
}

function cut(p: Production, id: string): Cutting {
  const c = p.cuttings?.find((x) => x.id === id)
  if (!c) throw new Error('Cutting not found')
  return c
}

function issue(p: Production, id: string): Issue {
  const i = p.issues?.find((x) => x.id === id)
  if (!i) throw new Error('Issue not found')
  return i
}

/* ---------- People ---------- */

export type PersonInput = Omit<Person, 'id'>

export function addCustomSection(db: DB, rawLabel: string): { id: SectionId; created: boolean } {
  const label = rawLabel.trim().replace(/\s+/g, ' ')
  if (!label) throw new Error('Enter a section name')
  const lower = label.toLowerCase()
  const existing = allSectionOrder(db).find(
    (id) => unitInfo(id).short.toLowerCase() === lower || customSectionLabel(id).toLowerCase() === lower,
  )
  if (existing) return { id: existing, created: false }
  const hiddenMatch = (db.hiddenSections ?? []).find((id) => unitInfo(id).short.toLowerCase() === lower)
  if (hiddenMatch) {
    db.hiddenSections = (db.hiddenSections ?? []).filter((x) => x !== hiddenMatch)
    return { id: hiddenMatch, created: true }
  }
  const builtInMatch = SECTION_ORDER.find((id) => unitInfo(id).short.toLowerCase() === lower)
  if (builtInMatch) return { id: builtInMatch, created: false }
  const id = makeCustomSectionId(label)
  db.customSections ??= []
  if (!db.customSections.includes(id)) db.customSections.push(id)
  return { id, created: true }
}

export function renameCustomSection(db: DB, oldId: SectionId, rawNewLabel: string): SectionId {
  const label = rawNewLabel.trim().replace(/\s+/g, ' ')
  if (!label) throw new Error('Enter a section name')
  const lower = label.toLowerCase()

  if (!isCustomSection(oldId)) {
    const clash = allSectionOrder(db).find(
      (x) => x !== oldId && (unitInfo(x).short.toLowerCase() === lower || customSectionLabel(x).toLowerCase() === lower),
    )
    if (clash) throw new Error(`Section "${label}" already exists`)
    db.sectionLabels ??= {}
    db.sectionLabels[oldId] = label
    return oldId
  }

  const newId = makeCustomSectionId(label)
  if (newId === oldId) return oldId
  const clash = allSectionOrder(db).find(
    (x) => x !== oldId && (unitInfo(x).short.toLowerCase() === lower || customSectionLabel(x).toLowerCase() === lower),
  )
  if (clash) throw new Error(`Section "${label}" already exists`)

  const replaceInList = (list: SectionId[] | undefined) => {
    if (!list) return list
    const mapped = list.map((x) => (x === oldId ? newId : x))
    return [...new Set(mapped)]
  }

  db.customSections = replaceInList(db.customSections) ?? [newId]
  if (!db.customSections.includes(newId)) db.customSections.push(newId)

  for (const p of db.people ?? []) {
    p.sections = replaceInList(p.sections) ?? []
  }
  for (const st of db.styles ?? []) {
    if (st.applicableUnits) st.applicableUnits = replaceInList(st.applicableUnits)
  }
  for (const pr of db.productions ?? []) {
    for (const iss of pr.issues ?? []) {
      if (iss.section === oldId) iss.section = newId
    }
    for (const step of pr.steps ?? []) {
      if (step.unit === oldId) step.unit = newId
    }
    for (const ce of pr.cuttingEntries ?? []) {
      if (ce.applicableUnits) ce.applicableUnits = replaceInList(ce.applicableUnits)
      for (const da of ce.departmentAssignments ?? []) {
        if (da.unit === oldId) da.unit = newId
      }
      for (const rt of ce.conditionalRoutes ?? []) {
        if (rt.toUnit === oldId) rt.toUnit = newId
        if (rt.skippedUnits) rt.skippedUnits = replaceInList(rt.skippedUnits) ?? []
      }
    }
  }
  return newId
}

export function deleteCustomSection(db: DB, id: SectionId): void {
  const usedBy = (db.people ?? []).filter((p) => p.sections.includes(id)).map((p) => p.name)
  if (usedBy.length) {
    throw new Error(`${unitInfo(id).short} is assigned to ${usedBy.join(', ')}. Untick it from People first.`)
  }
  const usedByProd = db.productions.some(
    (p) =>
      p.issues?.some((i) => i.section === id) ||
      p.steps?.some((s) => s.unit === id) ||
      p.cuttingEntries?.some((ce) => ce.applicableUnits?.includes(id)),
  )
  if (usedByProd) throw new Error(`${unitInfo(id).short} is used on a production and cannot be removed.`)

  if (isCustomSection(id)) {
    db.customSections = (db.customSections ?? []).filter((x) => x !== id)
    return
  }
  if (id === 'cutting' || id === 'dispatch') {
    throw new Error(`${unitInfo(id).short} is required by the production workflow and cannot be deleted.`)
  }
  db.hiddenSections ??= []
  if (!db.hiddenSections.includes(id)) db.hiddenSections.push(id)
}

export function savePerson(db: DB, input: PersonInput, id?: string): Person {
  db.people ??= []
  const name = input.name.trim()
  if (!name) throw new Error('Enter the name')
  if (!input.sections.length) throw new Error('Tick at least one section')
  if (db.people.some((x) => x.id !== id && x.name.trim().toLowerCase() === name.toLowerCase())) throw new Error(`${name} is already in People`)
  const clean: PersonInput = {
    name,
    type: input.type,
    sections: [...new Set(input.sections)],
    ...(input.phone?.trim() ? { phone: input.phone.trim() } : {}),
    active: input.active,
  }
  if (id) {
    const ex = db.people.find((x) => x.id === id)
    if (!ex) throw new Error('Person not found')
    Object.keys(ex).forEach((k) => k !== 'id' && delete (ex as unknown as Record<string, unknown>)[k])
    Object.assign(ex, clean)
    return ex
  }
  const person: Person = { id: uid(), ...clean }
  db.people.push(person)
  return person
}

export function deletePerson(db: DB, id: string) {
  const used = db.productions.some((p) => p.cuttings?.some((c) => c.personId === id) || p.issues?.some((i) => i.personId === id))
  if (used) throw new Error('This person has work on productions. Make them inactive instead.')
  db.people = (db.people ?? []).filter((x) => x.id !== id)
}

/* ---------- Production ---------- */

export interface CuttingInput {
  colour: string
  styleId: string
  styleSnapshot: StyleDetails
  sizeGrid: SizeCell[]
  sizeGroups?: CutSizeGroup[]
  layMarkingAvg: number
  fabricToUse?: number
  bom: (Omit<BomRow, 'id'> & { id?: string })[]
  charges: Charges
  personId: string
  isEndBits?: boolean
}

export interface ProductionV2Input {
  no?: string
  measure: Measure
  takes: { inwardId: string; pieceId: string; qty: number }[]
  cuttings: CuttingInput[]
}

function cleanGrid(grid: SizeCell[]): SizeCell[] {
  const out = grid.map((c) => ({ size: c.size.trim(), value: Math.max(0, Math.round(Number(c.value) || 0)) })).filter((c) => c.size)
  const seen = new Set<string>()
  for (const c of out) {
    const k = c.size.toLowerCase()
    if (seen.has(k)) throw new Error(`Size ${c.size} is in the grid twice`)
    seen.add(k)
  }
  return out
}

function cleanGroups(groups: CutSizeGroup[] | undefined, grid: SizeCell[]): CutSizeGroup[] | undefined {
  const sizes = new Set(grid.map((c) => c.size))
  const out = (groups ?? [])
    .map((g) => ({ name: g.name.trim(), sizes: g.sizes.filter((z) => sizes.has(z)) }))
    .filter((g) => g.name && g.sizes.length)
  const used = new Set<string>()
  for (const g of out)
    for (const z of g.sizes) {
      if (used.has(z)) throw new Error(`Size ${z} is in two size groups`)
      used.add(z)
    }
  return out.length ? out : undefined
}

function buildCutting(input: CuttingInput, no: number, existing?: Cutting, fallbackColour?: string): Cutting {
  const grid = cleanGrid(input.sizeGrid)
  const groups = cleanGroups(input.sizeGroups, grid)
  const colour = input.colour.trim() || (fallbackColour ?? '').trim()
  const base: Cutting = {
    id: existing?.id ?? uid(),
    no,
    ...(input.isEndBits || existing?.isEndBits ? { isEndBits: true } : {}),
    colour,
    styleId: input.styleId,
    styleSnapshot: { ...input.styleSnapshot, ...(colour ? { colour } : {}) },
    sizeGrid: grid,
    ...(groups ? { sizeGroups: groups } : {}),
    layMarkingAvg: r3(Math.max(0, Number(input.layMarkingAvg) || 0)),
    ...(input.fabricToUse && input.fabricToUse > 0 ? { fabricToUse: r3(input.fabricToUse) } : {}),
    bom: normalizeBom(input.bom),
    charges: normalizeCharges(input.charges),
    personId: input.personId,
    status: existing?.status ?? 'notSent',
    notes: existing?.notes ?? [],
    createdAt: existing?.createdAt ?? nowStamp(),
  }
  for (const k of ['form', 'sendBackNote', 'sentAt', 'receivedAt', 'submittedAt', 'confirmedAt'] as const) {
    if (existing?.[k] !== undefined) (base as unknown as Record<string, unknown>)[k] = existing[k]
  }
  return base
}

export function createProductionV2(db: DB, input: ProductionV2Input): Production {
  if (!input.takes.length) throw new Error('Take some fabric first')
  const id = uid()
  const fabrics = new Set<string>()
  const resolved = input.takes.map((t) => {
    const inward = db.inwards.find((i) => i.id === t.inwardId)
    const piece = inward?.pieces.find((x) => x.id === t.pieceId)
    if (!inward || !piece) throw new Error('A selected piece was not found')
    if (pieceUnit(inward, piece) !== input.measure) throw new Error('Use Kgs pieces only or Meters pieces only')
    const q = r3(t.qty)
    if (!(q > 0)) throw new Error('Taken quantity must be more than 0')
    const avail = pieceAvailable(piece)
    if (q > avail + 0.004) throw new Error(`Only ${num(avail)} left on piece #${piece.sno}`)
    const fab = inwardFabricOfPiece(inward, piece)
    fabrics.add(fab.name.trim().toLowerCase())
    return { inward, piece, qty: Math.min(q, avail), rate: fab.price || piece.rate }
  })
  if (fabrics.size > 1) throw new Error('Use one fabric only')
  const takes = resolved.map((x) => ({ pieceId: x.piece.id, inwardId: x.inward.id, qty: x.qty, rate: x.rate }))
  const allocColour = allocatedColoursOf(db, { takes }).join(', ')
  const cuttings = input.cuttings.map((c, i) => buildCutting(c, i + 1, undefined, allocColour))
  const first = cuttings[0]
  const p: Production = {
    id,
    no: input.no?.trim() || `P-${String(db.nextProduction).padStart(4, '0')}`,
    miId: `MI${db.nextIssue}`,
    createdAt: nowStamp(),
    productionType: input.measure === 'm' ? 'woven' : 'knitted',
    manufacturingMethod: 'inHouse',
    measure: input.measure,
    takes,
    pieceRefs: takes.map((t) => ({ inwardId: t.inwardId, pieceId: t.pieceId })),
    // the production's fabric is what was taken from stock, whatever the first cutting's style says
    style: { ...(first ? first.styleSnapshot : blankStyle()), fabric: inwardFabricOfPiece(resolved[0].inward, resolved[0].piece).name },
    bom: [],
    steps: [],
    current: null,
    charges: emptyCharges(),
    balanceReturns: [],
    notesFormatVersion: 2,
    cuttings,
    issues: [],
  }
  for (const x of resolved) {
    const next = round2((x.piece.usedQty ?? 0) + x.qty)
    x.piece.usedQty = next >= x.piece.qty - 0.004 ? x.piece.qty : next
    if (x.piece.usedQty >= x.piece.qty) x.piece.usedIn = p.id
  }
  db.productions.unshift(p)
  db.nextProduction++
  db.nextIssue++
  return p
}

/* ---------- Cuttings (owner) ---------- */

export function addCutting(db: DB, productionId: string, input: CuttingInput): Cutting {
  const p = prod(db, productionId)
  const no = Math.max(0, ...p.cuttings!.map((c) => c.no)) + 1
  const c = buildCutting(input, no, undefined, allocatedColoursOf(db, p).join(', '))
  p.cuttings!.push(c)
  if (p.cuttings!.length === 1) p.style = c.styleSnapshot
  return c
}

export function updateCutting(db: DB, productionId: string, cuttingId: string, input: CuttingInput): Cutting {
  const p = prod(db, productionId)
  const ex = cut(p, cuttingId)
  if (!['notSent', 'sent'].includes(ex.status)) throw new Error(`${cuttingShort(ex)} was already received by the cutting master`)
  const c = buildCutting(input, ex.no, ex, allocatedColoursOf(db, p).join(', '))
  Object.assign(ex, c)
  if (p.cuttings![0]?.id === ex.id) p.style = ex.styleSnapshot
  return ex
}

export function deleteCutting(db: DB, productionId: string, cuttingId: string) {
  const p = prod(db, productionId)
  const c = cut(p, cuttingId)
  if (c.status !== 'notSent') throw new Error(`${cuttingShort(c)} was already sent to cutting`)
  p.cuttings = p.cuttings!.filter((x) => x.id !== cuttingId)
}

export function sendCuttingToMaster(db: DB, productionId: string, cuttingId: string): Cutting {
  const p = prod(db, productionId)
  const c = cut(p, cuttingId)
  if (c.status !== 'notSent') throw new Error(`${cuttingShort(c)} was already sent`)
  if (!c.personId) throw new Error(`Choose the cutting person for ${cuttingShort(c)}`)
  const person = db.people?.find((x) => x.id === c.personId)
  if (person && !person.sections.includes('cutting')) throw new Error(`${person.name} does not work in Cutting`)
  if (!c.styleSnapshot.styleName.trim() && !c.styleSnapshot.styleId.trim()) throw new Error(`Choose the style of ${cuttingShort(c)}`)
  if (!(piecesPerLay(c.sizeGrid) > 0)) throw new Error(`Fill the lay marking sizes of ${cuttingShort(c)}`)
  if (!(c.layMarkingAvg > 0)) throw new Error(`Enter the Lay Marking AVG of ${cuttingShort(c)}`)
  c.status = 'sent'
  c.sentAt = nowStamp()
  return c
}

/** Owner takes a cutting back before the cutting master receives it */
export function recallCutting(db: DB, productionId: string, cuttingId: string): Cutting {
  const p = prod(db, productionId)
  const c = cut(p, cuttingId)
  if (c.status !== 'sent') throw new Error(`${cuttingShort(c)} can't be taken back now`)
  c.status = 'notSent'
  delete c.sentAt
  return c
}

export function confirmCutting(db: DB, productionId: string, cuttingId: string): Cutting {
  const p = prod(db, productionId)
  const c = cut(p, cuttingId)
  if (c.status !== 'submitted') throw new Error(`${cuttingShort(c)} is not waiting for a check`)
  c.status = 'confirmed'
  c.confirmedAt = nowStamp()
  delete c.sendBackNote
  return c
}

export function sendBackCutting(db: DB, productionId: string, cuttingId: string, note: string): Cutting {
  const p = prod(db, productionId)
  const c = cut(p, cuttingId)
  if (c.status !== 'submitted') throw new Error(`${cuttingShort(c)} is not waiting for a check`)
  if (!note.trim()) throw new Error('Write what to fix')
  c.status = 'sentBack'
  c.sendBackNote = note.trim()
  return c
}

/** Owner: a new cutting from the leftover fabric (end bits) */
export function createEndBitsCutting(db: DB, productionId: string): Cutting {
  const p = prod(db, productionId)
  const sum = cuttingSummary(p)
  if (sum.openCuttings > 0) throw new Error('Finish every cutting first: end bits are known only after all cuttings are submitted')
  if (!(sum.endBitsAvailable > 0)) throw new Error('No end bits left to send')
  const no = Math.max(0, ...p.cuttings!.map((c) => c.no)) + 1
  const c: Cutting = {
    id: uid(),
    no,
    isEndBits: true,
    colour: '',
    styleId: '',
    styleSnapshot: { ...blankStyle(), fabric: p.style?.fabric ?? '' },
    sizeGrid: [],
    layMarkingAvg: 0,
    fabricToUse: sum.endBitsAvailable,
    bom: [],
    charges: emptyCharges(),
    personId: '',
    status: 'notSent',
    notes: [],
    createdAt: nowStamp(),
  }
  p.cuttings!.push(c)
  return c
}

/** Owner: put leftover fabric back in stock as a balance-return lump/roll at the average rate */
export function returnEndBitsToStock(db: DB, productionId: string, qty: number, type: PieceType = 'Lump'): number {
  const p = prod(db, productionId)
  const sum = cuttingSummary(p)
  const q = r3(qty)
  if (!(q > 0)) throw new Error('Enter the qty to return')
  if (q > sum.endBitsAvailable + 0.0005) throw new Error(`Only ${num(sum.endBitsAvailable)} left to return`)
  const used = p.takes
    .map((t) => {
      const inw = db.inwards.find((i) => i.id === t.inwardId) ?? db.inwards.find((i) => i.pieces.some((x) => x.id === t.pieceId))
      const pc = inw?.pieces.find((x) => x.id === t.pieceId)
      return inw && pc ? { inw, pc, t } : null
    })
    .filter((x): x is { inw: Inward; pc: Piece; t: (typeof p.takes)[number] } => !!x)
  if (!used.length) throw new Error('This production has no fabric')
  const rate = round2(totals(p.takes.map((t) => ({ qty: t.qty, rate: t.rate }))).avg)
  const fab = inwardFabricOfPiece(used[0].inw, used[0].pc)
  const fabId = uid()
  const date = todayISO()
  const n = (p.balanceReturns?.length ?? 0) + 1
  const retNo = `RET/${p.no}/${n}`
  const piece: Piece = {
    id: uid(),
    code: `${retNo}-${type === 'Roll' ? 'R' : 'L'}1`,
    sno: 1,
    fabricId: fabId,
    type,
    qty: q,
    unit: p.measure,
    usedQty: 0,
    rate,
    source: { kind: 'balanceReturn', productionId: p.id },
  }
  db.inwards.unshift({
    id: uid(),
    no: retNo,
    grd: date,
    date,
    supplier: `Balance from ${p.no}`,
    billNo: '',
    billDate: date,
    billUnit: p.measure,
    billQty: q,
    billAmount: round2(q * rate),
    fabrics: [{ id: fabId, name: fab.name.trim(), price: rate }],
    pieces: [piece],
    createdAt: nowStamp(),
    kind: 'balanceReturn',
    productionId: p.id,
    fabric: fab.name.trim(),
    measure: p.measure,
    rate,
  })
  p.balanceReturns = [...(p.balanceReturns ?? []), { date, qty: q, pieceId: piece.id }]
  return q
}

/* ---------- Cuttings (cutting master) ---------- */

export function receiveCutting(db: DB, productionId: string, cuttingId: string): Cutting {
  const p = prod(db, productionId)
  const c = cut(p, cuttingId)
  if (c.status !== 'sent') throw new Error(`${cuttingShort(c)} is not waiting to be received`)
  c.status = 'received'
  c.receivedAt = nowStamp()
  return c
}

export function addCuttingNote(db: DB, productionId: string, cuttingId: string, text: string): Cutting {
  const p = prod(db, productionId)
  const c = cut(p, cuttingId)
  if (!text.trim()) throw new Error('Write the note first')
  c.notes = [{ at: nowStamp(), text: text.trim() }, ...(c.notes ?? [])]
  return c
}

function cleanForm(c: Cutting, form: CuttingForm): CuttingForm {
  const n = (v: number) => r3(Math.max(0, Number(v) || 0))
  const sizes = new Set(c.sizeGrid.map((g) => g.size))
  return {
    rollWeight: n(form.rollWeight),
    layMarkingQty: Math.round(n(form.layMarkingQty)),
    onePcAvg: n(form.onePcAvg),
    layQty: Math.round(n(form.layQty)),
    cuttingQty: Math.round(n(form.cuttingQty)),
    consumedFabric: n(form.consumedFabric),
    balance: n(form.balance),
    cutBySize: form.cutBySize.filter((x) => sizes.has(x.size)).map((x) => ({ size: x.size, pcs: Math.round(n(x.pcs)) })),
  }
}

const canWork = (c: Cutting) => c.status === 'received' || c.status === 'sentBack'

export function saveCuttingForm(db: DB, productionId: string, cuttingId: string, form: CuttingForm): Cutting {
  const p = prod(db, productionId)
  const c = cut(p, cuttingId)
  if (!canWork(c)) throw new Error(`${cuttingShort(c)} can't be changed now`)
  c.form = cleanForm(c, form)
  return c
}

export function submitCutting(db: DB, productionId: string, cuttingId: string, form: CuttingForm): Cutting {
  const p = prod(db, productionId)
  const c = cut(p, cuttingId)
  if (!canWork(c)) throw new Error(`${cuttingShort(c)} can't be submitted now`)
  const f = cleanForm(c, form)
  const err = cuttingFormError(f)
  if (err) throw new Error(err)
  c.form = f
  c.status = 'submitted'
  c.submittedAt = nowStamp()
  return c
}

/* ---------- Issues ---------- */

export interface SendNextInput {
  parts: { cuttingId: string; sizes: string[] }[]
  section: SectionId
  personId: string
  jobCard: JobCard
}

export function sendToNextSection(db: DB, productionId: string, input: SendNextInput): Issue {
  const p = prod(db, productionId)
  const parts = input.parts.filter((x) => x.sizes.length)
  const check = canSend(p, parts, input.section, input.personId, db.people ?? [])
  if (!check.ok) throw new Error(check.reasons[0])
  const states = sizeStates(p)
  const panels = parts.flatMap((pt) => {
    const c = cut(p, pt.cuttingId)
    return pt.sizes.map((size) => ({ cuttingId: c.id, colour: c.colour, size, pcs: states.find((s) => s.cuttingId === c.id && s.size === size)?.pcs ?? 0 }))
  })
  const issuedQty = panels.reduce((s, l) => s + l.pcs, 0)
  if (!(issuedQty > 0)) throw new Error('No pieces to send')
  const iss: Issue = {
    id: uid(),
    miStage: `${p.miId}/${p.issues!.length + 1}`,
    section: input.section,
    personId: input.personId,
    parts,
    panels,
    jobCard: {
      work: input.jobCard.work.trim(),
      how: input.jobCard.how.trim(),
      photos: input.jobCard.photos ?? [],
      bomItems: (input.jobCard.bomItems ?? []).filter((b) => b.item.trim() && b.qty > 0),
      chargePerPc: Math.max(0, Number(input.jobCard.chargePerPc) || 0),
    },
    issuedQty,
    receipts: [],
    status: 'sent',
    sentAt: nowStamp(),
  }
  p.issues!.push(iss)
  return iss
}

/** Owner takes an issue back before the person accepts it */
export function cancelIssue(db: DB, productionId: string, issueId: string) {
  const p = prod(db, productionId)
  const iss = issue(p, issueId)
  if (iss.status !== 'sent') throw new Error('It was already accepted')
  p.issues = p.issues!.filter((x) => x.id !== issueId)
}

export function acceptIssue(db: DB, productionId: string, issueId: string): Issue {
  const p = prod(db, productionId)
  const iss = issue(p, issueId)
  if (iss.status !== 'sent') throw new Error('This issue is not waiting to be accepted')
  iss.status = 'accepted'
  iss.acceptedAt = nowStamp()
  return iss
}

export function addIssueReceipt(db: DB, productionId: string, issueId: string, lines: IssueReceiptLine[], note?: string): Issue {
  const p = prod(db, productionId)
  const iss = issue(p, issueId)
  if (iss.status !== 'accepted' && iss.status !== 'sentBack') throw new Error('Accept the panels first')
  const clean = lines.map((l) => ({ ...l, pcs: Math.max(0, Math.round(Number(l.pcs) || 0)) })).filter((l) => l.pcs > 0)
  if (!clean.length) throw new Error('Enter the pieces received')
  for (const l of clean) {
    const issued = iss.panels.filter((x) => x.cuttingId === l.cuttingId && x.size === l.size).reduce((s, x) => s + x.pcs, 0)
    const got = iss.receipts.reduce((s, r) => s + r.bySize.filter((x) => x.cuttingId === l.cuttingId && x.size === l.size).reduce((a, x) => a + x.pcs, 0), 0)
    if (got + l.pcs > issued) {
      const c = p.cuttings!.find((x) => x.id === l.cuttingId)
      throw new Error(`${c ? cuttingShort(c) : ''} ${l.size}: only ${issued - got} pending`)
    }
  }
  iss.receipts.push({ at: nowStamp(), bySize: clean, ...(note?.trim() ? { note: note.trim() } : {}) })
  return iss
}

export function removeIssueReceipt(db: DB, productionId: string, issueId: string, index: number): Issue {
  const p = prod(db, productionId)
  const iss = issue(p, issueId)
  if (iss.status !== 'accepted' && iss.status !== 'sentBack') throw new Error('It can only be changed while working')
  iss.receipts.splice(index, 1)
  return iss
}

export function submitIssue(db: DB, productionId: string, issueId: string): Issue {
  const p = prod(db, productionId)
  const iss = issue(p, issueId)
  if (iss.status !== 'accepted' && iss.status !== 'sentBack') throw new Error('It can only be submitted while working')
  const got = iss.receipts.reduce((s, r) => s + r.bySize.reduce((a, x) => a + x.pcs, 0), 0)
  if (got !== iss.issuedQty) throw new Error(`Pending ${iss.issuedQty - got}. Submit when everything is received.`)
  iss.status = 'submitted'
  iss.submittedAt = nowStamp()
  return iss
}

export function confirmIssue(db: DB, productionId: string, issueId: string): Issue {
  const p = prod(db, productionId)
  const iss = issue(p, issueId)
  if (iss.status !== 'submitted') throw new Error('This issue is not waiting for a check')
  iss.status = 'confirmed'
  iss.confirmedAt = nowStamp()
  delete iss.sendBackNote
  if (canCloseNewFormat(p)) p.closedAt = nowStamp()
  return iss
}

export function sendBackIssue(db: DB, productionId: string, issueId: string, note: string): Issue {
  const p = prod(db, productionId)
  const iss = issue(p, issueId)
  if (iss.status !== 'submitted') throw new Error('This issue is not waiting for a check')
  if (!note.trim()) throw new Error('Write what to fix')
  iss.status = 'sentBack'
  iss.sendBackNote = note.trim()
  return iss
}

export const describeParts = (p: Production, parts: { cuttingId: string; sizes: string[] }[]) =>
  parts
    .map((pt) => {
      const c = p.cuttings?.find((x) => x.id === pt.cuttingId)
      if (!c) return '?'
      const g = c.sizeGroups?.find((gr) => gr.sizes.length === pt.sizes.length && gr.sizes.every((z) => pt.sizes.includes(z)))
      const all = c.form?.cutBySize.filter((x) => x.pcs > 0).length === pt.sizes.length
      return `${cuttingLabel(c)}${all ? '' : g ? ` ${g.name}` : ` (${pt.sizes.join(', ')})`}`
    })
    .join(' + ')
