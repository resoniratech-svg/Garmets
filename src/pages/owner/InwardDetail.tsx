import { Link, useParams } from 'react-router'
import { BackLink, CheckLine } from '../../components/shared'
import { Badge, Card, EmptyState, Info, PageTitle } from '../../components/ui'
import { fmtDate, measureName, money, num, qty } from '../../data/format'
import { useData } from '../../data/store'

export default function InwardDetail() {
  const { id } = useParams()
  const { db } = useData()
  const inw = db.inwards.find((i) => i.id === id)
  if (!inw)
    return (
      <>
        <BackLink to="/inward" label="Inward" />
        <EmptyState title="Inward not found" />
      </>
    )

  const total = inw.pieces.reduce((s, p) => s + p.qty, 0)
  const u = inw.measure === 'kg' ? 'kg' : 'm'
  const prodNo = (pid?: string) => db.productions.find((p) => p.id === pid)

  return (
    <>
      <BackLink to="/inward" label="Inward" />
      <PageTitle title={inw.no} sub={`${inw.supplier} · ${fmtDate(inw.date)}`} />

      <Card title="Bill">
        <dl className="grid grid-cols-2 gap-x-4 gap-y-3 md:grid-cols-4">
          <Info label="Supplier">{inw.supplier}</Info>
          <Info label="Bill No">{inw.billNo}</Info>
          <Info label="Bill Date">{fmtDate(inw.billDate)}</Info>
          <Info label="Fabric">{inw.fabric}</Info>
          <Info label="Unit">{measureName(inw.measure)}</Info>
          <Info label="Bill Qty">{qty(inw.billQty, inw.measure)}</Info>
          <Info label={`Rate (₹ per ${u})`}>{money(inw.rate)}</Info>
          <Info label="Bill Amount">{money(inw.billAmount)}</Info>
        </dl>
        <div className="mt-4 flex flex-wrap items-center gap-2 rounded-lg bg-slate-50 p-3 text-sm">
          Entered <b>{qty(total, inw.measure)}</b> vs bill <b>{qty(inw.billQty, inw.measure)}</b>
          <CheckLine total={total} bill={inw.billQty} measure={inw.measure} />
        </div>
      </Card>

      <Card title="Transport" className="mt-4">
        <dl className="grid grid-cols-2 gap-x-4 gap-y-3 md:grid-cols-5">
          <Info label="LR No">{inw.lrNo}</Info>
          <Info label="Transport Name">{inw.transport}</Info>
          <Info label="Location">{inw.location}</Info>
          <Info label="Booking Date">{inw.bookingDate ? fmtDate(inw.bookingDate) : ''}</Info>
          <Info label="No. of Bags (parcels)">{inw.bags}</Info>
        </dl>
      </Card>

      <Card title={`Pieces (${inw.pieces.length})`} className="mt-4">
        <ul className="divide-y divide-slate-100">
          {inw.pieces.map((p) => {
            const prod = prodNo(p.usedIn)
            return (
              <li key={p.id} className="flex items-center gap-3 py-2.5">
                <span className="w-7 text-sm text-slate-400">{p.sno}</span>
                <span className="w-12 text-sm font-medium">{p.type}</span>
                <span className="flex-1 text-sm">
                  <b>{num(p.qty)}</b> {u} <span className="text-slate-500">@ {money(p.rate)}</span>
                </span>
                {prod ? (
                  <Link to={`/productions/${prod.id}`}>
                    <Badge tone="grey">Used in {prod.no}</Badge>
                  </Link>
                ) : (
                  <Badge tone="green">Available</Badge>
                )}
              </li>
            )
          })}
        </ul>
      </Card>
    </>
  )
}
