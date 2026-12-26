// Printable job card for one stage (department). Used by the owner and by the unit. No money on it.
import { Link, useParams } from 'react-router'
import { PackedGridView } from '../components/Controls'
import { formatLayMarkingGrid } from '../components/LayMarkingGrid'
import { Button } from '../components/ui'
import { COMPANY, unitInfo, WORK_FIELDS } from '../data/constants'
import { cuttingEntriesOf, isJobWork, jobWorkPending, stepOf } from '../data/derived'
import { fmtDate, num } from '../data/format'
import { useData } from '../data/store'
import type { UnitId } from '../data/types'

export default function JobCardPrint() {
  const { id, unit: unitParam } = useParams()
  const { db, user } = useData()
  const unit = (user?.role === 'owner' ? unitParam : user?.role) as UnitId | undefined
  const p = db.productions.find((x) => x.id === id)
  const s = p && unit ? stepOf(p, unit) : undefined
  const back = user?.role === 'owner' ? `/production/${id}` : `/u/p/${id}`

  if (!p || !s || !unit || s.status === 'not_started')
    return (
      <div className="p-6">
        <Link to={back} className="font-semibold text-indigo-700">
          ‹ Back
        </Link>
        <p className="mt-4">No job card for this stage yet.</p>
      </div>
    )

  const u = unitInfo(unit)
  const job = isJobWork(s)
  const w = jobWorkPending(s)
  const cell = 'border border-slate-800 px-2 py-1.5'

  return (
    <div className="min-h-dvh bg-slate-100 print:bg-white">
      <div className="border-b border-slate-200 bg-white print:hidden">
        <div className="mx-auto flex max-w-3xl items-center justify-between gap-3 px-4 py-3">
          <Link to={back} className="inline-flex min-h-11 items-center text-sm font-semibold text-indigo-700">
            ‹ {p.no}
          </Link>
          <Button onClick={() => window.print()}>🖨 Print</Button>
        </div>
      </div>

      <div className="mx-auto my-4 max-w-3xl bg-white p-6 text-sm text-black shadow-sm print:my-0 print:max-w-none print:p-0 print:shadow-none">
        <div className="flex items-start justify-between border-b-2 border-black pb-2">
          <div>
            <p className="text-xl font-bold">Garments</p>
            <p className="text-xs">{COMPANY.address.join(', ')}</p>
          </div>
          <div className="text-right">
            <p className="text-lg font-bold uppercase">{u.short} Job Card</p>
            <p className="font-semibold">{s.issueNo ?? p.miId}</p>
          </div>
        </div>

        <table className="mt-3 w-full border-collapse">
          <tbody>
            <tr>
              <td className={`${cell} w-1/4 font-semibold`}>Production No</td>
              <td className={cell}>{p.no}</td>
              <td className={`${cell} w-1/4 font-semibold`}>MI stage</td>
              <td className={cell}>{s.issueNo}</td>
            </tr>
            <tr>
              <td className={`${cell} font-semibold`}>Style</td>
              <td className={cell}>
                {p.style.styleName} / {p.style.styleId}
              </td>
              <td className={`${cell} font-semibold`}>Product</td>
              <td className={cell}>{p.style.product || '—'}</td>
            </tr>
            <tr>
              <td className={`${cell} font-semibold`}>Fabric</td>
              <td className={cell}>{p.style.fabric}</td>
              <td className={`${cell} font-semibold`}>Issued Qty</td>
              <td className={`${cell} font-bold`}>{s.issuedQty != null ? `${num(s.issuedQty)} pcs` : ''}</td>
            </tr>
            <tr>
              <td className={`${cell} font-semibold`}>Done by</td>
              <td className={cell} colSpan={3}>
                {job ? `Job worker: ${s.jobWorker}` : `Own unit – ${u.name}`}
              </td>
            </tr>
            <tr>
              <td className={`${cell} font-semibold`}>Sent</td>
              <td className={cell}>{s.sentAt ? fmtDate(s.sentAt) : ''}</td>
              <td className={`${cell} font-semibold`}>Received</td>
              <td className={cell}>{s.receivedAt ? fmtDate(s.receivedAt) : ''}</td>
            </tr>
            <tr>
              <td className={`${cell} font-semibold`}>Submitted</td>
              <td className={cell}>{s.submittedAt ? fmtDate(s.submittedAt) : ''}</td>
              <td className={`${cell} font-semibold`}>Confirmed</td>
              <td className={cell}>{s.confirmedAt ? fmtDate(s.confirmedAt) : ''}</td>
            </tr>
          </tbody>
        </table>

        <p className="mt-4 mb-1 font-bold">Cuttings &amp; Instructions</p>
        <table className="w-full border-collapse">
          <thead>
            <tr>
              <th className={`${cell} text-left`}>Cutting</th>
              <th className={`${cell} text-left`}>Style / Product</th>
              <th className={`${cell} text-left`}>Colours</th>
              <th className={`${cell} text-left`}>Assigned</th>
              <th className={`${cell} text-left`}>Lay / Sizes</th>
              <th className={`${cell} text-left`}>Instructions</th>
            </tr>
          </thead>
          <tbody>
            {cuttingEntriesOf(p).map((ce) => {
              const deptAssign = ce.departmentAssignments?.find((a) => a.unit === unit)
              return (
                <tr key={ce.id}>
                  <td className={`${cell} font-semibold`}>{ce.name}</td>
                  <td className={cell}>{ce.style.styleName} · {ce.productType || ce.style.product || '—'}</td>
                  <td className={cell}>{ce.colours?.join(', ') || ce.style.colour || '—'}</td>
                  <td className={cell}>
                    {unit === 'cutting'
                      ? ce.assignedMaster || '—'
                      : deptAssign?.worker || (ce.assignedMaster ? `Cut: ${ce.assignedMaster}` : '—')}
                  </td>
                  <td className={cell}>
                    {formatLayMarkingGrid(ce.layMarkingGrid) ||
                      ce.sizePlan?.map((sp) => `${sp.label}:${sp.qty}`).join(', ') ||
                      ce.cuttingForm?.laySize ||
                      '—'}
                  </td>
                  <td className={cell}>{ce.ownerInstructions || '—'}</td>
                </tr>
              )
            })}
          </tbody>
        </table>

        <p className="mt-4 mb-1 font-bold">Work done</p>
        <table className="w-full border-collapse">
          <tbody>
            {unit === 'cutting' ? (
              WORK_FIELDS.map((f, i) => (
                <tr key={f.key}>
                  <td className={`${cell} w-1/2`}>
                    {i + 1}. {f.label}
                  </td>
                  <td className={`${cell} h-8 font-semibold`}>{s.form?.[f.key]?.trim() || ''}</td>
                </tr>
              ))
            ) : (
              <>
                <tr>
                  <td className={`${cell} w-1/2`}>1. Issued QTY (pcs)</td>
                  <td className={`${cell} h-8 font-semibold`}>
                    {s.form?.receivedQty?.trim() || (s.issuedQty != null ? num(s.issuedQty) : '')}
                  </td>
                </tr>
                <tr>
                  <td className={`${cell} w-1/2`}>2. Received / Completed QTY (pcs)</td>
                  <td className={`${cell} h-8 font-semibold`}>{s.form?.prodQty?.trim() || ''}</td>
                </tr>
                <tr>
                  <td className={`${cell} w-1/2`}>3. Rejected / Damaged QTY (pcs)</td>
                  <td className={`${cell} h-8 font-semibold`}>{s.form?.rejectedQty?.trim() || ''}</td>
                </tr>
                <tr>
                  <td className={`${cell} w-1/2`}>4. Pending QTY (pcs)</td>
                  <td className={`${cell} h-8 font-semibold`}>
                    {(() => {
                      const iss = Number(s.form?.receivedQty) || s.issuedQty || 0
                      const good = Number(s.form?.prodQty) || 0
                      const rej = Number(s.form?.rejectedQty) || 0
                      return iss > 0 ? num(Math.max(0, iss - good - rej)) : ''
                    })()}
                  </td>
                </tr>
                <tr>
                  <td className={`${cell} w-1/2`}>5. Process Date</td>
                  <td className={`${cell} h-8 font-semibold`}>{s.form?.processDate ? fmtDate(s.form.processDate) : ''}</td>
                </tr>
                <tr>
                  <td className={`${cell} w-1/2`}>6. Responsible Person</td>
                  <td className={`${cell} h-8 font-semibold`}>{s.form?.responsible?.trim() || ''}</td>
                </tr>
                <tr>
                  <td className={`${cell} w-1/2`}>7. Remarks</td>
                  <td className={`${cell} h-8 font-semibold`}>{s.form?.remarks?.trim() || ''}</td>
                </tr>
              </>
            )}
          </tbody>
        </table>

        {job && (
          <>
            <p className="mt-4 mb-1 font-bold">
              Receipts from {s.jobWorker} · Issued {num(w.issued)} · Received {num(w.received)} · Rejected {num(w.rejected)} · Pending {num(w.pending)}
            </p>
            <table className="w-full border-collapse">
              <thead>
                <tr>
                  <th className={`${cell} text-left`}>Date</th>
                  <th className={`${cell} text-right`}>Received</th>
                  <th className={`${cell} text-right`}>Rejected</th>
                  <th className={`${cell} text-left`}>Note</th>
                </tr>
              </thead>
              <tbody>
                {s.receipts.map((r) => (
                  <tr key={r.id}>
                    <td className={cell}>{fmtDate(r.date)}</td>
                    <td className={`${cell} text-right`}>{num(r.received)}</td>
                    <td className={`${cell} text-right`}>{num(r.rejected)}</td>
                    <td className={cell}>{r.note}</td>
                  </tr>
                ))}
                {[0, 1].map((i) => (
                  <tr key={`blank${i}`}>
                    <td className={`${cell} h-8`} />
                    <td className={cell} />
                    <td className={cell} />
                    <td className={cell} />
                  </tr>
                ))}
              </tbody>
            </table>
          </>
        )}

        {unit === 'packing' && s.packedGrid && (
          <>
            <p className="mt-4 mb-1 font-bold">Packed pieces by colour &amp; size</p>
            <PackedGridView grid={s.packedGrid} />
          </>
        )}

        <div className="mt-10 grid grid-cols-2 gap-8">
          {[job ? `Unit / ${s.jobWorker}` : 'Unit', 'Owner'].map((who) => (
            <div key={who}>
              <div className="h-16 border border-slate-800" />
              <p className="mt-1 text-center text-xs font-semibold">Signature – {who}</p>
            </div>
          ))}
        </div>
      </div>
    </div>
  )
}
