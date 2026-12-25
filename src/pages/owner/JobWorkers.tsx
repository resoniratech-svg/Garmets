import { useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router'
import { ReceiptModal } from '../../components/Controls'
import { BackLink } from '../../components/shared'
import { Badge, Button, Card, Combo, cx, DataList, EmptyState, Field, Input, NumInput, PageTitle, Segmented, Select, UnitTag, useRun } from '../../components/ui'
import { CHARGE_BASES, CHARGE_ROWS, chargeLabel, PRODUCTS } from '../../data/constants'
import { currentCode, daysBetween, jobWorkerNames, jobWorkerTotals, withUsed, type JobWorkerStage, type JobWorkerTotals } from '../../data/derived'
import { fmtDate, money, num, toNum, todayISO } from '../../data/format'
import { useData } from '../../data/store'
import type { ChargeBasis, UnitId } from '../../data/types'

const LATE_DAYS = 7

const basisShort = (b: ChargeBasis) => CHARGE_BASES.find((x) => x.value === b)?.short ?? '/pc'

export default function JobWorkers() {
  const { name } = useParams()
  const { db } = useData()
  const [tab, setTab] = useState<'ledger' | 'rates'>('ledger')
  const workers = jobWorkerTotals(db, todayISO())
  if (name) {
    const w = workers.find((x) => x.name.toLowerCase() === name.toLowerCase())
    return <WorkerDetail w={w} name={name} />
  }

  return (
    <>
      <PageTitle
        title="Job Workers"
        sub="Job-work tracking and person-wise process rate card"
        action={
          <Segmented
            value={tab}
            onChange={setTab}
            options={[
              { value: 'ledger', label: `Active (${workers.length})` },
              { value: 'rates', label: `Rate Card (${(db.vendorRates ?? []).length})` },
            ]}
          />
        }
      />
      {tab === 'rates' ? (
        <VendorRateCard />
      ) : (
        <>
          {workers.length === 0 ? (
            <EmptyState
              title="No job work running"
              text="When you send a stage, choose Done by → Job worker to give it to one, or configure vendor rates in Rate Card."
            />
          ) : (
            <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
              {workers.map((w) => (
                <Link
                  key={w.name}
                  to={`/job-workers/${encodeURIComponent(w.name)}`}
                  className="block rounded-xl border border-slate-200 bg-white p-4 shadow-sm hover:border-indigo-300 hover:bg-indigo-50/30"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="truncate text-lg font-bold text-slate-900">{w.name}</p>
                      <p className="text-xs text-slate-500">
                        {w.stages.length} stage{w.stages.length === 1 ? '' : 's'}
                        {w.totalAmount > 0 && ` · Charges ${money(w.totalAmount)}`}
                      </p>
                    </div>
                    {w.pending > 0 ? (
                      <Badge tone={w.oldestPendingDays > LATE_DAYS ? 'red' : 'amber'}>
                        {w.oldestPendingDays} day{w.oldestPendingDays === 1 ? '' : 's'}
                      </Badge>
                    ) : (
                      <Badge tone="green">Nothing pending</Badge>
                    )}
                  </div>
                  <Totals w={w} />
                </Link>
              ))}
            </div>
          )}
          <p className="mt-4 text-xs text-slate-500">
            Pending = Issued − Received − Rejected. Days = since the oldest stage with pieces pending was sent (red after {LATE_DAYS} days).
          </p>
        </>
      )}
    </>
  )
}

function Totals({ w }: { w: { issued: number; received: number; rejected: number; pending: number; totalAmount: number } }) {
  return (
    <dl className="mt-3 grid grid-cols-5 gap-1 text-center">
      {(
        [
          ['Issued', num(w.issued), 'text-slate-900'],
          ['Received', num(w.received), 'text-slate-900'],
          ['Rejected', num(w.rejected), 'text-slate-700'],
          ['Pending', num(w.pending), w.pending > 0 ? 'text-red-700' : 'text-emerald-700'],
          ['Charges', money(w.totalAmount), 'text-indigo-700'],
        ] as const
      ).map(([k, v, cls]) => (
        <div key={k} className={cx('rounded-lg p-2', k === 'Pending' && w.pending > 0 ? 'bg-red-50/60' : 'bg-slate-50')}>
          <dt className="text-[11px] font-medium text-slate-500">{k}</dt>
          <dd className={cx('text-sm font-bold sm:text-base', cls)}>{v}</dd>
        </div>
      ))}
    </dl>
  )
}

function WorkerDetail({ w, name }: { w?: JobWorkerTotals; name: string }) {
  const { db } = useData()
  const navigate = useNavigate()
  const [receipt, setReceipt] = useState<{ id: string; unit: UnitId } | null>(null)
  const workerRates = (db.vendorRates ?? []).filter((r) => r.vendor.trim().toLowerCase() === name.trim().toLowerCase())

  if (!w) {
    return (
      <>
        <BackLink to="/job-workers" label="Job Workers" />
        <PageTitle title={name} sub="Job worker · Rate card" />
        <VendorRateCard fixedVendor={name} />
        {workerRates.length === 0 && (
          <div className="mt-4">
            <EmptyState title={`No running job work for ${name}`} />
          </div>
        )}
      </>
    )
  }
  const today = todayISO()
  const canReceipt = (r: JobWorkerStage) => r.step.status === 'sent' || r.step.status === 'received'
  const days = (r: JobWorkerStage) => (r.step.sentAt ? daysBetween(r.step.sentAt, today) : 0)
  const receiptBtn = (r: JobWorkerStage) =>
    canReceipt(r) ? (
      <Button
        variant="secondary"
        className="min-h-9 px-3 text-sm"
        onClick={(e) => {
          e.stopPropagation()
          setReceipt({ id: r.production.id, unit: r.step.unit })
        }}
      >
        Record receipt
      </Button>
    ) : (
      <Badge tone="amber">Submitted</Badge>
    )

  return (
    <>
      <BackLink to="/job-workers" label="Job Workers" />
      <PageTitle title={w.name} sub="Job worker · running productions & rates" />
      <div className="mb-4 max-w-2xl">
        <Totals w={w} />
      </div>
      <DataList
        rows={w.stages}
        rowKey={(r) => `${r.production.id}:${r.step.unit}`}
        onOpen={(r) => navigate(`/production/${r.production.id}`)}
        columns={[
          { label: 'Production', cell: (r) => <span className="font-semibold text-slate-900">{r.production.no}</span> },
          { label: 'MI stage', cell: (r) => <span className="font-medium text-indigo-700">{r.step.issueNo}</span> },
          { label: 'Stage', cell: (r) => <UnitTag unit={r.step.unit} short /> },
          {
            label: 'Style',
            cell: (r) => (
              <>
                {r.production.style.styleName} / {r.production.style.styleId}
              </>
            ),
          },
          { label: 'Issued', cell: (r) => num(r.work.issued), className: 'text-right' },
          { label: 'Received', cell: (r) => num(r.work.received), className: 'text-right' },
          { label: 'Rejected', cell: (r) => num(r.work.rejected), className: 'text-right' },
          {
            label: 'Pending',
            cell: (r) => <b className={r.work.pending > 0 ? 'text-red-700' : 'text-emerald-700'}>{num(r.work.pending)}</b>,
            className: 'text-right',
          },
          {
            label: 'Rate',
            cell: (r) => (r.rate > 0 ? `${money(r.rate)}${basisShort(r.basis)}` : <span className="text-slate-400">—</span>),
            className: 'text-right whitespace-nowrap',
          },
          {
            label: 'Amount',
            cell: (r) => <span className="font-semibold text-slate-900">{r.amount > 0 ? money(r.amount) : '—'}</span>,
            className: 'text-right whitespace-nowrap',
          },
          {
            label: 'Sent',
            cell: (r) => (
              <span className={cx(r.work.pending > 0 && days(r) > LATE_DAYS && 'font-semibold text-red-700')}>
                {fmtDate(r.step.sentAt)} · {days(r)}d
              </span>
            ),
          },
          { label: '', cell: receiptBtn, className: 'w-36' },
        ]}
        card={(r) => (
          <>
            <div className="flex items-center justify-between gap-2">
              <span className="font-bold text-slate-900">
                {r.production.no} <span className="text-sm font-medium text-indigo-700">· {r.step.issueNo}</span>
              </span>
              <UnitTag unit={r.step.unit} short />
            </div>
            <p className="mt-1 text-sm text-slate-600">
              {r.production.style.styleName} / {r.production.style.styleId} · sent {fmtDate(r.step.sentAt)} ·{' '}
              <span className={cx(r.work.pending > 0 && days(r) > LATE_DAYS && 'font-semibold text-red-700')}>{days(r)} days</span>
            </p>
            <p className="mt-2 text-sm">
              Issued <b>{num(r.work.issued)}</b> · Received <b>{num(r.work.received)}</b> · Rejected <b>{num(r.work.rejected)}</b> · Pending{' '}
              <b className={r.work.pending > 0 ? 'text-red-700' : 'text-emerald-700'}>{num(r.work.pending)}</b>
            </p>
            {r.rate > 0 && (
              <p className="mt-1 text-sm text-indigo-800">
                Rate <b>{money(r.rate)}{basisShort(r.basis)}</b> · Charges <b>{money(r.amount)}</b>
              </p>
            )}
            <div className="mt-3">{receiptBtn(r)}</div>
          </>
        )}
      />
      <div className="mt-6">
        <VendorRateCard fixedVendor={w.name} />
      </div>
      <ReceiptModal productionId={receipt?.id ?? null} unit={receipt?.unit ?? null} onClose={() => setReceipt(null)} />
    </>
  )
}

function VendorRateCard({ fixedVendor }: { fixedVendor?: string }) {
  const { db, saveVendorRate, deleteVendorRate } = useData()
  const run = useRun()
  const [editingId, setEditingId] = useState<string | null>(null)
  const [vendor, setVendor] = useState(fixedVendor ?? '')
  const [chargeKey, setChargeKey] = useState('stitching')
  const [rateStr, setRateStr] = useState('')
  const [basis, setBasis] = useState<ChargeBasis>('per_piece')
  const [styleScope, setStyleScope] = useState('')
  const [productScope, setProductScope] = useState('')
  const [filterVendor, setFilterVendor] = useState('')

  const allRates = (db.vendorRates ?? []).filter((r) => {
    if (fixedVendor) return r.vendor.trim().toLowerCase() === fixedVendor.trim().toLowerCase()
    if (!filterVendor.trim()) return true
    return r.vendor.trim().toLowerCase().includes(filterVendor.trim().toLowerCase())
  })

  const vendors = jobWorkerNames(db)
  const styles = withUsed([], db.styles.map((s) => currentCode(s)))
  const products = withUsed(PRODUCTS, db.styles.map((s) => s.product))

  const resetForm = () => {
    setEditingId(null)
    setVendor(fixedVendor ?? '')
    setChargeKey('stitching')
    setRateStr('')
    setBasis('per_piece')
    setStyleScope('')
    setProductScope('')
  }

  const save = () => {
    const v = (fixedVendor ?? vendor).trim()
    const rate = toNum(rateStr)
    if (
      run(
        () =>
          saveVendorRate(
            {
              vendor: v,
              chargeKey,
              rate,
              basis,
              ...(styleScope.trim() ? { style: styleScope.trim() } : {}),
              ...(productScope.trim() ? { product: productScope.trim() } : {}),
            },
            editingId ?? undefined,
          ),
        editingId ? `Updated rate for ${v} ✓` : `Saved rate for ${v} ✓`,
      )
    ) {
      resetForm()
    }
  }

  return (
    <div className="space-y-4">
      <Card
        title={fixedVendor ? `Saved rates · ${fixedVendor}` : 'Vendor / Job Worker Rate Card'}
        action={<span className="text-xs text-slate-500">Auto-fills when assigning Outside job workers</span>}
      >
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-6 lg:items-end">
          {!fixedVendor && (
            <Field label="Vendor / Job Worker" required>
              <Combo value={vendor} options={vendors} placeholder="e.g. Job Worker A" onValue={setVendor} />
            </Field>
          )}
          <Field label="Process Charge" required>
            <Select value={chargeKey} onChange={(e) => setChargeKey(e.target.value)}>
              {CHARGE_ROWS.map((r) => (
                <option key={r.key} value={r.key}>
                  {r.label}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="Rate (₹)" required>
            <NumInput value={rateStr} placeholder="e.g. 65" onValue={setRateStr} />
          </Field>
          <Field label="Basis">
            <Select value={basis} onChange={(e) => setBasis(e.target.value as ChargeBasis)}>
              {CHARGE_BASES.map((b) => (
                <option key={b.value} value={b.value}>
                  {b.label} ({b.short})
                </option>
              ))}
            </Select>
          </Field>
          <Field label="Style (optional)">
            <Combo value={styleScope} options={styles} placeholder="All styles" onValue={setStyleScope} />
          </Field>
          <Field label="Product (optional)">
            <Combo value={productScope} options={products} placeholder="All products" onValue={setProductScope} />
          </Field>
        </div>
        <div className="mt-3 flex flex-wrap gap-2">
          <Button onClick={save}>{editingId ? 'Update rate' : '+ Save vendor rate'}</Button>
          {editingId && (
            <Button variant="secondary" onClick={resetForm}>
              Cancel
            </Button>
          )}
        </div>
      </Card>

      {!fixedVendor && (db.vendorRates ?? []).length > 3 && (
        <Input
          className="sm:max-w-xs"
          placeholder="Filter rate card by job worker…"
          value={filterVendor}
          onChange={(e) => setFilterVendor(e.target.value)}
        />
      )}

      {allRates.length === 0 ? (
        <EmptyState
          title="No saved vendor rates yet"
          text="Add person-wise process rates above (e.g. Job Worker A = Stitching ₹65/pc, Job Worker B = Stitching ₹56/pc)."
        />
      ) : (
        <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white shadow-sm">
          <table className="w-full text-left text-sm">
            <thead className="bg-slate-50 text-xs uppercase tracking-wide text-slate-500">
              <tr>
                <th className="px-4 py-3 font-semibold">Job Worker / Vendor</th>
                <th className="px-4 py-3 font-semibold">Process</th>
                <th className="px-4 py-3 font-semibold">Scope</th>
                <th className="px-4 py-3 text-right font-semibold">Rate</th>
                <th className="px-4 py-3 text-right font-semibold">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {allRates.map((r) => (
                <tr key={r.id}>
                  <td className="px-4 py-2.5 font-semibold text-slate-900">{r.vendor}</td>
                  <td className="px-4 py-2.5 text-slate-700">{chargeLabel(r.chargeKey, r.label)}</td>
                  <td className="px-4 py-2.5 text-xs text-slate-500">
                    {[r.style && `Style: ${r.style}`, r.product && `Product: ${r.product}`].filter(Boolean).join(' · ') || 'Default (all styles)'}
                  </td>
                  <td className="px-4 py-2.5 text-right font-bold whitespace-nowrap text-indigo-700">
                    {money(r.rate)}
                    {basisShort(r.basis)}
                  </td>
                  <td className="px-4 py-2.5 text-right whitespace-nowrap">
                    <div className="inline-flex gap-1.5">
                      <Button
                        variant="secondary"
                        className="!min-h-8 !px-2.5 text-xs"
                        onClick={() => {
                          setEditingId(r.id)
                          setVendor(r.vendor)
                          setChargeKey(r.chargeKey)
                          setRateStr(String(r.rate))
                          setBasis(r.basis)
                          setStyleScope(r.style ?? '')
                          setProductScope(r.product ?? '')
                        }}
                      >
                        Edit
                      </Button>
                      <Button
                        variant="danger"
                        className="!min-h-8 !px-2.5 text-xs"
                        onClick={() => run(() => deleteVendorRate(r.id), 'Rate removed')}
                      >
                        Delete
                      </Button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  )
}
