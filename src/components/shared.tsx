import { Link } from 'react-router'
import { WORK_FIELDS } from '../data/constants'
import { checkQty, prodStatus } from '../data/derived'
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

/** Read-only view of the 7 unit fields. */
export function WorkFormView({ form }: { form?: WorkForm }) {
  return (
    <dl className="grid grid-cols-1 gap-x-6 gap-y-3 sm:grid-cols-2">
      {WORK_FIELDS.map((f) => (
        <div key={f.key} className="flex items-baseline justify-between gap-3 border-b border-slate-100 pb-2 sm:block sm:border-0 sm:pb-0">
          <dt className="text-sm text-slate-500">{f.label}</dt>
          <dd className={f.required ? 'text-base font-bold text-slate-900' : 'text-base font-semibold text-slate-900'}>
            {form?.[f.key]?.trim() || '—'}
          </dd>
        </div>
      ))}
    </dl>
  )
}

export function StyleView({ s }: { s: StyleDetails }) {
  return (
    <dl className="grid grid-cols-2 gap-x-4 gap-y-3 md:grid-cols-3">
      <Info label="Style Name">{s.styleName}</Info>
      <Info label="Style ID">{s.styleId}</Info>
      <Info label="Product">{s.product}</Info>
      <Info label="Gender">{s.gender}</Info>
      <Info label="Model">{s.model}</Info>
      <Info label="Box Mode">{s.boxMode && `${s.boxMode} pcs / box`}</Info>
      <Info label="Status">{s.status}</Info>
      <Info label="Sleeves">{s.sleeves}</Info>
      <Info label="Fabric">{s.fabric}</Info>
      {s.pattern && <Info label="Pattern">{s.pattern}</Info>}
    </dl>
  )
}
