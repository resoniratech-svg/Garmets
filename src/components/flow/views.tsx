import type { ReactNode } from 'react'
import { cuttingLabel, cuttingStatusLabel, issuePending, issueStatusLabel, personName, sectionName, sortSizes } from '../../data/derived'
import { fmtDate, money, num } from '../../data/format'
import type { Cutting, CuttingForm, Issue, Person, Production } from '../../data/types'
import { Badge, cx } from '../ui'

export const CUTTING_COLUMNS: { key: keyof Omit<CuttingForm, 'cutBySize'>; label: string; owner?: boolean }[] = [
  { key: 'rollWeight', label: 'Roll Weight' },
  { key: 'layMarkingQty', label: 'Lay Marking QTY' },
  { key: 'layMarkingQty', label: 'Lay Marking AVG', owner: true },
  { key: 'onePcAvg', label: '1 Pc Avg' },
  { key: 'layQty', label: 'Lay QTY' },
  { key: 'cuttingQty', label: 'Cutting Quantity' },
  { key: 'consumedFabric', label: 'Consumed Fabric' },
  { key: 'balance', label: 'Balance' },
]

export function CuttingStatusBadge({ c }: { c: Pick<Cutting, 'status'> }) {
  const s = cuttingStatusLabel(c)
  return <Badge tone={s.tone}>{s.label}</Badge>
}

export function IssueStatusBadge({ i }: { i: Pick<Issue, 'status'> }) {
  const s = issueStatusLabel(i.status)
  return <Badge tone={s.tone}>{s.label}</Badge>
}

export function Stat({ label, children, strong }: { label: string; children: ReactNode; strong?: boolean }) {
  return (
    <div className="min-w-0 rounded-lg bg-slate-50 px-3 py-2">
      <div className="text-xs font-medium text-slate-500">{label}</div>
      <div className={cx('truncate text-slate-900', strong ? 'text-xl font-bold' : 'text-base font-semibold')}>{children}</div>
    </div>
  )
}

/** The 8 cutting columns, read-only, in order */
export function CuttingFormView({ c, unit }: { c: Cutting; unit: string }) {
  const f = c.form
  if (!f) return <p className="text-sm text-slate-500">Not filled yet.</p>
  const vals = [
    `${num(f.rollWeight)} ${unit}`,
    num(f.layMarkingQty),
    `${num(c.layMarkingAvg)} ${unit}`,
    num(f.onePcAvg),
    num(f.layQty),
    num(f.cuttingQty),
    `${num(f.consumedFabric)} ${unit}`,
    `${num(f.balance)} ${unit}`,
  ]
  return (
    <div className="space-y-3">
      <div className="grid grid-cols-2 gap-2 md:grid-cols-4">
        {CUTTING_COLUMNS.map((col, i) => (
          <Stat key={col.label} label={col.label} strong={col.key === 'cuttingQty' && !col.owner}>
            {vals[i]}
          </Stat>
        ))}
      </div>
      <SizePcsRow title="Cut pieces by size" rows={f.cutBySize} />
    </div>
  )
}

export function SizePcsRow({ title, rows }: { title: string; rows: { size: string; pcs: number }[] }) {
  return (
    <div className="min-w-0">
      <div className="mb-1 text-xs font-semibold text-slate-500">{title}</div>
      <div className="flex flex-wrap gap-1.5">
        {rows.map((r) => (
          <span key={r.size} className="rounded-md border border-slate-200 bg-white px-2.5 py-1 text-sm">
            <b>{r.size}</b> {num(r.pcs)}
          </span>
        ))}
        <span className="rounded-md bg-slate-900 px-2.5 py-1 text-sm font-semibold text-white">Total {num(rows.reduce((s, r) => s + r.pcs, 0))}</span>
      </div>
    </div>
  )
}

/** Panels: Size → pieces issued, per cutting */
export function PanelsTable({ p, issue, received }: { p: Production; issue: Issue; received?: boolean }) {
  const pend = issuePending(issue)
  const byCut = [...new Set(issue.panels.map((l) => l.cuttingId))]
  return (
    <div className="space-y-3">
      {byCut.map((cid) => {
        const c = p.cuttings?.find((x) => x.id === cid)
        const rows = pend.rows.filter((r) => r.cuttingId === cid)
        const sizes = sortSizes(rows.map((r) => r.size))
        return (
          <div key={cid} className="min-w-0 rounded-lg border border-slate-200">
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1 border-b border-slate-100 bg-slate-50 px-3 py-2 text-sm">
              <b>{c ? cuttingLabel(c) : '?'}</b>
              <span>{c?.colour}</span>
              <span className="text-slate-600">
                {c?.styleSnapshot.styleName} {c?.styleSnapshot.styleId && `(${c.styleSnapshot.styleId})`}
              </span>
            </div>
            <div className="max-w-full overflow-x-auto">
              <table className="w-full text-center text-sm">
                <thead>
                  <tr className="text-xs text-slate-500">
                    <th className="px-2 py-1.5 text-left font-semibold">Size</th>
                    {sizes.map((z) => (
                      <th key={z} className="min-w-12 px-2 py-1.5 font-bold text-slate-900">
                        {z}
                      </th>
                    ))}
                    <th className="px-2 py-1.5 font-semibold">Total</th>
                  </tr>
                </thead>
                <tbody>
                  <tr className="border-t border-slate-100">
                    <th className="px-2 py-1.5 text-left text-xs font-semibold text-slate-500">Issued</th>
                    {sizes.map((z) => (
                      <td key={z} className="px-2 py-1.5 font-semibold">
                        {num(rows.find((r) => r.size === z)!.issued)}
                      </td>
                    ))}
                    <td className="px-2 py-1.5 font-bold">{num(rows.reduce((s, r) => s + r.issued, 0))}</td>
                  </tr>
                  {received && (
                    <>
                      <tr className="border-t border-slate-100">
                        <th className="px-2 py-1.5 text-left text-xs font-semibold text-slate-500">Received</th>
                        {sizes.map((z) => (
                          <td key={z} className="px-2 py-1.5">
                            {num(rows.find((r) => r.size === z)!.received)}
                          </td>
                        ))}
                        <td className="px-2 py-1.5 font-semibold">{num(rows.reduce((s, r) => s + r.received, 0))}</td>
                      </tr>
                      <tr className="border-t border-slate-100">
                        <th className="px-2 py-1.5 text-left text-xs font-semibold text-slate-500">Pending</th>
                        {sizes.map((z) => {
                          const v = rows.find((r) => r.size === z)!.pending
                          return (
                            <td key={z} className={cx('px-2 py-1.5 font-semibold', v > 0 ? 'text-amber-700' : 'text-emerald-700')}>
                              {num(v)}
                            </td>
                          )
                        })}
                        <td className="px-2 py-1.5 font-bold">{num(rows.reduce((s, r) => s + r.pending, 0))}</td>
                      </tr>
                    </>
                  )}
                </tbody>
              </table>
            </div>
          </div>
        )
      })}
    </div>
  )
}

/** Job card: what to do and how. Money only when `owner`. */
export function JobCardView({ issue, owner }: { issue: Issue; owner?: boolean }) {
  const jc = issue.jobCard
  return (
    <div className="space-y-3 text-sm">
      <div>
        <div className="text-xs font-semibold text-slate-500">Work to do</div>
        <p className="whitespace-pre-wrap text-base text-slate-900">{jc.work || '—'}</p>
      </div>
      <div>
        <div className="text-xs font-semibold text-slate-500">How to do it</div>
        <p className="whitespace-pre-wrap text-slate-800">{jc.how || '—'}</p>
      </div>
      {jc.photos.length > 0 && (
        <div className="flex flex-wrap gap-2">
          {jc.photos.map((src, i) => (
            <a key={i} href={src} target="_blank" rel="noreferrer">
              <img src={src} alt={`Design ${i + 1}`} className="size-24 rounded-lg border border-slate-200 object-cover" />
            </a>
          ))}
        </div>
      )}
      {jc.bomItems.length > 0 && (
        <div>
          <div className="text-xs font-semibold text-slate-500">BOM items for this work</div>
          <ul className="mt-1 space-y-0.5">
            {jc.bomItems.map((b, i) => (
              <li key={i}>
                {b.item} · {num(b.qty)} {b.unit}/pc
              </li>
            ))}
          </ul>
        </div>
      )}
      {owner && (
        <div className="rounded-lg bg-indigo-50 px-3 py-2 text-indigo-900">
          Job charge: {money(jc.chargePerPc)}/pc × {num(issue.issuedQty)} = <b>{money(jc.chargePerPc * issue.issuedQty)}</b>
        </div>
      )}
    </div>
  )
}

export function ReceiptsList({ p, issue }: { p: Production; issue: Issue }) {
  if (!issue.receipts.length) return <p className="text-sm text-slate-500">Nothing received yet.</p>
  return (
    <ul className="space-y-2">
      {[...issue.receipts].reverse().map((r, i) => (
        <li key={i} className="rounded-lg border border-slate-200 px-3 py-2 text-sm">
          <div className="flex flex-wrap justify-between gap-2">
            <span className="font-semibold">{fmtDate(r.at)} {r.at.slice(11, 16)}</span>
            <span className="font-semibold">{num(r.bySize.reduce((s, l) => s + l.pcs, 0))} pcs</span>
          </div>
          <div className="mt-1 flex flex-wrap gap-1.5 text-slate-700">
            {r.bySize.map((l, j) => {
              const c = p.cuttings?.find((x) => x.id === l.cuttingId)
              return (
                <span key={j} className="rounded bg-slate-100 px-2 py-0.5">
                  {c ? `C${c.no}` : ''} {l.size}: {num(l.pcs)}
                </span>
              )
            })}
          </div>
          {r.note && <div className="mt-1 text-slate-600">{r.note}</div>}
        </li>
      ))}
    </ul>
  )
}

export function IssueHeadline({ p, issue, people }: { p: Production; issue: Issue; people: Person[] }) {
  return (
    <span>
      <b>{sectionName(issue.section)}</b> → {personName(people, issue.personId)} <span className="text-slate-500">· {issue.miStage}</span>
      <span className="ml-1 text-slate-500">· {p.no}</span>
    </span>
  )
}
