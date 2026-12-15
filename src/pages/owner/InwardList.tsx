import { Link, useNavigate } from 'react-router'
import { CheckLine } from '../../components/shared'
import { ActionBar, Button, DataList, EmptyState, PageTitle } from '../../components/ui'
import { fmtDate, measureName, qty } from '../../data/format'
import { useData } from '../../data/store'
import type { Inward } from '../../data/types'

const pieceCount = (i: Inward) => {
  const l = i.pieces.filter((p) => p.type === 'Lump').length
  const r = i.pieces.length - l
  return [l && `${l} lump${l > 1 ? 's' : ''}`, r && `${r} roll${r > 1 ? 's' : ''}`].filter(Boolean).join(' · ')
}
const total = (i: Inward) => i.pieces.reduce((s, p) => s + p.qty, 0)

export default function InwardList() {
  const { db } = useData()
  const navigate = useNavigate()
  // fabric put back from productions is in Stock, not in this list
  const inwards = db.inwards.filter((i) => i.kind !== 'balanceReturn')
  const newBtn = (
    <Link to="/inward/new">
      <Button full>+ New Inward</Button>
    </Link>
  )

  return (
    <>
      <PageTitle title="Inward" sub="Fabric bought from suppliers" action={newBtn} />
      {inwards.length === 0 ? (
        <EmptyState title="No inwards yet — tap + New Inward" />
      ) : (
        <DataList
          rows={inwards}
          rowKey={(i) => i.id}
          onOpen={(i) => navigate(`/inward/${i.id}`)}
          columns={[
            { label: 'Inward No', cell: (i) => <span className="font-semibold text-slate-900">{i.no}</span> },
            { label: 'Supplier', cell: (i) => i.supplier },
            { label: 'Date', cell: (i) => fmtDate(i.date) },
            { label: 'Fabric', cell: (i) => `${i.fabric} (${measureName(i.measure)})` },
            { label: 'Pieces', cell: (i) => `${pieceCount(i)} · ${qty(total(i), i.measure)}` },
            { label: 'Check', cell: (i) => <CheckLine total={total(i)} bill={i.billQty} measure={i.measure} compact /> },
          ]}
          card={(i) => (
            <>
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <div className="font-semibold text-slate-900">{i.supplier}</div>
                  <div className="text-sm text-slate-500">
                    {i.no} · {fmtDate(i.date)}
                  </div>
                </div>
                <CheckLine total={total(i)} bill={i.billQty} measure={i.measure} compact />
              </div>
              <div className="mt-2 text-sm text-slate-700">
                {i.fabric} · {pieceCount(i)} · <span className="font-semibold">{qty(total(i), i.measure)}</span>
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
