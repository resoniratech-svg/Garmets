import { useNavigate, useParams } from 'react-router'
import { BackLink, StatusBadge } from '../../components/shared'
import { Badge, Card, DataList, EmptyState, PageTitle } from '../../components/ui'
import { fabricSummaries, inwardFabricOfPiece, pieceAvailable, pieceCode, pieceUnit, pieceUsed, stockKey } from '../../data/derived'
import { fmtDate, money, qty } from '../../data/format'
import { useData } from '../../data/store'

export default function StockFabric() {
  const { key = '' } = useParams()
  const { db } = useData()
  const navigate = useNavigate()
  const g = fabricSummaries(db).find((x) => x.key === key)
  const rows = db.inwards.flatMap((inw) => {
    return inw.pieces
      .filter((pc) => stockKey(inwardFabricOfPiece(inw, pc).name, pieceUnit(inw, pc)) === key && pieceAvailable(pc) > 0.004)
      .map((piece) => ({ inw, piece, avail: pieceAvailable(piece), used: pieceUsed(piece), measure: pieceUnit(inw, piece) }))
  })

  if (!g)
    return (
      <>
        <BackLink to="/fabric-master" label="Fabric Master (Stock)" />
        <EmptyState title="Fabric not found" />
      </>
    )

  return (
    <>
      <BackLink to="/fabric-master" label="Fabric Master (Stock)" />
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
            onOpen={(u) => navigate(`/production/${u.production.id}`)}
            columns={[
              { label: 'Date', cell: (u) => fmtDate(u.production.createdAt) },
              { label: 'Production No', cell: (u) => <span className="font-medium text-slate-900">{u.production.no}</span> },
              { label: 'MI ID', cell: (u) => u.production.miId },
              { label: 'Style', cell: (u) => `${u.production.style.styleName} / ${u.production.style.styleId}` },
              { label: 'Pieces', cell: (u) => u.pieces },
              { label: 'Taken', cell: (u) => <b>{qty(u.qty, g.measure)}</b> },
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
              { label: 'ID', cell: (r) => <span className="font-mono text-xs font-semibold text-indigo-700">{pieceCode(r.inw, r.piece)}</span> },
              { label: 'Inward No', cell: (r) => r.inw.no },
              { label: 'Supplier', cell: (r) => r.inw.supplier },
              { label: 'Bale / Parcel', cell: (r) => (r.piece.parcelNo ? `Bale No. ${r.piece.parcelNo}` : '—') },
              { label: 'Type', cell: (r) => r.piece.type },
              {
                label: 'Available',
                cell: (r) => (
                  <div className="flex flex-wrap items-center gap-2">
                    <b className="text-emerald-700">{qty(r.avail, r.measure)}</b>
                    {r.used > 0.004 && (
                      <>
                        <span className="text-xs text-slate-500">(of {qty(r.piece.qty, r.measure)})</span>
                        <Badge tone="amber">Partly used</Badge>
                      </>
                    )}
                  </div>
                ),
              },
              { label: 'Rate', cell: (r) => money(r.piece.rate) },
              { label: 'Remarks', cell: (r) => <span className="text-slate-600">{r.piece.remarks || '—'}</span> },
            ]}
            card={(r) => (
              <div className="flex items-center justify-between gap-3">
                <div className="min-w-0">
                  <div className="font-semibold text-slate-900">{r.inw.supplier}</div>
                  <div className="text-sm text-slate-500">
                    {r.inw.no} · {r.piece.type}
                    {r.piece.remarks && ` · ${r.piece.remarks}`}
                  </div>
                  {r.used > 0.004 && (
                    <div className="mt-1">
                      <Badge tone="amber">Partly used · {qty(r.used, r.measure)} taken</Badge>
                    </div>
                  )}
                </div>
                <div className="text-right">
                  <div className="font-bold text-emerald-700">{qty(r.avail, r.measure)}</div>
                  {r.used > 0.004 && <div className="text-xs text-slate-500">of {qty(r.piece.qty, r.measure)}</div>}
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
