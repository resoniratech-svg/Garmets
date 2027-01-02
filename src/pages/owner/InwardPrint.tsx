import { PRINT_CELL, PrintShell } from '../../components/PrintShell'
import { checkQty, inwardDate, inwardFabricTotals, inwardUnit } from '../../data/derived'
import { fmtDate, money, num, qty, round2 } from '../../data/format'
import { useData } from '../../data/store'

export default function InwardPrint() {
  const { db } = useData()
  const inwards = db.inwards.filter((i) => i.kind !== 'balanceReturn')

  const totalKg = round2(inwards.filter((i) => inwardUnit(i) === 'kg').reduce((s, i) => s + inwardFabricTotals(i).totalQty, 0))
  const totalM = round2(inwards.filter((i) => inwardUnit(i) === 'm').reduce((s, i) => s + inwardFabricTotals(i).totalQty, 0))
  const billKg = round2(inwards.filter((i) => inwardUnit(i) === 'kg').reduce((s, i) => s + (i.billQty || 0), 0))
  const billM = round2(inwards.filter((i) => inwardUnit(i) === 'm').reduce((s, i) => s + (i.billQty || 0), 0))
  const diffKg = round2(totalKg - billKg)
  const diffM = round2(totalM - billM)
  const totalPieces = inwards.reduce((s, i) => s + inwardFabricTotals(i).pieces, 0)
  const totalBillAmt = round2(inwards.reduce((s, i) => s + (i.billAmount || 0), 0))

  return (
    <PrintShell
      backTo="/inward"
      backLabel="Inward"
      title="Inwards Register"
      subtitle={`${inwards.length} inward${inwards.length === 1 ? '' : 's'}`}
      printLabel="🖨 Print Inwards"
    >
      {inwards.length === 0 ? (
        <p className="mt-6 text-slate-600">No inwards recorded yet.</p>
      ) : (
        <>
          <table className="mt-4 w-full border-collapse">
            <thead>
              <tr className="bg-slate-100 print:bg-slate-100">
                <th className={`${PRINT_CELL} text-left font-bold`}>Inward No</th>
                <th className={`${PRINT_CELL} text-left font-bold`}>GR Date</th>
                <th className={`${PRINT_CELL} text-left font-bold`}>Supplier</th>
                <th className={`${PRINT_CELL} text-left font-bold`}>Bill No</th>
                <th className={`${PRINT_CELL} text-left font-bold`}>Fabrics</th>
                <th className={`${PRINT_CELL} text-right font-bold`}>Pieces</th>
                <th className={`${PRINT_CELL} text-right font-bold`}>Entered Qty</th>
                <th className={`${PRINT_CELL} text-right font-bold`}>Bill Qty</th>
                <th className={`${PRINT_CELL} text-left font-bold`}>Check</th>
                <th className={`${PRINT_CELL} text-right font-bold`}>Bill Amt</th>
              </tr>
            </thead>
            <tbody>
              {inwards.map((inw) => {
                const u = inwardUnit(inw)
                const sum = inwardFabricTotals(inw)
                const chk = checkQty(sum.totalQty, inw.billQty)
                const fabrics = sum.byFabric.map((f) => f.name).join(', ') || inw.fabric || '—'
                const checkLabel =
                  sum.totalQty <= 0 && inw.billQty <= 0
                    ? '—'
                    : chk.kind === 'matched'
                      ? 'Matched'
                      : `${chk.kind === 'extra' ? 'Extra' : 'Short'} ${num(chk.diff)} ${u}`
                return (
                  <tr key={inw.id} className="break-inside-avoid">
                    <td className={`${PRINT_CELL} font-semibold whitespace-nowrap`}>{inw.no}</td>
                    <td className={`${PRINT_CELL} whitespace-nowrap`}>{fmtDate(inwardDate(inw))}</td>
                    <td className={PRINT_CELL}>
                      <span className="font-medium">{inw.supplier}</span>
                      {(inw.supplierLocation || inw.location) && (
                        <span className="block text-[11px] text-slate-600">{inw.supplierLocation ?? inw.location}</span>
                      )}
                    </td>
                    <td className={`${PRINT_CELL} whitespace-nowrap`}>{inw.billNo || '—'}</td>
                    <td className={PRINT_CELL}>{fabrics}</td>
                    <td className={`${PRINT_CELL} text-right whitespace-nowrap`}>
                      {sum.pieces} ({sum.lumps}L/{sum.rolls}R)
                    </td>
                    <td className={`${PRINT_CELL} text-right font-semibold whitespace-nowrap`}>{qty(sum.totalQty, u)}</td>
                    <td className={`${PRINT_CELL} text-right whitespace-nowrap`}>{qty(inw.billQty, u)}</td>
                    <td className={`${PRINT_CELL} whitespace-nowrap`}>{checkLabel}</td>
                    <td className={`${PRINT_CELL} text-right whitespace-nowrap`}>{inw.billAmount ? money(inw.billAmount) : '—'}</td>
                  </tr>
                )
              })}
            </tbody>
          </table>

          <div className="mt-4 flex flex-wrap justify-between gap-4 border border-slate-800 bg-slate-50 px-3 py-2 text-xs font-semibold print:bg-slate-50">
            <span>Total Inwards: {inwards.length}</span>
            <span>Total Pieces: {totalPieces}</span>
            {totalKg > 0 && (
              <span>
                Kgs: {qty(totalKg, 'kg')} vs Bill {qty(billKg, 'kg')} (
                {diffKg === 0 ? 'Matched ✓' : diffKg > 0 ? `Excess +${num(diffKg)} kg` : `Shortage −${num(Math.abs(diffKg))} kg`})
              </span>
            )}
            {totalM > 0 && (
              <span>
                Meters: {qty(totalM, 'm')} vs Bill {qty(billM, 'm')} (
                {diffM === 0 ? 'Matched ✓' : diffM > 0 ? `Excess +${num(diffM)} m` : `Shortage −${num(Math.abs(diffM))} m`})
              </span>
            )}
            <span>Total Bill Amount: {money(totalBillAmt)}</span>
          </div>
        </>
      )}
    </PrintShell>
  )
}
