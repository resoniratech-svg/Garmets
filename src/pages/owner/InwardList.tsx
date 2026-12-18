import { Link, useNavigate } from 'react-router'
import { CheckLine } from '../../components/shared'
import { ActionBar, Button, DataList, EmptyState, PageTitle } from '../../components/ui'
import { inwardDate, inwardFabricTotals, inwardUnit } from '../../data/derived'
import { fmtDate, qty } from '../../data/format'
import { useData } from '../../data/store'
import type { Inward } from '../../data/types'

const pieceCount = (i: Inward) => {
  const l = i.pieces.filter((p) => p.type === 'Lump').length
  const r = i.pieces.length - l
  return [l && `${l} lump${l > 1 ? 's' : ''}`, r && `${r} roll${r > 1 ? 's' : ''}`].filter(Boolean).join(' · ')
}
const total = (i: Inward) => i.pieces.reduce((s, p) => s + p.qty, 0)
const fabricNames = (i: Inward) => {
  const names = (i.fabrics ?? []).map((f) => f.name).filter(Boolean)
  return names.length ? names.join(', ') : i.fabric || '—'
}

export default function InwardList() {
  const { db } = useData()
  const navigate = useNavigate()
  // fabric put back from productions is in Fabric Master (Stock), not in this list
  const inwards = db.inwards.filter((i) => i.kind !== 'balanceReturn')
  const newBtn = (
    <Link to="/inward/new" className="flex-1 md:flex-none">
      <Button full>+ New Inward</Button>
    </Link>
  )
  const printBtn = (
    <Link to="/inward/print" className="flex-1 md:flex-none">
      <Button full variant="secondary">
        🖨 Print
      </Button>
    </Link>
  )

  return (
    <>
      <PageTitle
        title="Inward"
        sub="Fabric bought from suppliers"
        action={
          <div className="flex gap-2">
            {inwards.length > 0 && printBtn}
            {newBtn}
          </div>
        }
      />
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
            { label: 'GRD', cell: (i) => fmtDate(inwardDate(i)) },
            {
              label: 'Fabrics',
              cell: (i) => {
                const u = inwardUnit(i)
                return `${fabricNames(i)} (${u === 'kg' ? 'Kgs' : 'Meters'})`
              },
            },
            {
              label: 'Pieces',
              cell: (i) => {
                const u = inwardUnit(i)
                const sum = inwardFabricTotals(i)
                return `${pieceCount(i)} · ${qty(sum.totalQty, u)}`
              },
            },
            { label: 'Check', cell: (i) => <CheckLine total={total(i)} bill={i.billQty} measure={inwardUnit(i)} compact /> },
          ]}
          card={(i) => {
            const u = inwardUnit(i)
            return (
              <>
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="font-semibold text-slate-900">{i.supplier}</div>
                    <div className="text-sm text-slate-500">
                      {i.no} · GRD {fmtDate(inwardDate(i))}
                    </div>
                  </div>
                  <CheckLine total={total(i)} bill={i.billQty} measure={u} compact />
                </div>
                <div className="mt-2 text-sm text-slate-700">
                  {fabricNames(i)} · {pieceCount(i)} · <span className="font-semibold">{qty(total(i), u)}</span>
                </div>
              </>
            )
          }}
        />
      )}
      <div className="md:hidden">
        <ActionBar>
          {inwards.length > 0 && printBtn}
          {newBtn}
        </ActionBar>
      </div>
    </>
  )
}
