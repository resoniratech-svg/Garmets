import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
  type ButtonHTMLAttributes,
  type ComponentProps,
  type ReactNode,
} from 'react'
import { unitInfo } from '../data/constants'
import type { Tone } from '../data/derived'
import { cleanNumber } from '../data/format'
import type { UnitId } from '../data/types'

const cx = (...c: (string | false | null | undefined)[]) => c.filter(Boolean).join(' ')

/* ---------- Button ---------- */

type Variant = 'primary' | 'secondary' | 'danger' | 'success' | 'ghost'
const VARIANTS: Record<Variant, string> = {
  primary: 'bg-indigo-600 text-white hover:bg-indigo-700 active:bg-indigo-800 disabled:bg-indigo-300',
  secondary: 'bg-white text-slate-800 border border-slate-300 hover:bg-slate-50 disabled:text-slate-400',
  danger: 'bg-white text-red-700 border border-red-300 hover:bg-red-50 disabled:text-red-300',
  success: 'bg-emerald-600 text-white hover:bg-emerald-700 active:bg-emerald-800 disabled:bg-emerald-300',
  ghost: 'text-indigo-700 hover:bg-indigo-50 disabled:text-slate-400',
}

export function Button({
  variant = 'primary',
  full,
  size = 'md',
  className,
  ...rest
}: ButtonHTMLAttributes<HTMLButtonElement> & { variant?: Variant; full?: boolean; size?: 'md' | 'lg' }) {
  return (
    <button
      type="button"
      className={cx(
        'inline-flex min-h-11 items-center justify-center gap-2 rounded-lg px-4 font-semibold transition disabled:cursor-not-allowed',
        size === 'lg' ? 'min-h-13 text-lg' : 'text-base',
        VARIANTS[variant],
        full && 'w-full',
        className,
      )}
      {...rest}
    />
  )
}

/* ---------- Card ---------- */

export function Card({
  title,
  action,
  children,
  className,
}: {
  title?: ReactNode
  action?: ReactNode
  children: ReactNode
  className?: string
}) {
  return (
    <section className={cx('rounded-xl border border-slate-200 bg-white p-4 shadow-sm md:p-5', className)}>
      {(title || action) && (
        <div className="mb-3 flex items-center justify-between gap-3">
          {title && <h2 className="text-base font-semibold text-slate-900">{title}</h2>}
          {action}
        </div>
      )}
      {children}
    </section>
  )
}

/* ---------- Form fields ---------- */

export const inputCls =
  'block w-full min-h-11 rounded-lg border border-slate-300 bg-white px-3 text-base text-slate-900 placeholder:text-slate-400 focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-200 disabled:bg-slate-50'

export function Field({
  label,
  required,
  error,
  children,
  className,
}: {
  label: ReactNode
  required?: boolean
  error?: string
  children: ReactNode
  className?: string
}) {
  const Wrap = typeof label === 'string' ? 'label' : 'div'
  return (
    <Wrap className={cx('block', className)}>
      <span className="mb-1 block text-sm font-medium text-slate-700">
        {label}
        {required && <span className="text-red-600"> *</span>}
      </span>
      {children}
      {error && <span className="mt-1 block text-sm text-red-600">{error}</span>}
    </Wrap>
  )
}

export function Input({ className, ...rest }: ComponentProps<'input'>) {
  return <input className={cx(inputCls, className)} {...rest} />
}

/** Text field that opens the number keypad and accepts digits and one dot. */
export function NumInput({
  value,
  onValue,
  className,
  ...rest
}: Omit<ComponentProps<'input'>, 'value' | 'onChange' | 'type'> & { value: string; onValue: (v: string) => void }) {
  return (
    <input
      type="text"
      inputMode="decimal"
      autoComplete="off"
      className={cx(inputCls, className)}
      value={value}
      onChange={(e) => onValue(cleanNumber(e.target.value))}
      {...rest}
    />
  )
}

/**
 * Type-or-pick field: type any value, or open the list and pick one.
 * The list narrows as you type; your own new value is kept as typed.
 */
export function Combo({
  value,
  onValue,
  options,
  className,
  numeric,
  onAddNew,
  addNewLabel,
  ...rest
}: Omit<ComponentProps<'input'>, 'value' | 'onChange' | 'type'> & {
  value: string
  onValue: (v: string) => void
  options: string[]
  numeric?: boolean
  onAddNew?: (value: string) => void
  addNewLabel?: string
}) {
  const [open, setOpen] = useState(false)
  const [typed, setTyped] = useState(false)
  const inputRef = useRef<HTMLInputElement>(null)
  const q = value.trim().toLowerCase()
  const list = typed && q ? options.filter((o) => o.toLowerCase().includes(q)) : options
  const isNew = !!q && !options.some((o) => o.toLowerCase() === q)

  return (
    <div
      className="relative"
      onBlur={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget as Node)) setOpen(false)
      }}
    >
      <input
        ref={inputRef}
        type="text"
        role="combobox"
        aria-expanded={open}
        autoComplete="off"
        inputMode={numeric ? 'numeric' : undefined}
        className={cx(inputCls, 'pr-11', className)}
        value={value}
        onChange={(e) => {
          onValue(numeric ? e.target.value.replace(/[^0-9]/g, '') : e.target.value)
          setTyped(true)
          setOpen(true)
        }}
        onFocus={() => {
          setTyped(false)
          setOpen(true)
        }}
        onKeyDown={(e) => {
          // Escape closes only the list when it is open, not a popup around it
          if (e.key === 'Escape' && open) e.nativeEvent.stopPropagation()
          if (e.key === 'Escape' || e.key === 'Enter' || e.key === 'Tab') setOpen(false)
        }}
        {...rest}
      />
      <button
        type="button"
        tabIndex={-1}
        aria-label="Show list"
        className="absolute inset-y-0 right-0 grid w-11 place-items-center text-slate-500"
        onMouseDown={(e) => e.preventDefault()}
        onClick={() => {
          setTyped(false)
          setOpen((o) => !o)
          inputRef.current?.focus()
        }}
      >
        <Icon name="down" className="size-4" />
      </button>
      {open && (list.length > 0 || isNew) && (
        <ul role="listbox" className="absolute z-40 mt-1 max-h-64 w-full overflow-auto rounded-lg border border-slate-200 bg-white py-1 shadow-lg">
          {isNew && (
            <li>
              {onAddNew ? (
                <button
                  type="button"
                  tabIndex={-1}
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => {
                    setOpen(false)
                    onAddNew(value.trim())
                  }}
                  className="flex min-h-11 w-full items-center gap-1.5 bg-indigo-50/70 px-3 text-left text-sm font-semibold text-indigo-700 hover:bg-indigo-100"
                >
                  <span>+ Add &ldquo;{value.trim()}&rdquo;{addNewLabel ? ` to ${addNewLabel}` : ''}</span>
                </button>
              ) : (
                <div className="px-3 py-2 text-sm text-slate-500">
                  New: <b className="text-slate-800">{value.trim()}</b> — keep typing or pick below
                </div>
              )}
            </li>
          )}
          {list.map((o) => (
            <li key={o}>
              <button
                type="button"
                tabIndex={-1}
                role="option"
                aria-selected={o === value}
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => {
                  onValue(o)
                  setOpen(false)
                }}
                className={cx(
                  'flex min-h-11 w-full items-center px-3 text-left text-base hover:bg-indigo-50',
                  o === value && 'font-semibold text-indigo-700',
                )}
              >
                {o}
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}

export function Select({ className, children, ...rest }: ComponentProps<'select'>) {
  return (
    <select className={cx(inputCls.replace('block ', ''), 'h-11 pr-8', className)} {...rest}>
      {children}
    </select>
  )
}

export function TextArea({ className, ...rest }: ComponentProps<'textarea'>) {
  return <textarea className={cx(inputCls, 'min-h-24 py-2', className)} {...rest} />
}

/** Row of toggle buttons, e.g. Kg | Metre */
export function Segmented<T extends string>({
  options,
  value,
  onChange,
  className,
}: {
  options: { value: T; label: string }[]
  value: T
  onChange: (v: T) => void
  className?: string
}) {
  return (
    <div className={cx('inline-flex rounded-lg border border-slate-300 bg-slate-50 p-1', className)} role="radiogroup">
      {options.map((o) => (
        <button
          key={o.value}
          type="button"
          role="radio"
          aria-checked={value === o.value}
          onClick={() => onChange(o.value)}
          className={cx(
            'min-h-11 flex-1 rounded-md px-4 text-sm font-semibold whitespace-nowrap transition',
            value === o.value ? 'bg-indigo-600 text-white shadow-sm' : 'text-slate-700 hover:bg-white',
          )}
        >
          {o.label}
        </button>
      ))}
    </div>
  )
}

/* ---------- Badges / tags ---------- */

const TONES: Record<Tone, string> = {
  green: 'bg-emerald-50 text-emerald-800 border-emerald-200',
  amber: 'bg-amber-50 text-amber-800 border-amber-200',
  red: 'bg-red-50 text-red-700 border-red-200',
  grey: 'bg-slate-100 text-slate-600 border-slate-200',
  indigo: 'bg-indigo-50 text-indigo-700 border-indigo-200',
}

export function Badge({ tone, children, className }: { tone: Tone; children: ReactNode; className?: string }) {
  return (
    <span
      className={cx(
        'inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-semibold whitespace-nowrap',
        TONES[tone],
        className,
      )}
    >
      {children}
    </span>
  )
}

export function UnitTag({ unit, short, className }: { unit: UnitId; short?: boolean; className?: string }) {
  const u = unitInfo(unit)
  return (
    <span
      className={cx(
        'inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-xs font-semibold whitespace-nowrap',
        u.tag,
        className,
      )}
    >
      <span className={cx('size-2 rounded-full', u.dot)} />
      {short ? u.short : u.name}
    </span>
  )
}

/* ---------- Layout helpers ---------- */

export function PageTitle({ title, sub, action }: { title: ReactNode; sub?: ReactNode; action?: ReactNode }) {
  return (
    <div className="mb-4 flex flex-wrap items-start justify-between gap-3 md:mb-6">
      <div className="min-w-0">
        <h1 className="text-2xl font-bold text-slate-900">{title}</h1>
        {sub && <div className="mt-1 text-sm text-slate-500">{sub}</div>}
      </div>
      {action && <div className="hidden max-w-full shrink-0 md:block">{action}</div>}
    </div>
  )
}

/** Main buttons: full width, pinned above the bottom menu on phones; inline on desktop. */
export function ActionBar({ children }: { children: ReactNode }) {
  return (
    <div className="fixed inset-x-0 bottom-[calc(4rem+env(safe-area-inset-bottom))] z-20 border-t border-slate-200 bg-white/95 p-3 backdrop-blur md:static md:mt-6 md:border-0 md:bg-transparent md:p-0">
      <div className="flex gap-2 *:flex-1 md:justify-end md:*:flex-none">{children}</div>
    </div>
  )
}

export function EmptyState({ title, text, action }: { title: string; text?: string; action?: ReactNode }) {
  return (
    <div className="rounded-xl border border-dashed border-slate-300 px-6 py-10 text-center">
      <p className="text-base font-semibold text-slate-800">{title}</p>
      {text && <p className="mt-1 text-sm text-slate-500">{text}</p>}
      {action && <div className="mt-4">{action}</div>}
    </div>
  )
}

export function Info({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="min-w-0">
      <dt className="text-xs font-medium uppercase tracking-wide text-slate-500">{label}</dt>
      <dd className="mt-0.5 break-words text-sm font-medium text-slate-900">{children || '—'}</dd>
    </div>
  )
}

/* ---------- Responsive list: cards on phone, table on desktop ---------- */

export interface Column<T> {
  label: string
  cell: (row: T) => ReactNode
  className?: string
}

export function DataList<T>({
  rows,
  columns,
  card,
  rowKey,
  onOpen,
}: {
  rows: T[]
  columns: Column<T>[]
  card: (row: T) => ReactNode
  rowKey: (row: T) => string
  onOpen?: (row: T) => void
}) {
  return (
    <>
      <div className="space-y-3 md:hidden">
        {rows.map((r) => (
          <div
            key={rowKey(r)}
            role={onOpen ? 'button' : undefined}
            tabIndex={onOpen ? 0 : undefined}
            onClick={onOpen ? () => onOpen(r) : undefined}
            onKeyDown={onOpen ? (e) => e.key === 'Enter' && onOpen(r) : undefined}
            className={cx(
              'rounded-xl border border-slate-200 bg-white p-4 shadow-sm',
              onOpen && 'cursor-pointer active:bg-slate-50',
            )}
          >
            {card(r)}
          </div>
        ))}
      </div>
      <div className="hidden overflow-x-auto rounded-xl border border-slate-200 bg-white shadow-sm md:block">
        <table className="w-full text-left text-sm">
          <thead className="bg-slate-50 text-xs uppercase tracking-wide text-slate-500">
            <tr>
              {columns.map((c) => (
                <th key={c.label} className={cx('px-4 py-3 font-semibold', c.className)}>
                  {c.label}
                </th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {rows.map((r) => (
              <tr
                key={rowKey(r)}
                onClick={onOpen ? () => onOpen(r) : undefined}
                className={cx(onOpen && 'cursor-pointer hover:bg-indigo-50/40')}
              >
                {columns.map((c) => (
                  <td key={c.label} className={cx('px-4 py-3 align-middle', c.className)}>
                    {c.cell(r)}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  )
}

/* ---------- Modal (bottom sheet on phones) ---------- */

export function Modal({
  open,
  onClose,
  title,
  children,
  footer,
}: {
  open: boolean
  onClose: () => void
  title: ReactNode
  children: ReactNode
  footer?: ReactNode
}) {
  useEffect(() => {
    if (!open) return
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose()
    document.addEventListener('keydown', onKey)
    const prev = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    return () => {
      document.removeEventListener('keydown', onKey)
      document.body.style.overflow = prev
    }
  }, [open, onClose])

  if (!open) return null
  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-slate-900/40 md:items-center md:p-6" onClick={onClose}>
      <div
        role="dialog"
        aria-modal="true"
        className="flex max-h-[90dvh] w-full flex-col rounded-t-2xl bg-white shadow-xl md:max-w-5xl md:rounded-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between gap-3 border-b border-slate-100 px-5 py-4">
          <h2 className="text-lg font-semibold text-slate-900">{title}</h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="-mr-2 grid size-11 place-items-center rounded-lg text-2xl leading-none text-slate-500 hover:bg-slate-100"
          >
            ×
          </button>
        </div>
        <div className="overflow-y-auto px-5 py-4">{children}</div>
        {footer && (
          <div className="flex gap-2 border-t border-slate-100 px-5 py-3 pb-[calc(0.75rem+env(safe-area-inset-bottom))] *:flex-1">
            {footer}
          </div>
        )}
      </div>
    </div>
  )
}

/* ---------- Toast ---------- */

interface ToastMsg {
  id: number
  text: string
  kind: 'ok' | 'error'
}
const ToastCtx = createContext<{ ok: (t: string) => void; error: (t: string) => void } | null>(null)

export function ToastProvider({ children }: { children: ReactNode }) {
  const [list, setList] = useState<ToastMsg[]>([])
  const n = useRef(0)
  const push = useCallback((text: string, kind: ToastMsg['kind']) => {
    const id = ++n.current
    setList((l) => [...l, { id, text, kind }])
    setTimeout(() => setList((l) => l.filter((t) => t.id !== id)), 3000)
  }, [])
  const api = useRef({ ok: (t: string) => push(t, 'ok'), error: (t: string) => push(t, 'error') })
  return (
    <ToastCtx.Provider value={api.current}>
      {children}
      <div className="pointer-events-none fixed inset-x-0 top-3 z-[60] flex flex-col items-center gap-2 px-4" aria-live="polite">
        {list.map((t) => (
          <div
            key={t.id}
            className={cx(
              'rounded-lg px-4 py-3 text-sm font-semibold text-white shadow-lg',
              t.kind === 'ok' ? 'bg-emerald-600' : 'bg-red-600',
            )}
          >
            {t.text}
          </div>
        ))}
      </div>
    </ToastCtx.Provider>
  )
}

export function useToast() {
  const c = useContext(ToastCtx)
  if (!c) throw new Error('useToast must be used inside ToastProvider')
  return c
}

/** Runs an action; shows a success toast, or the error message if it throws. Returns true on success. */
export function useRun() {
  const toast = useToast()
  return useCallback(
    (fn: () => unknown, success?: string | (() => string)): boolean => {
      try {
        fn()
        if (success) toast.ok(typeof success === 'function' ? success() : success)
        return true
      } catch (e) {
        toast.error(e instanceof Error ? e.message : 'Something went wrong')
        return false
      }
    },
    [toast],
  )
}

/* ---------- Icons ---------- */

const ICONS = {
  home: 'M3 10.5 12 3l9 7.5V20a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1z',
  inward: 'M12 3v12m0 0-4-4m4 4 4-4M4 17v2a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-2',
  stock: 'M21 8 12 3 3 8v8l9 5 9-5zM3 8l9 5 9-5M12 13v8',
  productions: 'M12 3 2 8l10 5 10-5zM2 13l10 5 10-5M2 18l10 5 10-5',
  inbox: 'M4 13h4l1 3h6l1-3h4M6 4h12l3 9v6a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1v-6z',
  clock: 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM12 7v5l3 2',
  done: 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM8 12l3 3 5-6',
  logout: 'M15 4h3a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2h-3M10 17l-5-5 5-5M5 12h11',
  back: 'M15 18l-6-6 6-6',
  chevron: 'M9 18l6-6-6-6',
  down: 'M6 9l6 6 6-6',
  styles: 'M9 3 4 6v4l3-1v12h10V9l3 1V6l-5-3a3 3 0 0 1-6 0z',
  workers: 'M16 20v-1a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v1M9 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM22 20v-1a4 4 0 0 0-3-3.9M16 3.1a4 4 0 0 1 0 7.8',
  finished: 'M20 7 12 3 4 7v10l8 4 8-4zM4 7l8 4 8-4M12 11v10M8 5l8 4',
  masters: 'M4 6a2 2 0 0 1 2-2h12a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2zM4 10h16M10 10v10',
  truck: 'M3 7h11v10H3zM14 10h4l3 3v4h-7zM7.5 19a1.5 1.5 0 1 0 0-3 1.5 1.5 0 0 0 0 3zM17.5 19a1.5 1.5 0 1 0 0-3 1.5 1.5 0 0 0 0 3z',
  layers: 'M12 3 3 8l9 5 9-5zM3 13l9 5 9-5M3 18l9 5 9-5',
  party: 'M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2M9 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM23 21v-2a4 4 0 0 0-3-3.87M16 3.13a4 4 0 0 1 0 7.75',
  more: 'M5 12h.01M12 12h.01M19 12h.01',
}

export function Icon({ name, className }: { name: keyof typeof ICONS; className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" className={cx('size-5', className)} aria-hidden="true">
      <path d={ICONS[name]} />
    </svg>
  )
}

export { cx }
