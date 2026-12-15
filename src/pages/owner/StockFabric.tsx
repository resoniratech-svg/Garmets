import { useNavigate, useParams } from 'react-router'
import { BackLink, StatusBadge } from '../../components/shared'
import { Card, DataList, EmptyState, PageTitle } from '../../components/ui'
import { fabricSummaries, stockKey } from '../../data/derived'
import { fmtDate, money, qty } from '../../data/format'
import { useData } from '../../data/store'

export default function StockFabric() {
  const { key = '' } = useParams()
  const { db } = useData()
  const navigate = useNavigate()
  const g = fabricSummaries(db).find((x) => x.key === key)
  const rows = db.inwards.flatMap((inw) =>
    stockKey(inw.fabric, inw.measure) === key ? inw.pieces.filter((p) => !p.usedIn).map((piece) => ({ inw, piece })) : [],
  )

  if (!g)
    return (
      <>
        <BackLink to="/stock" label="Stock" />
        <EmptyState title="Fabric not found" />
      </>
    )

  return (
    <>
      <BackLink to="/stock" label="Stock" />
      <PageTitle title={g.fabric} sub={`${qty(g.received, g.measure)} received · ${qty(g.used, g.measure)} used · ${qty(g.left, g.measure)} remaining`} />

      <div className="mb-4 grid grid-cols-3 gap-2 text-center sm:gap-4">
        <div className="rounded-xl border border-slate-200 bg-white p-3">
          <p className="text-xs text-slate-500">Received</p>
          <p className="mt-1 text-xl font-bold text-slate-900">{qty(g.received, g.measure)}</p>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-3">
          <p className="text-xs text-slate-500">Used in productions</p>
          <p className="mt-1 text-xl font-bold text-slate-700">{qty(g.used, g.measure)}</p>
        </div>
        <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-3">
          <p className="text-xs text-emerald-700">Remaining</p>
          <p className="mt-1 text-xl font-bold text-emerald-700">{qty(g.left, g.measure)}</p>
        </div>
      </div>

      <Card title={`Production history (${g.uses.length})`} className="mb-4">
        {g.uses.length === 0 ? (
          <p className="text-sm text-slate-500">No production has used this fabric yet.</p>
        ) : (
          <DataList
            rows={g.uses}
            rowKey={(u) => u.production.id}
            onOpen={(u) => navigate(`/productions/${u.production.id}`)}
            columns={[
              { label: 'Date', cell: (u) => fmtDate(u.production.createdAt) },
              { label: 'Production No', cell: (u) => <span className="font-medium text-slate-900">{u.production.no}</span> },
              { label: 'MI ID', cell: (u) => u.production.miId },
              { label: 'Style', cell: (u) => `${u.production.style.styleName} / ${u.production.style.styleId}` },
              { label: 'Pieces', cell: (u) => u.pieces },
              { label: 'Consumed', cell: (u) => <b>{qty(u.qty, g.measure)}</b> },
              { label: 'Status', cell: (u) => <StatusBadge p={u.production} /> },
            ]}
            card={(u) => (
              <div className="flex items-center justify-between gap-3">
                <div className="min-w-0">
                  <div className="font-semibold text-slate-900">
                    {u.production.no} · {u.production.miId}
                  </div>
                  <div className="text-sm text-slate-500">
                    {fmtDate(u.production.createdAt)} · {u.production.style.styleName} · {u.pieces} pieces
                  </div>
                </div>
                <div className="text-right font-bold">{qty(u.qty, g.measure)}</div>
              </div>
            )}
          />
        )}
      </Card>

      <Card title={`In stock (${rows.length} pieces)`}>
        {rows.length === 0 ? (
          <p className="text-sm text-slate-500">All of this fabric has been used.</p>
        ) : (
          <DataList
            rows={rows}
            rowKey={(r) => r.piece.id}
            columns={[
              { label: 'Inward No', cell: (r) => r.inw.no },
              { label: 'Supplier', cell: (r) => r.inw.supplier },
              { label: 'Type', cell: (r) => r.piece.type },
              { label: 'Qty', cell: (r) => <b>{qty(r.piece.qty, r.inw.measure)}</b> },
              { label: 'Rate', cell: (r) => money(r.piece.rate) },
            ]}
            card={(r) => (
              <div className="flex items-center justify-between gap-3">
                <div className="min-w-0">
                  <div className="font-semibold text-slate-900">{r.inw.supplier}</div>
                  <div className="text-sm text-slate-500">
                    {r.inw.no} · {r.piece.type}
                  </div>
                </div>
                <div className="text-right">
                  <div className="font-bold">{qty(r.piece.qty, r.inw.measure)}</div>
                  <div className="text-sm text-slate-500">@ {money(r.piece.rate)}</div>
                </div>
              </div>
            )}
          />
        )}
      </Card>
    </>
  )
}
