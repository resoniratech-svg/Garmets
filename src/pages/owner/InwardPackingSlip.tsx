import { Link, useParams } from 'react-router'
import { Button } from '../../components/ui'
import { COMPANY } from '../../data/constants'
import { inwardDate, inwardFabricOfPiece, inwardFabricTotals, inwardUnit } from '../../data/derived'
import { fmtDate, money, num, qty } from '../../data/format'
import { useData } from '../../data/store'

export default function InwardPackingSlip() {
  const { id } = useParams()
  const { db } = useData()
  const inw = db.inwards.find((i) => i.id === id)

  if (!inw)
    return (
      <div className="p-6">
        <Link to="/inward" className="font-semibold text-indigo-700">
          ‹ Inward
        </Link>
        <p className="mt-4">Inward not found.</p>
      </div>
    )

  const measure = inwardUnit(inw)
  const qtyColLabel = measure === 'kg' ? 'Kgs' : 'Meters'
  const summary = inwardFabricTotals(inw)
  const cell = 'border border-slate-800 px-2 py-1.5 text-sm'

  return (
    <div className="min-h-dvh bg-slate-100 print:bg-white">
      <div className="border-b border-slate-200 bg-white print:hidden">
        <div className="mx-auto flex max-w-4xl items-center justify-between gap-3 px-4 py-3">
          <Link to={`/inward/${inw.id}`} className="inline-flex min-h-11 items-center text-sm font-semibold text-indigo-700">
            ‹ {inw.no}
          </Link>
          <Button onClick={() => window.print()}>🖨 Print Packing Slip</Button>
        </div>
      </div>

      <div className="mx-auto my-4 max-w-4xl bg-white p-6 text-sm text-black shadow-sm print:my-0 print:max-w-none print:p-0 print:shadow-none">
        {/* Header */}
        <div className="flex items-start justify-between border-b-2 border-black pb-3">
          <div>
            <p className="text-xl font-bold">{COMPANY.name}</p>
            <p className="text-xs text-slate-700">{COMPANY.address.join(', ')}</p>
          </div>
          <div className="text-right">
            <p className="text-lg font-bold tracking-wide uppercase">PACKING SLIP</p>
            <p className="font-semibold">{inw.no}</p>
          </div>
        </div>

        <dl className="mt-3 grid grid-cols-2 gap-x-6 gap-y-1.5 border border-slate-800 p-3 text-xs sm:grid-cols-4">
          <div>
            <dt className="font-semibold uppercase text-slate-600">GRD</dt>
            <dd className="font-semibold">{fmtDate(inwardDate(inw))}</dd>
          </div>
          <div>
            <dt className="font-semibold uppercase text-slate-600">Inward No</dt>
            <dd className="font-semibold">{inw.no}</dd>
          </div>
          <div>
            <dt className="font-semibold uppercase text-slate-600">Supplier Name</dt>
            <dd className="font-semibold">{inw.supplier}</dd>
          </div>
          <div>
            <dt className="font-semibold uppercase text-slate-600">Supplier Location</dt>
            <dd>{inw.supplierLocation ?? inw.location ?? '—'}</dd>
          </div>
          <div>
            <dt className="font-semibold uppercase text-slate-600">Transport Name</dt>
            <dd>{inw.transport || '—'}</dd>
          </div>
          <div>
            <dt className="font-semibold uppercase text-slate-600">LR No</dt>
            <dd>{inw.lrNo || '—'}</dd>
          </div>
          <div>
            <dt className="font-semibold uppercase text-slate-600">LOT (parcels)</dt>
            <dd>{inw.lot != null ? inw.lot : inw.bags || '—'}</dd>
          </div>
          <div>
            <dt className="font-semibold uppercase text-slate-600">Bill No</dt>
            <dd>{inw.billNo || '—'}</dd>
          </div>
          <div>
            <dt className="font-semibold uppercase text-slate-600">Bill Date</dt>
            <dd>{inw.billDate ? fmtDate(inw.billDate) : '—'}</dd>
          </div>
          <div>
            <dt className="font-semibold uppercase text-slate-600">Bill Amount</dt>
            <dd>{inw.billAmount ? money(inw.billAmount) : '—'}</dd>
          </div>
          <div>
            <dt className="font-semibold uppercase text-slate-600">Bill Quantity</dt>
            <dd className="font-semibold">{qty(inw.billQty, measure)}</dd>
          </div>
        </dl>

        {/* Pieces Table (thead repeats on page breaks) */}
        <table className="mt-4 w-full border-collapse">
          <thead>
            <tr className="bg-slate-100 print:bg-slate-100">
              <th className={`${cell} w-14 text-center font-bold`}>Sl No</th>
              <th className={`${cell} text-left font-bold`}>Particular</th>
              <th className={`${cell} w-20 text-left font-bold`}>Parcel</th>
              <th className={`${cell} w-24 text-left font-bold`}>Lump / Roll</th>
              <th className={`${cell} w-24 text-right font-bold`}>{qtyColLabel}</th>
              <th className={`${cell} text-left font-bold`}>Remarks</th>
            </tr>
          </thead>
          <tbody>
            {inw.pieces.map((pc) => {
              const fab = inwardFabricOfPiece(inw, pc)
              return (
                <tr key={pc.id} className="break-inside-avoid">
                  <td className={`${cell} text-center`}>{pc.sno}</td>
                  <td className={`${cell} font-medium`}>
                    {fab.name}
                    {(fab.colour || fab.gsm || fab.width) && (
                      <span className="block text-[11px] font-normal text-slate-600">
                        {[fab.colour, fab.gsm && `${fab.gsm} GSM`, fab.width].filter(Boolean).join(' · ')}
                      </span>
                    )}
                  </td>
                  <td className={cell}>{pc.parcelNo || '—'}</td>
                  <td className={cell}>{pc.type}</td>
                  <td className={`${cell} text-right font-semibold`}>
                    {num(pc.qty)}
                    {pc.altQty && pc.altMeasure && (
                      <span className="block text-[10px] font-normal text-slate-600">
                        ({num(pc.altQty)} {pc.altMeasure})
                      </span>
                    )}
                  </td>
                  <td className={cell}>{pc.remarks ?? ''}</td>
                </tr>
              )
            })}
          </tbody>
        </table>

        {/* Totals under the table */}
        <div className="mt-4 break-inside-avoid border border-slate-800 p-3">
          <p className="mb-1.5 text-xs font-bold uppercase text-slate-700">Totals</p>
          <ul className="space-y-1 text-xs">
            {summary.byFabric.map((f) => (
              <li key={f.fabricId} className="flex items-baseline justify-between gap-3">
                <span>
                  <b>{f.name}</b> ({f.lumps} lump{f.lumps === 1 ? '' : 's'} · {f.rolls} roll{f.rolls === 1 ? '' : 's'} · {f.pieces} pcs)
                </span>
                <span className="shrink-0 font-bold whitespace-nowrap">{qty(f.qty, measure)}</span>
              </li>
            ))}
          </ul>
          <div className="mt-2 flex items-baseline justify-between gap-3 border-t border-slate-400 pt-2 text-sm font-bold">
            <span>
              Grand Total ({summary.pieces} pieces · {summary.lumps} lumps · {summary.rolls} rolls)
            </span>
            <span className="shrink-0 whitespace-nowrap">{qty(summary.totalQty, measure)}</span>
          </div>
        </div>

        {/* Footer */}
        <div className="mt-10 grid break-inside-avoid grid-cols-2 gap-12 pt-4">
          <div>
            <div className="border-b border-black pb-8" />
            <p className="mt-1 text-xs font-semibold">Received by</p>
          </div>
          <div>
            <div className="border-b border-black pb-8" />
            <p className="mt-1 text-xs font-semibold">Checked by</p>
          </div>
        </div>
      </div>
    </div>
  )
}
