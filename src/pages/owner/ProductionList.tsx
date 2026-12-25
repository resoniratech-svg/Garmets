import { useState } from 'react'
import { Link, useNavigate } from 'react-router'
import { JobWorkerTag } from '../../components/Controls'
import { ProductionTypeTag, StatusBadge } from '../../components/shared'
import { ActionBar, Button, DataList, EmptyState, PageTitle, Segmented, UnitTag } from '../../components/ui'
import { costBreakdown, currentIssueNo, currentStep, cuttingEntriesOf, productionTypeOf } from '../../data/derived'
import { fmtDate, money } from '../../data/format'
import { useData } from '../../data/store'
import type { Production, ProductionType } from '../../data/types'
import { Badge } from '../../components/ui'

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
  const [typeFilter, setTypeFilter] = useState<'all' | ProductionType>('all')
  const newBtn = (
    <Link to="/production/new" className="flex-1 md:flex-none">
      <Button full>+ New Production</Button>
    </Link>
  )
  const printUrl = typeFilter === 'all' ? '/production/print' : `/production/print?type=${typeFilter}`
  const printBtn = (
    <Link to={printUrl} className="flex-1 md:flex-none">
      <Button full variant="secondary">
        🖨 Print
      </Button>
    </Link>
  )
  const perPiece = (p: Production) => {
    const c = costBreakdown(db, p)
    return c.pieces > 0 ? (
      <span className="whitespace-nowrap">
        <b className="text-slate-900">{money(c.perPiece)}</b>
        {c.wastage > 0 && <span className="block text-xs text-emerald-700">no waste: {money(c.perPieceWithoutWastage)}</span>}
        {!p.closedAt && c.wastage <= 0 && <span className="block text-xs text-amber-700">estimate</span>}
      </span>
    ) : (
      <span className="text-xs text-slate-400">After Cutting</span>
    )
  }
  const wovenCount = db.productions.filter((p) => productionTypeOf(p) === 'woven').length
  const knittedCount = db.productions.filter((p) => productionTypeOf(p) === 'knitted').length
  const rows = [...db.productions]
    .filter((p) => typeFilter === 'all' || productionTypeOf(p) === typeFilter)
    .sort((a, b) => Number(!!a.closedAt) - Number(!!b.closedAt) || b.no.localeCompare(a.no))

  return (
    <>
      <PageTitle
        title="Production"
        action={
          <div className="flex gap-2">
            {rows.length > 0 && printBtn}
            {newBtn}
          </div>
        }
      />
      {db.productions.length > 0 && (
        <div className="mb-4">
          <Segmented
            value={typeFilter}
            onChange={setTypeFilter}
            options={[
              { value: 'all', label: `All (${db.productions.length})` },
              { value: 'woven', label: `Woven (${wovenCount})` },
              { value: 'knitted', label: `Knitted (Sports) (${knittedCount})` },
            ]}
          />
        </div>
      )}
      {rows.length === 0 ? (
        <EmptyState title={db.productions.length ? 'No productions match this type' : 'No productions yet — tap + New Production'} />
      ) : (
        <DataList
          rows={rows}
          rowKey={(p) => p.id}
          onOpen={(p) => navigate(`/production/${p.id}`)}
          columns={[
            {
              label: 'Production No',
              cell: (p) => {
                const cnt = cuttingEntriesOf(p).length
                return (
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="font-semibold text-slate-900">{p.no}</span>
                    <ProductionTypeTag p={p} />
                    {cnt > 1 && <Badge tone="indigo">{cnt} cuts</Badge>}
                  </div>
                )
              },
            },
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
              <div className="mt-2 flex flex-wrap items-center justify-between gap-2">
                <span className="flex flex-wrap items-center gap-1.5">
                  <ProductionTypeTag p={p} />
                  <StatusBadge p={p} />
                </span>
                <span className="text-sm text-slate-600">{perPiece(p)}</span>
              </div>
            </>
          )}
        />
      )}
      <div className="md:hidden">
        <ActionBar>
          {rows.length > 0 && printBtn}
          {newBtn}
        </ActionBar>
      </div>
    </>
  )
}
