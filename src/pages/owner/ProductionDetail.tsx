import { useEffect, useState, type ReactNode } from 'react'
import { Link, useNavigate, useParams } from 'react-router'
import {
  BomPerPieceEditor,
  ChargesEditor,
  fromBomDraft,
  fromChargesDraft,
  JobWorkerTag,
  JobWorkLine,
  ReceiptModal,
  ReturnModal,
  StageExtras,
  toBomDraft,
  toChargesDraft,
  type BomDraft,
  type ChargesDraft,
} from '../../components/Controls'
import { buildColourCuttingsFromPieces, ColourCuttingPanel, stripEmptyCuttingRows } from '../../components/ColourCuttingPanel'
import { CuttingEntryModal } from '../../components/CuttingEntryModal'
import { CuttingSummaryCards, DownstreamAssignmentPanel, EndBitsCuttingModal, ProductionCuttingSummary } from '../../components/CuttingSummarySection'
import { CheckModal, SendModal, StagesModal } from '../../components/OwnerModals'
import { MaterialsTable } from '../../components/ProductionParts'
import { BackLink, ProductionTypeTag, StatusBadge, StyleView, WorkFormView } from '../../components/shared'
import { Badge, Button, Card, cx, EmptyState, Input, Modal, UnitTag, useRun, useToast } from '../../components/ui'
import { uid } from '../../data/api'
import { CHARGE_ROWS, EMPTY_FORM, emptyCharges, emptyProcessCharges, unitInfo } from '../../data/constants'
import {
  canReturnBalance,
  isNewFormat,
  costBreakdown,
  currentIssueNo,
  currentStep,
  cuttingEntriesOf,
  cuttingEntryRawMaterial,
  inwardFabricOfPiece,
  isJobWork,
  neverSent,
  pieceAvailable,
  pieceCode,
  pieceColour,
  piecesOf,
  rawMaterial,
  rawMaterialByUnit,
  round3,
  stepOf,
  stepStatusLabel,
  summarizeColourCuttings,
  takesPiecesOf,
  totals,
} from '../../data/derived'
import { fmtDate, money, num, num3, qty, round2, todayISO } from '../../data/format'
import { useData } from '../../data/store'
import ProductionDetailV2 from './ProductionDetailV2'
import type { CuttingColourEntry, CuttingEntry, ProcessChargeConfig, Production, Step, UnitId, WorkForm } from '../../data/types'

type DetailTab = 'overview' | 'assignments' | 'materials' | 'bom' | 'cost'

/** New-format productions open on the cuttings page; older ones open read-only ("old format"). */
export default function ProductionDetail() {
  const { id } = useParams()
  const { db } = useData()
  const p = db.productions.find((x) => x.id === id)
  if (p && isNewFormat(p)) return <ProductionDetailV2 p={p} />
  if (!p) return <OldProductionDetail />
  return (
    <OldFormatFrame>
      <OldProductionDetail />
    </OldFormatFrame>
  )
}

/** Shows an old production as it was, with every action switched off (tabs, links and prints still work). */
function OldFormatFrame({ children }: { children: ReactNode }) {
  const toast = useToast()
  return (
    <div
      className="[&_button:not([role=tab])]:cursor-not-allowed [&_button:not([role=tab])]:opacity-50"
      onClickCapture={(e) => {
        const el = (e.target as HTMLElement).closest('button, input, select, textarea, [role=button]')
        if (!el || el.closest('[role=tablist]') || el.getAttribute('role') === 'tab') return
        e.preventDefault()
        e.stopPropagation()
        toast.error('Old format: this production is read-only')
      }}
    >
      <div className="mb-4 rounded-xl border border-amber-300 bg-amber-50 px-4 py-3 text-sm text-amber-900" role="note">
        <b>Old format · read-only.</b> This production was made before cuttings (C1, C2 …). You can look and print, but not change it. New productions use the new flow.
      </div>
      {children}
    </div>
  )
}

function OldProductionDetail() {
  const { id } = useParams()
  const { db, saveBomAndCharges, saveCuttingEntryBomAndCharges, deleteCuttingEntry, saveCuttingEntryForm, saveColourImage } = useData()
  const run = useRun()
  const [tab, setTab] = useState<DetailTab>('overview')
  const [checkOpen, setCheckOpen] = useState(false)
  const [sendOpen, setSendOpen] = useState(false)
  const [stagesOpen, setStagesOpen] = useState(false)
  const [returnOpen, setReturnOpen] = useState(false)
  const [returnEntryId, setReturnEntryId] = useState<string | null>(null)
  const [receiptFor, setReceiptFor] = useState<UnitId | null>(null)
  const [viewUnit, setViewUnit] = useState<UnitId | null>(null)
  const [cutModalOpen, setCutModalOpen] = useState(false)
  const [editCutEntry, setEditCutEntry] = useState<CuttingEntry | null>(null)
  const [cutFormEntry, setCutFormEntry] = useState<CuttingEntry | null>(null)
  const [endBitsMeasure, setEndBitsMeasure] = useState<'kg' | 'm' | null>(null)

  const p = db.productions.find((x) => x.id === id)
  const entries = p ? cuttingEntriesOf(p) : []
  const [activeBomEntryId, setActiveBomEntryId] = useState<string>(() => entries[0]?.id ?? '')
  const activeBomEntry = entries.find((e) => e.id === activeBomEntryId) ?? entries[0]

  const [bomDraft, setBomDraft] = useState<BomDraft[]>(() => toBomDraft(activeBomEntry?.bom ?? p?.bom ?? []))
  const [chargesDraft, setChargesDraft] = useState<ChargesDraft>(() => toChargesDraft(activeBomEntry?.charges ?? p?.charges ?? emptyCharges()))
  const [processDraft, setProcessDraft] = useState<ProcessChargeConfig[]>(() =>
    activeBomEntry?.processCharges?.length
      ? activeBomEntry.processCharges
      : p?.processCharges?.length
        ? p.processCharges
        : emptyProcessCharges(activeBomEntry?.charges ?? p?.charges),
  )
  const [dirty, setDirty] = useState(false)

  useEffect(() => {
    if (!entries.length) return
    if (!entries.some((e) => e.id === activeBomEntryId)) {
      setActiveBomEntryId(entries[0].id)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [p?.id, entries.length])

  useEffect(() => {
    const src = activeBomEntry
    setBomDraft(toBomDraft(src?.bom ?? p?.bom ?? []))
    setChargesDraft(toChargesDraft(src?.charges ?? p?.charges ?? emptyCharges()))
    setProcessDraft(
      src?.processCharges?.length
        ? src.processCharges
        : p?.processCharges?.length
          ? p.processCharges
          : emptyProcessCharges(src?.charges ?? p?.charges),
    )
    setDirty(false)
  }, [p?.id, activeBomEntry?.id, activeBomEntry?.bom, activeBomEntry?.charges, activeBomEntry?.processCharges, p?.bom, p?.charges, p?.processCharges])

  if (!p)
    return (
      <>
        <BackLink to="/production" label="Production" />
        <EmptyState title="Production not found" />
      </>
    )

  const rows = piecesOf(db, p)
  const cur = currentStep(p)
  const raw = rawMaterial(db, p)
  const rawByUnit = rawMaterialByUnit(db, p)
  const cost = costBreakdown(db, p)
  const doneSteps = p.steps.filter((s) => s.status === 'confirmed').length
  const viewStep = viewUnit ? p.steps.find((s) => s.unit === viewUnit) : undefined

  const saveBomCharges = () => {
    if (entries.length > 1 && activeBomEntry) {
      if (
        run(
          () => saveCuttingEntryBomAndCharges(p.id, activeBomEntry.id, fromBomDraft(bomDraft), fromChargesDraft(chargesDraft), processDraft),
          `${activeBomEntry.name} BOM & Charges saved ✓`,
        )
      ) {
        setDirty(false)
      }
      return
    }
    if (run(() => saveBomAndCharges(p.id, fromBomDraft(bomDraft), fromChargesDraft(chargesDraft), processDraft), 'BOM & Charges saved ✓')) {
      setDirty(false)
    }
  }

  let main: { label: string; onClick: () => void } | null = null
  let info: string | null = null
  if (p.closedAt) info = `Closed on ${fmtDate(p.closedAt)} · read-only`
  else if (cur?.status === 'submitted')
    main = {
      label: 'Check submission',
      onClick: () => {
        setCheckOpen(true)
        setTimeout(() => document.getElementById('inline-check-panel')?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 50)
      },
    }
  else if (!p.current) main = { label: neverSent(p) ? 'Send to a unit' : 'Send to next unit', onClick: () => setSendOpen(true) }
  else if (cur) info = `With ${isJobWork(cur) ? `${cur.jobWorker} (${unitInfo(cur.unit).short})` : unitInfo(cur.unit).name} – ${cur.status === 'sent' ? 'not received yet' : 'working'}`

  const tabs: { id: DetailTab; label: string; badge?: string }[] = [
    { id: 'overview', label: 'Overview' },
    { id: 'assignments', label: 'Assignments & Routing', badge: String(entries.length) },
    { id: 'materials', label: 'Materials', badge: String(rows.length) },
    { id: 'bom', label: 'BOM & Charges', badge: dirty ? 'Unsaved' : undefined },
    { id: 'cost', label: 'Costing' },
  ]

  return (
    <>
      <BackLink to="/production" label="Production" />

      <div className="space-y-4">
        {/* 1. Header */}
        <Card>
          <div className="flex flex-col gap-4 md:flex-row md:items-center md:justify-between">
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <h1 className="text-2xl font-bold text-slate-900">{p.no}</h1>
                <ProductionTypeTag p={p} />
                {entries.length > 1 && <Badge tone="indigo">{entries.length} cutting entries</Badge>}
                {p.manufacturingMethod && (
                  <Badge tone={p.manufacturingMethod === 'outside' ? 'amber' : 'grey'}>
                    {p.manufacturingMethod === 'outside' ? 'Outside Job Work' : 'In-house'}
                  </Badge>
                )}
                <StatusBadge p={p} />
                <JobWorkerTag step={cur} />
              </div>
              <p className="mt-1 text-sm text-slate-600">
                Production No <b className="text-slate-900">{p.no}</b> · Material Issue ID <b className="text-slate-900">{p.miId}</b>
                {currentIssueNo(p) !== p.miId && (
                  <>
                    {' '}
                    · stage <b className="text-indigo-700">{currentIssueNo(p)}</b>
                  </>
                )}
              </p>
              <p className="text-sm text-slate-600">
                {p.style.styleName} / {p.style.styleId} · {p.style.product}
                {p.orderQty != null && p.orderQty > 0 && (
                  <>
                    {' '}
                    · <span className="text-slate-500">Old order qty: {num(p.orderQty)} pcs</span>
                  </>
                )}
              </p>
              <p className="text-xs text-slate-500">Created {fmtDate(p.createdAt)}</p>
            </div>
            <div className="flex flex-col gap-2 md:items-end">
              <div className="flex flex-col gap-2 sm:flex-row">
                {main && (
                  <Button size="lg" className="w-full sm:w-auto" onClick={main.onClick}>
                    {main.label}
                  </Button>
                )}
                <Link
                  to={`/production/${p.id}/print`}
                  className="inline-flex min-h-11 items-center justify-center rounded-lg border border-slate-300 px-4 text-sm font-semibold text-slate-700 hover:bg-slate-50"
                >
                  🖨 Print
                </Link>
                <Link
                  to={`/production/${p.id}/slips`}
                  className="inline-flex min-h-11 items-center justify-center rounded-lg border border-slate-300 px-4 text-sm font-semibold text-slate-700 hover:bg-slate-50"
                >
                  🖨 Size slips{p.slip ? ` (${p.slip.sizes.length})` : ''}
                </Link>
              </div>
              {info && (
                <p className={cx('rounded-lg px-3 py-1.5 text-sm font-medium', p.closedAt ? 'bg-emerald-50 text-emerald-800' : 'bg-slate-50 text-slate-700')}>
                  {p.closedAt ? '✓ ' : ''}
                  {info}
                </p>
              )}
            </div>
          </div>
          {cur?.note && cur.status === 'received' && (
            <p className="mt-3 rounded-lg bg-red-50 p-3 text-sm text-red-700">
              <b>Sent back:</b> {cur.note}
            </p>
          )}
        </Card>

        {checkOpen && (
          <div id="inline-check-panel" className="scroll-mt-4">
            <CheckModal inline productionId={p.id} onClose={() => setCheckOpen(false)} />
          </div>
        )}

        {/* 2. KPI Strip */}
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          <KpiCard
            label="Fabric issued"
            value={
              rawByUnit.hasMixedUnits
                ? `${qty(rawByUnit.kg.issued, 'kg')} + ${qty(rawByUnit.m.issued, 'm')}`
                : qty(raw.issued, p.measure)
            }
            sub={`${rows.length} piece${rows.length === 1 ? '' : 's'} · ${entries.length} cutting${entries.length === 1 ? '' : 's'}`}
          />
          <KpiCard
            label="Production pieces"
            value={cost.pieces > 0 ? `${num(cost.pieces)} pcs` : 'Pending'}
            sub={cost.pieces > 0 ? `From ${cost.piecesSource === 'packing' ? 'Packing' : cost.piecesSource === 'cutting' ? 'Cutting' : 'Confirmed'}` : 'Waiting for Cutting'}
          />
          <KpiCard
            label="Fabric balance"
            value={
              rawByUnit.hasMixedUnits
                ? `${qty(rawByUnit.kg.balance, 'kg')} + ${qty(rawByUnit.m.balance, 'm')}`
                : qty(raw.balance, p.measure)
            }
            tone={(rawByUnit.hasMixedUnits ? rawByUnit.kg.balance > 0 || rawByUnit.m.balance > 0 : raw.balance > 0) ? 'text-emerald-700' : 'text-slate-900'}
            sub={
              rawByUnit.hasMixedUnits
                ? `KG waste ${qty(rawByUnit.kg.wastage, 'kg')} · M waste ${qty(rawByUnit.m.wastage, 'm')}`
                : raw.wastage > 0
                  ? `Wastage ${qty(raw.wastage, p.measure)} (${num(raw.wastagePct)}%)`
                  : cost.wastage > 0
                    ? `Submitted wastage ${qty(cost.wastage, p.measure)} (${num(cost.wastagePct)}%)`
                    : 'No wastage recorded'
            }
          />
          <KpiCard
            label="1 piece production cost"
            value={cost.pieces > 0 ? money(cost.perPiece) : '—'}
            tone="text-indigo-700"
            sub={
              cost.pieces > 0
                ? `With waste ${money(cost.perPiece)} · Without waste ${money(cost.perPieceWithoutWastage)}`
                : entries.length > 1
                  ? `${entries.length} independent cutting entries`
                  : `BOM + Charges: ${money(cost.bomPerPiece + cost.chargesPerPiece)}/pc`
            }
          />
        </div>

        {/* 3. Horizontal Job Card Stepper */}
        <Card
          title={
            <span className="inline-flex items-center gap-2">
              <span>Job Card pipeline</span>
              <Badge tone={doneSteps === p.steps.length ? 'green' : 'indigo'}>
                {doneSteps}/{p.steps.length} done
              </Badge>
            </span>
          }
          action={
            !p.closedAt && (
              <Button variant="secondary" className="min-h-9 px-3 text-sm" onClick={() => setStagesOpen(true)}>
                ✎ Edit stages
              </Button>
            )
          }
        >
          <ol className="grid auto-cols-[minmax(11.5rem,1fr)] grid-flow-col gap-2.5 overflow-x-auto pb-1">
            {p.steps.map((s, i) => (
              <StageStepCard
                key={s.unit}
                p={p}
                s={s}
                n={i + 1}
                onView={() => setViewUnit(s.unit)}
                onReceipt={() => setReceiptFor(s.unit)}
              />
            ))}
          </ol>
          <p className="mt-2.5 text-xs text-slate-500">Tap any confirmed stage to inspect its submitted work form.</p>
        </Card>

        {/* 4. Full-width Tabs */}
        <div className="flex flex-wrap gap-1.5 border-b border-slate-200 pb-2" role="tablist" aria-label="Production details">
          {tabs.map((t) => {
            const active = tab === t.id
            return (
              <button
                key={t.id}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => setTab(t.id)}
                className={cx(
                  'inline-flex min-h-10 items-center gap-2 rounded-lg px-4 text-sm font-semibold transition',
                  active ? 'bg-indigo-600 text-white shadow-sm' : 'bg-white text-slate-600 hover:bg-slate-100 hover:text-slate-900',
                )}
              >
                <span>{t.label}</span>
                {t.badge && (
                  <span
                    className={cx(
                      'rounded-full px-2 py-0.5 text-xs font-bold',
                      active
                        ? 'bg-white/20 text-white'
                        : t.badge === 'Unsaved'
                          ? 'bg-amber-100 text-amber-800'
                          : 'bg-slate-100 text-slate-600',
                    )}
                  >
                    {t.badge}
                  </span>
                )}
              </button>
            )
          })}
        </div>

        {/* Tab panels (full width) */}
        {tab === 'overview' && (
          <div className="space-y-4">
            <Card
              title={`Cutting Entries in ${p.no} (${entries.length})`}
              action={
                !p.closedAt && (
                  <Button
                    className="!min-h-9 !px-3 text-xs"
                    onClick={() => {
                      setEditCutEntry(null)
                      setCutModalOpen(true)
                      setTimeout(() => document.getElementById('inline-cutting-editor')?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 60)
                    }}
                  >
                    + Add Cutting Entry
                  </Button>
                )
              }
            >
              <div className="space-y-3">
                {entries.map((entry) => {
                  const eRm = cuttingEntryRawMaterial(db, p, entry, true)
                  const eCb = cost.byCutting.find((c) => c.entryId === entry.id)
                  const ePieces = takesPiecesOf(db, entry.takes)
                  const canRet = canReturnBalance(db, p, entry.id)
                  const canDel = !p.closedAt && entries.length > 1 && entry.cuttingStatus !== 'confirmed' && (entry.balanceReturns?.length ?? 0) === 0
                  const canEditAlloc = !p.closedAt && (entry.balanceReturns?.length ?? 0) === 0
                  const cutDone =
                    entry.cuttingStatus === 'confirmed' ||
                    (entries.length === 1 && stepOf(p, 'cutting')?.status === 'confirmed')
                  const cutSub =
                    entry.cuttingStatus === 'submitted' ||
                    (entries.length === 1 && stepOf(p, 'cutting')?.status === 'submitted')
                  return (
                    <div key={entry.id} className="rounded-xl border border-slate-200 bg-slate-50/40 p-3.5">
                      <div className="flex flex-wrap items-start justify-between gap-2 border-b border-slate-200/80 pb-2.5">
                        <div>
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="text-sm font-bold text-slate-900">{entry.name}</span>
                            <Badge tone={entry.measure === 'm' ? 'amber' : 'indigo'}>{entry.measure.toUpperCase()}</Badge>
                            <Badge tone={entry.manufacturingMethod === 'outside' ? 'amber' : 'grey'}>
                              {entry.manufacturingMethod === 'outside' ? 'Outside' : 'In-house'}
                            </Badge>
                            <Badge tone={cutDone ? 'green' : cutSub ? 'amber' : 'grey'}>
                              {cutDone ? 'Cutting Confirmed' : cutSub ? 'Cutting Submitted' : 'Cutting Pending'}
                            </Badge>
                          </div>
                          <div className="mt-1 text-xs text-slate-600">
                            Style: <b>{entry.style.styleName}</b>
                            {entry.style.styleId ? ` / ${entry.style.styleId}` : ''} · Fabric: <b>{eCb?.fabricName || entry.style.fabric || '—'}</b> (
                            {ePieces.length} pc{ePieces.length === 1 ? '' : 's'})
                          </div>
                        </div>
                        <div className="flex flex-wrap items-center gap-1.5">
                          {!p.closedAt && (
                            <Button
                              variant="secondary"
                              className="!min-h-8 !px-2.5 text-xs"
                              onClick={() => setCutFormEntry(entry)}
                            >
                              {entry.cuttingForm ? '✎ Edit Cutting' : '+ Record Cutting'}
                            </Button>
                          )}
                          {canRet && (
                            <Button
                              variant="secondary"
                              className="!min-h-8 !border-emerald-300 !px-2.5 text-xs !text-emerald-800"
                              onClick={() => {
                                setReturnEntryId(entry.id)
                                setReturnOpen(true)
                              }}
                            >
                              Return {qty(eRm.balance, entry.measure)}
                            </Button>
                          )}
                          {canEditAlloc && (
                            <Button
                              variant="secondary"
                              className="!min-h-8 !px-2.5 text-xs"
                              onClick={() => {
                                setEditCutEntry(entry)
                                setCutModalOpen(true)
                                setTimeout(() => document.getElementById('inline-cutting-editor')?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 60)
                              }}
                            >
                              Edit Setup
                            </Button>
                          )}
                          {canDel && (
                            <Button
                              variant="danger"
                              className="!min-h-8 !px-2.5 text-xs"
                              onClick={() => {
                                if (!window.confirm(`Delete ${entry.name} and release its allocated stock back to Inward?`)) return
                                run(() => deleteCuttingEntry(p.id, entry.id), `${entry.name} deleted · stock released ✓`)
                              }}
                            >
                              Delete
                            </Button>
                          )}
                        </div>
                      </div>

                      <div className="mt-2.5 grid grid-cols-2 gap-2 text-xs sm:grid-cols-6">
                        <div className="rounded-lg bg-white px-2.5 py-2 border border-slate-200/70">
                          <span className="block text-[10px] uppercase text-slate-500">Allocated</span>
                          <b className="text-slate-900">{qty(eRm.issued, entry.measure)}</b>
                        </div>
                        <div className="rounded-lg bg-white px-2.5 py-2 border border-slate-200/70">
                          <span className="block text-[10px] uppercase text-slate-500">Consumed</span>
                          <b className="text-slate-900">{eRm.consumed > 0 ? qty(eRm.consumed, entry.measure) : '—'}</b>
                        </div>
                        <div className="rounded-lg bg-white px-2.5 py-2 border border-slate-200/70">
                          <span className="block text-[10px] uppercase text-slate-500">Wastage / Leftover</span>
                          <b className="text-red-700">{eRm.wastage > 0 ? qty(eRm.wastage, entry.measure) : '0'}</b>
                          {eRm.reusableLeftover > 0 && (
                            <span className="ml-1 text-[10px] font-semibold text-emerald-700">+{qty(eRm.reusableLeftover, entry.measure)}</span>
                          )}
                        </div>
                        <div className="rounded-lg bg-white px-2.5 py-2 border border-slate-200/70">
                          <span className="block text-[10px] uppercase text-slate-500">Good Pieces</span>
                          <b className="text-slate-900">{eCb && eCb.pieces > 0 ? `${num(eCb.pieces)} pcs` : '—'}</b>
                        </div>
                        <div className="rounded-lg bg-white px-2.5 py-2 border border-slate-200/70">
                          <span className="block text-[10px] uppercase text-slate-500">BOM + Charges/pc</span>
                          <b className="text-slate-900">{eCb ? money(round2(eCb.bomPerPiece + eCb.chargesPerPiece)) : '—'}</b>
                        </div>
                        <div className="rounded-lg bg-indigo-50/70 px-2.5 py-2 border border-indigo-200/80">
                          <span className="block text-[10px] uppercase text-indigo-800">Cost / Good Pc</span>
                          <b className="text-indigo-900">{eCb && eCb.pieces > 0 ? money(eCb.perPiece) : '—'}</b>
                          {eCb && eCb.pieces > 0 && eCb.wastage > 0 && (
                            <span className="block text-[10px] text-emerald-700">no waste {money(eCb.perPieceWithoutWastage)}</span>
                          )}
                        </div>
                      </div>
                    </div>
                  )
                })}
              </div>
            </Card>

            <div className="grid gap-4 lg:grid-cols-2">
              <Card title="Style details" className="flex h-full flex-col">
                <StyleView s={p.style} />
              </Card>
              <RawMaterialCard
                p={p}
                onReturn={() => {
                  setReturnEntryId(null)
                  setReturnOpen(true)
                }}
                className="h-full"
              />
            </div>
            <LeftoverPiecesCard p={p} />

            {cutModalOpen && (
              <div id="inline-cutting-editor" className="scroll-mt-4">
                <CuttingEntryModal
                  inline
                  open={cutModalOpen}
                  production={p}
                  entry={editCutEntry}
                  onClose={() => {
                    setCutModalOpen(false)
                    setEditCutEntry(null)
                  }}
                />
              </div>
            )}

            {/* Individual Cutting Summary Cards */}
            <div className="space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="text-base font-bold text-slate-900">
                  Cutting Summary Cards ({entries.length})
                </h2>
                {!p.closedAt && (
                  <Button
                    variant="secondary"
                    className="!min-h-8 !px-3 text-xs"
                    onClick={() => {
                      setEditCutEntry(null)
                      setCutModalOpen(true)
                      setTimeout(() => document.getElementById('inline-cutting-editor')?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 60)
                    }}
                  >
                    + Add Cutting Entry
                  </Button>
                )}
              </div>
              <CuttingSummaryCards
                production={p}
                entries={entries}
                mode="owner"
                onOpenEntry={(entry) => setCutFormEntry(entry)}
              />
            </div>

            {/* Consolidated Production Cutting Summary (KG & Meter separate + End Bits) */}
            <ProductionCuttingSummary
              production={p}
              showEndBitsAction
              onCreateEndBits={(m) => setEndBitsMeasure(m)}
            />
          </div>
        )}

        {tab === 'assignments' && <DownstreamAssignmentPanel production={p} />}

        {tab === 'materials' && (
          <div className="space-y-4">
            {entries.length > 1 ? (
              entries.map((entry) => {
                const entryRows = takesPiecesOf(db, entry.takes)
                const entryTotals = totals(entryRows.map((r) => ({ qty: r.takenQty, rate: r.rate })))
                return (
                  <Card
                    key={entry.id}
                    title={`${entry.name} · ${entry.style.styleName} (${entryRows.length} piece${entryRows.length === 1 ? '' : 's'})`}
                    action={<Badge tone={entry.measure === 'm' ? 'amber' : 'indigo'}>{qty(entryTotals.qty, entry.measure)} · {money(entryTotals.cost)}</Badge>}
                  >
                    <div className="overflow-x-auto rounded-lg border border-slate-200">
                      <table className="w-full border-collapse text-left text-xs">
                        <thead className="bg-slate-50 text-[11px] uppercase text-slate-600">
                          <tr className="border-b border-slate-200">
                            <th className="px-3 py-2 font-semibold">Roll / Lump ID</th>
                            <th className="px-3 py-2 font-semibold">Inward · Bale</th>
                            <th className="px-3 py-2 font-semibold">Fabric · Colour</th>
                            <th className="px-3 py-2 text-right font-semibold">Allocated ({entry.measure})</th>
                            <th className="px-3 py-2 text-right font-semibold">Rate</th>
                            <th className="px-3 py-2 text-right font-semibold">Cost</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100">
                          {entryRows.map((r) => {
                            const fab = inwardFabricOfPiece(r.inward, r.piece)
                            const col = pieceColour(r.inward, r.piece)
                            return (
                              <tr key={`${entry.id}-${r.piece.id}`}>
                                <td className="px-3 py-2 font-mono font-semibold text-indigo-700">{pieceCode(r.inward, r.piece)}</td>
                                <td className="px-3 py-2 text-slate-700">
                                  {r.inward.no}
                                  {r.piece.parcelNo ? ` · Bale No. ${r.piece.parcelNo}` : ''}
                                </td>
                                <td className="px-3 py-2 text-slate-900">
                                  {fab.name}
                                  {col ? ` · ${col}` : ''}
                                </td>
                                <td className="px-3 py-2 text-right font-semibold tabular-nums">{num3(r.takenQty)}</td>
                                <td className="px-3 py-2 text-right tabular-nums">{money(r.rate)}</td>
                                <td className="px-3 py-2 text-right font-bold tabular-nums">{money(round2(r.takenQty * r.rate))}</td>
                              </tr>
                            )
                          })}
                        </tbody>
                      </table>
                    </div>
                  </Card>
                )
              })
            ) : (
              <Card title={`Materials (${rows.length} piece${rows.length === 1 ? '' : 's'})`}>
                <MaterialsTable rows={rows} measure={p.measure} style={p.style} />
              </Card>
            )}
            <RawMaterialCard
              p={p}
              onReturn={() => {
                setReturnEntryId(null)
                setReturnOpen(true)
              }}
            />
            <LeftoverPiecesCard p={p} />
          </div>
        )}

        {tab === 'bom' && (
          <div className="space-y-4">
            {entries.length > 1 && (
              <div className="flex flex-wrap items-center gap-2 rounded-xl border border-indigo-200 bg-indigo-50/40 p-2.5">
                <span className="text-xs font-bold uppercase tracking-wide text-indigo-900">Editing Cutting Entry:</span>
                {entries.map((e) => {
                  const isAct = e.id === activeBomEntry?.id
                  return (
                    <button
                      key={e.id}
                      type="button"
                      onClick={() => setActiveBomEntryId(e.id)}
                      className={cx(
                        'rounded-lg border px-3 py-1.5 text-xs font-semibold transition',
                        isAct ? 'border-indigo-600 bg-indigo-600 text-white shadow-sm' : 'border-slate-300 bg-white text-slate-700 hover:border-indigo-400',
                      )}
                    >
                      {e.name} · {e.style.styleName} ({e.measure.toUpperCase()})
                    </button>
                  )
                })}
              </div>
            )}
            <BomAndChargesCard
              p={p}
              entry={activeBomEntry}
              pieces={
                entries.length > 1 && activeBomEntry
                  ? cost.byCutting.find((c) => c.entryId === activeBomEntry.id)?.pieces ?? 0
                  : cost.pieces
              }
              fabricQty={
                entries.length > 1 && activeBomEntry
                  ? cuttingEntryRawMaterial(db, p, activeBomEntry, true).issued
                  : raw.issued
              }
              bomDraft={bomDraft}
              chargesDraft={chargesDraft}
              processDraft={processDraft}
              dirty={dirty}
              onBomChange={(rows) => {
                setBomDraft(rows)
                setDirty(true)
              }}
              onChargesChange={(v) => {
                setChargesDraft(v)
                setDirty(true)
              }}
              onProcessChange={(v) => {
                setProcessDraft(v)
                setDirty(true)
              }}
              onSave={saveBomCharges}
            />
          </div>
        )}

        {tab === 'cost' && <CostCard p={p} />}
      </div>

      <SendModal productionId={sendOpen ? p.id : null} onClose={() => setSendOpen(false)} />
      <StagesModal productionId={stagesOpen ? p.id : null} onClose={() => setStagesOpen(false)} />
      <ReturnModal
        productionId={returnOpen ? p.id : null}
        cuttingEntryId={returnEntryId}
        onClose={() => {
          setReturnOpen(false)
          setReturnEntryId(null)
        }}
      />
      {cutFormEntry && (
        <RecordCuttingEntryModal
          production={p}
          entry={cutFormEntry}
          onClose={() => setCutFormEntry(null)}
          onSave={(form) => {
            if (run(() => saveCuttingEntryForm(p.id, cutFormEntry.id, form, 'confirmed'), `${cutFormEntry.name} cutting saved ✓`)) {
              setCutFormEntry(null)
            }
          }}
          onSaveColourImage={(col, url) => saveColourImage(col, url)}
        />
      )}
      {endBitsMeasure && (
        <EndBitsCuttingModal
          open
          production={p}
          measure={endBitsMeasure}
          onClose={() => setEndBitsMeasure(null)}
        />
      )}
      <ReceiptModal productionId={receiptFor ? p.id : null} unit={receiptFor} onClose={() => setReceiptFor(null)} />
      <Modal open={!!viewStep} onClose={() => setViewUnit(null)} title={viewStep ? `${p.no} · ${unitInfo(viewStep.unit).name}` : ''}>
        {viewStep && (
          <>
            <p className="mb-4 text-sm text-slate-500">
              Submitted {fmtDate(viewStep.submittedAt)} · Confirmed {fmtDate(viewStep.confirmedAt)}
              {viewStep.issuedQty != null && ` · Issued ${num(viewStep.issuedQty)} pcs`}
            </p>
            <WorkFormView form={viewStep.form} colourImages={db.colourImages} />
            <StageExtras step={viewStep} />
          </>
        )}
      </Modal>
    </>
  )
}

function KpiCard({ label, value, sub, tone = 'text-slate-900' }: { label: string; value: string; sub?: string; tone?: string }) {
  return (
    <div className="rounded-xl border border-slate-200 bg-white p-3.5 shadow-sm md:p-4">
      <div className="text-xs font-medium text-slate-500">{label}</div>
      <div className={cx('mt-1 text-xl font-bold tracking-tight md:text-2xl', tone)}>{value}</div>
      {sub && <div className="mt-1 text-xs leading-snug text-slate-500">{sub}</div>}
    </div>
  )
}

function StageStepCard({ p, s, n, onView, onReceipt }: { p: Production; s: Step; n: number; onView: () => void; onReceipt: () => void }) {
  const st = stepStatusLabel(s)
  const canView = s.status === 'confirmed'
  const canReceipt = !p.closedAt && isJobWork(s) && (s.status === 'sent' || s.status === 'received')
  const isCurrent = p.current === s.unit
  const lastDate = s.confirmedAt ?? s.submittedAt ?? s.receivedAt ?? s.sentAt
  const lastLabel = s.confirmedAt ? 'Confirmed' : s.submittedAt ? 'Submitted' : s.receivedAt ? 'Received' : s.sentAt ? 'Sent' : ''

  return (
    <li
      className={cx(
        'flex flex-col justify-between rounded-xl border p-3 transition',
        isCurrent
          ? 'border-indigo-400 bg-indigo-50/60 ring-1 ring-indigo-200'
          : s.status === 'confirmed'
            ? 'border-emerald-200 bg-emerald-50/30'
            : 'border-slate-200 bg-white',
      )}
    >
      <div>
        <div className="flex items-center justify-between gap-2">
          <span className="grid size-6 shrink-0 place-items-center rounded-full bg-slate-100 text-xs font-bold text-slate-700">{n}</span>
          <Badge tone={st.tone}>{st.label}</Badge>
        </div>

        <button
          type="button"
          disabled={!canView}
          onClick={onView}
          className={cx('mt-2.5 block w-full text-left', canView ? 'cursor-pointer hover:opacity-80' : 'cursor-default')}
        >
          <div className="flex flex-wrap items-center gap-1.5">
            <UnitTag unit={s.unit} short />
            {s.issueNo && <span className="text-xs font-bold text-indigo-700">{s.issueNo}</span>}
          </div>
          <div className="mt-1.5 space-y-0.5 text-xs text-slate-600">
            <JobWorkerTag step={s} />
            {s.issuedQty != null && s.status !== 'not_started' && !isJobWork(s) && <div>Issued {num(s.issuedQty)} pcs</div>}
            {isJobWork(s) && s.status !== 'not_started' && <JobWorkLine step={s} className="!text-xs" />}
            {lastDate && (
              <div className="text-slate-500">
                {lastLabel} {fmtDate(lastDate)}
              </div>
            )}
            {s.sendBacks > 0 && <div className="font-medium text-red-600">Sent back ×{s.sendBacks}</div>}
          </div>
        </button>
      </div>

      {(canView || canReceipt || s.status !== 'not_started') && (
        <div className="mt-2.5 flex flex-wrap gap-1.5 border-t border-slate-200/70 pt-2">
          {canView && (
            <button type="button" onClick={onView} className="text-xs font-semibold text-indigo-700 hover:underline">
              View form ›
            </button>
          )}
          {canReceipt && (
            <button type="button" onClick={onReceipt} className="text-xs font-semibold text-indigo-700 hover:underline">
              + Receipt
            </button>
          )}
          {s.status !== 'not_started' && (
            <Link to={`/production/${p.id}/jobcard/${s.unit}`} className="ml-auto text-xs font-semibold text-slate-600 hover:text-slate-900">
              🖨 Card
            </Link>
          )}
        </div>
      )}
    </li>
  )
}

function RawMaterialCard({ p, onReturn, className }: { p: Production; onReturn: () => void; className?: string }) {
  const { db } = useData()
  const r = rawMaterial(db, p)
  const canReturn = canReturnBalance(db, p)
  const byUnit = p.steps.filter((s) => s.status === 'confirmed' && s.form && Number(s.form.wastage) > 0)
  const cutBatches = stepOf(p, 'cutting')?.form?.cuttingBatches ?? []
  const leftoverBatches = cutBatches.filter((b) => b.reusableLeftover > 0)
  const line = (label: string, value: string, cls = 'text-slate-900', sub?: string) => (
    <div className="flex items-baseline justify-between gap-3 py-2">
      <dt className="text-sm text-slate-600">
        {label}
        {sub && <span className="block text-xs text-slate-400">{sub}</span>}
      </dt>
      <dd className={cx('text-right font-bold whitespace-nowrap', cls)}>{value}</dd>
    </div>
  )
  return (
    <Card title="Raw material" action={<Badge tone={p.closedAt ? 'green' : 'grey'}>{p.closedAt ? 'Final' : 'So far'}</Badge>} className={className}>
      <dl className="divide-y divide-slate-100">
        {line('Fabric Issued', qty(r.issued, p.measure), 'text-slate-900', 'taken quantity')}
        {line('Fabric Consumed', qty(r.consumed, p.measure), 'text-slate-900', r.avgConsumptionPerPiece > 0 ? `Avg ${num(r.avgConsumptionPerPiece)} ${p.measure}/pc` : 'from confirmed units')}
        {line('Scrap Wastage', `${qty(r.wastage, p.measure)} · ${num(r.wastagePct)}%`, 'text-red-700', 'reusable leftover excluded from wastage %')}
        {r.reusableLeftover > 0 &&
          line(
            'Leftover Cloth (Reusable)',
            `${qty(r.reusableLeftover, p.measure)}${p.measure === 'kg' ? ` (${Math.round(r.reusableLeftover * 1000)} g)` : ''}`,
            'text-emerald-700',
            leftoverBatches.length > 0
              ? leftoverBatches.map((b) => `${b.batchNo}: ${qty(b.reusableLeftover, p.measure)}`).join(' · ')
              : 'good fabric returnable / reusable for other items',
          )}
        {r.returned > 0 && line('Returned to stock', qty(r.returned, p.measure), 'text-slate-700')}
        <div className="flex items-baseline justify-between gap-3 py-3">
          <dt className="font-semibold text-slate-900">
            Returnable Balance
            <span className="block text-xs font-normal text-slate-400">
              Issued − Consumed{r.reusableLeftover > 0 ? ' − Scrap' : ''}{r.returned > 0 ? ' − Returned' : ''}
            </span>
          </dt>
          <dd className={cx('text-xl font-bold', r.balance > 0 ? 'text-emerald-700' : 'text-slate-700')}>{qty(r.balance, p.measure)}</dd>
        </div>
      </dl>
      {byUnit.length > 0 && (
        <ul className="mt-1 divide-y divide-slate-100 rounded-lg bg-slate-50 px-3 text-sm">
          {byUnit.map((s) => {
            const w = Number(s.form!.wastage)
            return (
              <li key={s.unit} className="flex justify-between py-1.5">
                <span className="text-slate-600">{unitInfo(s.unit).name} wastage</span>
                <span className="font-medium text-slate-900">
                  {qty(w, p.measure)} · {num(r.issued > 0 ? Math.round((w / r.issued) * 10000) / 100 : 0)}%
                </span>
              </li>
            )
          })}
        </ul>
      )}
      {canReturn && (
        <Button full variant="secondary" className="mt-3 !border-emerald-300 !text-emerald-800" onClick={onReturn}>
          Return balance to stock ({qty(r.balance, p.measure)})
        </Button>
      )}
      {!canReturn && r.balance > 0 && !p.closedAt && <p className="mt-2 text-xs text-slate-500">The balance can go back to stock once Cutting is confirmed.</p>}
    </Card>
  )
}

function LeftoverPiecesCard({ p }: { p: Production }) {
  const { db, returnBalance } = useData()
  const navigate = useNavigate()
  const run = useRun()
  const [selectedIds, setSelectedIds] = useState<string[]>([])

  const cutStep = stepOf(p, 'cutting')
  const cutBatches = cutStep?.form?.cuttingBatches ?? []
  const leftoverBatches = cutBatches.filter((b) => b.reusableLeftover > 0)
  const r = rawMaterial(db, p)
  const canReturn = canReturnBalance(db, p)

  // Map returned inwards / pieces originating from this production
  const returnInwards = db.inwards.filter((i) => i.kind === 'balanceReturn' && i.productionId === p.id)
  const returnedPieceById = new Map(
    returnInwards.flatMap((inw) => inw.pieces.map((pc) => [pc.id, { inward: inw, piece: pc }] as const)),
  )

  type LeftoverEntry = {
    key: string
    title: string
    detail: string
    qtyVal: number
    batchId?: string
    statusKind: 'pending' | 'inStock' | 'used'
    inwardNo?: string
    pieceKeyStr?: string
    usedProds: { id: string; no: string; product?: string }[]
  }

  const entries: LeftoverEntry[] = []
  const matchedReturnPieceIds = new Set<string>()

  for (const b of leftoverBatches) {
    const br = (p.balanceReturns ?? []).find((x) => x.batchId === b.id)
    const retInfo = br ? returnedPieceById.get(br.pieceId) : undefined
    if (br) matchedReturnPieceIds.add(br.pieceId)

    let statusKind: LeftoverEntry['statusKind'] = 'pending'
    let usedProds: { id: string; no: string; product?: string }[] = []
    let pieceKeyStr: string | undefined
    if (retInfo) {
      pieceKeyStr = `${retInfo.inward.id}/${retInfo.piece.id}`
      usedProds = db.productions
        .filter((pr) => pr.takes.some((t) => t.pieceId === retInfo.piece.id && (t.inwardId == null || t.inwardId === retInfo.inward.id)))
        .map((pr) => ({ id: pr.id, no: pr.no, product: pr.style.product || pr.style.styleName }))
      statusKind = pieceAvailable(retInfo.piece) > 0.004 ? 'inStock' : 'used'
    } else if (r.balance + 0.0001 < b.reusableLeftover && (p.balanceReturns?.length ?? 0) > 0) {
      statusKind = 'inStock'
    }

    entries.push({
      key: `batch-${b.id}`,
      title: `${b.batchNo} leftover`,
      detail: [b.pieceLabel, b.sizes].filter(Boolean).join(' · ') || 'Cutting leftover',
      qtyVal: b.reusableLeftover,
      batchId: b.id,
      statusKind,
      inwardNo: retInfo?.inward.no,
      pieceKeyStr,
      usedProds,
    })
  }

  // Also list any returned pieces from this production that weren't linked via batchId
  for (const inw of returnInwards) {
    for (const pc of inw.pieces) {
      if (matchedReturnPieceIds.has(pc.id)) continue
      const avail = pieceAvailable(pc)
      const usedProds = db.productions
        .filter((pr) => pr.takes.some((t) => t.pieceId === pc.id && (t.inwardId == null || t.inwardId === inw.id)))
        .map((pr) => ({ id: pr.id, no: pr.no, product: pr.style.product || pr.style.styleName }))
      entries.push({
        key: `pc-${pc.id}`,
        title: pc.remarks || `Returned ${pc.type}`,
        detail: inw.no,
        qtyVal: avail > 0.004 ? avail : pc.qty,
        statusKind: avail > 0.004 ? 'inStock' : 'used',
        inwardNo: inw.no,
        pieceKeyStr: `${inw.id}/${pc.id}`,
        usedProds,
      })
    }
  }

  if (entries.length === 0) return null

  const selectable = entries.filter((e) => (e.statusKind === 'pending' && canReturn) || (e.statusKind === 'inStock' && !!e.pieceKeyStr))
  const selectedSet = new Set(selectedIds)
  const chosen = selectable.filter((e) => selectedSet.has(e.key))
  const chosenQty = round3(chosen.reduce((s, e) => s + e.qtyVal, 0))
  const totalLeftoverQty = round3(entries.reduce((s, e) => s + e.qtyVal, 0))

  const toggle = (k: string) =>
    setSelectedIds((prev) => (prev.includes(k) ? prev.filter((x) => x !== k) : [...prev, k]))

  const pendingChosen = chosen.filter((e) => e.statusKind === 'pending')
  const inStockChosen = chosen.filter((e) => e.statusKind === 'inStock' && e.pieceKeyStr)

  const returnSelected = (andUse: boolean) => {
    if (chosen.length === 0) return
    const pendingSum = round3(pendingChosen.reduce((s, e) => s + e.qtyVal, 0))
    if (pendingChosen.length > 0) {
      if (pendingSum > r.balance + 0.0001) return
      const ok = run(
        () =>
          returnBalance(
            p.id,
            pendingChosen.map((e) => ({
              qty: e.qtyVal,
              type: 'Lump',
              batchId: e.batchId,
              label: e.title,
            })),
            'Lump',
          ),
        `Returned ${pendingChosen.length} leftover piece${pendingChosen.length === 1 ? '' : 's'} (${qty(pendingSum, p.measure)}) to stock ✓`,
      )
      if (!ok) return
    }
    setSelectedIds([])
    if (andUse) {
      const params = new URLSearchParams()
      if (pendingChosen.length > 0) params.set('returnFrom', p.id)
      if (inStockChosen.length > 0) params.set('leftoverKeys', inStockChosen.map((e) => e.pieceKeyStr!).join(','))
      navigate(`/production/new?${params.toString()}`)
    }
  }

  return (
    <Card
      title={`Leftover Cloth Pieces (${entries.length})`}
      action={
        <Badge tone={entries.some((e) => e.statusKind === 'pending') ? 'amber' : 'green'}>
          Total {qty(totalLeftoverQty, p.measure)}
          {p.measure === 'kg' ? ` · ${Math.round(totalLeftoverQty * 1000)} g` : ''}
        </Badge>
      }
    >
      <p className="mb-3 text-xs text-slate-600">
        Select one or more leftover pieces from cutting to return to Fabric Stock or combine into a new product (e.g. Lowers, Shorts).
      </p>

      {selectable.length > 0 && (
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-200 bg-slate-50/70 px-3 py-2">
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() =>
                setSelectedIds(
                  selectable.every((e) => selectedSet.has(e.key)) ? [] : selectable.map((e) => e.key),
                )
              }
              className="rounded-full border border-slate-300 bg-white px-2.5 py-1 text-xs font-semibold text-slate-700 hover:border-indigo-400 hover:text-indigo-700"
            >
              {selectable.every((e) => selectedSet.has(e.key)) ? 'Untick all' : `Select all (${selectable.length})`}
            </button>
            {chosen.length > 0 && (
              <span className="text-xs font-semibold text-indigo-900">
                {chosen.length} selected · {qty(chosenQty, p.measure)}
                {p.measure === 'kg' ? ` (${Math.round(chosenQty * 1000)} g)` : ''}
              </span>
            )}
          </div>
          {chosen.length > 0 && (
            <div className="flex flex-wrap items-center gap-2">
              {pendingChosen.length > 0 && (
                <Button variant="secondary" className="!min-h-8 !px-2.5 text-xs" onClick={() => returnSelected(false)}>
                  Return to Stock ({qty(round3(pendingChosen.reduce((s, e) => s + e.qtyVal, 0)), p.measure)})
                </Button>
              )}
              <Button className="!min-h-8 !px-2.5 text-xs" onClick={() => returnSelected(true)}>
                Use in New Production (Lower / Short) →
              </Button>
            </div>
          )}
        </div>
      )}

      <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
        {entries.map((e) => {
          const canPick = (e.statusKind === 'pending' && canReturn) || (e.statusKind === 'inStock' && !!e.pieceKeyStr)
          const isSel = selectedSet.has(e.key)
          return (
            <div
              key={e.key}
              onClick={
                canPick
                  ? (ev) => {
                      if ((ev.target as HTMLElement).closest('input, a, button')) return
                      toggle(e.key)
                    }
                  : undefined
              }
              className={cx(
                'flex flex-col justify-between gap-2 rounded-lg border p-3 transition',
                canPick && 'cursor-pointer',
                isSel ? 'border-indigo-400 bg-indigo-50/40 ring-2 ring-indigo-200' : 'border-slate-200 bg-white',
              )}
            >
              <div className="flex items-start justify-between gap-2">
                <label className={cx('flex items-start gap-2', canPick && 'cursor-pointer')}>
                  {canPick && (
                    <input
                      type="checkbox"
                      aria-label={`Select ${e.title}`}
                      checked={isSel}
                      onChange={() => toggle(e.key)}
                      className="mt-0.5 size-4 rounded"
                    />
                  )}
                  <div>
                    <p className="text-sm font-semibold text-slate-900">{e.title}</p>
                    <p className="text-xs text-slate-500">{e.detail}</p>
                  </div>
                </label>
                <div className="text-right">
                  <p className="text-base font-bold text-emerald-700">{qty(e.qtyVal, p.measure)}</p>
                  {p.measure === 'kg' && <p className="text-[11px] font-medium text-emerald-700/80">{Math.round(e.qtyVal * 1000)} g</p>}
                </div>
              </div>
              <div className="flex flex-wrap items-center justify-between gap-1.5 border-t border-slate-100 pt-2 text-xs">
                {e.statusKind === 'pending' && <Badge tone="amber">Ready for owner decision</Badge>}
                {e.statusKind === 'inStock' && <Badge tone="green">In Stock · {e.inwardNo}</Badge>}
                {e.statusKind === 'used' && (
                  <div className="flex flex-wrap items-center gap-1">
                    <Badge tone="grey">Reused</Badge>
                    {e.usedProds.map((u) => (
                      <Link key={u.id} to={`/production/${u.id}`} className="font-semibold text-indigo-700 hover:underline">
                        {u.no}
                        {u.product ? ` (${u.product})` : ''}
                      </Link>
                    ))}
                  </div>
                )}
              </div>
            </div>
          )
        })}
      </div>
    </Card>
  )
}

function BomAndChargesCard({
  p,
  entry,
  pieces,
  fabricQty,
  bomDraft,
  chargesDraft,
  processDraft,
  dirty,
  onBomChange,
  onChargesChange,
  onProcessChange,
  onSave,
}: {
  p: Production
  entry?: CuttingEntry
  pieces: number
  fabricQty: number
  bomDraft: BomDraft[]
  chargesDraft: ChargesDraft
  processDraft: ProcessChargeConfig[]
  dirty: boolean
  onBomChange: (rows: BomDraft[]) => void
  onChargesChange: (v: ChargesDraft) => void
  onProcessChange: (v: ProcessChargeConfig[]) => void
  onSave: () => void
}) {
  return (
    <Card
      title={entry && (p.cuttingEntries?.length ?? 0) > 1 ? `BOM & Charges · ${entry.name} (${entry.style.styleName})` : 'BOM & Charges (per piece)'}
      action={
        !p.closedAt && (
          <Button className="min-h-9 px-3 text-sm" disabled={!dirty} onClick={onSave}>
            Save BOM &amp; Charges
          </Button>
        )
      }
    >
      <div className="space-y-5">
        <div>
          <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-slate-500">Bill of Materials</p>
          <BomPerPieceEditor value={bomDraft} disabled={!!p.closedAt} pieces={pieces} newId={uid} onChange={onBomChange} />
        </div>
        <div className="border-t border-slate-100 pt-4">
          <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-slate-500">Process Charges</p>
          <ChargesEditor
            value={chargesDraft}
            processCharges={processDraft}
            onProcessChange={onProcessChange}
            measure={entry?.measure ?? p.measure}
            fabricQty={fabricQty}
            styleContext={entry?.style ?? p.style}
            jobCardUnits={p.steps.map((s) => s.unit)}
            disabled={!!p.closedAt}
            pieces={pieces}
            onChange={onChargesChange}
          />
        </div>
      </div>
    </Card>
  )
}

function RecordCuttingEntryModal({
  production,
  entry,
  onClose,
  onSave,
  onSaveColourImage,
}: {
  production: Production
  entry: CuttingEntry
  onClose: () => void
  onSave: (form: WorkForm) => void
  onSaveColourImage: (colour: string, url: string) => void
}) {
  const { db } = useData()
  const entryPieces = takesPiecesOf(db, entry.takes)
  const assignedColour = [entry.style.colour, production.colour].find((x) => x?.trim())?.trim() ?? ''
  const [form, setForm] = useState<WorkForm>(() => {
    if (entry.cuttingForm && (entry.cuttingForm.prodQty?.trim() || entry.cuttingForm.colourCuttings?.length)) {
      return entry.cuttingForm
    }
    return {
      ...EMPTY_FORM,
      colourCuttings: entryPieces.length > 0 ? buildColourCuttingsFromPieces(entryPieces, assignedColour) : [],
      processDate: todayISO(),
    }
  })
  const [error, setError] = useState('')

  const updateColours = (nextEntries: CuttingColourEntry[]) => {
    const sum = summarizeColourCuttings(nextEntries)
    const firstRawSize = nextEntries.find((c) => c.laySize.trim())?.laySize.trim() ?? ''
    const singleAvg = sum.perColour.length === 1 && sum.perColour[0].hasLayAvg ? String(sum.perColour[0].layAvgKg) : ''
    setForm((prev) => ({
      ...prev,
      colourCuttings: nextEntries,
      laySize: prev.laySize.trim() ? prev.laySize : firstRawSize,
      layQty: sum.totalLayQty > 0 ? String(sum.totalLayQty) : '',
      layAvg: singleAvg,
      onePiece: sum.overallOnePieceKg > 0 ? String(sum.overallOnePieceKg) : '',
      prodQty: sum.totalProdQty > 0 ? String(sum.totalProdQty) : '',
      consumed: sum.totalConsumedQty > 0 ? String(sum.totalConsumedQty) : '',
      reusableLeftover: nextEntries.length > 0 ? String(sum.totalReusableBalance) : '',
      scrapWastage: nextEntries.length > 0 ? String(sum.totalScrapWastage) : '',
      wastage: nextEntries.length > 0 ? String(sum.totalScrapWastage) : '',
    }))
    setError('')
  }

  const handleSave = () => {
    const raw = form.colourCuttings ?? []
    const stripped = stripEmptyCuttingRows(raw).map((e) => {
      const effSize = form.laySize.trim() || e.laySize
      return effSize && e.laySize !== effSize
        ? { ...e, laySize: effSize, rows: (e.rows ?? []).map((r) => ({ ...r, laySize: r.laySize || effSize })) }
        : e
    })
    const sum = summarizeColourCuttings(stripped)
    if (!(sum.totalProdQty > 0)) {
      return setError('Enter Lay Marking Size and Lay QTY so Cutting Quantity is greater than 0')
    }
    const firstRawSize = form.laySize.trim() || stripped.find((c) => c.laySize.trim())?.laySize.trim() || ''
    const singleAvg = sum.perColour.length === 1 && sum.perColour[0].hasLayAvg ? String(sum.perColour[0].layAvgKg) : ''
    onSave({
      ...form,
      colourCuttings: stripped,
      laySize: firstRawSize,
      layQty: String(sum.totalLayQty),
      layAvg: singleAvg,
      onePiece: sum.overallOnePieceKg > 0 ? String(sum.overallOnePieceKg) : '',
      prodQty: String(sum.totalProdQty),
      consumed: String(sum.totalConsumedQty),
      reusableLeftover: String(sum.totalReusableBalance),
      scrapWastage: String(sum.totalScrapWastage),
      wastage: String(sum.totalScrapWastage),
    })
  }

  return (
    <Modal
      open
      onClose={onClose}
      title={`${entry.name} · Cutting Master (${entry.style.styleName})`}
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button onClick={handleSave}>Save Cutting Record</Button>
        </>
      }
    >
      <div className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-slate-50 px-3 py-2 text-xs text-slate-700">
          <span>
            Unit: <b>{entry.measure.toUpperCase()}</b> · Method: <b>{entry.manufacturingMethod === 'outside' ? 'Outside' : 'In-house'}</b>
          </span>
          <Input
            aria-label="Fallback notes"
            value={form.remarks ?? ''}
            onChange={(e) => setForm((f) => ({ ...f, remarks: e.target.value }))}
            placeholder="Optional cutting notes"
            className="!min-h-8 h-8 w-56 text-xs"
          />
        </div>
        <ColourCuttingPanel
          entries={form.colourCuttings ?? []}
          pieces={entryPieces}
          colourImages={db.colourImages ?? {}}
          assignedColour={assignedColour}
          unitLaySize={form.laySize}
          unitMeasure={entry.measure}
          ownerLayGrid={entry.layMarkingGrid}
          ownerColourLayAvgs={entry.colourLayAvgs}
          onUnitLaySizeChange={(nextSize) => setForm((prev) => ({ ...prev, laySize: nextSize }))}
          onChange={updateColours}
          onSaveColourImage={onSaveColourImage}
        />
        {error && <p className="text-xs font-semibold text-red-600">{error}</p>}
      </div>
    </Modal>
  )
}

function CostCard({ p }: { p: Production }) {
  const { db } = useData()
  const c = costBreakdown(db, p)
  const netCredit = Math.max(c.returned, c.reusableLeftover)
  const netQty = Math.max(0, c.issued - netCredit)
  const coreKeys = new Set(['cutting', 'stitching', 'printing', 'embroidery', 'washing', 'checking', 'steamIron', 'packing'])
  const costItems = c.chargeItems.filter((it) => coreKeys.has(it.key) || it.total > 0 || it.perPiece > 0 || !CHARGE_ROWS.some((r) => r.key === it.key))

  return (
    <div className="space-y-4">
      {c.byCutting.length > 1 && (
        <Card
          title={`Per-Cutting Cost Breakdown (${c.byCutting.length} entries)`}
          action={<Badge tone="indigo">Calculated separately per cutting</Badge>}
        >
          <div className="overflow-x-auto rounded-lg border border-slate-200">
            <table className="w-full border-collapse text-left text-[11px]">
              <thead className="bg-slate-50 text-[10px] uppercase tracking-wide text-slate-600">
                <tr className="border-b border-slate-200">
                  <th className="px-2 py-1.5 font-semibold">Cutting</th>
                  <th className="px-2 py-1.5 font-semibold">Style · Method</th>
                  <th className="px-2 py-1.5 text-right font-semibold">Issued</th>
                  <th className="px-2 py-1.5 text-right font-semibold">Pcs</th>
                  <th className="px-2 py-1.5 text-right font-semibold">Fabric Cost</th>
                  <th className="px-2 py-1.5 text-right font-semibold">BOM + Chg</th>
                  <th className="px-2 py-1.5 text-right font-semibold">1 Pc Cost</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {c.byCutting.map((cb) => (
                  <tr key={cb.entryId}>
                    <td className="px-2 py-2 font-semibold text-slate-900 whitespace-nowrap">
                      {cb.name}
                      <Badge tone={cb.measure === 'm' ? 'amber' : 'indigo'} className="ml-1">
                        {cb.measure.toUpperCase()}
                      </Badge>
                    </td>
                    <td className="px-2 py-2">
                      <div className="font-medium text-slate-900">{cb.style.styleName}</div>
                      <div className="text-[10px] text-slate-500">
                        {cb.fabricName} · {cb.manufacturingMethod === 'outside' ? 'Outside' : 'In-house'}
                      </div>
                    </td>
                    <td className="px-2 py-2 text-right tabular-nums whitespace-nowrap">{qty(cb.issued, cb.measure)}</td>
                    <td className="px-2 py-2 text-right font-semibold tabular-nums whitespace-nowrap">
                      {cb.pieces > 0 ? `${num(cb.pieces)}` : 'Pending'}
                    </td>
                    <td className="px-2 py-2 text-right tabular-nums whitespace-nowrap">
                      <div className="font-semibold text-slate-900">{money(cb.fabric)}</div>
                      {cb.wastage > 0 && (
                        <div className="text-[10px] text-red-700">waste {qty(cb.wastage, cb.measure)}</div>
                      )}
                    </td>
                    <td className="px-2 py-2 text-right tabular-nums whitespace-nowrap">
                      <div className="font-medium text-slate-900">{money(round2(cb.bomTotal + cb.chargesTotal))}</div>
                      <div className="text-[10px] text-slate-500">
                        {money(cb.bomPerPiece)} + {money(cb.chargesPerPiece)}/pc
                      </div>
                    </td>
                    <td className="px-2 py-2 text-right tabular-nums whitespace-nowrap">
                      <div className="font-bold text-indigo-700">{cb.pieces > 0 ? money(cb.perPiece) : '—'}</div>
                      {cb.pieces > 0 && (
                        <div className="text-[10px] font-semibold text-emerald-700">no waste {money(cb.perPieceWithoutWastage)}</div>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      )}

      <Card
        title={c.byCutting.length > 1 ? `Aggregated Production Cost Sheet (${p.no})` : 'Detailed Production Cost Sheet'}
        action={
          <Badge tone={p.closedAt ? 'green' : c.pieces > 0 ? 'amber' : 'grey'}>
            {p.closedAt ? 'Final' : c.pieces > 0 ? 'Estimate' : 'Pending Cutting'}
          </Badge>
        }
      >
        <dl className="divide-y divide-slate-100 text-sm">
          {c.hasMixedUnits ? (
            <>
              <div className="flex items-baseline justify-between gap-3 py-2">
                <dt className="text-slate-600">
                  Aggregated Fabric cost (with wastage)
                  <span className="block text-xs text-slate-400">
                    KG: {qty(c.byUnit.kg.issued, 'kg')} ({money(c.byUnit.kg.fabric)}) · Meters: {qty(c.byUnit.m.issued, 'm')} ({money(c.byUnit.m.fabric)}) — units kept separate
                  </span>
                </dt>
                <dd className="font-semibold whitespace-nowrap text-slate-900">{c.pieces > 0 ? `${money(c.fabricPerPiece)}/pc` : money(c.fabric)}</dd>
              </div>
              <div className="flex items-baseline justify-between gap-3 py-2">
                <dt className="text-slate-600">
                  Aggregated Fabric cost (without wastage)
                  <span className="block text-xs text-slate-400">
                    Excl. wastage KG {qty(c.byUnit.kg.wastage, 'kg')} + M {qty(c.byUnit.m.wastage, 'm')} = <b>{money(c.fabricWithoutWastage)}</b>
                  </span>
                </dt>
                <dd className="font-semibold whitespace-nowrap text-emerald-700">
                  {c.pieces > 0 ? `${money(c.fabricWithoutWastagePerPiece)}/pc` : money(c.fabricWithoutWastage)}
                </dd>
              </div>
            </>
          ) : (
            <>
              <div className="flex items-baseline justify-between gap-3 py-2">
                <dt className="text-slate-600">
                  Fabric cost per piece (with wastage)
                  <span className="block text-xs text-slate-400">
                    ({num(c.issued)} issued{netCredit > 0 ? ` − ${num(netCredit)} reusable/returned` : ''}) = {qty(netQty, p.measure)} × {money(c.avgRate)} ={' '}
                    <b>{money(c.fabric)}</b>
                  </span>
                </dt>
                <dd className="font-semibold whitespace-nowrap text-slate-900">{c.pieces > 0 ? `${money(c.fabricPerPiece)}/pc` : money(c.fabric)}</dd>
              </div>
              <div className="flex items-baseline justify-between gap-3 py-2">
                <dt className="text-slate-600">
                  Fabric cost per piece (without wastage)
                  <span className="block text-xs text-slate-400">
                    Excl. scrap wastage {qty(c.wastage, p.measure)} ({money(c.wastageCost)} · {money(c.wastagePerPiece)}/pc) = <b>{money(c.fabricWithoutWastage)}</b>
                  </span>
                </dt>
                <dd className="font-semibold whitespace-nowrap text-emerald-700">
                  {c.pieces > 0 ? `${money(c.fabricWithoutWastagePerPiece)}/pc` : money(c.fabricWithoutWastage)}
                </dd>
              </div>
            </>
          )}
          <div className="flex items-baseline justify-between gap-3 py-2">
            <dt className="text-slate-600">
              BOM cost per piece
              {c.pieces > 0 && <span className="block text-xs text-slate-400">× {num(c.pieces)} pcs = {money(c.bomTotal)}</span>}
            </dt>
            <dd className="font-semibold whitespace-nowrap text-slate-900">{money(c.bomPerPiece)}/pc</dd>
          </div>

          {c.byCutting.length > 1 ? (
            <div className="flex items-baseline justify-between gap-3 py-2">
              <dt className="text-slate-600">
                Aggregated Job / Process charges
                {c.pieces > 0 && <span className="block text-xs text-slate-400">Sum across {c.byCutting.length} cutting entries = {money(c.chargesTotal)}</span>}
              </dt>
              <dd className="font-semibold whitespace-nowrap text-slate-900">{money(c.chargesPerPiece)}/pc</dd>
            </div>
          ) : (
            costItems.map((item) => (
              <div key={item.key} className="flex items-baseline justify-between gap-3 py-1.5">
                <dt className="text-slate-600">
                  {item.label.replace(' Charges', '')} cost per piece
                  {item.doneBy === 'jobWorker' && item.vendor && (
                    <span className="ml-2 rounded bg-amber-100 px-1.5 py-0.5 text-[11px] font-semibold text-amber-800">
                      {item.vendor} · {money(item.rate)}
                      {item.basis === 'per_piece' ? '/pc' : item.basis === 'per_kg' ? '/kg' : item.basis === 'per_m' ? '/m' : ''}
                    </span>
                  )}
                  {c.pieces > 0 && item.total > 0 && (
                    <span className="ml-2 text-xs text-slate-400">({money(item.total)} total)</span>
                  )}
                </dt>
                <dd className={cx('font-medium whitespace-nowrap', item.perPiece > 0 ? 'text-slate-900' : 'text-slate-400')}>
                  {money(item.perPiece)}/pc
                </dd>
              </div>
            ))
          )}

          <div className="flex items-baseline justify-between gap-3 py-2">
            <dt className="text-slate-600">
              Scrap wastage
              {c.wastageCost > 0 && (
                <span className="block text-xs text-slate-400">
                  {money(c.wastageCost)} total{c.pieces > 0 ? ` · ${money(c.wastagePerPiece)}/pc` : ''}
                </span>
              )}
            </dt>
            <dd className="font-semibold whitespace-nowrap text-red-700">
              {c.hasMixedUnits
                ? `${qty(c.byUnit.kg.wastage, 'kg')} + ${qty(c.byUnit.m.wastage, 'm')}`
                : `${qty(c.wastage, p.measure)} · ${num(c.wastagePct)}%`}
            </dd>
          </div>

          {c.pieces > 0 && (
            <>
              <div className="flex items-baseline justify-between gap-3 py-2">
                <dt className="text-slate-600">
                  Good production quantity ({c.piecesSource === 'packing' ? 'Packing' : c.piecesSource === 'cutting' ? 'Cutting' : 'Confirmed'})
                </dt>
                <dd className="font-semibold text-slate-900">{num(c.pieces)} pcs</dd>
              </div>
              <div className="flex items-baseline justify-between gap-3 py-3">
                <dt className="font-semibold text-slate-900">Total production cost</dt>
                <dd className="text-lg font-bold text-slate-900">{money(c.total)}</dd>
              </div>
            </>
          )}
        </dl>

        {c.pieces > 0 ? (
          <div className="mt-2 grid grid-cols-1 gap-2 sm:grid-cols-2">
            <div className="flex items-center justify-between rounded-lg bg-indigo-50 p-3">
              <div>
                <span className="font-medium text-indigo-900">1 piece cost (with wastage)</span>
                <span className="block text-xs text-indigo-900/70">Total {money(c.total)} ÷ {num(c.pieces)} pcs</span>
              </div>
              <span className="text-2xl font-bold text-indigo-950">{money(c.perPiece)}</span>
            </div>
            <div className="flex items-center justify-between rounded-lg bg-emerald-50 p-3">
              <div>
                <span className="font-medium text-emerald-900">1 piece cost (without wastage)</span>
                <span className="block text-xs text-emerald-900/70">Total {money(c.totalWithoutWastage)} ÷ {num(c.pieces)} pcs</span>
              </div>
              <span className="text-2xl font-bold text-emerald-900">{money(c.perPieceWithoutWastage)}</span>
            </div>
          </div>
        ) : (
          <p className="mt-3 rounded-lg bg-slate-50 px-3 py-2.5 text-sm font-medium text-slate-600">
            Pieces not known yet — cost per piece appears after Cutting
          </p>
        )}
      </Card>
    </div>
  )
}
