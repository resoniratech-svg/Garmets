import { Link } from 'react-router'
import { productionTypeInfo, WORK_FIELDS } from '../data/constants'
import { checkQty, prodStatus, productionTypeOf } from '../data/derived'
import { num } from '../data/format'
import type { Measure, Production, StyleDetails, WorkForm } from '../data/types'
import { Badge, Icon, Info } from './ui'

export function BackLink({ to, label }: { to: string; label: string }) {
  return (
    <Link to={to} className="mb-3 -ml-2 inline-flex min-h-11 items-center gap-1 rounded-lg px-2 text-sm font-semibold text-indigo-700 hover:bg-indigo-50">
      <Icon name="back" className="size-4" /> {label}
    </Link>
  )
}

export function StatusBadge({ p }: { p: Production }) {
  const s = prodStatus(p)
  return <Badge tone={s.tone}>{s.label}</Badge>
}

export function ProductionTypeTag({ p }: { p: Pick<Production, 'productionType' | 'measure'> }) {
  const pt = productionTypeOf(p)
  return <Badge tone={pt === 'woven' ? 'amber' : 'indigo'}>{productionTypeInfo(pt).label}</Badge>
}

/** ✓ Matched / ▲ Extra / ▼ Short */
export function CheckLine({ total, bill, measure, compact }: { total: number; bill: number; measure: Measure; compact?: boolean }) {
  const c = checkQty(total, bill)
  const u = measure === 'kg' ? 'kg' : 'm'
  if (total <= 0 && bill <= 0) return <Badge tone="grey">Enter bill qty and pieces</Badge>
  if (c.kind === 'matched') return <Badge tone="green">✓ Matched</Badge>
  const text = `${c.kind === 'extra' ? '▲ Extra' : '▼ Short'} ${num(c.diff)} ${u}`
  return (
    <Badge tone={c.kind === 'extra' ? 'amber' : 'red'}>
      {text}
      {!compact && <span className="sr-only"> (entered {num(c.total)} {u})</span>}
    </Badge>
  )
}

/** Read-only view of unit form fields, including cutting reusable/scrap breakdown and department tracking. */
export function WorkFormView({ form }: { form?: WorkForm }) {
  const consumed = Number(form?.consumed ?? '') || 0
  const pcs = Number(form?.prodQty ?? '') || 0
  const avgPc = consumed > 0 && pcs > 0 ? Math.round((consumed / pcs) * 1000) / 1000 : 0
  const extraRows: [string, string][] = []
  if (form?.reusableLeftover?.trim()) extraRows.push(['Reusable Leftover Fabric', form.reusableLeftover])
  if (form?.scrapWastage?.trim() && form.scrapWastage.trim() !== form.wastage?.trim()) {
    extraRows.push(['Scrap Wastage', form.scrapWastage])
  }
  if (avgPc > 0) extraRows.push(['Avg Consumption / piece', String(avgPc)])
  if (form?.receivedQty?.trim()) extraRows.push(['Received QTY', form.receivedQty])
  if (form?.rejectedQty?.trim()) extraRows.push(['Rejected QTY', form.rejectedQty])
  if (form?.processDate?.trim()) extraRows.push(['Process Date', form.processDate])
  if (form?.responsible?.trim()) extraRows.push(['Responsible Person', form.responsible])
  if (form?.remarks?.trim()) extraRows.push(['Remarks', form.remarks])
  if (form?.dispatchInfo?.dispatchNo) extraRows.push(['Dispatch No', form.dispatchInfo.dispatchNo])
  if (form?.dispatchInfo?.customer) extraRows.push(['Customer', form.dispatchInfo.customer])
  if (form?.dispatchInfo?.cartons != null) extraRows.push(['Cartons', String(form.dispatchInfo.cartons)])
  if (form?.dispatchInfo?.dispatchDate) extraRows.push(['Dispatch Date', form.dispatchInfo.dispatchDate])
  if (form?.dispatchInfo?.vehicleNo) extraRows.push(['Vehicle / Transport', form.dispatchInfo.vehicleNo])
  if (form?.dispatchInfo?.invoiceNo) extraRows.push(['Invoice Ref', form.dispatchInfo.invoiceNo])

  return (
    <div className="space-y-4">
      <dl className="grid grid-cols-1 gap-x-6 gap-y-3 sm:grid-cols-2">
        {WORK_FIELDS.map((f) => (
          <div key={f.key} className="flex items-baseline justify-between gap-3 border-b border-slate-100 pb-2 sm:block sm:border-0 sm:pb-0">
            <dt className="text-sm text-slate-500">{f.label}</dt>
            <dd className={f.required ? 'text-base font-bold text-slate-900' : 'text-base font-semibold text-slate-900'}>
              {form?.[f.key]?.trim() || '—'}
            </dd>
          </div>
        ))}
        {extraRows.map(([label, val]) => (
          <div key={label} className="flex items-baseline justify-between gap-3 border-b border-slate-100 pb-2 sm:block sm:border-0 sm:pb-0">
            <dt className="text-sm text-slate-500">{label}</dt>
            <dd className="text-base font-semibold text-slate-900">{val}</dd>
          </div>
        ))}
      </dl>
      {form?.cuttingBatches && form.cuttingBatches.length > 0 && (
        <div>
          <p className="mb-1.5 text-xs font-semibold uppercase tracking-wide text-slate-500">Cutting Batches</p>
          <div className="overflow-x-auto rounded-lg border border-slate-200">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 text-slate-500">
                <tr>
                  <th className="px-2.5 py-1.5">Batch</th>
                  <th className="px-2.5 py-1.5">Size / Group</th>
                  <th className="px-2.5 py-1.5 text-right">Pieces</th>
                  <th className="px-2.5 py-1.5 text-right">Consumed</th>
                  <th className="px-2.5 py-1.5 text-right">Scrap</th>
                  <th className="px-2.5 py-1.5 text-right">Reusable</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {form.cuttingBatches.map((b) => (
                  <tr key={b.id}>
                    <td className="px-2.5 py-1.5 font-medium">{b.batchNo}</td>
                    <td className="px-2.5 py-1.5">{b.sizeGroup || b.sizes || '—'}</td>
                    <td className="px-2.5 py-1.5 text-right font-semibold">{num(b.pieces)}</td>
                    <td className="px-2.5 py-1.5 text-right">{num(b.consumed)}</td>
                    <td className="px-2.5 py-1.5 text-right">{num(b.scrapWastage)}</td>
                    <td className="px-2.5 py-1.5 text-right">{num(b.reusableLeftover)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  )
}

export function StyleView({ s }: { s: StyleDetails }) {
  const fabricSpecs = [s.fabric, s.colour, s.gsm && `${s.gsm} GSM`, s.width].filter(Boolean).join(' · ')
  const items: [string, string][] = [
    ['Style Name', s.styleName],
    ['Style ID', s.styleId],
    ['Product', s.product],
    ['Gender', s.gender],
    ['Model', s.model],
    ['Box Mode', s.boxMode ? `${s.boxMode} pcs / box` : ''],
    ['Status', s.status],
    ['Sleeves', s.sleeves],
    ['Fabric', fabricSpecs],
    ['Pattern', s.pattern ?? ''],
  ]
  return (
    <dl className="grid flex-1 auto-rows-fr grid-cols-2 gap-2.5">
      {items.map(([label, val]) => (
        <div key={label} className="flex min-w-0 flex-col justify-center rounded-lg border border-slate-100 bg-slate-50/60 px-3 py-2">
          <Info label={label}>{val}</Info>
        </div>
      ))}
    </dl>
  )
}
