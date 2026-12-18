import type { ReactNode } from 'react'
import { Link } from 'react-router'
import { COMPANY } from '../data/constants'
import { fmtDate, todayISO } from '../data/format'
import { Button } from './ui'

export const PRINT_CELL = 'border border-slate-800 px-2 py-1.5 text-xs'

export function PrintShell({
  backTo,
  backLabel,
  title,
  subtitle,
  printLabel = '🖨 Print',
  controls,
  children,
}: {
  backTo: string
  backLabel: string
  title: string
  subtitle?: string
  printLabel?: string
  controls?: ReactNode
  children: ReactNode
}) {
  return (
    <div className="min-h-dvh bg-slate-100 print:bg-white">
      <div className="border-b border-slate-200 bg-white print:hidden">
        <div className="mx-auto flex max-w-5xl items-center justify-between gap-3 px-4 py-3">
          <Link to={backTo} className="inline-flex min-h-11 items-center text-sm font-semibold text-indigo-700">
            ‹ {backLabel}
          </Link>
          <Button onClick={() => window.print()}>{printLabel}</Button>
        </div>
        {controls && <div className="mx-auto max-w-5xl border-t border-slate-100 px-4 py-2.5">{controls}</div>}
      </div>

      <div className="mx-auto my-4 max-w-5xl bg-white p-6 text-sm text-black shadow-sm print:my-0 print:max-w-none print:p-0 print:shadow-none">
        <div className="flex items-start justify-between gap-4 border-b-2 border-black pb-3">
          <div>
            <p className="text-xl font-bold">{COMPANY.name}</p>
            <p className="text-xs text-slate-700">{COMPANY.address.join(', ')}</p>
          </div>
          <div className="text-right">
            <p className="text-lg font-bold tracking-wide uppercase">{title}</p>
            {subtitle && <p className="text-xs font-semibold text-slate-700">{subtitle}</p>}
            <p className="text-xs text-slate-600">Printed {fmtDate(todayISO())}</p>
          </div>
        </div>

        {children}
      </div>
    </div>
  )
}
