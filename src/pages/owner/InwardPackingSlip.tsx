import { useState } from 'react'
import { Link, useParams } from 'react-router'
import { ColumnCountToggle, InwardDocHeaderBar, InwardShortageExcessFooter, splitIntoColumns } from './InwardDocs'
import { cx } from '../../components/ui'
import { COMPANY, resolveColourSwatchHex } from '../../data/constants'
import { checkQty, inwardDate, inwardFabricOfPiece, inwardFabricTotals, inwardUnit, pieceColour, piecePcsCount, pieceUnit } from '../../data/derived'
import { fmtDate, money, num3, qty, round2, round3 } from '../../data/format'
import { useData } from '../../data/store'

interface ColourBreakdown {
  key: string
  colour: string
  lumps: number
  rolls: number
  kgTotal: number
  mTotal: number
  amount: number
}

export default function InwardPackingSlip() {
  const { id } = useParams()
  const { db } = useData()
  const inw = db.inwards.find((i) => i.id === id)
  const [colsOverride, setColsOverride] = useState<1 | 2 | 3 | null>(null)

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
  const uLabel = measure === 'kg' ? 'KG' : 'MTR'
  const summary = inwardFabricTotals(inw)

  const fabricMasterText = [
    ...new Set(
      (inw.fabrics ?? [])
        .map((fab) => [fab.name, fab.gsm && `${fab.gsm} GSM`, fab.width && `W ${fab.width}`].filter(Boolean).join(' · '))
        .filter(Boolean),
    ),
  ].join(', ')

  const colourBreakdowns: ColourBreakdown[] = []
  const byKey = new Map<string, ColourBreakdown>()
  for (const pc of inw.pieces) {
    const fab = inwardFabricOfPiece(inw, pc)
    const colour = (pieceColour(inw, pc) || fab.colour || 'Default').trim()
    const key = colour.toLowerCase()
    const pUnit = pieceUnit(inw, pc)
    const rate = fab.price || pc.rate || 0
    let entry = byKey.get(key)
    if (!entry) {
      entry = { key, colour: colour.toUpperCase(), lumps: 0, rolls: 0, kgTotal: 0, mTotal: 0, amount: 0 }
      byKey.set(key, entry)
      colourBreakdowns.push(entry)
    }
    const cnt = piecePcsCount(pc)
    if (pc.type === 'Lump') entry.lumps += cnt
    else entry.rolls += cnt
    if (pUnit === 'kg') entry.kgTotal = round3(entry.kgTotal + pc.qty)
    else entry.mTotal = round3(entry.mTotal + pc.qty)
    entry.amount = round2(entry.amount + pc.qty * rate)
  }

  const lumpCount = summary.lumps
  const rollCount = summary.rolls
  const totalCountLabel =
    lumpCount > 0 && rollCount === 0
      ? `${summary.pieces} ${summary.pieces === 1 ? 'Lump' : 'Lumps'}`
      : rollCount > 0 && lumpCount === 0
        ? `${summary.pieces} ${summary.pieces === 1 ? 'Roll' : 'Rolls'}`
        : `${summary.pieces} Pcs (${lumpCount} Lumps · ${rollCount} Rolls)`

  const billMatchQty = measure === 'kg' ? summary.totalKg : summary.totalM
  const qtyCheck = checkQty(billMatchQty, inw.billQty)
  const amtDiff = inw.billAmount > 0 ? round2(summary.totalValue - inw.billAmount) : 0

  const cols: 1 | 2 | 3 = colsOverride ?? (inw.pieces.length >= 3 ? 3 : 1)
  const pieceCols = splitIntoColumns(inw.pieces, cols)
  const compact = pieceCols.length > 1
  const cell = pieceCols.length >= 3
    ? 'border border-slate-800 px-1.5 py-1 text-[11px]'
    : compact
      ? 'border border-slate-800 px-2 py-1 text-xs'
      : 'border border-slate-800 px-2.5 py-1.5 text-sm'

  return (
    <div className="min-h-dvh bg-slate-100 print:bg-white">
      <InwardDocHeaderBar
        inwardId={inw.id}
        inwardNo={inw.no}
        active="packing-slip"
        printLabel="🖨 Print Packing Slip"
        extraControls={inw.pieces.length >= 3 ? <ColumnCountToggle cols={cols} options={[1, 2, 3]} onChange={setColsOverride} /> : undefined}
      />

      <div
        className={cx(
          'mx-auto my-4 bg-white p-6 text-sm text-black shadow-sm print:my-0 print:max-w-none print:p-0 print:shadow-none',
          pieceCols.length === 3 ? 'max-w-6xl' : pieceCols.length === 2 ? 'max-w-5xl' : 'max-w-4xl',
        )}
      >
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
          <div>
            <dt className="font-semibold uppercase text-slate-600">Fabric Master</dt>
            <dd className="font-semibold">{fabricMasterText || '—'}</dd>
          </div>
        </dl>

        {/* Roll Table: Roll No, Colour, Weight, Rate */}
        <div
          className={cx(
            'mt-4 grid grid-cols-1 items-start gap-3',
            pieceCols.length === 2 && 'md:grid-cols-2 print:grid-cols-2',
            pieceCols.length === 3 && 'md:grid-cols-3 print:grid-cols-3',
          )}
        >
          {pieceCols.map((colPieces, colIdx) => (
            <table key={colIdx} className="w-full border-collapse">
              <thead>
                <tr className="bg-slate-100 print:bg-slate-100">
                  <th className={`${cell} ${pieceCols.length >= 3 ? 'w-16' : 'w-24'} text-center font-bold whitespace-nowrap`}>Sl No</th>
                  <th className={`${cell} text-left font-bold`}>Colour</th>
                  <th className={`${cell} text-right font-bold`}>Weight</th>
                  <th className={`${cell} text-right font-bold`}>Rate</th>
                </tr>
              </thead>
              <tbody>
                {colPieces.map((pc) => {
                  const fab = inwardFabricOfPiece(inw, pc)
                  const clr = (pieceColour(inw, pc) || fab.colour || '—').trim()
                  const [swatchHex] = resolveColourSwatchHex(clr)
                  const pUnit = pieceUnit(inw, pc)
                  const rate = fab.price || pc.rate || 0
                  return (
                    <tr key={pc.id} className="break-inside-avoid">
                      <td className={`${cell} text-center font-medium whitespace-nowrap tabular-nums`}>
                        {pc.type} {pc.sno}
                        {piecePcsCount(pc) > 1 && <span className="ml-1 text-[10px] font-bold text-indigo-700">({piecePcsCount(pc)}P)</span>}
                      </td>
                      <td className={`${cell} font-semibold uppercase`}>
                        <span className="inline-flex items-center gap-1.5">
                          <span
                            className="inline-block size-2.5 shrink-0 rounded-full border border-slate-400 print:border-slate-600"
                            style={{ backgroundColor: swatchHex }}
                          />
                          <span>{clr}</span>
                        </span>
                      </td>
                      <td className={`${cell} text-right font-semibold whitespace-nowrap tabular-nums`}>
                        {num3(pc.qty)} {pUnit === 'kg' ? 'KG' : 'MTR'}
                      </td>
                      <td className={`${cell} text-right whitespace-nowrap tabular-nums`}>{money(rate)}</td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          ))}
        </div>

        {/* Final Gross Total, Count, Amount & Comparison */}
        <div className="mt-4 break-inside-avoid border border-slate-800 p-3">
          <p className="mb-2 text-xs font-bold uppercase tracking-wide text-slate-700">
            Gross Total · Count · Amount &amp; Comparison
          </p>

          <div className="grid grid-cols-2 gap-3 border-b border-slate-300 pb-2.5 text-xs sm:grid-cols-4">
            <div>
              <div className="text-[11px] font-semibold uppercase text-slate-500">Total Count</div>
              <div className="mt-0.5 text-base font-bold text-slate-900 tabular-nums">{totalCountLabel}</div>
              <div className="text-[11px] text-slate-600">{colourBreakdowns.length} Colours</div>
            </div>

            <div>
              <div className="text-[11px] font-semibold uppercase text-slate-500">Gross Total Weight</div>
              {summary.totalKg > 0 && (
                <div className="mt-0.5 text-base font-bold text-emerald-800 tabular-nums">{num3(summary.totalKg)} KG</div>
              )}
              {summary.totalM > 0 && (
                <div className="mt-0.5 text-base font-bold text-indigo-800 tabular-nums">{num3(summary.totalM)} MTR</div>
              )}
              {summary.totalKg === 0 && summary.totalM === 0 && <div className="mt-0.5 text-base font-bold">0</div>}
            </div>

            <div>
              <div className="text-[11px] font-semibold uppercase text-slate-500">Total Amount</div>
              <div className="mt-0.5 text-base font-bold text-slate-900 tabular-nums">{money(summary.totalValue)}</div>
              {inw.billAmount > 0 && (
                <div className="text-[11px] text-slate-600">vs Bill {money(inw.billAmount)}</div>
              )}
            </div>

            <div>
              <div className="text-[11px] font-semibold uppercase text-slate-500">Comparison</div>
              <div
                className={cx(
                  'mt-0.5 text-sm font-bold tabular-nums',
                  qtyCheck.kind === 'matched' ? 'text-emerald-800' : qtyCheck.kind === 'extra' ? 'text-amber-800' : 'text-red-700',
                )}
              >
                {qtyCheck.kind === 'matched'
                  ? `Qty Matched ✓`
                  : qtyCheck.kind === 'extra'
                    ? `Excess +${num3(qtyCheck.diff)} ${uLabel}`
                    : `Short −${num3(qtyCheck.diff)} ${uLabel}`}
              </div>
              {inw.billAmount > 0 && (
                <div className="text-[11px] font-semibold text-slate-700 tabular-nums">
                  Amt {amtDiff === 0 ? 'Matched ✓' : `${amtDiff > 0 ? '+' : '−'}${money(Math.abs(amtDiff))}`}
                </div>
              )}
            </div>
          </div>

          <ul className="mt-2 space-y-1 text-xs">
            {colourBreakdowns.map((c, idx) => {
              const countText =
                c.lumps > 0 && c.rolls === 0
                  ? `${c.lumps} ${c.lumps === 1 ? 'Lump' : 'Lumps'}`
                  : c.rolls > 0 && c.lumps === 0
                    ? `${c.rolls} ${c.rolls === 1 ? 'Roll' : 'Rolls'}`
                    : `${c.lumps} Lumps · ${c.rolls} Rolls`
              return (
                <li key={c.key} className="flex flex-wrap items-baseline justify-between gap-2">
                  <span>
                    <b>
                      {idx + 1}. {c.colour}
                    </b>{' '}
                    ({countText})
                  </span>
                  <span className="font-semibold tabular-nums">
                    {[c.kgTotal > 0 ? `${num3(c.kgTotal)} KG` : '', c.mTotal > 0 ? `${num3(c.mTotal)} MTR` : ''].filter(Boolean).join(' + ')}
                    <span className="ml-3 text-slate-700">· {money(c.amount)}</span>
                  </span>
                </li>
              )
            })}
          </ul>
        </div>

        <InwardShortageExcessFooter inw={inw} className="mt-3" />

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
