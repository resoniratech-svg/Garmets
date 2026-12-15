import { useNavigate } from 'react-router'
import { DataList, EmptyState, Icon, PageTitle } from '../../components/ui'
import { fabricSummaries } from '../../data/derived'
import { measureName, qty } from '../../data/format'
import { useData } from '../../data/store'

export default function Stock() {
  const { db } = useData()
  const navigate = useNavigate()
  const groups = fabricSummaries(db)

  return (
    <>
      <PageTitle title="Stock" sub="Fabric received, used in productions, and remaining" />
      {groups.length === 0 ? (
        <EmptyState title="No fabric in stock" text="Add an inward to fill the stock." />
      ) : (
        <DataList
          rows={groups}
          rowKey={(g) => g.key}
          onOpen={(g) => navigate(`/stock/${encodeURIComponent(g.key)}`)}
          columns={[
            { label: 'Fabric', cell: (g) => <span className="font-semibold text-slate-900">{g.fabric}</span> },
            { label: 'Unit', cell: (g) => measureName(g.measure) },
            { label: 'Received', cell: (g) => qty(g.received, g.measure) },
            { label: 'Used', cell: (g) => <span className="text-slate-600">{qty(g.used, g.measure)}</span> },
            { label: 'Remaining', cell: (g) => <span className="font-bold text-emerald-700">{qty(g.left, g.measure)}</span> },
            { label: 'Lumps', cell: (g) => g.lumps },
            { label: 'Rolls', cell: (g) => g.rolls },
            { label: '', cell: () => <Icon name="chevron" className="text-slate-400" />, className: 'w-10' },
          ]}
          card={(g) => (
            <div className="flex items-center gap-3">
              <div className="min-w-0 flex-1">
                <div className="font-semibold text-slate-900">{g.fabric}</div>
                <div className="text-sm text-slate-500">
                  {qty(g.received, g.measure)} received · {qty(g.used, g.measure)} used
                </div>
              </div>
              <div className="text-right">
                <div className="text-lg font-bold text-emerald-700">{qty(g.left, g.measure)}</div>
                <div className="text-xs text-slate-500">remaining</div>
              </div>
              <Icon name="chevron" className="text-slate-400" />
            </div>
          )}
        />
      )}
    </>
  )
}
