import { useEffect, useState } from 'react'
import { Link, useParams } from 'react-router'
import {
  ChargesEditor,
  fromChargesDraft,
  JobWorkerTag,
  JobWorkLine,
  ReceiptModal,
  ReturnModal,
  StageExtras,
  toChargesDraft,
  type ChargesDraft,
} from '../../components/Controls'
import { CheckModal, SendModal, StagesModal } from '../../components/OwnerModals'
import { BomList, MaterialsTable } from '../../components/ProductionParts'
import { BackLink, StatusBadge, StyleView, WorkFormView } from '../../components/shared'
import { Badge, Button, Card, cx, EmptyState, Icon, Modal, UnitTag, useRun } from '../../components/ui'
import { CHARGE_ROWS, emptyCharges, unitInfo } from '../../data/constants'
import { bomTotal, canReturnBalance, costBreakdown, currentIssueNo, currentStep, isJobWork, neverSent, piecesOf, rawMaterial, stepStatusLabel, totals } from '../../data/derived'
import { fmtDate, money, num, qty, round2 } from '../../data/format'
import { useData } from '../../data/store'
import type { Production, Step, UnitId } from '../../data/types'

export default function ProductionDetail() {
  const { id } = useParams()
  const { db } = useData()
  const [checkOpen, setCheckOpen] = useState(false)
  const [sendOpen, setSendOpen] = useState(false)
  const [stagesOpen, setStagesOpen] = useState(false)
  const [returnOpen, setReturnOpen] = useState(false)
  const [receiptFor, setReceiptFor] = useState<UnitId | null>(null)
  const [viewUnit, setViewUnit] = useState<UnitId | null>(null)

  const p = db.productions.find((x) => x.id === id)
  if (!p)
    return (
      <>
        <BackLink to="/productions" label="Productions" />
        <EmptyState title="Production not found" />
      </>
    )

  const rows = piecesOf(db, p)
  const t = totals(rows.map((r) => r.piece))
  const cur = currentStep(p)
  const viewStep = viewUnit ? p.steps.find((s) => s.unit === viewUnit) : undefined

  let main: { label: string; onClick: () => void } | null = null
  let info: string | null = null
  if (p.closedAt) info = `Closed on ${fmtDate(p.closedAt)} · read-only`
  else if (cur?.status === 'submitted') main = { label: 'Check submission', onClick: () => setCheckOpen(true) }
  else if (!p.current) main = { label: neverSent(p) ? 'Send to a unit' : 'Send to next unit', onClick: () => setSendOpen(true) }
  else if (cur) info = `With ${isJobWork(cur) ? `${cur.jobWorker} (${unitInfo(cur.unit).short})` : unitInfo(cur.unit).name} – ${cur.status === 'sent' ? 'not received yet' : 'working'}`

  return (
    <>
      <BackLink to="/productions" label="Productions" />

      <div className="space-y-4">
        {/* 1. Header */}
        <Card>
          <div className="flex flex-col gap-4 md:flex-row md:items-center md:justify-between">
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <h1 className="text-2xl font-bold text-slate-900">{p.no}</h1>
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
                {p.orderQty > 0 && (
                  <>
                    {' '}
                    · Order <b className="text-slate-900">{num(p.orderQty)} pcs</b>
                  </>
                )}
              </p>
              <p className="text-xs text-slate-500">Created {fmtDate(p.createdAt)}</p>
            </div>
            <div className="flex flex-col gap-2 md:items-end">
              {main && (
                <Button size="lg" className="w-full md:w-auto" onClick={main.onClick}>
                  {main.label}
                </Button>
              )}
              <Link
                to={`/productions/${p.id}/slips`}
                className="inline-flex min-h-11 items-center justify-center rounded-lg border border-slate-300 px-4 text-sm font-semibold text-slate-700 hover:bg-slate-50"
              >
                🖨 Size slips{p.slip ? ` (${p.slip.sizes.length})` : ''}
              </Link>
            </div>
            {info && (
              <p className={cx('rounded-lg px-3 py-2 text-sm font-medium', p.closedAt ? 'bg-emerald-50 text-emerald-800' : 'bg-slate-50 text-slate-700')}>
                {p.closedAt ? '✓ ' : ''}
                {info}
              </p>
            )}
          </div>
          {cur?.note && cur.status === 'received' && (
            <p className="mt-3 rounded-lg bg-red-50 p-3 text-sm text-red-700">
              <b>Sent back:</b> {cur.note}
            </p>
          )}
        </Card>

        <div className="grid gap-4 lg:grid-cols-2 lg:items-start">
          <div className="space-y-4">
            {/* 2. Materials */}
            <Card title={`Materials (${rows.length} pieces)`}>
              <MaterialsTable rows={rows} measure={p.measure} />
            </Card>

            {/* 3. Style */}
            <Card title="Style details">
              <StyleView s={p.style} />
            </Card>

            {/* 4. BOM */}
            <Card title="Bill of Materials">
              <BomList bom={p.bom} showMoney />
              <div className="mt-3 flex justify-between rounded-lg bg-slate-50 p-3 text-sm">
                <span className="font-semibold">Total Material Cost</span>
                <span className="font-bold text-indigo-700">{money(t.cost + bomTotal(p))}</span>
              </div>
            </Card>

            {/* 5. Charges + Cost */}
            <ChargesCard p={p} />
            <CostCard p={p} />
          </div>

          <div className="space-y-4">
            {/* 6. Raw material */}
            <RawMaterialCard p={p} onReturn={() => setReturnOpen(true)} />

            {/* 7. Job card progress */}
            <Card
              title="Job Card progress"
              action={
                !p.closedAt && (
                  <Button variant="secondary" className="min-h-9 px-3 text-sm" onClick={() => setStagesOpen(true)}>
                    ✎ Edit stages
                  </Button>
                )
              }
            >
              <ol className="space-y-2">
                {p.steps.map((s, i) => (
                  <StageRow
                    key={s.unit}
                    p={p}
                    s={s}
                    n={i + 1}
                    onView={() => setViewUnit(s.unit)}
                    onReceipt={() => setReceiptFor(s.unit)}
                  />
                ))}
              </ol>
              <p className="mt-3 text-xs text-slate-500">Tap a confirmed unit to see what it submitted.</p>
            </Card>
          </div>
        </div>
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

function StageRow({ p, s, n, onView, onReceipt }: { p: Production; s: Step; n: number; onView: () => void; onReceipt: () => void }) {
  const st = stepStatusLabel(s)
  const canView = s.status === 'confirmed'
  const canReceipt = !p.closedAt && isJobWork(s) && (s.status === 'sent' || s.status === 'received')
  const dates = (
    [
      ['Sent', s.sentAt],
      ['Received', s.receivedAt],
      ['Submitted', s.submittedAt],
      ['Confirmed', s.confirmedAt],
    ] as const
  ).filter(([, d]) => d)
  return (
    <li className={cx('rounded-lg border', p.current === s.unit ? 'border-indigo-300 bg-indigo-50/50' : 'border-slate-200')}>
      <button
        type="button"
        disabled={!canView}
        onClick={onView}
        className={cx('flex w-full items-start gap-3 p-3 text-left', canView ? 'rounded-lg hover:bg-slate-50' : 'cursor-default')}
      >
        <span className="mt-0.5 grid size-6 shrink-0 place-items-center rounded-full bg-slate-100 text-xs font-bold text-slate-600">{n}</span>
        <span className="min-w-0 flex-1">
          <span className="flex flex-wrap items-center gap-2">
            <UnitTag unit={s.unit} />
            <Badge tone={st.tone}>{st.label}</Badge>
            {s.issueNo && <span className="text-xs font-bold text-indigo-700">{s.issueNo}</span>}
            <JobWorkerTag step={s} />
            {s.sendBacks > 0 && <span className="text-xs text-red-600">sent back ×{s.sendBacks}</span>}
          </span>
          {s.issuedQty != null && s.status !== 'not_started' && !isJobWork(s) && <span className="mt-1 block text-xs text-slate-600">Issued {num(s.issuedQty)} pcs</span>}
          {isJobWork(s) && s.status !== 'not_started' && <JobWorkLine step={s} className="mt-1 !text-xs" />}
          {dates.length > 0 && <span className="mt-1.5 block text-xs text-slate-500">{dates.map(([k, d]) => `${k} ${fmtDate(d)}`).join(' · ')}</span>}
        </span>
        {canView && <Icon name="chevron" className="mt-0.5 shrink-0 text-slate-400" />}
      </button>
      {(canReceipt || s.status !== 'not_started') && (
        <div className="flex flex-wrap gap-2 px-3 pb-3 pl-12">
          {canReceipt && (
            <Button variant="secondary" className="min-h-9 px-3 text-sm" onClick={onReceipt}>
              Record receipt
            </Button>
          )}
          {s.status !== 'not_started' && (
            <Link
              to={`/productions/${p.id}/jobcard/${s.unit}`}
              className="inline-flex min-h-9 items-center rounded-lg border border-slate-300 bg-white px-3 text-sm font-semibold text-slate-700 hover:bg-slate-50"
            >
              🖨 Job Card
            </Link>
          )}
        </div>
      )}
    </li>
  )
}

function RawMaterialCard({ p, onReturn }: { p: Production; onReturn: () => void }) {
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
    <Card title="Raw material" action={<Badge tone={p.closedAt ? 'green' : 'grey'}>{p.closedAt ? 'Final' : 'So far'}</Badge>}>
      <dl className="divide-y divide-slate-100">
        {line('Fabric Required', r.required > 0 ? qty(r.required, p.measure) : '—', 'text-slate-900', r.required > 0 ? `${num(p.orderQty)} pcs × ${qty(p.fabricPerPiece, p.measure)}` : undefined)}
        {line(
          'Fabric Issued',
          qty(r.issued, p.measure),
          'text-slate-900',
          r.extra == null ? undefined : r.extra === 0 ? 'exactly as required' : r.extra > 0 ? `▲ ${qty(r.extra, p.measure)} extra vs required` : `▼ ${qty(-r.extra, p.measure)} short of required`,
        )}
        {line('Fabric Consumed', qty(r.consumed, p.measure), 'text-slate-900', 'from confirmed units · wastage is part of it')}
        {line('Wastage', `${qty(r.wastage, p.measure)} · ${num(r.wastagePct)}%`, 'text-red-700')}
        {r.returned > 0 && line('Returned to stock', qty(r.returned, p.measure), 'text-slate-700')}
        <div className="flex items-baseline justify-between gap-3 py-3">
          <dt className="font-semibold text-slate-900">
            Balance
            <span className="block text-xs font-normal text-slate-400">Issued − Consumed{r.returned > 0 ? ' − Returned' : ''}</span>
          </dt>
          <dd className={cx('text-xl font-bold', r.balance > 0 ? 'text-emerald-700' : 'text-slate-700')}>{qty(r.balance, p.measure)}</dd>
        </div>
      </dl>
      {byUnit.length > 0 && (
        <ul className="mt-1 divide-y divide-slate-100 rounded-lg bg-slate-50 px-3 text-sm">
          {byUnit.map((s) => {
            const w = round2(Number(s.form!.wastage))
            return (
              <li key={s.unit} className="flex justify-between py-1.5">
                <span className="text-slate-600">{unitInfo(s.unit).name} wastage</span>
                <span className="font-medium text-slate-900">
                  {qty(w, p.measure)} · {num(r.issued > 0 ? round2((w / r.issued) * 100) : 0)}%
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

function ChargesCard({ p }: { p: Production }) {
  const { db, saveCharges } = useData()
  const run = useRun()
  const [draft, setDraft] = useState<ChargesDraft>(() => toChargesDraft(p.charges ?? emptyCharges()))
  const [dirty, setDirty] = useState(false)
  useEffect(() => {
    setDraft(toChargesDraft(p.charges ?? emptyCharges()))
    setDirty(false)
  }, [p.id, p.charges])
  const pieces = costBreakdown(db, p).chargePieces
  return (
    <Card
      title="Charges"
      action={
        !p.closedAt && (
          <Button className="min-h-9 px-3 text-sm" disabled={!dirty} onClick={() => run(() => saveCharges(p.id, fromChargesDraft(draft)), 'Charges saved ✓') && setDirty(false)}>
            Save charges
          </Button>
        )
      }
    >
      <ChargesEditor
        value={draft}
        disabled={!!p.closedAt}
        pieces={pieces}
        piecesLabel={p.orderQty ? 'the order qty' : 'final pieces – no order qty on this production'}
        onChange={(v) => {
          setDraft(v)
          setDirty(true)
        }}
      />
    </Card>
  )
}

function CostCard({ p }: { p: Production }) {
  const { db } = useData()
  const c = costBreakdown(db, p)
  const row = (label: string, value: number, sub?: string) => (
    <div className="flex items-baseline justify-between gap-3 py-2 text-sm">
      <dt className="text-slate-600">
        {label}
        {sub && <span className="block text-xs text-slate-400">{sub}</span>}
      </dt>
      <dd className="font-semibold whitespace-nowrap text-slate-900">{money(value)}</dd>
    </div>
  )
  const net = round2(c.issued - c.returned - c.wastage)
  return (
    <Card title="Cost" action={<Badge tone={p.closedAt ? 'green' : 'amber'}>{p.closedAt ? 'Final' : 'Estimate'}</Badge>}>
      <dl className="divide-y divide-slate-100">
        {row('Fabric cost', c.fabric, `(${num(c.issued)} − ${num(c.returned)} returned − ${num(c.wastage)} wastage) = ${qty(net, p.measure)} × ${money(c.avgRate)}`)}
        {row('Wastage cost', c.wastageCost, `${qty(c.wastage, p.measure)} × ${money(c.avgRate)}`)}
        {row('Accessories (BOM)', c.accessories)}
        {CHARGE_ROWS.map(({ key, label }) => (
          <div key={key}>{row(label.replace(' charges', '').replace(' cost', ''), c.charges[key])}</div>
        ))}
        <div className="flex items-baseline justify-between gap-3 py-3">
          <dt className="font-semibold text-slate-900">Total cost</dt>
          <dd className="text-lg font-bold text-slate-900">{money(c.total)}</dd>
        </div>
        <div className="flex items-baseline justify-between gap-3 py-2 text-sm">
          <dt className="text-slate-600">Final pieces</dt>
          <dd className="font-semibold text-slate-900">
            {num(c.finalPieces)} pcs {c.piecesEstimate && <span className="font-normal text-amber-700">(estimate – order qty)</span>}
          </dd>
        </div>
      </dl>
      <div className="mt-2 flex items-center justify-between rounded-lg bg-indigo-50 p-3">
        <span className="font-medium text-indigo-900">Cost per piece</span>
        <span className="text-2xl font-bold text-indigo-950">{c.finalPieces > 0 ? money(c.perPiece) : '—'}</span>
      </div>
    </Card>
  )
}
