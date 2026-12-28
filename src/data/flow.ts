// New format (production = pool of fabric split into cuttings C1, C2 … that move as issues).
// Read-only helpers. Re-exported from derived.ts.
import { unitChargeKey, unitInfo } from './constants'
import { bomPerPiece, chargesPerPiece, type Tone } from './derived'
import { round2 } from './format'
import type {
  Cutting,
  CuttingForm,
  DB,
  Issue,
  IssueStatus,
  Person,
  Production,
  SectionId,
  SizeCell,
  SizePcs,
} from './types'

const r3 = (n: number) => Math.round((n + Number.EPSILON) * 1000) / 1000

export const isNewFormat = (p: Pick<Production, 'notesFormatVersion'>) => p.notesFormatVersion === 2
export const cuttingsOf = (p: Production): Cutting[] => p.cuttings ?? []
export const issuesOf = (p: Production): Issue[] => p.issues ?? []

/** "C1" or "C4 · End bits" */
export const cuttingLabel = (c: Pick<Cutting, 'no' | 'isEndBits'>) => `C${c.no}${c.isEndBits ? ' · End bits' : ''}`
export const cuttingShort = (c: Pick<Cutting, 'no'>) => `C${c.no}`

export const personName = (people: Person[] | undefined, id: string | undefined) =>
  (id && people?.find((x) => x.id === id)?.name) || '—'

export const sectionName = (s: SectionId) => unitInfo(s).short

/** Unique colours derived from a production's allocated fabric rolls (p.takes). */
export function allocatedColoursOf(db: Pick<DB, 'inwards'>, p: Pick<Production, 'takes'>): string[] {
  const seen = new Map<string, string>()
  for (const t of p.takes ?? []) {
    const inw = db.inwards.find((i) => i.id === t.inwardId)
    const pc = inw?.pieces.find((x) => x.id === t.pieceId)
    if (!inw || !pc) continue
    const fab = inw.fabrics?.find((f) => f.id === pc.fabricId)
    const col = (pc.colour || fab?.colour || '').trim()
    if (!col) continue
    const k = col.toLowerCase()
    if (!seen.has(k)) seen.set(k, col)
  }
  return [...seen.values()]
}

export function cuttingDisplayColour(db: Pick<DB, 'inwards'>, p: Pick<Production, 'takes'>, c: Pick<Cutting, 'colour'>): string {
  if (c.colour?.trim()) return c.colour.trim()
  return allocatedColoursOf(db, p).join(', ')
}

/* ---------- Size grid & cutting form ---------- */

/** Sum of the bottom row of the lay marking size grid */
export function piecesPerLay(grid: SizeCell[] | undefined): number {
  return (grid ?? []).reduce((s, c) => s + (c.size.trim() ? Math.max(0, Math.round(c.value || 0)) : 0), 0)
}

/** Cut pieces by size, prefilled as value × Lay QTY */
export function cutBySizeHint(grid: SizeCell[] | undefined, layQty: number): SizePcs[] {
  const lq = Math.max(0, Math.round(layQty || 0))
  return (grid ?? []).filter((c) => c.size.trim()).map((c) => ({ size: c.size.trim(), pcs: Math.max(0, Math.round(c.value || 0)) * lq }))
}

export const sizePcsTotal = (rows: { pcs: number }[] | undefined) => (rows ?? []).reduce((s, r) => s + (r.pcs || 0), 0)

/** Grey hints for the cutting master (never filled in automatically) */
export function cuttingFormHints(input: { layMarkingQty: number; layQty: number; layMarkingAvg: number; rollWeight: number; consumedFabric: number }) {
  const { layMarkingQty, layQty, layMarkingAvg, rollWeight, consumedFabric } = input
  return {
    cuttingQty: layMarkingQty > 0 && layQty > 0 ? Math.round(layMarkingQty * layQty) : null,
    onePcAvg: layMarkingAvg > 0 && layMarkingQty > 0 ? r3(layMarkingAvg / layMarkingQty) : null,
    balance: rollWeight > 0 && consumedFabric > 0 ? r3(rollWeight - consumedFabric) : null,
  }
}

/** Why the cutting form can't be submitted yet, or null when it can */
export function cuttingFormError(form: CuttingForm): string | null {
  if (!(form.cuttingQty > 0)) return 'Enter the Cutting Quantity'
  const total = sizePcsTotal(form.cutBySize)
  if (total !== form.cuttingQty) return `Cut pieces by size total ${total}, but Cutting Quantity is ${form.cuttingQty}`
  return null
}

/* ---------- Statuses ---------- */

export function cuttingStatusLabel(c: Pick<Cutting, 'status'>): { label: string; tone: Tone } {
  switch (c.status) {
    case 'notSent':
      return { label: 'Not sent', tone: 'grey' }
    case 'sent':
      return { label: 'Sent to cutting', tone: 'indigo' }
    case 'received':
      return { label: 'Cutting', tone: 'indigo' }
    case 'submitted':
      return { label: 'Waiting for my check', tone: 'amber' }
    case 'confirmed':
      return { label: 'Confirmed ✓', tone: 'green' }
    case 'sentBack':
      return { label: 'Sent back', tone: 'red' }
  }
}

export function issueStatusLabel(s: IssueStatus): { label: string; tone: Tone } {
  switch (s) {
    case 'sent':
      return { label: 'Sent', tone: 'indigo' }
    case 'accepted':
      return { label: 'Working', tone: 'indigo' }
    case 'submitted':
      return { label: 'Waiting for my check', tone: 'amber' }
    case 'confirmed':
      return { label: 'Confirmed ✓', tone: 'green' }
    case 'sentBack':
      return { label: 'Sent back', tone: 'red' }
  }
}

/* ---------- Pieces by cutting × size ---------- */

export interface SizeState {
  cuttingId: string
  size: string
  /** pieces available at this point (cut pieces, or received back from the last section) */
  pcs: number
  state: 'ready' | 'active' | 'done'
  /** the issue holding these pieces now (active) or the last one they came back from */
  issue?: Issue
}

const hasSize = (iss: Issue, cuttingId: string, size: string) =>
  iss.parts.some((pt) => pt.cuttingId === cuttingId && pt.sizes.includes(size))

export function receivedFor(iss: Issue, cuttingId: string, size: string): number {
  return iss.receipts.reduce((s, r) => s + r.bySize.filter((l) => l.cuttingId === cuttingId && l.size === size).reduce((a, l) => a + l.pcs, 0), 0)
}

export function issuedFor(iss: Issue, cuttingId: string, size: string): number {
  return iss.panels.filter((l) => l.cuttingId === cuttingId && l.size === size).reduce((a, l) => a + l.pcs, 0)
}

/** Where every size of every confirmed cutting is right now */
export function sizeStates(p: Production): SizeState[] {
  const out: SizeState[] = []
  const issues = issuesOf(p)
  for (const c of cuttingsOf(p)) {
    if (c.status !== 'confirmed' || !c.form) continue
    for (const row of c.form.cutBySize) {
      if (!(row.pcs > 0)) continue
      const mine = issues.filter((i) => hasSize(i, c.id, row.size))
      const last = mine[mine.length - 1]
      if (!last) {
        out.push({ cuttingId: c.id, size: row.size, pcs: row.pcs, state: 'ready' })
      } else if (last.status === 'confirmed') {
        out.push({ cuttingId: c.id, size: row.size, pcs: receivedFor(last, c.id, row.size), state: last.section === 'dispatch' ? 'done' : 'ready', issue: last })
      } else {
        out.push({ cuttingId: c.id, size: row.size, pcs: issuedFor(last, c.id, row.size), state: 'active', issue: last })
      }
    }
  }
  return out
}

export interface ReadyPart {
  /** stable key: cuttingId|from */
  key: string
  cuttingId: string
  sizes: string[]
  pcsBySize: SizePcs[]
  total: number
  /** 'cutting' or the section the pieces came back from */
  from: SectionId
  fromIssueId?: string
  /** size group name when the part is exactly one group */
  groupName?: string
}

/** Cutting parts whose pieces are ready for their next section */
export function partsReadyForNext(p: Production): ReadyPart[] {
  const map = new Map<string, ReadyPart>()
  for (const s of sizeStates(p)) {
    if (s.state !== 'ready') continue
    const fromIssueId = s.issue?.id
    const key = `${s.cuttingId}|${fromIssueId ?? 'cutting'}`
    const part = map.get(key) ?? {
      key,
      cuttingId: s.cuttingId,
      sizes: [],
      pcsBySize: [],
      total: 0,
      from: s.issue?.section ?? 'cutting',
      ...(fromIssueId ? { fromIssueId } : {}),
    }
    part.sizes.push(s.size)
    part.pcsBySize.push({ size: s.size, pcs: s.pcs })
    part.total += s.pcs
    map.set(key, part)
  }
  const parts = [...map.values()]
  for (const part of parts) {
    const c = cuttingsOf(p).find((x) => x.id === part.cuttingId)
    const g = c?.sizeGroups?.find((gr) => gr.sizes.length === part.sizes.length && gr.sizes.every((z) => part.sizes.includes(z)))
    if (g && (c?.form?.cutBySize.filter((x) => x.pcs > 0).length ?? 0) > part.sizes.length) part.groupName = g.name
  }
  return parts
}

/** The size group of a size (the unit that may move on its own), or the whole cutting */
function splitUnitOf(c: Cutting, size: string): string {
  const g = c.sizeGroups?.find((gr) => gr.sizes.includes(size))
  return g ? `g:${g.name}` : 'all'
}

export interface SendCheck {
  ok: boolean
  reasons: string[]
}

/**
 * One cutting part goes to one person per section.
 * A cutting may split only by size group (e.g. Boys to Printing, Men to Stitching).
 */
export function canSend(
  p: Production,
  selection: { cuttingId: string; sizes: string[] }[],
  section: SectionId | '' | undefined,
  personId: string | undefined,
  people: Person[] = [],
): SendCheck {
  const reasons: string[] = []
  const picked = selection.filter((s) => s.sizes.length > 0)
  if (!picked.length) reasons.push('Tick at least one cutting')
  if (!section) reasons.push('Choose the section')
  else if (section === 'cutting') reasons.push('Cutting is done on the cutting card')
  if (!personId) reasons.push('Choose the person')
  const person = people.find((x) => x.id === personId)
  if (section && person && !person.sections.includes(section)) reasons.push(`${person.name} does not work in ${sectionName(section)}`)
  if (p.closedAt) reasons.push(`${p.no} is closed`)

  const states = sizeStates(p)
  for (const sel of picked) {
    const c = cuttingsOf(p).find((x) => x.id === sel.cuttingId)
    if (!c) {
      reasons.push('A cutting was not found')
      continue
    }
    const label = cuttingShort(c)
    const notReady = new Set<string>()
    for (const size of sel.sizes) {
      const st = states.find((s) => s.cuttingId === c.id && s.size === size)
      if (!st) {
        notReady.add(`${label} is not cut yet`)
        continue
      }
      if (st.state === 'done') notReady.add(`${label} is already dispatched`)
      if (st.state === 'active' && st.issue) {
        const who = personName(people, st.issue.personId)
        notReady.add(
          st.issue.section === section
            ? `${label} is already with ${who} in ${sectionName(st.issue.section)}`
            : `${label} is still with ${who} in ${sectionName(st.issue.section)}`,
        )
      }
    }
    reasons.push(...notReady)
    if (!section || !personId || notReady.size) continue
    // Same section, same split unit, another person → blocked
    for (const iss of issuesOf(p)) {
      if (iss.section !== section || iss.personId === personId) continue
      const theirs = iss.parts.find((pt) => pt.cuttingId === c.id)
      if (!theirs) continue
      const theirUnits = new Set(theirs.sizes.map((z) => splitUnitOf(c, z)))
      if (sel.sizes.some((z) => theirUnits.has(splitUnitOf(c, z)))) {
        reasons.push(`${label} is already with ${personName(people, iss.personId)} in ${sectionName(section)}`)
        break
      }
    }
  }
  return { ok: reasons.length === 0, reasons: [...new Set(reasons)] }
}

/* ---------- Issues ---------- */

export interface IssuePendingRow {
  cuttingId: string
  size: string
  issued: number
  received: number
  pending: number
}

export function issuePending(iss: Pick<Issue, 'panels' | 'receipts' | 'issuedQty'>) {
  const rows: IssuePendingRow[] = iss.panels.map((l) => {
    const received = iss.receipts.reduce(
      (s, r) => s + r.bySize.filter((x) => x.cuttingId === l.cuttingId && x.size === l.size).reduce((a, x) => a + x.pcs, 0),
      0,
    )
    return { cuttingId: l.cuttingId, size: l.size, issued: l.pcs, received, pending: l.pcs - received }
  })
  const received = rows.reduce((s, r) => s + r.received, 0)
  return { issued: iss.issuedQty, received, pending: iss.issuedQty - received, rows }
}

/** Pieces with each person right now (issued − received on open issues) and the oldest pending days */
export function personLoad(productions: Production[], personId: string, today: string) {
  let pieces = 0
  let oldest: string | null = null
  let cuttings = 0
  for (const p of productions) {
    for (const iss of issuesOf(p)) {
      if (iss.personId !== personId || iss.status === 'confirmed') continue
      const pend = issuePending(iss).pending
      if (pend > 0) {
        pieces += pend
        if (!oldest || iss.sentAt < oldest) oldest = iss.sentAt
      }
    }
    for (const c of cuttingsOf(p)) {
      if (c.personId !== personId || !['sent', 'received', 'sentBack'].includes(c.status)) continue
      cuttings++
      const at = c.sentAt ?? c.createdAt
      if (!oldest || at < oldest) oldest = at
    }
  }
  const days = oldest ? Math.max(0, Math.round((Date.parse(today.slice(0, 10)) - Date.parse(oldest.slice(0, 10))) / 86400000)) : null
  return { pieces, cuttings, oldestDays: days }
}

/* ---------- Cutting summary & end bits ---------- */

const counted = (c: Cutting) => !!c.form && (c.status === 'submitted' || c.status === 'confirmed')

export function fabricIssuedOf(p: Production): number {
  return r3((p.takes ?? []).reduce((s, t) => s + t.qty, 0))
}

/** Weighted average rate of the fabric taken */
export function avgRateOf(p: Production): number {
  const q = (p.takes ?? []).reduce((s, t) => s + t.qty, 0)
  const cost = (p.takes ?? []).reduce((s, t) => s + t.qty * t.rate, 0)
  return q > 0 ? cost / q : 0
}

export interface CuttingSummary {
  fabricIssued: number
  sumRollWeight: number
  notGiven: number
  sumConsumed: number
  sumBalance: number
  endBits: number
  returned: number
  /** fabric already planned for end-bits cuttings not cut yet */
  plannedEndBits: number
  /** regular cuttings not yet submitted: end bits are only known once these are cut */
  openCuttings: number
  /** what can still go to an end-bits cutting or back to stock */
  endBitsAvailable: number
}

export function cuttingSummary(p: Production): CuttingSummary {
  const done = cuttingsOf(p).filter(counted)
  const fabricIssued = fabricIssuedOf(p)
  const sumRollWeight = r3(done.reduce((s, c) => s + (c.form?.rollWeight ?? 0), 0))
  const sumConsumed = r3(done.reduce((s, c) => s + (c.form?.consumedFabric ?? 0), 0))
  const sumBalance = r3(done.reduce((s, c) => s + (c.form?.balance ?? 0), 0))
  const returned = r3((p.balanceReturns ?? []).reduce((s, r) => s + r.qty, 0))
  const endBitsQty = endBits(p)
  const plannedEndBits = r3(cuttingsOf(p).filter((c) => c.isEndBits && !counted(c)).reduce((s, c) => s + (c.fabricToUse ?? 0), 0))
  const openCuttings = cuttingsOf(p).filter((c) => !c.isEndBits && !counted(c)).length
  return {
    fabricIssued,
    sumRollWeight,
    // end-bits cuttings re-cut leftovers of the other cuttings, so their rolls are not new fabric
    notGiven: r3(fabricIssued - done.filter((c) => !c.isEndBits).reduce((s, c) => s + (c.form?.rollWeight ?? 0), 0)),
    sumConsumed,
    sumBalance,
    endBits: endBitsQty,
    returned,
    plannedEndBits,
    openCuttings,
    endBitsAvailable: openCuttings > 0 ? 0 : r3(Math.max(0, endBitsQty - returned - plannedEndBits)),
  }
}

/** End bits = fabric issued − Σ consumed fabric */
export function endBits(p: Production): number {
  const consumed = cuttingsOf(p).filter(counted).reduce((s, c) => s + (c.form?.consumedFabric ?? 0), 0)
  return r3(fabricIssuedOf(p) - consumed)
}

/* ---------- Costing ---------- */

export interface CuttingCost {
  cuttingId: string
  pieces: number
  fabricCost: number
  balanceCost: number
  bomPc: number
  chargesPc: number
  costPerPc: number
  total: number
}

export function costPerCutting(c: Cutting, avgRate: number): CuttingCost {
  const pieces = c.form?.cuttingQty ?? 0
  const fabricCost = round2((c.form?.consumedFabric ?? 0) * avgRate)
  const balanceCost = round2((c.form?.balance ?? 0) * avgRate)
  const bomPc = bomPerPiece(c.bom)
  const chargesPc = chargesPerPiece(c.charges)
  const costPerPc = pieces > 0 ? round2(fabricCost / pieces + bomPc + chargesPc) : 0
  return { cuttingId: c.id, pieces, fabricCost, balanceCost, bomPc, chargesPc, costPerPc, total: round2(costPerPc * pieces) }
}

export function productionCost(p: Production) {
  const rate = avgRateOf(p)
  const rows = cuttingsOf(p).filter((c) => c.form && c.status === 'confirmed').map((c) => costPerCutting(c, rate))
  const pieces = rows.reduce((s, r) => s + r.pieces, 0)
  const total = round2(rows.reduce((s, r) => s + r.total, 0))
  return {
    avgRate: rate,
    rows,
    pieces,
    fabricCost: round2(rows.reduce((s, r) => s + r.fabricCost, 0)),
    balanceCost: round2(rows.reduce((s, r) => s + r.balanceCost, 0)),
    total,
    endBitsValue: round2(endBits(p) * rate),
    avgCostPerPc: pieces > 0 ? round2(total / pieces) : 0,
  }
}

/** Default job charge for a section from the cutting's charges */
export function sectionChargeOf(c: Pick<Cutting, 'charges'> | undefined, section: SectionId): number {
  const key = unitChargeKey(section)
  return key && c ? (c.charges[key] ?? 0) : 0
}

export interface PersonCharges {
  personId: string
  name: string
  pieces: number
  amount: number
  lines: { issueId: string; miStage: string; section: SectionId; pieces: number; rate: number; amount: number }[]
}

/** Job charges by person: Σ issued pieces × charge per piece of each issue */
export function chargesByPerson(productions: Production[], people: Person[] = []): PersonCharges[] {
  const map = new Map<string, PersonCharges>()
  for (const p of productions) {
    for (const iss of issuesOf(p)) {
      const row = map.get(iss.personId) ?? { personId: iss.personId, name: personName(people, iss.personId), pieces: 0, amount: 0, lines: [] }
      const amount = round2(iss.issuedQty * (iss.jobCard.chargePerPc || 0))
      row.pieces += iss.issuedQty
      row.amount = round2(row.amount + amount)
      row.lines.push({ issueId: iss.id, miStage: iss.miStage, section: iss.section, pieces: iss.issuedQty, rate: iss.jobCard.chargePerPc || 0, amount })
      map.set(iss.personId, row)
    }
  }
  return [...map.values()].sort((a, b) => b.amount - a.amount)
}

/* ---------- Production status ---------- */

/** Closes only when every part of every cutting is dispatched and confirmed */
export function canCloseNewFormat(p: Production): boolean {
  const cs = cuttingsOf(p)
  if (!cs.length || cs.some((c) => c.status !== 'confirmed')) return false
  const states = sizeStates(p)
  return states.length > 0 && states.every((s) => s.state === 'done')
}

export function newFormatStatus(p: Production): { label: string; tone: Tone } {
  if (p.closedAt) return { label: 'Closed', tone: 'green' }
  const cs = cuttingsOf(p)
  const iss = issuesOf(p)
  const checks = cs.filter((c) => c.status === 'submitted').length + iss.filter((i) => i.status === 'submitted').length
  if (checks) return { label: `${checks} waiting for my check`, tone: 'amber' }
  if (!cs.length) return { label: 'Add a cutting', tone: 'amber' }
  const ready = partsReadyForNext(p).length
  if (ready) return { label: `${ready} ready for next section`, tone: 'amber' }
  if (cs.some((c) => c.status === 'notSent')) return { label: 'Cutting not sent', tone: 'amber' }
  return { label: 'In work', tone: 'indigo' }
}
