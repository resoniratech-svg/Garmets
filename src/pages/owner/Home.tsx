import { useState, type ReactNode } from 'react'
import { Link, useNavigate } from 'react-router'
import { JobWorkerTag } from '../../components/Controls'
import { CheckModal, SendModal } from '../../components/OwnerModals'
import { ProductionTypeTag } from '../../components/shared'
import { Button, Card, EmptyState, PageTitle, Segmented, UnitTag } from '../../components/ui'
import { allUnits, productionTypeInfo, unitInfo } from '../../data/constants'
import {
  currentIssueNo,
  currentStep,
  cuttingLabel,
  cuttingSummary,
  cuttingsOf,
  cuttingShort,
  isNewFormat,
  isReadyToSend,
  isWaitingCheck,
  issuesOf,
  neverSent,
  partsReadyForNext,
  personLoad,
  productionTypeOf,
  sectionName,
} from '../../data/derived'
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
          {isNewFormat(p)
            ? `${p.miId} · ${cuttingsOf(p).map((c) => `${cuttingShort(c)} ${c.colour}`).join(', ') || 'no cuttings yet'}`
            : `${currentIssueNo(p)} · ${p.style.styleName} / ${p.style.styleId} · ${p.style.product}`}
        </div>
      </Link>
      <div className="sm:w-48">{button}</div>
    </li>
  )
}

/** What waits for the owner's check on a new-format production, e.g. "C1 cutting · MI212/2 Printing" */
function checksLine(p: Production): string {
  const cuts = cuttingsOf(p)
    .filter((c) => c.status === 'submitted')
    .map((c) => `${cuttingLabel(c)} cutting`)
  const iss = issuesOf(p)
    .filter((i) => i.status === 'submitted')
    .map((i) => `${i.miStage} ${sectionName(i.section)}`)
  return [...cuts, ...iss].join(' · ')
}

/** What can go on for a new-format production, e.g. "C1 Men ready · C2 not sent to cutting" */
function readyLine(p: Production): string {
  const byId = new Map(cuttingsOf(p).map((c) => [c.id, c]))
  const ready = partsReadyForNext(p).map((r) => {
    const c = byId.get(r.cuttingId)
    return `${c ? cuttingShort(c) : '?'}${r.groupName ? ` ${r.groupName}` : ''} ready`
  })
  const notSent = cuttingsOf(p)
    .filter((c) => c.status === 'notSent')
    .map((c) => `${cuttingShort(c)} not sent to cutting`)
  return [...ready, ...notSent].join(' · ')
}

export default function Home() {
  const { db } = useData()
  const navigate = useNavigate()
  const [checkId, setCheckId] = useState<string | null>(null)
  const [sendId, setSendId] = useState<string | null>(null)
  const [typeFilter, setTypeFilter] = useState<'all' | ProductionType>('all')
  const matchesType = (p: Production) => typeFilter === 'all' || productionTypeOf(p) === typeFilter
  // old-format productions are read-only; new ones list end bits left after every cutting is done
  const toReturn = db.productions.filter((p) => isNewFormat(p) && !p.closedAt && cuttingSummary(p).endBitsAvailable > 0 && matchesType(p))
  const pendingPeople = (db.people ?? [])
    .filter((x) => x.active)
    .map((x) => ({ person: x, ...personLoad(db.productions, x.id, todayISO()) }))
    .filter((x) => x.pieces > 0 || x.cuttings > 0)
    .sort((a, b) => (b.oldestDays ?? 0) - (a.oldestDays ?? 0))

  const running = db.productions.filter((p) => !p.closedAt && matchesType(p))
  // old-format productions are read-only, so they never ask for a check or a send here
  const oldRunning = running.filter((p) => !isNewFormat(p))
  const waiting = running.filter((p) => isNewFormat(p) && isWaitingCheck(p))
  const ready = running.filter((p) => isNewFormat(p) && isReadyToSend(p))
  const atUnit = (u: string) =>
    running.filter((p) =>
      isNewFormat(p)
        ? issuesOf(p).some((i) => i.section === u && i.status !== 'confirmed') ||
          (u === 'cutting' && cuttingsOf(p).some((c) => ['sent', 'received', 'sentBack'].includes(c.status)))
        : p.current === u,
    ).length
  const unitList = allUnits(db)
  const visibleUnits = typeFilter === 'all' ? unitList : unitList.filter((u) => productionTypeInfo(typeFilter).defaultUnits.includes(u.id) || atUnit(u.id) > 0)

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

      {oldRunning.length > 0 && (
        <p className="mt-3 text-sm text-slate-500">
          {oldRunning.length} running production{oldRunning.length === 1 ? ' is' : 's are'} in the old format (read-only) and not listed below.{' '}
          <Link to="/production" className="font-medium text-indigo-700">
            See all productions
          </Link>
        </p>
      )}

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
                if (isNewFormat(p))
                  return (
                    <Row
                      key={p.id}
                      p={p}
                      line={
                        <span className="inline-flex flex-wrap items-center gap-1.5">
                          <span>
                            {p.no} · {checksLine(p)}
                          </span>
                          <ProductionTypeTag p={p} />
                        </span>
                      }
                      button={
                        <Button full onClick={() => navigate(`/production/${p.id}`)}>
                          Check
                        </Button>
                      }
                    />
                  )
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
                      <Button
                        full
                        onClick={() => {
                          setCheckId(p.id)
                          setTimeout(() => document.getElementById('inline-check-panel')?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 50)
                        }}
                      >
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
                if (isNewFormat(p)) {
                  const hasReady = partsReadyForNext(p).length > 0
                  return (
                    <Row
                      key={p.id}
                      p={p}
                      line={
                        <span className="inline-flex flex-wrap items-center gap-1.5">
                          <span>
                            {p.no} · {readyLine(p)}
                          </span>
                          <ProductionTypeTag p={p} />
                        </span>
                      }
                      button={
                        <Button full variant="secondary" className="!border-indigo-300 !text-indigo-700" onClick={() => navigate(`/production/${p.id}`)}>
                          {hasReady ? 'Send to next section' : 'Send to cutting'}
                        </Button>
                      }
                    />
                  )
                }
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

      {(toReturn.length > 0 || pendingPeople.length > 0) && (
        <div className="mt-4 grid gap-4 lg:grid-cols-2">
          <Card title={`Pending with people (${pendingPeople.length})`}>
            {pendingPeople.length === 0 ? (
              <p className="py-4 text-center text-sm text-slate-500">Nothing pending with anyone</p>
            ) : (
              <ul className="divide-y divide-slate-100">
                {pendingPeople.map((w) => (
                  <li key={w.person.id}>
                    <Link to="/people" className="flex items-center justify-between gap-3 py-3 first:pt-0 last:pb-0">
                      <span className="min-w-0">
                        <span className="font-semibold text-slate-900">{w.person.name}</span>
                        <span className="text-slate-600">
                          {w.pieces > 0 && ` · ${num(w.pieces)} pcs pending`}
                          {w.cuttings > 0 && ` · ${w.cuttings} cutting${w.cuttings === 1 ? '' : 's'} to cut`}
                        </span>
                      </span>
                      <span className={`shrink-0 text-sm font-semibold ${(w.oldestDays ?? 0) > 7 ? 'text-red-700' : 'text-slate-600'}`}>
                        {w.oldestDays ?? 0} day{w.oldestDays === 1 ? '' : 's'}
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
                          {p.no} has {qty(cuttingSummary(p).endBitsAvailable, p.measure)} end bits
                        </span>
                        <ProductionTypeTag p={p} />
                      </span>
                    }
                    button={
                      <Button full variant="secondary" className="!border-emerald-300 !text-emerald-800" onClick={() => navigate(`/production/${p.id}`)}>
                        Cut or return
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

      {checkId && (
        <div id="inline-check-panel" className="mt-6 scroll-mt-4">
          <CheckModal inline productionId={checkId} onClose={() => setCheckId(null)} />
        </div>
      )}

      <SendModal productionId={sendId} onClose={() => setSendId(null)} />
    </>
  )
}
