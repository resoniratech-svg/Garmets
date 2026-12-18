import { Link, useNavigate, useParams } from 'react-router'
import { BackLink, CheckLine } from '../../components/shared'
import { Badge, Button, Card, EmptyState, Info, PageTitle, useRun } from '../../components/ui'
import { inwardDate, inwardFabricOfPiece, inwardFabricTotals, inwardUnit, pieceAvailable, pieceStatus, pieceUsed, productionTakes } from '../../data/derived'
import { fmtDate, money, num, qty, round2 } from '../../data/format'
import { useData } from '../../data/store'

export default function InwardDetail() {
  const { id } = useParams()
  const { db, deleteInward } = useData()
  const navigate = useNavigate()
  const run = useRun()
  const inw = db.inwards.find((i) => i.id === id)
  if (!inw)
    return (
      <>
        <BackLink to="/inward" label="Inward" />
        <EmptyState title="Inward not found" />
      </>
    )

  const measure = inwardUnit(inw)
  const u = measure === 'kg' ? 'kg' : 'm'
  const summary = inwardFabricTotals(inw)
  const valueDiff = round2(summary.totalValue - (inw.billAmount || 0))
  const usedInProd = inw.pieces.some((p) => pieceUsed(p) > 0.004 || Boolean(p.usedIn))
  const handleDelete = () => {
    if (!window.confirm(`Delete inward ${inw.no} (${inw.supplier})?`)) return
    if (run(() => deleteInward(inw.id), `Inward ${inw.no} deleted`)) {
      navigate('/inward')
    }
  }

  // Map each pieceId -> productions that took from it
  const pieceUsages = (pieceId: string, legacyUsedIn?: string) => {
    const out: { id: string; no: string; qty: number }[] = []
    for (const p of db.productions) {
      const takes = productionTakes(db, p).filter((t) => t.pieceId === pieceId)
      if (takes.length) {
        out.push({ id: p.id, no: p.no, qty: round2(takes.reduce((s, t) => s + t.qty, 0)) })
      }
    }
    if (!out.length && legacyUsedIn) {
      const prod = db.productions.find((p) => p.id === legacyUsedIn)
      if (prod) out.push({ id: prod.id, no: prod.no, qty: 0 })
    }
    return out
  }

  return (
    <>
      <BackLink to="/inward" label="Inward" />
      <PageTitle
        title={inw.no}
        sub={`${inw.supplier} · GRD ${fmtDate(inwardDate(inw))}`}
        action={
          <div className="flex flex-wrap gap-2">
            <Link
              to={`/inward/${inw.id}/edit`}
              className="inline-flex min-h-11 items-center justify-center rounded-lg border border-slate-300 bg-white px-4 text-sm font-semibold text-slate-700 hover:bg-slate-50"
            >
              Edit
            </Link>
            <Button size="md" variant="danger" disabled={usedInProd} onClick={handleDelete}>
              Delete
            </Button>
            <Link
              to={`/inward/${inw.id}/packing-slip`}
              className="inline-flex min-h-11 items-center justify-center rounded-lg border border-slate-300 bg-white px-4 text-sm font-semibold text-slate-700 hover:bg-slate-50"
            >
              🖨 Packing Slip
            </Link>
          </div>
        }
      />

      <div className="mb-4 flex flex-wrap gap-2 md:hidden">
        <Link
          to={`/inward/${inw.id}/edit`}
          className="inline-flex min-h-11 flex-1 items-center justify-center rounded-lg border border-slate-300 bg-white px-4 text-sm font-semibold text-slate-700 hover:bg-slate-50"
        >
          Edit
        </Link>
        <Button size="md" variant="danger" disabled={usedInProd} className="flex-1" onClick={handleDelete}>
          Delete
        </Button>
        <Link
          to={`/inward/${inw.id}/packing-slip`}
          className="inline-flex min-h-11 flex-1 items-center justify-center rounded-lg border border-slate-300 bg-white px-4 text-sm font-semibold text-slate-700 hover:bg-slate-50"
        >
          🖨 Packing Slip
        </Link>
      </div>

      <Card title="Bill & transport details">
        <dl className="grid grid-cols-2 gap-x-4 gap-y-3 md:grid-cols-4">
          <Info label="Goods Received Date (GRD)">{fmtDate(inwardDate(inw))}</Info>
          <Info label="Inward No">{inw.no}</Info>
          <Info label="Supplier Name">{inw.supplier}</Info>
          <Info label="Supplier Location">{inw.supplierLocation ?? inw.location}</Info>
          <Info label="Transport Name">{inw.transport}</Info>
          <Info label="LR No">{inw.lrNo}</Info>
          <Info label="LOT (parcels)">{inw.lot != null ? String(inw.lot) : inw.bags}</Info>
          <Info label="Bill No">{inw.billNo}</Info>
          <Info label="Bill Date">{inw.billDate ? fmtDate(inw.billDate) : ''}</Info>
          <Info label="Bill Amount">{inw.billAmount ? money(inw.billAmount) : ''}</Info>
          <Info label="Bill Quantity">{qty(inw.billQty, measure)} ({measure === 'kg' ? 'Kgs' : 'Meters'})</Info>
          {inw.bookingDate && <Info label="Booking Date (old)">{fmtDate(inw.bookingDate)}</Info>}
        </dl>
        <div className="mt-4 flex flex-wrap items-center justify-between gap-2 rounded-lg bg-slate-50 p-3 text-sm">
          <span>
            Entered <b>{qty(summary.totalQty, measure)}</b> vs bill <b>{qty(inw.billQty, measure)}</b>
          </span>
          <CheckLine total={summary.totalQty} bill={inw.billQty} measure={measure} />
        </div>
      </Card>

      <Card title="Fabrics in this bill" className="mt-4">
        <ul className="divide-y divide-slate-100">
          {inw.fabrics.map((fab) => {
            const f = summary.byFabric.find((x) => x.fabricId === fab.id)
            const specs = [fab.colour, fab.gsm && `${fab.gsm} GSM`, fab.width && `W ${fab.width}`].filter(Boolean).join(' · ')
            return (
              <li key={fab.id} className="flex flex-wrap items-center justify-between gap-2 py-2.5 text-sm">
                <div>
                  <span className="font-semibold text-slate-900">{fab.name}</span>
                  <span className="ml-2 text-slate-500">
                    @ {money(fab.price)}/{u}
                  </span>
                  {specs && <span className="block text-xs text-slate-500">{specs}</span>}
                </div>
                {f && (
                  <div className="text-right text-slate-700">
                    {f.lumps} lump{f.lumps === 1 ? '' : 's'} · {f.rolls} roll{f.rolls === 1 ? '' : 's'} · <b>{qty(f.qty, measure)}</b> ·{' '}
                    <span className="font-semibold text-slate-900">{money(f.value)}</span>
                  </div>
                )}
              </li>
            )
          })}
        </ul>
        <div className="mt-2 flex flex-wrap items-center justify-between gap-2 border-t border-slate-200 pt-2 text-sm">
          <span className="font-semibold text-slate-800">Total Value</span>
          <span>
            <b>{money(summary.totalValue)}</b>
            {inw.billAmount > 0 && (
              <span className="ml-2 text-xs text-slate-500">
                (vs Bill {money(inw.billAmount)} · {valueDiff === 0 ? 'matched' : `${valueDiff > 0 ? '+' : '−'}${money(Math.abs(valueDiff))} info only`})
              </span>
            )}
          </span>
        </div>
      </Card>

      <Card title={`Pieces (${inw.pieces.length})`} className="mt-4">
        <ul className="divide-y divide-slate-100">
          {inw.pieces.map((p) => {
            const fab = inwardFabricOfPiece(inw, p)
            const avail = pieceAvailable(p)
            const status = pieceStatus(p)
            const usages = pieceUsages(p.id, p.usedIn)
            return (
              <li key={p.id} className="flex flex-wrap items-center gap-3 py-2.5">
                <span className="w-6 text-sm text-slate-400">{p.sno}</span>
                <span className="min-w-24 text-sm font-medium text-slate-900">{fab.name}</span>
                <span className="w-12 text-sm text-slate-600">{p.type}</span>
                <span className="flex-1 text-sm">
                  <b>{num(p.qty)}</b> {u} <span className="text-slate-500">@ {money(fab.price || p.rate)}</span>
                  {p.parcelNo && <span className="ml-2 text-xs font-medium text-indigo-700">Parcel {p.parcelNo}</span>}
                  {p.altQty && p.altMeasure && (
                    <span className="ml-2 text-xs text-slate-500">
                      ({num(p.altQty)} {p.altMeasure})
                    </span>
                  )}
                  {p.remarks && <span className="ml-2 text-xs text-slate-500">· {p.remarks}</span>}
                </span>
                <div className="flex flex-wrap items-center gap-1.5">
                  {status === 'Available' && <Badge tone="green">Available</Badge>}
                  {status === 'Partly used' && (
                    <>
                      <span className="text-xs text-slate-600">
                        {usages.map((us, i) => (
                          <span key={us.id}>
                            {i > 0 && ', '}
                            Used {qty(us.qty, measure)} in{' '}
                            <Link to={`/production/${us.id}`} className="font-semibold text-indigo-700 hover:underline">
                              {us.no}
                            </Link>
                          </span>
                        ))}{' '}
                        · <b className="text-emerald-700">{qty(avail, measure)} left</b>
                      </span>
                      <Badge tone="amber">Partly used</Badge>
                    </>
                  )}
                  {status === 'Used' && (
                    <>
                      {usages.map((us) => (
                        <Link key={us.id} to={`/production/${us.id}`}>
                          <Badge tone="grey">
                            Used{us.qty > 0 ? ` ${qty(us.qty, measure)}` : ''} in {us.no}
                          </Badge>
                        </Link>
                      ))}
                      {usages.length === 0 && <Badge tone="grey">Used</Badge>}
                    </>
                  )}
                </div>
              </li>
            )
          })}
        </ul>
      </Card>
    </>
  )
}
