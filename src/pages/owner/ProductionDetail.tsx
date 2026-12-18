import { useEffect, useState } from 'react'
import { Link, useParams } from 'react-router'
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
import { CheckModal, SendModal, StagesModal } from '../../components/OwnerModals'
import { MaterialsTable } from '../../components/ProductionParts'
import { BackLink, ProductionTypeTag, StatusBadge, StyleView, WorkFormView } from '../../components/shared'
import { Badge, Button, Card, cx, EmptyState, Modal, UnitTag, useRun } from '../../components/ui'
import { uid } from '../../data/api'
import { CHARGE_ROWS, emptyCharges, emptyProcessCharges, unitInfo } from '../../data/constants'
import { canReturnBalance, costBreakdown, currentIssueNo, currentStep, isJobWork, neverSent, piecesOf, rawMaterial, stepStatusLabel } from '../../data/derived'
import { fmtDate, money, num, qty } from '../../data/format'
import { useData } from '../../data/store'
import type { ProcessChargeConfig, Production, Step, UnitId } from '../../data/types'

type DetailTab = 'overview' | 'materials' | 'bom' | 'cost'

export default function ProductionDetail() {
  const { id } = useParams()
  const { db, saveBomAndCharges } = useData()
  const run = useRun()
  const [tab, setTab] = useState<DetailTab>('overview')
  const [checkOpen, setCheckOpen] = useState(false)
  const [sendOpen, setSendOpen] = useState(false)
  const [stagesOpen, setStagesOpen] = useState(false)
  const [returnOpen, setReturnOpen] = useState(false)
  const [receiptFor, setReceiptFor] = useState<UnitId | null>(null)
  const [viewUnit, setViewUnit] = useState<UnitId | null>(null)

  const p = db.productions.find((x) => x.id === id)

  const [bomDraft, setBomDraft] = useState<BomDraft[]>(() => toBomDraft(p?.bom ?? []))
  const [chargesDraft, setChargesDraft] = useState<ChargesDraft>(() => toChargesDraft(p?.charges ?? emptyCharges()))
  const [processDraft, setProcessDraft] = useState<ProcessChargeConfig[]>(() =>
    p?.processCharges?.length ? p.processCharges : emptyProcessCharges(p?.charges),
  )
  const [dirty, setDirty] = useState(false)

  useEffect(() => {
    setBomDraft(toBomDraft(p?.bom ?? []))
    setChargesDraft(toChargesDraft(p?.charges ?? emptyCharges()))
    setProcessDraft(p?.processCharges?.length ? p.processCharges : emptyProcessCharges(p?.charges))
    setDirty(false)
  }, [p?.id, p?.bom, p?.charges, p?.processCharges])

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
  const cost = costBreakdown(db, p)
  const doneSteps = p.steps.filter((s) => s.status === 'confirmed').length
  const viewStep = viewUnit ? p.steps.find((s) => s.unit === viewUnit) : undefined

  const saveBomCharges = () => {
    if (run(() => saveBomAndCharges(p.id, fromBomDraft(bomDraft), fromChargesDraft(chargesDraft), processDraft), 'BOM & Charges saved ✓')) {
      setDirty(false)
    }
  }

  let main: { label: string; onClick: () => void } | null = null
  let info: string | null = null
  if (p.closedAt) info = `Closed on ${fmtDate(p.closedAt)} · read-only`
  else if (cur?.status === 'submitted') main = { label: 'Check submission', onClick: () => setCheckOpen(true) }
  else if (!p.current) main = { label: neverSent(p) ? 'Send to a unit' : 'Send to next unit', onClick: () => setSendOpen(true) }
  else if (cur) info = `With ${isJobWork(cur) ? `${cur.jobWorker} (${unitInfo(cur.unit).short})` : unitInfo(cur.unit).name} – ${cur.status === 'sent' ? 'not received yet' : 'working'}`

  const tabs: { id: DetailTab; label: string; badge?: string }[] = [
    { id: 'overview', label: 'Overview' },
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

        {/* 2. KPI Strip */}
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          <KpiCard
            label="Fabric issued"
            value={qty(raw.issued, p.measure)}
            sub={`${rows.length} piece${rows.length === 1 ? '' : 's'} · ${p.style.fabric || '—'}`}
          />
          <KpiCard
            label="Production pieces"
            value={cost.pieces > 0 ? `${num(cost.pieces)} pcs` : 'Pending'}
            sub={cost.pieces > 0 ? `From ${cost.piecesSource === 'packing' ? 'Packing' : cost.piecesSource === 'cutting' ? 'Cutting' : 'Confirmed'}` : 'Waiting for Cutting'}
          />
          <KpiCard
            label="Fabric balance"
            value={qty(raw.balance, p.measure)}
            tone={raw.balance > 0 ? 'text-emerald-700' : 'text-slate-900'}
            sub={raw.wastage > 0 ? `Wastage ${qty(raw.wastage, p.measure)} (${num(raw.wastagePct)}%)` : 'No wastage recorded'}
          />
          <KpiCard
            label="1 piece production cost"
            value={cost.pieces > 0 ? money(cost.perPiece) : '—'}
            tone="text-indigo-700"
            sub={
              cost.pieces > 0
                ? `With waste ${money(cost.perPiece)} · Without waste ${money(cost.perPieceWithoutWastage)}`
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
            <div className="grid gap-4 lg:grid-cols-2">
              <Card title="Style details" className="flex h-full flex-col">
                <StyleView s={p.style} />
              </Card>
              <RawMaterialCard p={p} onReturn={() => setReturnOpen(true)} className="h-full" />
            </div>
          </div>
        )}

        {tab === 'materials' && (
          <div className="space-y-4">
            <Card title={`Materials (${rows.length} piece${rows.length === 1 ? '' : 's'})`}>
              <MaterialsTable rows={rows} measure={p.measure} style={p.style} />
            </Card>
            <RawMaterialCard p={p} onReturn={() => setReturnOpen(true)} />
          </div>
        )}

        {tab === 'bom' && (
          <BomAndChargesCard
            p={p}
            pieces={cost.pieces}
            fabricQty={raw.issued}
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
        )}

        {tab === 'cost' && <CostCard p={p} />}
      </div>

      <CheckModal productionId={checkOpen ? p.id : null} onClose={() => setCheckOpen(false)} />
      <SendModal productionId={sendOpen ? p.id : null} onClose={() => setSendOpen(false)} />
      <StagesModal productionId={stagesOpen ? p.id : null} onClose={() => setStagesOpen(false)} />
      <ReturnModal productionId={returnOpen ? p.id : null} onClose={() => setReturnOpen(false)} />
      <ReceiptModal productionId={receiptFor ? p.id : null} unit={receiptFor} onClose={() => setReceiptFor(null)} />
      <Modal open={!!viewStep} onClose={() => setViewUnit(null)} title={viewStep ? `${p.no} · ${unitInfo(viewStep.unit).name}` : ''}>
        {viewStep && (
          <>
            <p className="mb-4 text-sm text-slate-500">
              Submitted {fmtDate(viewStep.submittedAt)} · Confirmed {fmtDate(viewStep.confirmedAt)}
              {viewStep.issuedQty != null && ` · Issued ${num(viewStep.issuedQty)} pcs`}
            </p>
            <WorkFormView form={viewStep.form} />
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
      {sub && <div className="mt-1 truncate text-xs text-slate-500">{sub}</div>}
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
        {r.reusableLeftover > 0 && line('Reusable Leftover', qty(r.reusableLeftover, p.measure), 'text-emerald-700', 'good fabric returnable to stock')}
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

function BomAndChargesCard({
  p,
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
      title="BOM & Charges (per piece)"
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
            measure={p.measure}
            fabricQty={fabricQty}
            disabled={!!p.closedAt}
            pieces={pieces}
            onChange={onChargesChange}
          />
        </div>
      </div>
    </Card>
  )
}

function CostCard({ p }: { p: Production }) {
  const { db } = useData()
  const c = costBreakdown(db, p)
  const netCredit = Math.max(c.returned, c.reusableLeftover)
  const netQty = Math.max(0, c.issued - netCredit)
  const coreKeys = new Set(['cutting', 'stitching', 'printing', 'embroidery', 'washing', 'checking', 'steamIron', 'packing'])
  const costRows = CHARGE_ROWS.filter(({ key }) => coreKeys.has(key) || (c.byCharge[key]?.total ?? 0) > 0 || (c.byCharge[key]?.perPiece ?? 0) > 0)

  return (
    <Card
      title="Detailed Production Cost Sheet"
      action={
        <Badge tone={p.closedAt ? 'green' : c.pieces > 0 ? 'amber' : 'grey'}>
          {p.closedAt ? 'Final' : c.pieces > 0 ? 'Estimate' : 'Pending Cutting'}
        </Badge>
      }
    >
      <dl className="divide-y divide-slate-100 text-sm">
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
        <div className="flex items-baseline justify-between gap-3 py-2">
          <dt className="text-slate-600">
            BOM cost per piece
            {c.pieces > 0 && <span className="block text-xs text-slate-400">× {num(c.pieces)} pcs = {money(c.bomTotal)}</span>}
          </dt>
          <dd className="font-semibold whitespace-nowrap text-slate-900">{money(c.bomPerPiece)}/pc</dd>
        </div>

        {costRows.map(({ key, label }) => {
          const item = c.byCharge[key]
          return (
            <div key={key} className="flex items-baseline justify-between gap-3 py-1.5">
              <dt className="text-slate-600">
                {label.replace(' Charges', '')} cost per piece
                {c.pieces > 0 && item?.total > 0 && (
                  <span className="ml-2 text-xs text-slate-400">({money(item.total)} total)</span>
                )}
              </dt>
              <dd className={cx('font-medium whitespace-nowrap', (item?.perPiece ?? 0) > 0 ? 'text-slate-900' : 'text-slate-400')}>
                {money(item?.perPiece ?? 0)}/pc
              </dd>
            </div>
          )
        })}

        <div className="flex items-baseline justify-between gap-3 py-2">
          <dt className="text-slate-600">Scrap wastage %</dt>
          <dd className="font-semibold text-red-700">{num(c.wastagePct)}%</dd>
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
  )
}
