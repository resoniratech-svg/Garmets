import { useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router'
import { ReceiptModal } from '../../components/Controls'
import { BackLink } from '../../components/shared'
import { Badge, Button, cx, DataList, EmptyState, PageTitle, UnitTag } from '../../components/ui'
import { daysBetween, jobWorkerTotals, type JobWorkerStage, type JobWorkerTotals } from '../../data/derived'
import { fmtDate, num, todayISO } from '../../data/format'
import { useData } from '../../data/store'
import type { UnitId } from '../../data/types'

const LATE_DAYS = 7

export default function JobWorkers() {
  const { name } = useParams()
  const { db } = useData()
  const workers = jobWorkerTotals(db, todayISO())
  if (name) {
    const w = workers.find((x) => x.name.toLowerCase() === name.toLowerCase())
    return <WorkerDetail w={w} name={name} />
  }

  return (
    <>
      <PageTitle title="Job Workers" sub="Pieces given to job workers in running productions · live" />
      {workers.length === 0 ? (
        <EmptyState title="No job work running" text="When you send a stage, choose Done by → Job worker to give it to one." />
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
      <p className="mt-4 text-xs text-slate-500">Pending = Issued − Received − Rejected. Days = since the oldest stage with pieces pending was sent (red after {LATE_DAYS} days).</p>
    </>
  )
}

function Totals({ w }: { w: { issued: number; received: number; rejected: number; pending: number } }) {
  return (
    <dl className="mt-3 grid grid-cols-4 gap-1 text-center">
      {(
        [
          ['Issued', w.issued, 'text-slate-900'],
          ['Received', w.received, 'text-slate-900'],
          ['Rejected', w.rejected, 'text-slate-700'],
          ['Pending', w.pending, w.pending > 0 ? 'text-red-700' : 'text-emerald-700'],
        ] as const
      ).map(([k, v, cls]) => (
        <div key={k} className={cx('rounded-lg p-2', k === 'Pending' && w.pending > 0 ? 'bg-red-50/60' : 'bg-slate-50')}>
          <dt className="text-[11px] font-medium text-slate-500">{k}</dt>
          <dd className={cx('text-lg font-bold', cls)}>{num(v)}</dd>
        </div>
      ))}
    </dl>
  )
}

function WorkerDetail({ w, name }: { w?: JobWorkerTotals; name: string }) {
  const navigate = useNavigate()
  const [receipt, setReceipt] = useState<{ id: string; unit: UnitId } | null>(null)
  if (!w)
    return (
      <>
        <BackLink to="/job-workers" label="Job Workers" />
        <EmptyState title={`No running job work for ${name}`} />
      </>
    )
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
      <PageTitle title={w.name} sub="Job worker · running productions" />
      <div className="mb-4 max-w-xl">
        <Totals w={w} />
      </div>
      <DataList
        rows={w.stages}
        rowKey={(r) => `${r.production.id}:${r.step.unit}`}
        onOpen={(r) => navigate(`/productions/${r.production.id}`)}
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
            <div className="mt-3">{receiptBtn(r)}</div>
          </>
        )}
      />
      <ReceiptModal productionId={receipt?.id ?? null} unit={receipt?.unit ?? null} onClose={() => setReceipt(null)} />
    </>
  )
}
