import { useMemo, useState } from 'react'
import { allUnits, CUTTING_STATUS_META, DEPT_STATUS_META, emptyCharges, emptyProcessCharges, unitInfo } from '../data/constants'
import { cuttingEntriesOf, cuttingEntryRawMaterial, isStopped, round3, currentCode } from '../data/derived'
import { fmtDate, num, qty, toNum } from '../data/format'
import { useData } from '../data/store'
import type { CuttingEntry, CuttingMasterStatus, Measure, Production, UnitId } from '../data/types'
import { formatLayMarkingGrid, LayMarkingGrid } from './LayMarkingGrid'
import { Badge, Button, Card, Combo, cx, Field, Input, Modal, NumInput, Select, useRun } from './ui'

export interface UnitReconciliation {
  measure: Measure
  allocated: number
  consumed: number
  endBits: number
  endBitsUsedByTasks: number
  endBitsRemaining: number
  scrap: number
  unreconciled: number
  cuttingQty: number
  entryCount: number
}

export function computeUnitReconciliation(
  db: ReturnType<typeof useData>['db'],
  p: Production,
  measure: Measure,
): UnitReconciliation {
  const entries = cuttingEntriesOf(p).filter((e) => e.measure === measure)
  let allocated = 0
  let consumed = 0
  let endBits = 0
  let endBitsUsedByTasks = 0
  let scrap = 0
  let cuttingQty = 0

  for (const e of entries) {
    if (e.isEndBitsTask) {
      endBitsUsedByTasks = round3(endBitsUsedByTasks + (e.endBitsSource?.qty ?? 0))
      const eCons = toNum(e.cuttingForm?.consumed ?? '')
      const eScrap = toNum(e.cuttingForm?.scrapWastage || e.cuttingForm?.wastage || '')
      consumed = round3(consumed + eCons)
      scrap = round3(scrap + eScrap)
      cuttingQty += toNum(e.cuttingForm?.prodQty ?? '')
      continue
    }
    const rm = cuttingEntryRawMaterial(db, p, e, true)
    allocated = round3(allocated + rm.issued)
    consumed = round3(consumed + rm.consumed)
    endBits = round3(endBits + rm.reusableLeftover)
    scrap = round3(scrap + rm.wastage)
    cuttingQty += toNum(e.cuttingForm?.prodQty ?? '')
  }

  const endBitsRemaining = round3(Math.max(0, endBits - endBitsUsedByTasks))
  const unreconciled = round3(Math.max(0, allocated - (consumed + endBits + scrap)))
  return {
    measure,
    allocated,
    consumed,
    endBits,
    endBitsUsedByTasks,
    endBitsRemaining,
    scrap,
    unreconciled,
    cuttingQty,
    entryCount: entries.length,
  }
}

export function cuttingDisplayStatus(e: CuttingEntry): CuttingMasterStatus {
  if (e.status) return e.status
  if (e.cuttingStatus === 'confirmed') return 'approved'
  if (e.cuttingStatus === 'submitted') return 'completed'
  if (e.cuttingForm && (toNum(e.cuttingForm.prodQty) > 0 || toNum(e.cuttingForm.consumed) > 0)) return 'in_progress'
  if (e.assignedMaster) return 'assigned'
  return 'draft'
}

/* ==================== 1. Individual Cutting Summary Cards ==================== */

export function CuttingSummaryCards({
  production,
  entries,
  mode,
  onOpenEntry,
}: {
  production: Production
  entries: CuttingEntry[]
  mode: 'owner' | 'cuttingMaster'
  onOpenEntry?: (entry: CuttingEntry) => void
}) {
  const { db, saveCuttingNotes, assignCuttingMaster, setCuttingStatus } = useData()
  const run = useRun()
  const [noteDrafts, setNoteDrafts] = useState<Record<string, string>>({})
  const [assigningId, setAssigningId] = useState<string | null>(null)
  const [assignName, setAssignName] = useState('')
  const [assignNote, setAssignNote] = useState('')
  const [historyId, setHistoryId] = useState<string | null>(null)

  const masterOpts = useMemo(() => {
    const names = new Set<string>()
    for (const j of db.masters?.jobUnits ?? []) {
      if (j.workerName.trim()) names.add(j.workerName.trim())
    }
    for (const pr of db.productions) {
      for (const ce of pr.cuttingEntries ?? []) {
        if (ce.assignedMaster?.trim()) names.add(ce.assignedMaster.trim())
      }
    }
    return [...names].sort((a, b) => a.localeCompare(b))
  }, [db.masters?.jobUnits, db.productions])

  return (
    <div className="grid gap-3 md:grid-cols-2">
      {entries.map((entry) => {
        const rm = cuttingEntryRawMaterial(db, production, entry, true)
        const stKey = cuttingDisplayStatus(entry)
        const stMeta = CUTTING_STATUS_META[stKey] ?? CUTTING_STATUS_META.draft
        const cutQty = toNum(entry.cuttingForm?.prodQty ?? '')
        const colLabel =
          (entry.colours && entry.colours.length > 0 ? entry.colours.join(', ') : '') ||
          entry.style.colour ||
          '—'
        const ownerAvgSummary = entry.colourLayAvgs
          ? Object.entries(entry.colourLayAvgs)
              .map(([c, v]) => `${c}: ${v}`)
              .join(' · ')
          : ''
        const noteVal = noteDrafts[entry.id] !== undefined ? noteDrafts[entry.id] : entry.cuttingNotes ?? ''

        return (
          <div
            key={entry.id}
            className={cx(
              'flex flex-col rounded-xl border bg-white p-4 shadow-sm',
              entry.isEndBitsTask ? 'border-emerald-300 bg-emerald-50/20' : 'border-slate-200',
            )}
          >
            <div className="flex flex-wrap items-start justify-between gap-2 border-b border-slate-100 pb-2.5">
              <div>
                <div className="flex flex-wrap items-center gap-1.5">
                  <h3 className="text-base font-bold text-slate-900">
                    {entry.name} – {entry.productType || entry.style.product || entry.style.styleName}
                  </h3>
                  {entry.isEndBitsTask && <Badge tone="green">End Bits Task</Badge>}
                  <Badge tone={entry.measure === 'm' ? 'amber' : 'indigo'}>{entry.measure.toUpperCase()}</Badge>
                  <Badge tone={entry.manufacturingMethod === 'outside' ? 'amber' : 'grey'}>
                    {entry.manufacturingMethod === 'outside' ? 'Outside' : 'In-house'}
                  </Badge>
                </div>
                <p className="mt-0.5 text-xs text-slate-500">
                  Production ID: <b className="text-slate-700">{production.no}</b> · Style:{' '}
                  <b className="text-slate-700">{entry.style.styleName}</b>
                  {entry.style.styleId ? ` / ${entry.style.styleId}` : ''}
                </p>
              </div>
              <Badge tone={stMeta.tone}>{stMeta.label}</Badge>
            </div>

            <dl className="mt-3 grid grid-cols-2 gap-x-3 gap-y-2 text-xs sm:grid-cols-3">
              <div>
                <dt className="text-slate-500">Colour</dt>
                <dd className="font-semibold text-slate-900">{colLabel}</dd>
              </div>
              <div>
                <dt className="text-slate-500">Fabric Allocated</dt>
                <dd className="font-semibold text-slate-900">{qty(entry.isEndBitsTask ? entry.endBitsSource?.qty ?? rm.issued : rm.issued, entry.measure)}</dd>
              </div>
              <div>
                <dt className="text-slate-500">Lay Marking Avg</dt>
                <dd className="font-semibold text-indigo-700">{ownerAvgSummary || entry.cuttingForm?.layAvg || '—'}</dd>
              </div>
              <div>
                <dt className="text-slate-500">Cutting Quantity</dt>
                <dd className="font-bold text-slate-900">{cutQty > 0 ? `${num(cutQty)} pcs` : '—'}</dd>
              </div>
              <div>
                <dt className="text-slate-500">Consumed Fabric</dt>
                <dd className="font-semibold text-slate-900">{rm.consumed > 0 ? qty(rm.consumed, entry.measure) : '—'}</dd>
              </div>
              <div>
                <dt className="text-slate-500">Balance (End Bits / Scrap)</dt>
                <dd className="font-semibold">
                  <span className="text-emerald-700">{qty(rm.reusableLeftover, entry.measure)}</span>
                  <span className="text-slate-400"> / </span>
                  <span className="text-red-700">{qty(rm.wastage, entry.measure)}</span>
                </dd>
              </div>
              <div className="col-span-2 sm:col-span-3">
                <dt className="text-slate-500">Assigned Cutting Master</dt>
                <dd className="flex flex-wrap items-center gap-2 font-semibold text-slate-900">
                  <span>{entry.assignedMaster || 'Unassigned'}</span>
                  {mode === 'owner' && !production.closedAt && (
                    <button
                      type="button"
                      onClick={() => {
                        setAssigningId(entry.id)
                        setAssignName(entry.assignedMaster ?? '')
                        setAssignNote('')
                      }}
                      className="text-[11px] font-semibold text-indigo-700 hover:underline"
                    >
                      {entry.assignedMaster ? 'Reassign' : 'Assign'}
                    </button>
                  )}
                  {(entry.assignmentHistory?.length ?? 0) > 0 && (
                    <button
                      type="button"
                      onClick={() => setHistoryId(historyId === entry.id ? null : entry.id)}
                      className="text-[11px] font-medium text-slate-500 hover:underline"
                    >
                      History ({entry.assignmentHistory!.length})
                    </button>
                  )}
                </dd>
              </div>
            </dl>

            {historyId === entry.id && (entry.assignmentHistory?.length ?? 0) > 0 && (
              <div className="mt-2 rounded-lg border border-slate-200 bg-slate-50 p-2 text-[11px] text-slate-600">
                {entry.assignmentHistory!.map((h) => (
                  <div key={h.id} className="flex justify-between gap-2 py-0.5">
                    <span>
                      {h.from ? `${h.from} → ` : ''}
                      <b>{h.to}</b> {h.note ? `(${h.note})` : ''}
                    </span>
                    <span className="text-slate-400">{fmtDate(h.at)}</span>
                  </div>
                ))}
              </div>
            )}

            {entry.layMarkingGrid && entry.layMarkingGrid.length > 0 && (
              <div className="mt-2.5 text-[11px] text-slate-600">
                <span className="font-semibold text-slate-700">Lay Marking Sizes:</span>{' '}
                {formatLayMarkingGrid(entry.layMarkingGrid)}
              </div>
            )}

            {entry.ownerInstructions && (
              <p className="mt-2 rounded-lg bg-amber-50 px-2.5 py-1.5 text-xs text-amber-900">
                <b>Owner note:</b> {entry.ownerInstructions}
              </p>
            )}

            {/* Per-cutting Notes */}
            <div className="mt-3 border-t border-slate-100 pt-2.5">
              <div className="flex gap-1.5">
                <Input
                  value={noteVal}
                  placeholder="Cutting notes / remarks for this cutting…"
                  className="!min-h-8 flex-1 text-xs"
                  onChange={(e) => setNoteDrafts((p) => ({ ...p, [entry.id]: e.target.value }))}
                />
                <Button
                  variant="secondary"
                  className="!min-h-8 !px-2.5 text-xs"
                  onClick={() =>
                    run(() => saveCuttingNotes(production.id, entry.id, noteVal), `Notes saved for ${entry.name} ✓`)
                  }
                >
                  Save Note
                </Button>
              </div>
            </div>

            <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
              {mode === 'owner' && !production.closedAt && (
                <Select
                  value={stKey}
                  className="!min-h-8 w-44 !py-1 text-xs"
                  onChange={(e) =>
                    run(() => setCuttingStatus(production.id, entry.id, e.target.value as CuttingMasterStatus), 'Status updated')
                  }
                >
                  {Object.entries(CUTTING_STATUS_META).map(([k, v]) => (
                    <option key={k} value={k}>
                      {v.label}
                    </option>
                  ))}
                </Select>
              )}
              {onOpenEntry && (
                <Button
                  variant="secondary"
                  className="!min-h-8 !px-3 text-xs"
                  onClick={() => onOpenEntry(entry)}
                >
                  Open {entry.name} →
                </Button>
              )}
            </div>
          </div>
        )
      })}

      {/* Quick Assign / Reassign Cutting Master Modal */}
      <Modal
        open={assigningId !== null}
        onClose={() => setAssigningId(null)}
        title="Assign Cutting Master"
        footer={
          <>
            <Button variant="secondary" onClick={() => setAssigningId(null)}>
              Cancel
            </Button>
            <Button
              onClick={() => {
                if (!assigningId) return
                if (run(() => assignCuttingMaster(production.id, assigningId, assignName, assignNote), 'Cutting Master assigned ✓')) {
                  setAssigningId(null)
                }
              }}
            >
              Save Assignment
            </Button>
          </>
        }
      >
        <div className="space-y-3">
          <p className="text-xs text-slate-600">
            One complete cutting is assigned to exactly one responsible Cutting Master. Previous assignment history is preserved.
          </p>
          <Field label="Cutting Master Name" required>
            <Combo value={assignName} options={masterOpts} onValue={setAssignName} placeholder="e.g. Ramesh / Mahesh / Suresh" />
          </Field>
          <Field label="Assignment Note (optional)">
            <Input value={assignNote} onChange={(e) => setAssignNote(e.target.value)} placeholder="Reason for assignment / reassignment" />
          </Field>
        </div>
      </Modal>
    </div>
  )
}

/* ==================== 2. Consolidated Production Cutting Summary ==================== */

export function ProductionCuttingSummary({
  production,
  showEndBitsAction = false,
  onCreateEndBits,
}: {
  production: Production
  showEndBitsAction?: boolean
  onCreateEndBits?: (measure: Measure) => void
}) {
  const { db } = useData()
  const entries = cuttingEntriesOf(production)
  const kg = computeUnitReconciliation(db, production, 'kg')
  const m = computeUnitReconciliation(db, production, 'm')
  const completedCount = entries.filter((e) => {
    const s = cuttingDisplayStatus(e)
    return s === 'completed' || s === 'approved'
  }).length
  const pendingCount = entries.length - completedCount
  const unitRows = [kg, m].filter((u) => u.entryCount > 0)

  return (
    <Card
      title={
        <span className="flex flex-wrap items-center gap-2">
          <span>Production Cutting Summary · {production.no}</span>
          <Badge tone="green">{completedCount} Completed</Badge>
          {pendingCount > 0 && <Badge tone="amber">{pendingCount} Pending</Badge>}
        </span>
      }
    >
      <div className="space-y-4">
        {unitRows.map((u) => {
          const checkSum = round3(u.consumed + u.endBits + u.scrap + u.unreconciled)
          const balanced = Math.abs(checkSum - u.allocated) < 0.01
          return (
            <div key={u.measure} className="rounded-xl border border-slate-200 bg-slate-50/50 p-3.5">
              <div className="mb-2.5 flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <Badge tone={u.measure === 'm' ? 'amber' : 'indigo'}>{u.measure === 'm' ? 'METERS (M)' : 'KILOGRAMS (KG)'}</Badge>
                  <span className="text-xs text-slate-500">{u.entryCount} cutting entr{u.entryCount === 1 ? 'y' : 'ies'}</span>
                </div>
                {showEndBitsAction && onCreateEndBits && u.endBitsRemaining > 0.004 && !production.closedAt && (
                  <Button
                    className="!min-h-8 !px-3 text-xs !bg-emerald-600 hover:!bg-emerald-700"
                    onClick={() => onCreateEndBits(u.measure)}
                  >
                    + Create End Bits Cutting ({qty(u.endBitsRemaining, u.measure)})
                  </Button>
                )}
              </div>

              <div className="grid grid-cols-2 gap-2 text-xs sm:grid-cols-3 lg:grid-cols-6">
                <StatBox label="Total Allocated" value={qty(u.allocated, u.measure)} />
                <StatBox label="Total Consumed" value={qty(u.consumed, u.measure)} />
                <StatBox
                  label="Reusable End Bits"
                  value={qty(u.endBitsRemaining, u.measure)}
                  sub={u.endBitsUsedByTasks > 0 ? `(${qty(u.endBitsUsedByTasks, u.measure)} tasked)` : undefined}
                  tone="text-emerald-700"
                />
                <StatBox label="Scrap Wastage" value={qty(u.scrap, u.measure)} tone="text-red-700" />
                <StatBox label="Unreconciled Bal" value={qty(u.unreconciled, u.measure)} tone={u.unreconciled > 0.004 ? 'text-amber-700' : undefined} />
                <StatBox label="Total Cutting Qty" value={`${num(u.cuttingQty)} pcs`} tone="text-indigo-700" />
              </div>

              <p className="mt-2 text-[11px] text-slate-600">
                Reconciliation ({u.measure.toUpperCase()}):{' '}
                <b>{qty(u.allocated, u.measure)}</b> = Consumed ({qty(u.consumed, u.measure)}) + End Bits ({qty(u.endBits, u.measure)}) + Scrap (
                {qty(u.scrap, u.measure)}) + Unreconciled ({qty(u.unreconciled, u.measure)}){' '}
                <span className={balanced ? 'font-bold text-emerald-700' : 'font-bold text-red-700'}>
                  {balanced ? '✓ Balanced' : '⚠ Check difference'}
                </span>
              </p>
            </div>
          )
        })}
        <p className="text-[11px] text-slate-500">
          KG and Meter totals are kept strictly separate. Reusable end bits are never counted as scrap or fresh inward stock.
        </p>
      </div>
    </Card>
  )
}

function StatBox({ label, value, sub, tone }: { label: string; value: string; sub?: string; tone?: string }) {
  return (
    <div className="rounded-lg border border-slate-200 bg-white px-2.5 py-2">
      <div className="text-[10px] font-medium uppercase text-slate-500">{label}</div>
      <div className={cx('text-sm font-bold text-slate-900', tone)}>{value}</div>
      {sub && <div className="text-[10px] text-slate-500">{sub}</div>}
    </div>
  )
}

/* ==================== 3. End Bits Cutting Task Modal ==================== */

export function EndBitsCuttingModal({
  open,
  production,
  measure,
  onClose,
}: {
  open: boolean
  production: Production
  measure: Measure
  onClose: () => void
}) {
  const { db, createEndBitsCuttingTask } = useData()
  const run = useRun()
  const entries = cuttingEntriesOf(production).filter((e) => e.measure === measure && !e.isEndBitsTask)
  const sources = entries
    .map((e) => {
      const formLeft = toNum(e.cuttingForm?.reusableLeftover ?? '')
      const used = cuttingEntriesOf(production)
        .filter((x) => x.isEndBitsTask && x.endBitsSource?.cuttingEntryIds.includes(e.id))
        .reduce((s, x) => s + (x.endBitsSource?.qty ?? 0), 0)
      const avail = round3(Math.max(0, formLeft - used))
      return { entry: e, avail }
    })
    .filter((s) => s.avail > 0.004)

  const [pickedIds, setPickedIds] = useState<string[]>(() => sources.map((s) => s.entry.id))
  const totalAvail = round3(sources.filter((s) => pickedIds.includes(s.entry.id)).reduce((s, x) => s + x.avail, 0))
  const [name, setName] = useState('End Bits Cutting')
  const [qtyStr, setQtyStr] = useState(() => (totalAvail > 0 ? String(totalAvail) : ''))
  const [styleId, setStyleId] = useState('')
  const [styleName, setStyleName] = useState('')
  const [productType, setProductType] = useState('')
  const [assignedMaster, setAssignedMaster] = useState('')
  const [layGrid, setLayGrid] = useState<{ id: string; size: string; qty: number }[]>([])
  const [instructions, setInstructions] = useState('')

  const handleSave = () => {
    const pickedStyle = db.styles.find((s) => s.id === styleId)
    if (
      run(
        () =>
          createEndBitsCuttingTask(production.id, {
            name: name.trim() || 'End Bits Cutting',
            measure,
            sourceEntryIds: pickedIds,
            qty: toNum(qtyStr),
            productType: productType.trim() || pickedStyle?.product,
            assignedMaster: assignedMaster.trim() || undefined,
            ownerInstructions: instructions.trim() || undefined,
            layMarkingGrid: layGrid,
            style: pickedStyle
              ? {
                  masterId: pickedStyle.id,
                  styleName: pickedStyle.styleName,
                  styleId: currentCode(pickedStyle),
                  product: productType.trim() || pickedStyle.product,
                  gender: 'Men',
                  model: 'Regular',
                  boxMode: pickedStyle.boxMode || '',
                  status: pickedStyle.status,
                  sleeves: pickedStyle.sleeves,
                  fabric: pickedStyle.fabric || production.style.fabric,
                  pattern: pickedStyle.pattern,
                }
              : {
                  styleName: styleName.trim(),
                  styleId: '',
                  product: productType.trim(),
                  gender: '',
                  model: '',
                  boxMode: '',
                  status: 'Regular',
                  sleeves: '',
                  fabric: production.style.fabric,
                },
            bom: pickedStyle?.bom ?? [],
            charges: pickedStyle?.charges ?? emptyCharges(),
            processCharges: pickedStyle?.processCharges ?? emptyProcessCharges(),
          }),
        'End Bits Cutting task created ✓',
      )
    ) {
      onClose()
    }
  }

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={`Create End Bits Cutting Task · ${production.no} (${measure.toUpperCase()})`}
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button onClick={handleSave}>Create End Bits Cutting</Button>
        </>
      }
    >
      <div className="space-y-3">
        <p className="rounded-lg bg-emerald-50 px-3 py-2 text-xs text-emerald-900">
          Reuses end bits from completed cuttings with full traceability. Does <b>not</b> create duplicate inward stock or count end bits as scrap.
        </p>

        <div className="space-y-1.5">
          <label className="block text-xs font-semibold uppercase text-slate-600">Source Cuttings with Reusable End Bits</label>
          {sources.map(({ entry, avail }) => {
            const on = pickedIds.includes(entry.id)
            return (
              <label key={entry.id} className="flex cursor-pointer items-center justify-between rounded-lg border border-slate-200 px-3 py-2 text-sm">
                <span className="flex items-center gap-2">
                  <input
                    type="checkbox"
                    checked={on}
                    onChange={() => {
                      const next = on ? pickedIds.filter((x) => x !== entry.id) : [...pickedIds, entry.id]
                      setPickedIds(next)
                      const nextSum = round3(sources.filter((s) => next.includes(s.entry.id)).reduce((s, x) => s + x.avail, 0))
                      setQtyStr(String(nextSum))
                    }}
                    className="size-4 accent-emerald-600"
                  />
                  <b>{entry.name}</b> · {entry.style.styleName}
                </span>
                <Badge tone="green">{qty(avail, measure)} avail</Badge>
              </label>
            )
          })}
        </div>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <Field label="Cutting Label">
            <Input value={name} onChange={(e) => setName(e.target.value)} />
          </Field>
          <Field label={`End Bits Qty to Use (${measure.toUpperCase()})`} required>
            <NumInput value={qtyStr} onValue={setQtyStr} />
          </Field>
          <Field label="Pick Style">
            <Select
              value={styleId}
              onChange={(e) => {
                setStyleId(e.target.value)
                const st = db.styles.find((x) => x.id === e.target.value)
                if (st) {
                  setStyleName(st.styleName)
                  setProductType(st.product)
                }
              }}
            >
              <option value="">— Custom Style —</option>
              {db.styles
                .filter((s) => !isStopped(s.status))
                .map((s) => (
                  <option key={s.id} value={s.id}>
                    {currentCode(s)} · {s.styleName}
                  </option>
                ))}
            </Select>
          </Field>
          <Field label="Style Name" required>
            <Input value={styleName} onChange={(e) => setStyleName(e.target.value)} placeholder="e.g. Kids Shorts" />
          </Field>
          <Field label="Product">
            <Input value={productType} onChange={(e) => setProductType(e.target.value)} placeholder="e.g. Shorts" />
          </Field>
          <Field label="Assign Cutting Master">
            <Input value={assignedMaster} onChange={(e) => setAssignedMaster(e.target.value)} placeholder="e.g. Ramesh" />
          </Field>
        </div>

        <div>
          <span className="mb-1 block text-xs font-semibold uppercase text-slate-600">Lay Marking Sizes (Owner Input)</span>
          <LayMarkingGrid value={layGrid} onChange={setLayGrid} />
        </div>

        <Field label="Instructions">
          <Input value={instructions} onChange={(e) => setInstructions(e.target.value)} placeholder="Notes for End Bits Cutting" />
        </Field>
      </div>
    </Modal>
  )
}

/* ==================== 4. Downstream Assignments & Conditional Routing ==================== */

export function DownstreamAssignmentPanel({ production }: { production: Production }) {
  const { db, assignDepartmentCuttings, addConditionalRoute, updateConditionalRouteProgress } = useData()
  const run = useRun()
  const entries = cuttingEntriesOf(production)
  const downstreamUnits = allUnits(db).filter((u) => u.id !== 'cutting')

  const [dept, setDept] = useState<UnitId>('printing')
  const [pickedIds, setPickedIds] = useState<string[]>([])
  const [worker, setWorker] = useState('')

  // Conditional routing state
  const [routeEntryId, setRouteEntryId] = useState<string>(entries[0]?.id ?? '')
  const [groupLabel, setGroupLabel] = useState('')
  const [routeQty, setRouteQty] = useState('')
  const [routeToUnit, setRouteToUnit] = useState<UnitId>('printing')
  const [routeWorker, setRouteWorker] = useState('')
  const [skipUnits, setSkipUnits] = useState<UnitId[]>([])

  const workerOpts = useMemo(() => {
    const names = new Set<string>()
    for (const j of db.masters?.jobUnits ?? []) {
      if (j.workerName.trim()) names.add(j.workerName.trim())
    }
    return [...names].sort((a, b) => a.localeCompare(b))
  }, [db.masters?.jobUnits])

  const assignComplete = () => {
    if (
      run(
        () => assignDepartmentCuttings(production.id, dept, pickedIds, worker),
        `Assigned ${pickedIds.length} cutting(s) to ${worker} in ${unitInfo(dept).short} ✓`,
      )
    ) {
      setPickedIds([])
      setWorker('')
    }
  }

  const createRoute = () => {
    if (
      run(
        () =>
          addConditionalRoute(production.id, {
            cuttingEntryId: routeEntryId,
            groupLabel,
            qty: toNum(routeQty),
            fromUnit: 'cutting',
            toUnit: routeToUnit,
            skippedUnits: skipUnits,
            worker: routeWorker || undefined,
          }),
        'Conditional route added ✓',
      )
    ) {
      setGroupLabel('')
      setRouteQty('')
      setRouteWorker('')
      setSkipUnits([])
    }
  }

  return (
    <div className="space-y-4">
      <Card title="Department Work Assignment (by Complete Cutting)">
        <p className="mb-3 text-xs text-slate-600">
          Assign one or more complete cuttings to one employee per department. One cutting is never split between two workers in the same department.
        </p>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-3 sm:items-end">
          <Field label="Department">
            <Select value={dept} onChange={(e) => setDept(e.target.value as UnitId)}>
              {downstreamUnits.map((u) => (
                <option key={u.id} value={u.id}>
                  {u.short}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="Assign Employee / Worker">
            <Combo value={worker} options={workerOpts} onValue={setWorker} placeholder="e.g. Printing Worker 1" />
          </Field>
          <Button disabled={pickedIds.length === 0 || !worker.trim()} onClick={assignComplete}>
            Assign Selected ({pickedIds.length})
          </Button>
        </div>

        <div className="mt-3 overflow-x-auto rounded-lg border border-slate-200">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-50 uppercase tracking-wide text-slate-500">
              <tr className="border-b border-slate-200">
                <th className="w-8 px-2 py-2" />
                <th className="px-3 py-2 font-semibold">Cutting</th>
                <th className="px-3 py-2 font-semibold">Cut Qty</th>
                <th className="px-3 py-2 font-semibold">Applicable?</th>
                <th className="px-3 py-2 font-semibold">Assigned in {unitInfo(dept).short}</th>
                <th className="px-3 py-2 font-semibold">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {entries.map((e) => {
                const applicable = !e.applicableUnits || e.applicableUnits.length === 0 || e.applicableUnits.includes(dept)
                const assignment = e.departmentAssignments?.find((a) => a.unit === dept)
                const meta = assignment ? DEPT_STATUS_META[assignment.status] : null
                const cutQty = toNum(e.cuttingForm?.prodQty ?? '')
                const checked = pickedIds.includes(e.id)
                return (
                  <tr key={e.id} className={!applicable ? 'bg-slate-50/70 text-slate-400' : undefined}>
                    <td className="px-2 py-2 text-center">
                      <input
                        type="checkbox"
                        disabled={!applicable}
                        checked={checked}
                        onChange={() =>
                          setPickedIds((prev) => (prev.includes(e.id) ? prev.filter((x) => x !== e.id) : [...prev, e.id]))
                        }
                        className="size-4 accent-indigo-600"
                      />
                    </td>
                    <td className="px-3 py-2 font-semibold text-slate-900">
                      {e.name} · {e.style.styleName}
                    </td>
                    <td className="px-3 py-2">{cutQty > 0 ? `${num(cutQty)} pcs` : '—'}</td>
                    <td className="px-3 py-2">
                      {applicable ? <Badge tone="green">Applicable</Badge> : <Badge tone="grey">Skipped</Badge>}
                    </td>
                    <td className="px-3 py-2 font-semibold text-indigo-800">{assignment?.worker ?? '—'}</td>
                    <td className="px-3 py-2">{meta ? <Badge tone={meta.tone}>{meta.label}</Badge> : '—'}</td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      </Card>

      {/* Conditional Process Routing by Product / Size Group */}
      <Card title="Conditional Process Routing (by Product / Size Group)">
        <p className="mb-3 text-xs text-slate-600">
          When only some pieces in a cutting need a process (e.g. Boys&apos; pieces → Printing while Men&apos;s pieces skip Printing → Stitching), route those quantities separately without losing traceability to the cutting.
        </p>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-5 lg:items-end">
          <Field label="Cutting">
            <Select value={routeEntryId} onChange={(e) => setRouteEntryId(e.target.value)}>
              {entries.map((e) => (
                <option key={e.id} value={e.id}>
                  {e.name} · {e.style.styleName}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="Group Label">
            <Input value={groupLabel} onChange={(e) => setGroupLabel(e.target.value)} placeholder="e.g. Boys pieces" />
          </Field>
          <Field label="Qty (pcs)">
            <NumInput value={routeQty} onValue={setRouteQty} placeholder="0" />
          </Field>
          <Field label="Route To">
            <Select value={routeToUnit} onChange={(e) => setRouteToUnit(e.target.value as UnitId)}>
              {downstreamUnits.map((u) => (
                <option key={u.id} value={u.id}>
                  {u.short}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="Worker (optional)">
            <Input value={routeWorker} onChange={(e) => setRouteWorker(e.target.value)} placeholder="Worker name" />
          </Field>
        </div>

        <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-1.5 text-xs">
            <span className="font-semibold text-slate-600">Skip:</span>
            {downstreamUnits
              .filter((u) => u.id !== routeToUnit && u.id !== 'dispatch')
              .map((u) => {
                const on = skipUnits.includes(u.id)
                return (
                  <button
                    key={u.id}
                    type="button"
                    onClick={() => setSkipUnits((p) => (p.includes(u.id) ? p.filter((x) => x !== u.id) : [...p, u.id]))}
                    className={cx(
                      'rounded-full border px-2 py-0.5 text-[11px] font-semibold',
                      on ? 'border-amber-400 bg-amber-100 text-amber-900' : 'border-slate-300 bg-white text-slate-600',
                    )}
                  >
                    {on ? 'Skip ' : ''}
                    {u.short}
                  </button>
                )
              })}
          </div>
          <Button variant="secondary" className="!min-h-9 !px-3 text-xs" onClick={createRoute}>
            + Add Conditional Route
          </Button>
        </div>

        {entries.some((e) => (e.conditionalRoutes?.length ?? 0) > 0) && (
          <div className="mt-3 space-y-2 border-t border-slate-100 pt-3">
            {entries.flatMap((e) =>
              (e.conditionalRoutes ?? []).map((r) => {
                const meta = DEPT_STATUS_META[r.status] ?? DEPT_STATUS_META.waiting_assignment
                return (
                  <div key={r.id} className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs">
                    <div>
                      <b>{e.name}</b> · <b>{r.groupLabel}</b> ({num(r.qty)} pcs) →{' '}
                      <Badge tone="indigo">{unitInfo(r.toUnit).short}</Badge>
                      {r.skippedUnits.length > 0 && (
                        <span className="ml-1.5 text-slate-500">
                          (skips {r.skippedUnits.map((su) => unitInfo(su).short).join(', ')})
                        </span>
                      )}
                      {r.worker && <span className="ml-1.5 text-slate-700">· Worker: <b>{r.worker}</b></span>}
                    </div>
                    <div className="flex items-center gap-2">
                      <Badge tone={meta.tone}>
                        {meta.label} ({num(r.receivedQty ?? 0)}/{num(r.qty)})
                      </Badge>
                      {r.status !== 'completed' && !production.closedAt && (
                        <button
                          type="button"
                          onClick={() =>
                            run(
                              () =>
                                updateConditionalRouteProgress(production.id, e.id, r.id, {
                                  receivedQty: r.qty,
                                  status: 'completed',
                                }),
                              `${r.groupLabel} marked completed ✓`,
                            )
                          }
                          className="font-semibold text-emerald-700 hover:underline"
                        >
                          Mark Done
                        </button>
                      )}
                    </div>
                  </div>
                )
              }),
            )}
          </div>
        )}
      </Card>
    </div>
  )
}
