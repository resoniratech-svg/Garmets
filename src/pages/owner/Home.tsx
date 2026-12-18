import { useState, type ReactNode } from 'react'
import { Link } from 'react-router'
import { JobWorkerTag, ReturnModal } from '../../components/Controls'
import { CheckModal, SendModal } from '../../components/OwnerModals'
import { ProductionTypeTag } from '../../components/shared'
import { Button, Card, EmptyState, PageTitle, Segmented, UnitTag } from '../../components/ui'
import { productionTypeInfo, UNITS, unitInfo } from '../../data/constants'
import { canReturnBalance, currentIssueNo, currentStep, isReadyToSend, isWaitingCheck, jobWorkerTotals, neverSent, productionTypeOf, rawMaterial } from '../../data/derived'
import { fmtDate, num, qty, todayISO } from '../../data/format'
import { useData } from '../../data/store'
import type { Production, ProductionType } from '../../data/types'

function Stat({ label, value, tone }: { label: string; value: number; tone: string }) {
  return (
    <div className="rounded-xl border border-slate-200 bg-white p-3 shadow-sm md:p-5">
      <div className={`text-3xl font-bold md:text-4xl ${tone}`}>{value}</div>
      <div className="mt-1 text-xs font-medium leading-tight text-slate-600 md:text-sm">{label}</div>
    </div>
  )
}

function Row({ p, line, button }: { p: Production; line: ReactNode; button: ReactNode }) {
  return (
    <li className="flex flex-col gap-3 py-3 first:pt-0 last:pb-0 sm:flex-row sm:items-center">
      <Link to={`/production/${p.id}`} className="min-w-0 flex-1">
        <div className="font-semibold text-slate-900">{line}</div>
        <div className="truncate text-sm text-slate-500">
          {currentIssueNo(p)} · {p.style.styleName} / {p.style.styleId} · {p.style.product}
        </div>
      </Link>
      <div className="sm:w-48">{button}</div>
    </li>
  )
}

export default function Home() {
  const { db } = useData()
  const [checkId, setCheckId] = useState<string | null>(null)
  const [sendId, setSendId] = useState<string | null>(null)
  const [returnId, setReturnId] = useState<string | null>(null)
  const [typeFilter, setTypeFilter] = useState<'all' | ProductionType>('all')
  const matchesType = (p: Production) => typeFilter === 'all' || productionTypeOf(p) === typeFilter
  const toReturn = db.productions.filter((p) => canReturnBalance(db, p) && matchesType(p))
  const pendingWorkers = jobWorkerTotals(db, todayISO()).filter((w) => w.pending > 0)

  const running = db.productions.filter((p) => !p.closedAt && matchesType(p))
  const waiting = running.filter(isWaitingCheck)
  const ready = running.filter(isReadyToSend)
  const atUnit = (u: string) => running.filter((p) => p.current === u).length
  const visibleUnits = typeFilter === 'all' ? UNITS : UNITS.filter((u) => productionTypeInfo(typeFilter).defaultUnits.includes(u.id) || atUnit(u.id) > 0)

  return (
    <>
      <PageTitle title="Home" sub="Garments · Owner" action={<Link to="/production/new"><Button>+ New Production</Button></Link>} />

      <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
        <Segmented
          value={typeFilter}
          onChange={setTypeFilter}
          options={[
            { value: 'all', label: 'All Units' },
            { value: 'woven', label: 'Woven' },
            { value: 'knitted', label: 'Knitted (Sports)' },
          ]}
        />
        {typeFilter !== 'all' && (
          <span className="text-xs font-medium text-slate-500">
            Default stages: {productionTypeInfo(typeFilter).defaultUnits.map((u) => unitInfo(u).short).join(' → ')}
          </span>
        )}
      </div>

      <div className="grid grid-cols-3 gap-2 md:gap-4">
        <Stat label="Running" value={running.length} tone="text-indigo-700" />
        <Stat label="Waiting for my check" value={waiting.length} tone="text-amber-600" />
        <Stat label="Ready to send" value={ready.length} tone="text-amber-600" />
      </div>

      <div className="mt-4 flex flex-wrap gap-2">
        {visibleUnits.map((u) => (
          <span key={u.id} className="inline-flex items-center gap-1">
            <UnitTag unit={u.id} short className={atUnit(u.id) ? '' : 'opacity-60'} />
            <span className="-ml-0.5 text-xs font-bold text-slate-700">{atUnit(u.id)}</span>
          </span>
        ))}
      </div>

      <div className="mt-6 grid gap-4 lg:grid-cols-2">
        <Card title={`Waiting for my check (${waiting.length})`}>
          {waiting.length === 0 ? (
            <p className="py-4 text-center text-sm text-slate-500">Nothing to check right now 👍</p>
          ) : (
            <ul className="divide-y divide-slate-100">
              {waiting.map((p) => {
                const s = currentStep(p)!
                return (
                  <Row
                    key={p.id}
                    p={p}
                    line={
                      <span className="inline-flex flex-wrap items-center gap-1.5">
                        <span>
                          {p.no} · {unitInfo(s.unit).name} submitted
                        </span>
                        <ProductionTypeTag p={p} />
                        <JobWorkerTag step={s} />
                        <span className="text-xs font-normal whitespace-nowrap text-slate-500">{fmtDate(s.submittedAt)}</span>
                      </span>
                    }
                    button={
                      <Button full onClick={() => setCheckId(p.id)}>
                        Check
                      </Button>
                    }
                  />
                )
              })}
            </ul>
          )}
        </Card>

        <Card title={`Ready to send (${ready.length})`}>
          {ready.length === 0 ? (
            <p className="py-4 text-center text-sm text-slate-500">Nothing to send right now</p>
          ) : (
            <ul className="divide-y divide-slate-100">
              {ready.map((p) => {
                const last = [...p.steps].filter((s) => s.confirmedAt).sort((a, b) => b.confirmedAt!.localeCompare(a.confirmedAt!))[0]
                return (
                  <Row
                    key={p.id}
                    p={p}
                    line={
                      <span className="inline-flex flex-wrap items-center gap-1.5">
                        <span>
                          {p.no} · {last ? `${unitInfo(last.unit).short} confirmed` : 'Not sent yet'}
                        </span>
                        <ProductionTypeTag p={p} />
                      </span>
                    }
                    button={
                      <Button full variant="secondary" className="!border-indigo-300 !text-indigo-700" onClick={() => setSendId(p.id)}>
                        {neverSent(p) ? 'Send to a unit' : 'Send to next unit'}
                      </Button>
                    }
                  />
                )
              })}
            </ul>
          )}
        </Card>
      </div>

      {(toReturn.length > 0 || pendingWorkers.length > 0) && (
        <div className="mt-4 grid gap-4 lg:grid-cols-2">
          <Card title={`Pending at job workers (${pendingWorkers.length})`}>
            {pendingWorkers.length === 0 ? (
              <p className="py-4 text-center text-sm text-slate-500">Nothing pending at job workers</p>
            ) : (
              <ul className="divide-y divide-slate-100">
                {pendingWorkers.map((w) => (
                  <li key={w.name}>
                    <Link to={`/job-workers/${encodeURIComponent(w.name)}`} className="flex items-center justify-between gap-3 py-3 first:pt-0 last:pb-0">
                      <span className="min-w-0">
                        <span className="font-semibold text-slate-900">{w.name}</span>
                        <span className="text-slate-600"> · {num(w.pending)} pcs pending</span>
                      </span>
                      <span className={`shrink-0 text-sm font-semibold ${w.oldestPendingDays > 7 ? 'text-red-700' : 'text-slate-600'}`}>
                        {w.oldestPendingDays} day{w.oldestPendingDays === 1 ? '' : 's'}
                      </span>
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </Card>
          <Card title={`Fabric to return (${toReturn.length})`}>
            {toReturn.length === 0 ? (
              <p className="py-4 text-center text-sm text-slate-500">No balance fabric to return</p>
            ) : (
              <ul className="divide-y divide-slate-100">
                {toReturn.map((p) => (
                  <Row
                    key={p.id}
                    p={p}
                    line={
                      <span className="inline-flex flex-wrap items-center gap-1.5">
                        <span>
                          {p.no} has {qty(rawMaterial(db, p).balance, p.measure)} balance
                        </span>
                        <ProductionTypeTag p={p} />
                      </span>
                    }
                    button={
                      <Button full variant="secondary" className="!border-emerald-300 !text-emerald-800" onClick={() => setReturnId(p.id)}>
                        Return to stock
                      </Button>
                    }
                  />
                ))}
              </ul>
            )}
          </Card>
        </div>
      )}

      {running.length === 0 && (
        <div className="mt-6">
          <EmptyState title="No productions yet — tap + New Production" />
        </div>
      )}

      <div className="mt-6 md:hidden">
        <Link to="/production/new">
          <Button full size="lg">+ New Production</Button>
        </Link>
      </div>

      <CheckModal productionId={checkId} onClose={() => setCheckId(null)} />
      <SendModal productionId={sendId} onClose={() => setSendId(null)} />
      <ReturnModal productionId={returnId} onClose={() => setReturnId(null)} />
    </>
  )
}
