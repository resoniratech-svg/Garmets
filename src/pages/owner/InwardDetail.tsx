import { useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router'
import { BackLink, CheckLine, FabricSwatch } from '../../components/shared'
import { Badge, Button, Card, EmptyState, Info, PageTitle, Segmented, useRun } from '../../components/ui'
import { inwardDate, inwardFabricOfPiece, inwardFabricTotals, inwardUnit, pieceAvailable, pieceCode, pieceColour, piecePcsCount, pieceStatus, pieceUnit, pieceUsed, productionTakes } from '../../data/derived'
import { fmtDate, money, num, num3, qty, round2, round3 } from '../../data/format'
import { useData } from '../../data/store'

export default function InwardDetail() {
  const { id } = useParams()
  const { db, deleteInward } = useData()
  const navigate = useNavigate()
  const run = useRun()
  const [groupBy, setGroupBy] = useState<'colour' | 'parcel'>('colour')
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
  const billMatchTotal = measure === 'kg' ? summary.totalKg : summary.totalM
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
              to={`/inward/${inw.id}/print`}
              className="inline-flex min-h-11 items-center justify-center rounded-lg border border-slate-300 bg-white px-4 text-sm font-semibold text-slate-700 hover:bg-slate-50"
            >
              🖨 Inward
            </Link>
            <Link
              to={`/inward/${inw.id}/invoice`}
              className="inline-flex min-h-11 items-center justify-center rounded-lg border border-slate-300 bg-white px-4 text-sm font-semibold text-slate-700 hover:bg-slate-50"
            >
              🖨 Invoice
            </Link>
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
          to={`/inward/${inw.id}/print`}
          className="inline-flex min-h-11 flex-1 items-center justify-center rounded-lg border border-slate-300 bg-white px-3 text-sm font-semibold text-slate-700 hover:bg-slate-50"
        >
          🖨 Inward
        </Link>
        <Link
          to={`/inward/${inw.id}/invoice`}
          className="inline-flex min-h-11 flex-1 items-center justify-center rounded-lg border border-slate-300 bg-white px-3 text-sm font-semibold text-slate-700 hover:bg-slate-50"
        >
          🖨 Invoice
        </Link>
        <Link
          to={`/inward/${inw.id}/packing-slip`}
          className="inline-flex min-h-11 flex-1 items-center justify-center rounded-lg border border-slate-300 bg-white px-3 text-sm font-semibold text-slate-700 hover:bg-slate-50"
        >
          🖨 Packing Slip
        </Link>
      </div>

      <Card title="Bill & transport details">
        <dl className="grid grid-cols-2 gap-x-4 gap-y-3 md:grid-cols-4">
          <Info label="Goods Received Date (GRD)">{fmtDate(inwardDate(inw))}</Info>
          <Info label="Inward No">{inw.no}</Info>
          <Info label="Supplier Name">
            <Link
              to={`/masters/party?tab=suppliers&q=${encodeURIComponent(inw.supplier)}`}
              className="font-semibold text-indigo-700 hover:underline"
            >
              {inw.supplier}
            </Link>
          </Info>
          <Info label="Supplier Location">{inw.supplierLocation ?? inw.location}</Info>
          <Info label="Transport Name">
            {inw.transport ? (
              <Link
                to={`/masters/transport?q=${encodeURIComponent(inw.transport)}`}
                className="font-semibold text-sky-700 hover:underline"
              >
                {inw.transport}
              </Link>
            ) : (
              ''
            )}
          </Info>
          <Info label="Transport Freight">
            {inw.transportFreight != null && inw.transportFreight > 0 ? (
              <span className="inline-flex flex-wrap items-center gap-1.5">
                <b className="tabular-nums">{money(inw.transportFreight)}</b>
                <Badge tone={inw.transportFreightPaid ? 'green' : 'amber'}>
                  {inw.transportFreightPaid ? 'Paid (Yes)' : 'Pending (No)'}
                </Badge>
              </span>
            ) : (
              <span className="text-slate-400">—</span>
            )}
          </Info>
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
            Entered <b>{num3(billMatchTotal)} {u.toUpperCase()}</b> vs bill <b>{num3(inw.billQty)} {u.toUpperCase()}</b>
            {summary.totalKg > 0 && summary.totalM > 0 && (
              <span className="ml-2 text-xs text-slate-500">
                (Total: {num3(summary.totalKg)} KG + {num3(summary.totalM)} MTR)
              </span>
            )}
          </span>
          <CheckLine total={billMatchTotal} bill={inw.billQty} measure={measure} />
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
                  <Link
                    to={`/masters/fabric?q=${encodeURIComponent(fab.name)}`}
                    className="font-semibold text-purple-700 hover:underline"
                  >
                    {fab.name}
                  </Link>
                  <span className="ml-2 text-slate-500">
                    @ {money(fab.price)}/{u}
                  </span>
                  {specs && <span className="block text-xs text-slate-500">{specs}</span>}
                </div>
                {f && (
                  <div className="text-right text-slate-700">
                    {f.lumps} lump{f.lumps === 1 ? '' : 's'} · {f.rolls} roll{f.rolls === 1 ? '' : 's'} ·{' '}
                    <b>
                      {[f.qtyKg > 0 ? `${num3(f.qtyKg)} KG` : '', f.qtyM > 0 ? `${num3(f.qtyM)} MTR` : ''].filter(Boolean).join(' + ') ||
                        qty(f.qty, measure)}
                    </b>{' '}
                    · <span className="font-semibold text-slate-900">{money(f.value)}</span>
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

      <Card
        title={`Fabric Roll Details (${summary.pieces}${summary.pieces !== inw.pieces.length ? ` · ${inw.pieces.length} entries` : ''})`}
        className="mt-4"
        action={
          <Segmented
            value={groupBy}
            onChange={setGroupBy}
            options={[
              { value: 'colour', label: 'By Colour' },
              { value: 'parcel', label: 'By Bale / Parcel' },
            ]}
          />
        }
      >
        <div className="space-y-4">
          {(() => {
            const colourImages = db.colourImages ?? {}
            if (groupBy === 'parcel') {
              const parcels: { key: string; label: string; pieces: typeof inw.pieces; kgTotal: number; mTotal: number }[] = []
              const byKey = new Map<string, (typeof parcels)[number]>()
              for (const p of inw.pieces) {
                const rawParcel = p.parcelNo?.trim()
                const key = rawParcel ? rawParcel.toLowerCase() : '__none__'
                let g = byKey.get(key)
                if (!g) {
                  g = { key, label: rawParcel ? `Bale / Parcel ${rawParcel}` : 'Unassigned Bale / Parcel', pieces: [], kgTotal: 0, mTotal: 0 }
                  byKey.set(key, g)
                  parcels.push(g)
                }
                g.pieces.push(p)
                if (pieceUnit(inw, p) === 'kg') g.kgTotal = round3(g.kgTotal + p.qty)
                else g.mTotal = round3(g.mTotal + p.qty)
              }
              return parcels.map((g, gIdx) => (
                <div key={g.key} className="rounded-xl border border-slate-200 bg-slate-50/40 p-3.5">
                  <div className="mb-3 flex flex-wrap items-center justify-between gap-2 border-b border-slate-200/80 pb-2.5">
                    <div className="text-sm font-bold text-slate-900">
                      {gIdx + 1}. {g.label} · {(() => {
                        const cnt = g.pieces.reduce((s, x) => s + piecePcsCount(x), 0)
                        return `${cnt} ${cnt === 1 ? 'Piece' : 'Pieces'}`
                      })()}
                    </div>
                    <div className="flex flex-wrap gap-2 text-xs font-bold tabular-nums">
                      {g.kgTotal > 0 && <span className="rounded bg-emerald-50 px-2 py-0.5 text-emerald-700">{num3(g.kgTotal)} KG</span>}
                      {g.mTotal > 0 && <span className="rounded bg-indigo-50 px-2 py-0.5 text-indigo-700">{num3(g.mTotal)} MTR</span>}
                    </div>
                  </div>
                  <ul className="divide-y divide-slate-200/70">
                    {g.pieces.map((p, rIdx) => {
                      const fab = inwardFabricOfPiece(inw, p)
                      const pUnit = pieceUnit(inw, p)
                      const pUnitLabel = pUnit === 'kg' ? 'KG' : 'MTR'
                      const col = pieceColour(inw, p) || fab.colour
                      const avail = pieceAvailable(p)
                      const status = pieceStatus(p)
                      const usages = pieceUsages(p.id, p.usedIn)
                      return (
                        <li key={p.id} className="flex flex-wrap items-center gap-3 py-2">
                          <span className="w-16 text-xs font-semibold text-slate-500">
                            {p.type} {rIdx + 1}
                          </span>
                          <span className="rounded bg-slate-100 px-1.5 py-0.5 font-mono text-[11px] font-semibold text-slate-700">
                            {pieceCode(inw, p)}
                          </span>
                          <span className="min-w-24 text-sm font-medium text-slate-900">{fab.name}</span>
                          {col && <Badge tone="indigo">{col}</Badge>}
                          <span className="flex-1 text-sm tabular-nums">
                            {piecePcsCount(p) > 1 && (
                              <span className="mr-1.5 inline-flex rounded bg-indigo-50 px-1.5 py-0.5 text-[11px] font-bold text-indigo-700">
                                {piecePcsCount(p)} {p.type === 'Lump' ? 'Lumps' : 'Rolls'}
                              </span>
                            )}
                            <b>{num3(p.qty)}</b> {pUnitLabel} <span className="text-slate-500">@ {money(fab.price || p.rate)}</span>
                          </span>
                          <div className="flex flex-wrap items-center gap-1.5">
                            {status === 'Available' && <Badge tone="green">Available</Badge>}
                            {status === 'Partly used' && (
                              <>
                                <span className="text-xs text-slate-600">
                                  {usages.map((us, i) => (
                                    <span key={us.id}>
                                      {i > 0 && ', '}
                                      Used {qty(us.qty, pUnit)} in{' '}
                                      <Link to={`/production/${us.id}`} className="font-semibold text-indigo-700 hover:underline">
                                        {us.no}
                                      </Link>
                                    </span>
                                  ))}{' '}
                                  · <b className="text-emerald-700">{qty(avail, pUnit)} left</b>
                                </span>
                                <Badge tone="amber">Partly used</Badge>
                              </>
                            )}
                            {status === 'Used' && <Badge tone="grey">Used</Badge>}
                          </div>
                        </li>
                      )
                    })}
                  </ul>
                </div>
              ))
            }
            const grouped: { key: string; colour: string; pieces: typeof inw.pieces; kgTotal: number; mTotal: number }[] = []
            const byKey = new Map<string, (typeof grouped)[number]>()
            for (const p of inw.pieces) {
              const c = pieceColour(inw, p) || inwardFabricOfPiece(inw, p).colour || 'Default'
              const key = c.trim().toLowerCase()
              let g = byKey.get(key)
              if (!g) {
                g = { key, colour: c.trim() || 'Default', pieces: [], kgTotal: 0, mTotal: 0 }
                byKey.set(key, g)
                grouped.push(g)
              }
              g.pieces.push(p)
              if (pieceUnit(inw, p) === 'kg') g.kgTotal = round3(g.kgTotal + p.qty)
              else g.mTotal = round3(g.mTotal + p.qty)
            }
            return grouped.map((g, gIdx) => (
              <div key={g.key} className="rounded-xl border border-slate-200 bg-slate-50/40 p-3.5">
                <div className="mb-3 flex flex-wrap items-center justify-between gap-2 border-b border-slate-200/80 pb-2.5">
                  <div className="flex items-center gap-3">
                    <FabricSwatch
                      colour={g.colour}
                      image={colourImages[g.key] || inwardFabricOfPiece(inw, g.pieces[0]).image}
                      size="sm"
                      showLabel={false}
                    />
                    <div>
                      <div className="text-sm font-bold text-slate-900">
                        {gIdx + 1}. {g.colour} · {(() => {
                          const cnt = g.pieces.reduce((s, x) => s + piecePcsCount(x), 0)
                          const allLump = g.pieces.every((x) => x.type === 'Lump')
                          const allRoll = g.pieces.every((x) => x.type !== 'Lump')
                          const noun = allLump ? (cnt === 1 ? 'Lump' : 'Lumps') : allRoll ? (cnt === 1 ? 'Roll' : 'Rolls') : cnt === 1 ? 'Piece' : 'Pieces'
                          return `${cnt} ${noun}`
                        })()}
                      </div>
                    </div>
                  </div>
                  <div className="flex flex-wrap gap-2 text-xs font-bold tabular-nums">
                    {g.kgTotal > 0 && <span className="rounded bg-emerald-50 px-2 py-0.5 text-emerald-700">{num3(g.kgTotal)} KG</span>}
                    {g.mTotal > 0 && <span className="rounded bg-indigo-50 px-2 py-0.5 text-indigo-700">{num3(g.mTotal)} MTR</span>}
                  </div>
                </div>

                <ul className="divide-y divide-slate-200/70">
                  {g.pieces.map((p, rIdx) => {
                    const fab = inwardFabricOfPiece(inw, p)
                    const pUnit = pieceUnit(inw, p)
                    const pUnitLabel = pUnit === 'kg' ? 'KG' : 'MTR'
                    const avail = pieceAvailable(p)
                    const status = pieceStatus(p)
                    const usages = pieceUsages(p.id, p.usedIn)
                    return (
                      <li key={p.id} className="flex flex-wrap items-center gap-3 py-2">
                        <span className="w-16 text-xs font-semibold text-slate-500">{p.type} {rIdx + 1}</span>
                        <span className="rounded bg-slate-100 px-1.5 py-0.5 font-mono text-[11px] font-semibold text-slate-700">
                          {pieceCode(inw, p)}
                        </span>
                        <span className="min-w-24 text-sm font-medium text-slate-900">{fab.name}</span>
                        <span className="w-12 text-xs text-slate-600">{p.type}</span>
                        <span className="flex-1 text-sm tabular-nums">
                          {piecePcsCount(p) > 1 && (
                            <span className="mr-1.5 inline-flex rounded bg-indigo-50 px-1.5 py-0.5 text-[11px] font-bold text-indigo-700">
                              {piecePcsCount(p)} {p.type === 'Lump' ? 'Lumps' : 'Rolls'}
                            </span>
                          )}
                          <b>{num3(p.qty)}</b> {pUnitLabel} <span className="text-slate-500">@ {money(fab.price || p.rate)}</span>
                          {p.parcelNo && <span className="ml-2 text-xs font-medium text-indigo-700">Bale No. {p.parcelNo}</span>}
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
                                    Used {qty(us.qty, pUnit)} in{' '}
                                    <Link to={`/production/${us.id}`} className="font-semibold text-indigo-700 hover:underline">
                                      {us.no}
                                    </Link>
                                  </span>
                                ))}{' '}
                                · <b className="text-emerald-700">{qty(avail, pUnit)} left</b>
                              </span>
                              <Badge tone="amber">Partly used</Badge>
                            </>
                          )}
                          {status === 'Used' && (
                            <>
                              {usages.map((us) => (
                                <Link key={us.id} to={`/production/${us.id}`}>
                                  <Badge tone="grey">
                                    Used{us.qty > 0 ? ` ${qty(us.qty, pUnit)}` : ''} in {us.no}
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
              </div>
            ))
          })()}
        </div>

        <div className="mt-4 grid grid-cols-2 gap-2.5 rounded-lg bg-slate-50 p-3 text-xs sm:grid-cols-4">
          <div>
            <span className="text-slate-500">Overall KG:</span> <b className="text-emerald-700">{num3(summary.totalKg)} KG</b>
          </div>
          <div>
            <span className="text-slate-500">Overall Meters:</span> <b className="text-indigo-700">{num3(summary.totalM)} MTR</b>
          </div>
        </div>
      </Card>
    </>
  )
}
