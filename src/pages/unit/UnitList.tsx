import { useNavigate } from 'react-router'
import { JobWorkerTag } from '../../components/Controls'
import { ProductionTypeTag } from '../../components/shared'
import { Badge, Button, DataList, EmptyState, PageTitle } from '../../components/ui'
import { stepOf } from '../../data/derived'
import { fmtDate } from '../../data/format'
import { useData } from '../../data/store'
import type { Production, Step, UnitId } from '../../data/types'

type Tab = 'new' | 'working' | 'done'

const TITLES: Record<Tab, { title: string; sub: string; empty: string }> = {
  new: { title: 'New', sub: 'Work sent to you. Open it, check the materials, then tap Received.', empty: 'No new work right now' },
  working: { title: 'Working', sub: 'Fill the form and Submit when the work is done.', empty: 'Nothing in progress' },
  done: { title: 'Done', sub: 'Work you have submitted.', empty: 'Nothing submitted yet' },
}

function doneStatus(p: Production, s: Step) {
  if (p.closedAt) return <Badge tone="green">Closed</Badge>
  if (s.status === 'confirmed') return <Badge tone="green">Confirmed ✓</Badge>
  return <Badge tone="amber">Waiting for owner</Badge>
}

export default function UnitList({ tab }: { tab: Tab }) {
  const { db, user } = useData()
  const navigate = useNavigate()
  const unit = user!.role as UnitId

  const rows = db.productions
    .map((p) => ({ p, s: stepOf(p, unit) }))
    .filter((r): r is { p: Production; s: Step } => {
      const { p, s } = r
      if (!s) return false
      if (tab === 'new') return !p.closedAt && p.current === unit && s.status === 'sent'
      if (tab === 'working') return !p.closedAt && p.current === unit && s.status === 'received'
      return s.status === 'submitted' || s.status === 'confirmed'
    })
    .sort((a, b) => (b.s.submittedAt ?? b.s.sentAt ?? '').localeCompare(a.s.submittedAt ?? a.s.sentAt ?? ''))

  const t = TITLES[tab]
  const open = (r: { p: Production }) => navigate(`/u/p/${r.p.id}`)
  const dateOf = (s: Step) => (tab === 'done' ? `Submitted ${fmtDate(s.submittedAt)}` : `Sent ${fmtDate(s.sentAt)}`)

  return (
    <>
      <PageTitle title={t.title} sub={t.sub} />
      {rows.length === 0 ? (
        <EmptyState title={t.empty} text={tab === 'new' ? 'New work from the owner will show up here.' : undefined} />
      ) : (
        <DataList
          rows={rows}
          rowKey={(r) => r.p.id}
          onOpen={open}
          columns={[
            {
              label: 'Production No',
              cell: ({ p }) => (
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="font-semibold text-slate-900">{p.no}</span>
                  <ProductionTypeTag p={p} />
                </div>
              ),
            },
            { label: 'MI No (stage)', cell: ({ s }) => <span className="font-medium text-indigo-700">{s.issueNo}</span> },
            {
              label: 'Style',
              cell: ({ p, s }) => (
                <>
                  {p.style.styleName} / {p.style.styleId}
                  <span className="block text-xs text-slate-500">{p.style.product}</span>
                  <JobWorkerTag step={s} className="mt-1" />
                  {s.note && tab === 'working' && (
                    <span className="mt-1 block max-w-xs text-xs text-red-700">
                      <b>Sent back:</b> {s.note}
                    </span>
                  )}
                </>
              ),
            },
            { label: 'Gender · Model · Sleeves', cell: ({ p }) => [p.style.gender, p.style.model, p.style.sleeves].filter(Boolean).join(' · ') },
            { label: 'Fabric', cell: ({ p }) => p.style.fabric },
            { label: 'Date', cell: ({ s }) => dateOf(s) },
            {
              label: tab === 'done' ? 'Status' : '',
              cell: ({ p, s }) =>
                tab === 'done' ? (
                  doneStatus(p, s)
                ) : s.note ? (
                  <Badge tone="red">Sent back</Badge>
                ) : (
                  <Button className="min-h-9">Open</Button>
                ),
            },
          ]}
          card={({ p, s }) => (
            <>
              <div className="flex items-center justify-between gap-2">
                <span className="flex flex-wrap items-center gap-1.5 text-lg font-bold text-slate-900">
                  <span>
                    {p.no} <span className="text-sm font-medium text-indigo-700">· {s.issueNo}</span>
                  </span>
                  <ProductionTypeTag p={p} />
                </span>
                <span className="text-xs text-slate-500">{dateOf(s)}</span>
              </div>
              <div className="mt-1 font-medium text-slate-800">
                {p.style.styleName} / {p.style.styleId} · {p.style.product}
              </div>
              <JobWorkerTag step={s} className="mt-1" />
              <div className="mt-0.5 text-sm text-slate-500">
                {[p.style.gender, p.style.model, p.style.sleeves && `${p.style.sleeves} sleeves`, p.style.fabric].filter(Boolean).join(' · ')}
              </div>
              {s.note && tab === 'working' && (
                <p className="mt-2 rounded-lg bg-red-50 p-2 text-sm text-red-700">
                  <b>Sent back:</b> {s.note}
                </p>
              )}
              <div className="mt-3">{tab === 'done' ? doneStatus(p, s) : <Button full>Open</Button>}</div>
            </>
          )}
        />
      )}
    </>
  )
}
