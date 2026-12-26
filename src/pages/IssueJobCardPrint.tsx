import { useParams, useSearchParams } from 'react-router'
import { PRINT_CELL, PrintShell } from '../components/PrintShell'
import { Segmented } from '../components/ui'
import { cuttingLabel, personName, sectionName, sortSizes } from '../data/derived'
import { describeParts } from '../data/flowApi'
import { fmtDate, money, num } from '../data/format'
import { useData } from '../data/store'

/** Job card of one issue. The section copy never shows money; the owner can print either copy. */
export default function IssueJobCardPrint() {
  const { id, pid, iid } = useParams()
  const { db, user } = useData()
  const [search, setSearch] = useSearchParams()
  const owner = user?.role === 'owner'
  const p = db.productions.find((x) => x.id === (id ?? pid))
  const iss = p?.issues?.find((x) => x.id === iid)
  const backTo = owner ? `/production/${p?.id ?? ''}` : `/u/i/${p?.id ?? ''}/${iid ?? ''}`
  if (!p || !iss) return <p className="p-6">Job card not found.</p>
  const ownerCopy = owner && search.get('copy') !== 'section'
  const person = db.people?.find((x) => x.id === iss.personId)
  const byCut = [...new Set(iss.panels.map((l) => l.cuttingId))].map((cid) => p.cuttings!.find((c) => c.id === cid)!)
  return (
    <PrintShell
      backTo={backTo}
      backLabel={owner ? p.no : 'Back'}
      title="Job Card"
      subtitle={`${iss.miStage} · ${sectionName(iss.section)}${ownerCopy ? ' · owner copy' : ''}`}
      controls={
        owner && (
          <Segmented
            value={ownerCopy ? 'owner' : 'section'}
            onChange={(v) => setSearch(v === 'section' ? { copy: 'section' } : {})}
            options={[
              { value: 'owner', label: 'Owner copy' },
              { value: 'section', label: 'Section copy (no money)' },
            ]}
          />
        )
      }
    >
      <table className="mt-3 w-full border-collapse">
        <tbody>
          <tr>
            <td className={PRINT_CELL}>Production No</td>
            <td className={`${PRINT_CELL} font-bold`}>{p.no}</td>
            <td className={PRINT_CELL}>Issue</td>
            <td className={`${PRINT_CELL} font-bold`}>{iss.miStage}</td>
          </tr>
          <tr>
            <td className={PRINT_CELL}>Section</td>
            <td className={PRINT_CELL}>{sectionName(iss.section)}</td>
            <td className={PRINT_CELL}>Person</td>
            <td className={PRINT_CELL}>
              {personName(db.people, iss.personId)} {person && `(${person.type === 'inhouse' ? 'in-house' : 'outside'})`}
            </td>
          </tr>
          <tr>
            <td className={PRINT_CELL}>Cuttings</td>
            <td className={PRINT_CELL}>{describeParts(p, iss.parts)}</td>
            <td className={PRINT_CELL}>Sent</td>
            <td className={PRINT_CELL}>{fmtDate(iss.sentAt)}</td>
          </tr>
        </tbody>
      </table>

      <h3 className="mt-4 text-sm font-bold uppercase">Panels</h3>
      {byCut.map((c) => {
        const lines = iss.panels.filter((l) => l.cuttingId === c.id)
        const sizes = sortSizes(lines.map((l) => l.size))
        return (
          <table key={c.id} className="mt-2 w-full border-collapse text-center">
            <thead>
              <tr>
                <th className={`${PRINT_CELL} text-left`} colSpan={sizes.length + 2}>
                  {cuttingLabel(c)} · {c.colour} · {c.styleSnapshot.styleName} ({c.styleSnapshot.styleId}) {c.styleSnapshot.product}
                </th>
              </tr>
              <tr>
                <th className={`${PRINT_CELL} text-left`}>Size</th>
                {sizes.map((z) => (
                  <th key={z} className={PRINT_CELL}>
                    {z}
                  </th>
                ))}
                <th className={PRINT_CELL}>Total</th>
              </tr>
            </thead>
            <tbody>
              <tr>
                <td className={`${PRINT_CELL} text-left`}>Pieces</td>
                {sizes.map((z) => (
                  <td key={z} className={PRINT_CELL}>
                    {num(lines.find((l) => l.size === z)!.pcs)}
                  </td>
                ))}
                <td className={`${PRINT_CELL} font-bold`}>{num(lines.reduce((s, l) => s + l.pcs, 0))}</td>
              </tr>
              <tr>
                <td className={`${PRINT_CELL} text-left`}>Received</td>
                {sizes.map((z) => (
                  <td key={z} className={PRINT_CELL}>
                    &nbsp;
                  </td>
                ))}
                <td className={PRINT_CELL}>&nbsp;</td>
              </tr>
            </tbody>
          </table>
        )
      })}

      <h3 className="mt-4 text-sm font-bold uppercase">Work to do</h3>
      <p className="mt-1 text-sm whitespace-pre-wrap">{iss.jobCard.work || '—'}</p>
      <h3 className="mt-3 text-sm font-bold uppercase">How to do it</h3>
      <p className="mt-1 text-sm whitespace-pre-wrap">{iss.jobCard.how || '—'}</p>
      {iss.jobCard.photos.length > 0 && (
        <div className="mt-2 flex flex-wrap gap-2">
          {iss.jobCard.photos.map((src, i) => (
            <img key={i} src={src} alt={`Design ${i + 1}`} className="h-40 border border-slate-400 object-contain" />
          ))}
        </div>
      )}
      {iss.jobCard.bomItems.length > 0 && (
        <>
          <h3 className="mt-3 text-sm font-bold uppercase">BOM items</h3>
          <table className="mt-1 w-full border-collapse">
            <thead>
              <tr>
                <th className={`${PRINT_CELL} text-left`}>Item</th>
                <th className={PRINT_CELL}>Qty / pc</th>
                <th className={PRINT_CELL}>Unit</th>
                <th className={PRINT_CELL}>For {num(iss.issuedQty)} pcs</th>
              </tr>
            </thead>
            <tbody>
              {iss.jobCard.bomItems.map((b, i) => (
                <tr key={i}>
                  <td className={PRINT_CELL}>{b.item}</td>
                  <td className={`${PRINT_CELL} text-center`}>{num(b.qty)}</td>
                  <td className={`${PRINT_CELL} text-center`}>{b.unit}</td>
                  <td className={`${PRINT_CELL} text-center`}>{num(b.qty * iss.issuedQty)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </>
      )}

      <div className="mt-4 flex justify-between border-t-2 border-black pt-2 text-sm font-bold">
        <span>Issued QTY: {num(iss.issuedQty)}</span>
        {ownerCopy && (
          <span>
            Job charge: {money(iss.jobCard.chargePerPc)}/pc × {num(iss.issuedQty)} = {money(iss.jobCard.chargePerPc * iss.issuedQty)}
          </span>
        )}
      </div>
      <div className="mt-10 grid grid-cols-2 gap-8 text-xs">
        <div className="border-t border-black pt-1">Issued by</div>
        <div className="border-t border-black pt-1">Received by ({personName(db.people, iss.personId)})</div>
      </div>
    </PrintShell>
  )
}
