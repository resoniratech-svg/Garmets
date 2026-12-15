import { Link, useNavigate } from 'react-router'
import { JobWorkerTag } from '../../components/Controls'
import { StatusBadge } from '../../components/shared'
import { ActionBar, Button, DataList, EmptyState, PageTitle, UnitTag } from '../../components/ui'
import { costBreakdown, currentIssueNo, currentStep } from '../../data/derived'
import { fmtDate, money } from '../../data/format'
import { useData } from '../../data/store'
import type { Production } from '../../data/types'

const nowAt = (p: Production) =>
  p.current ? (
    <span className="inline-flex flex-wrap gap-1">
      <UnitTag unit={p.current} short />
      <JobWorkerTag step={currentStep(p)} />
    </span>
  ) : (
    <span className="text-slate-400">—</span>
  )

export default function ProductionList() {
  const { db } = useData()
  const navigate = useNavigate()
  const newBtn = (
    <Link to="/productions/new">
      <Button full>+ New Production</Button>
    </Link>
  )
  const perPiece = (p: Production) => {
    const c = costBreakdown(db, p)
    return c.finalPieces > 0 ? (
      <span className="whitespace-nowrap">
        <b className="text-slate-900">{money(c.perPiece)}</b>
        {!p.closedAt && <span className="block text-xs text-amber-700">estimate</span>}
      </span>
    ) : (
      <span className="text-slate-400">—</span>
    )
  }
  const rows = [...db.productions].sort((a, b) => Number(!!a.closedAt) - Number(!!b.closedAt) || b.no.localeCompare(a.no))

  return (
    <>
      <PageTitle title="Productions" action={newBtn} />
      {rows.length === 0 ? (
        <EmptyState title="No productions yet — tap + New Production" />
      ) : (
        <DataList
          rows={rows}
          rowKey={(p) => p.id}
          onOpen={(p) => navigate(`/productions/${p.id}`)}
          columns={[
            { label: 'Production No', cell: (p) => <span className="font-semibold text-slate-900">{p.no}</span> },
            {
              label: 'Style',
              cell: (p) => (
                <>
                  {p.style.styleName} / {p.style.styleId}
                  <span className="block text-xs text-slate-500">{p.style.product}</span>
                </>
              ),
            },
            {
              label: 'MI ID · Stage',
              cell: (p) => (
                <>
                  <span className="font-medium text-slate-900">{p.miId}</span>
                  {currentIssueNo(p) !== p.miId && <span className="block text-xs font-semibold text-indigo-700">{currentIssueNo(p)}</span>}
                </>
              ),
            },
            { label: 'Created', cell: (p) => fmtDate(p.createdAt) },
            { label: 'Now at', cell: nowAt },
            { label: 'Status', cell: (p) => <StatusBadge p={p} /> },
            { label: '₹/pc', cell: perPiece, className: 'text-right' },
          ]}
          card={(p) => (
            <>
              <div className="flex items-center justify-between gap-2">
                <span className="font-bold text-slate-900">
                  {p.no} <span className="text-sm font-medium text-indigo-700">· {currentIssueNo(p)}</span>
                </span>
                {nowAt(p)}
              </div>
              <div className="mt-1 text-sm text-slate-600">
                {p.style.styleName} / {p.style.styleId} · {p.style.product}
              </div>
              <div className="mt-2 flex items-center justify-between gap-2">
                <StatusBadge p={p} />
                <span className="text-sm text-slate-600">{perPiece(p)}</span>
              </div>
            </>
          )}
        />
      )}
      <div className="md:hidden">
        <ActionBar>{newBtn}</ActionBar>
      </div>
    </>
  )
}
