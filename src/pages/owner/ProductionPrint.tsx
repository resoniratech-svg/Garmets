import { useParams, useSearchParams } from 'react-router'
import { PRINT_CELL, PrintShell } from '../../components/PrintShell'
import { productionTypeInfo, unitInfo } from '../../data/constants'
import {
  bomRowAmount,
  costBreakdown,
  currentIssueNo,
  currentStep,
  inwardFabricOfPiece,
  piecesOf,
  prodStatus,
  productionTypeOf,
  rawMaterial,
  stepStatusLabel,
} from '../../data/derived'
import { fmtDate, money, num, qty, round2 } from '../../data/format'
import { useData } from '../../data/store'
import type { ProductionType } from '../../data/types'

/** Print list of productions (Production Master / Register). */
export function ProductionRegisterPrint() {
  const [search] = useSearchParams()
  const typeParam = search.get('type') as ProductionType | null
  const { db } = useData()

  const rows = [...db.productions]
    .filter((p) => !typeParam || productionTypeOf(p) === typeParam)
    .sort((a, b) => Number(!!a.closedAt) - Number(!!b.closedAt) || b.no.localeCompare(a.no))

  const subtitle = typeParam ? `${productionTypeInfo(typeParam).label} · ${rows.length} productions` : `All · ${rows.length} productions`

  return (
    <PrintShell
      backTo="/production"
      backLabel="Production"
      title="Production Register"
      subtitle={subtitle}
      printLabel="🖨 Print Productions"
    >
      {rows.length === 0 ? (
        <p className="mt-6 text-slate-600">No productions to print.</p>
      ) : (
        <table className="mt-4 w-full border-collapse">
          <thead>
            <tr className="bg-slate-100 print:bg-slate-100">
              <th className={`${PRINT_CELL} text-left font-bold`}>Prod No</th>
              <th className={`${PRINT_CELL} text-left font-bold`}>Type</th>
              <th className={`${PRINT_CELL} text-left font-bold`}>MI / Stage</th>
              <th className={`${PRINT_CELL} text-left font-bold`}>Style &amp; Product</th>
              <th className={`${PRINT_CELL} text-left font-bold`}>Fabric</th>
              <th className={`${PRINT_CELL} text-right font-bold`}>Issued</th>
              <th className={`${PRINT_CELL} text-right font-bold`}>Pieces</th>
              <th className={`${PRINT_CELL} text-left font-bold`}>Status</th>
              <th className={`${PRINT_CELL} text-right font-bold`}>₹ / pc</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((p) => {
              const c = costBreakdown(db, p)
              const st = prodStatus(p)
              const cur = currentStep(p)
              const pt = productionTypeInfo(productionTypeOf(p)).label
              return (
                <tr key={p.id} className="break-inside-avoid">
                  <td className={`${PRINT_CELL} font-semibold whitespace-nowrap`}>{p.no}</td>
                  <td className={`${PRINT_CELL} whitespace-nowrap`}>{pt}</td>
                  <td className={`${PRINT_CELL} whitespace-nowrap`}>{currentIssueNo(p)}</td>
                  <td className={PRINT_CELL}>
                    <span className="font-medium">
                      {p.style.styleName} / {p.style.styleId}
                    </span>
                    <span className="block text-[11px] text-slate-600">{p.style.product}</span>
                  </td>
                  <td className={PRINT_CELL}>{p.style.fabric || '—'}</td>
                  <td className={`${PRINT_CELL} text-right whitespace-nowrap`}>{qty(c.issued, p.measure)}</td>
                  <td className={`${PRINT_CELL} text-right whitespace-nowrap`}>{c.pieces > 0 ? `${num(c.pieces)} pcs` : '—'}</td>
                  <td className={PRINT_CELL}>
                    {st.label}
                    {cur?.jobWorker && <span className="block text-[11px] text-slate-600">{cur.jobWorker}</span>}
                  </td>
                  <td className={`${PRINT_CELL} text-right font-semibold whitespace-nowrap`}>
                    {c.pieces > 0 ? `${money(c.perPiece)}${p.closedAt ? '' : ' (est)'}` : '—'}
                  </td>
                </tr>
              )
            })}
          </tbody>
        </table>
      )}
    </PrintShell>
  )
}

/** Print complete master sheet for one production. */
export function ProductionSheetPrint() {
  const { id } = useParams()
  const { db } = useData()
  const p = db.productions.find((x) => x.id === id)

  if (!p) {
    return (
      <PrintShell backTo="/production" backLabel="Production" title="Production Sheet">
        <p className="mt-6 text-slate-600">Production not found.</p>
      </PrintShell>
    )
  }

  const rows = piecesOf(db, p)
  const raw = rawMaterial(db, p)
  const cost = costBreakdown(db, p)
  const pt = productionTypeInfo(productionTypeOf(p)).label
  const u = p.measure === 'kg' ? 'kg' : 'm'
  const activeCharges = cost.chargeItems.filter((it) => it.enabled && it.rate > 0)

  return (
    <PrintShell
      backTo={`/production/${p.id}`}
      backLabel={p.no}
      title="Production Sheet"
      subtitle={`${p.no} · ${p.miId} · ${pt}`}
      printLabel="🖨 Print Production"
    >
      {/* Summary & Style */}
      <dl className="mt-3 grid grid-cols-2 gap-x-6 gap-y-1.5 border border-slate-800 p-3 text-xs sm:grid-cols-4">
        <div>
          <dt className="font-semibold uppercase text-slate-600">Production No</dt>
          <dd className="font-bold">{p.no}</dd>
        </div>
        <div>
          <dt className="font-semibold uppercase text-slate-600">Material Issue</dt>
          <dd className="font-semibold">{currentIssueNo(p)}</dd>
        </div>
        <div>
          <dt className="font-semibold uppercase text-slate-600">Type</dt>
          <dd className="font-semibold">{pt}</dd>
        </div>
        <div>
          <dt className="font-semibold uppercase text-slate-600">Created</dt>
          <dd>{fmtDate(p.createdAt)}</dd>
        </div>
        <div>
          <dt className="font-semibold uppercase text-slate-600">Style</dt>
          <dd className="font-semibold">
            {p.style.styleName} / {p.style.styleId}
          </dd>
        </div>
        <div>
          <dt className="font-semibold uppercase text-slate-600">Product</dt>
          <dd>{p.style.product || '—'}</dd>
        </div>
        <div>
          <dt className="font-semibold uppercase text-slate-600">Fabric</dt>
          <dd>{p.style.fabric || '—'}</dd>
        </div>
        <div>
          <dt className="font-semibold uppercase text-slate-600">Box Mode / Pattern</dt>
          <dd>{[p.style.boxMode && `${p.style.boxMode} pcs`, p.style.pattern].filter(Boolean).join(' · ') || '—'}</dd>
        </div>
      </dl>

      {/* Materials */}
      <h2 className="mt-4 mb-1 text-xs font-bold uppercase tracking-wide">Materials ({rows.length} pieces)</h2>
      <table className="w-full border-collapse">
        <thead>
          <tr className="bg-slate-100 print:bg-slate-100">
            <th className={`${PRINT_CELL} text-left font-bold`}>Fabric</th>
            <th className={`${PRINT_CELL} text-left font-bold`}>Inward</th>
            <th className={`${PRINT_CELL} text-left font-bold`}>Type</th>
            <th className={`${PRINT_CELL} text-right font-bold`}>Taken</th>
            <th className={`${PRINT_CELL} text-right font-bold`}>Rate</th>
            <th className={`${PRINT_CELL} text-right font-bold`}>Cost</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.piece.id} className="break-inside-avoid">
              <td className={`${PRINT_CELL} font-medium`}>{inwardFabricOfPiece(r.inward, r.piece).name || p.style.fabric || '—'}</td>
              <td className={PRINT_CELL}>{r.inward.no}</td>
              <td className={PRINT_CELL}>{r.piece.type}</td>
              <td className={`${PRINT_CELL} text-right`}>{qty(r.takenQty, p.measure)}</td>
              <td className={`${PRINT_CELL} text-right`}>{money(r.rate)}</td>
              <td className={`${PRINT_CELL} text-right font-semibold`}>{money(round2(r.takenQty * r.rate))}</td>
            </tr>
          ))}
        </tbody>
      </table>

      {/* Raw material & Costing */}
      <div className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2">
        <table className="w-full border-collapse">
          <thead>
            <tr className="bg-slate-100 print:bg-slate-100">
              <th className={`${PRINT_CELL} text-left font-bold`} colSpan={2}>
                Raw Material
              </th>
            </tr>
          </thead>
          <tbody>
            <tr>
              <td className={PRINT_CELL}>Issued</td>
              <td className={`${PRINT_CELL} text-right font-semibold`}>{qty(raw.issued, p.measure)}</td>
            </tr>
            <tr>
              <td className={PRINT_CELL}>Consumed Fabric</td>
              <td className={`${PRINT_CELL} text-right`}>{qty(raw.consumed, p.measure)}</td>
            </tr>
            <tr>
              <td className={PRINT_CELL}>Balance</td>
              <td className={`${PRINT_CELL} text-right`}>
                {qty(raw.wastage, p.measure)} ({num(raw.wastagePct)}%)
              </td>
            </tr>
            {raw.returned > 0 && (
              <tr>
                <td className={PRINT_CELL}>Returned</td>
                <td className={`${PRINT_CELL} text-right`}>{qty(raw.returned, p.measure)}</td>
              </tr>
            )}
            <tr>
              <td className={`${PRINT_CELL} font-bold`}>Balance</td>
              <td className={`${PRINT_CELL} text-right font-bold`}>{qty(raw.balance, p.measure)}</td>
            </tr>
          </tbody>
        </table>

        <table className="w-full border-collapse">
          <thead>
            <tr className="bg-slate-100 print:bg-slate-100">
              <th className={`${PRINT_CELL} text-left font-bold`} colSpan={2}>
                Costing {p.closedAt ? '(Final)' : '(Estimate)'}
              </th>
            </tr>
          </thead>
          <tbody>
            <tr>
              <td className={PRINT_CELL}>
                Fabric ({money(cost.avgRate)}/{u})
              </td>
              <td className={`${PRINT_CELL} text-right font-semibold`}>{money(cost.fabric)}</td>
            </tr>
            <tr>
              <td className={PRINT_CELL}>BOM per piece</td>
              <td className={`${PRINT_CELL} text-right`}>{money(cost.bomPerPiece)}/pc</td>
            </tr>
            <tr>
              <td className={PRINT_CELL}>Charges per piece</td>
              <td className={`${PRINT_CELL} text-right`}>{money(cost.chargesPerPiece)}/pc</td>
            </tr>
            <tr>
              <td className={PRINT_CELL}>Pieces</td>
              <td className={`${PRINT_CELL} text-right font-semibold`}>{cost.pieces > 0 ? `${num(cost.pieces)} pcs` : 'Pending Cutting'}</td>
            </tr>
            <tr>
              <td className={`${PRINT_CELL} font-bold`}>Cost per piece</td>
              <td className={`${PRINT_CELL} text-right font-bold`}>
                {cost.pieces > 0 ? `${money(cost.perPiece)} (Total ${money(cost.total)})` : '—'}
              </td>
            </tr>
          </tbody>
        </table>
      </div>

      {/* Job Card Pipeline */}
      <h2 className="mt-4 mb-1 text-xs font-bold uppercase tracking-wide">Job Card Stages</h2>
      <table className="w-full border-collapse">
        <thead>
          <tr className="bg-slate-100 print:bg-slate-100">
            <th className={`${PRINT_CELL} w-8 text-center font-bold`}>#</th>
            <th className={`${PRINT_CELL} text-left font-bold`}>Unit</th>
            <th className={`${PRINT_CELL} text-left font-bold`}>MI Stage</th>
            <th className={`${PRINT_CELL} text-left font-bold`}>Done By</th>
            <th className={`${PRINT_CELL} text-left font-bold`}>Status</th>
            <th className={`${PRINT_CELL} text-right font-bold`}>Issued</th>
            <th className={`${PRINT_CELL} text-right font-bold`}>Cutting Quantity</th>
          </tr>
        </thead>
        <tbody>
          {p.steps.map((s, idx) => (
            <tr key={s.unit} className="break-inside-avoid">
              <td className={`${PRINT_CELL} text-center`}>{idx + 1}</td>
              <td className={`${PRINT_CELL} font-medium`}>{unitInfo(s.unit).name}</td>
              <td className={PRINT_CELL}>{s.issueNo || '—'}</td>
              <td className={PRINT_CELL}>{s.doneBy === 'jobWorker' ? s.jobWorker || 'Job Worker' : 'Own Unit'}</td>
              <td className={PRINT_CELL}>{stepStatusLabel(s).label}</td>
              <td className={`${PRINT_CELL} text-right`}>{s.issuedQty != null ? `${num(s.issuedQty)} pcs` : '—'}</td>
              <td className={`${PRINT_CELL} text-right font-semibold`}>{s.form?.prodQty ? `${num(Number(s.form.prodQty))} pcs` : '—'}</td>
            </tr>
          ))}
        </tbody>
      </table>

      {/* BOM & Active Charges */}
      {(p.bom.length > 0 || activeCharges.length > 0) && (
        <div className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2">
          {p.bom.length > 0 && (
            <table className="w-full border-collapse">
              <thead>
                <tr className="bg-slate-100 print:bg-slate-100">
                  <th className={`${PRINT_CELL} text-left font-bold`}>BOM Item</th>
                  <th className={`${PRINT_CELL} text-right font-bold`}>Qty/pc</th>
                  <th className={`${PRINT_CELL} text-right font-bold`}>Rate</th>
                  <th className={`${PRINT_CELL} text-right font-bold`}>₹/pc</th>
                </tr>
              </thead>
              <tbody>
                {p.bom.map((b) => (
                  <tr key={b.id}>
                    <td className={PRINT_CELL}>{b.item}</td>
                    <td className={`${PRINT_CELL} text-right`}>
                      {num(b.qtyPerPiece)} {b.unit}
                    </td>
                    <td className={`${PRINT_CELL} text-right`}>{money(b.rate)}</td>
                    <td className={`${PRINT_CELL} text-right font-semibold`}>{money(bomRowAmount(b))}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
          {activeCharges.length > 0 && (
            <table className="w-full border-collapse">
              <thead>
                <tr className="bg-slate-100 print:bg-slate-100">
                  <th className={`${PRINT_CELL} text-left font-bold`}>Charge</th>
                  <th className={`${PRINT_CELL} text-right font-bold`}>₹/pc</th>
                </tr>
              </thead>
              <tbody>
                {activeCharges.map((it) => (
                  <tr key={it.key}>
                    <td className={PRINT_CELL}>{it.label}</td>
                    <td className={`${PRINT_CELL} text-right font-semibold`}>{money(it.perPiece > 0 ? it.perPiece : it.rate)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      )}
    </PrintShell>
  )
}
