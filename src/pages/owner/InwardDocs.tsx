import { useEffect, useState } from 'react'
import { Link, useParams } from 'react-router'
import { Button, cx } from '../../components/ui'
import { COMPANY } from '../../data/constants'
import {
  checkQty,
  inwardDate,
  inwardFabricOfPiece,
  inwardFabricTotals,
  inwardUnit,
  pieceColour,
  piecePcsCount,
  pieceUnit,
} from '../../data/derived'
import { fmtDate, inWordsINR, money, num, num3, qty, round2, round3, toNum } from '../../data/format'
import { useData } from '../../data/store'
import type { Inward } from '../../data/types'

/** Shared Shortage / Excess reconciliation strip printed at the bottom of every inward slip */
export function InwardShortageExcessFooter({ inw, className }: { inw: Inward; className?: string }) {
  const measure = inwardUnit(inw)
  const u = measure === 'kg' ? 'KG' : 'MTR'
  const summary = inwardFabricTotals(inw)
  const matchQty = measure === 'kg' ? summary.totalKg : summary.totalM
  const chk = checkQty(matchQty, inw.billQty)
  const diffLabel =
    matchQty <= 0 && inw.billQty <= 0
      ? '—'
      : chk.kind === 'matched'
        ? `Matched ✓ (0 ${u})`
        : chk.kind === 'extra'
          ? `Excess: +${num3(chk.diff)} ${u}`
          : `Shortage: −${num3(chk.diff)} ${u}`
  const tone =
    chk.kind === 'matched'
      ? 'text-emerald-800'
      : chk.kind === 'extra'
        ? 'text-amber-800'
        : 'text-red-700'

  return (
    <div className={cx('break-inside-avoid border border-slate-800 bg-slate-50 px-3 py-2 text-xs print:bg-slate-50', className)}>
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex flex-wrap items-center gap-4">
          <span>
            Bill Qty: <b>{num3(inw.billQty)} {u}</b>
          </span>
          <span>
            Entered ({u}): <b>{num3(matchQty)} {u}</b>
          </span>
          {summary.totalKg > 0 && summary.totalM > 0 && (
            <span>
              Totals: <b>{num3(summary.totalKg)} KG</b> · <b>{num3(summary.totalM)} MTR</b>
            </span>
          )}
        </div>
        <span className={cx('text-sm font-bold', tone)}>{diffLabel}</span>
      </div>
    </div>
  )
}

export function splitIntoColumns<T>(items: T[], cols: number): T[][] {
  if (cols <= 1 || items.length <= 1) return [items]
  const actualCols = Math.min(cols, items.length)
  const perCol = Math.ceil(items.length / actualCols)
  const out: T[][] = []
  for (let c = 0; c < actualCols; c++) {
    const slice = items.slice(c * perCol, (c + 1) * perCol)
    if (slice.length > 0) out.push(slice)
  }
  return out
}

export function ColumnCountToggle({
  cols,
  options = [1, 2, 3],
  onChange,
}: {
  cols: 1 | 2 | 3
  options?: readonly (1 | 2 | 3)[]
  onChange: (c: 1 | 2 | 3) => void
}) {
  return (
    <div className="inline-flex rounded-lg border border-slate-300 bg-slate-50 p-0.5" role="group" aria-label="Table columns">
      {options.map((c) => (
        <button
          key={c}
          type="button"
          onClick={() => onChange(c)}
          className={cx(
            'rounded-md px-2.5 py-1 text-xs font-semibold transition',
            cols === c ? 'bg-indigo-600 text-white shadow-sm' : 'text-slate-700 hover:bg-white',
          )}
        >
          {c} Col{c === 1 ? '' : 's'}
        </button>
      ))}
    </div>
  )
}

export type InwardDocTab = 'inward' | 'invoice' | 'packing-slip'

export function InwardDocHeaderBar({
  inwardId,
  inwardNo,
  active,
  printLabel,
  extraControls,
}: {
  inwardId: string
  inwardNo: string
  active: InwardDocTab
  printLabel: string
  extraControls?: React.ReactNode
}) {
  const tabs: { id: InwardDocTab; label: string; to: string }[] = [
    { id: 'inward', label: 'Inward', to: `/inward/${inwardId}/print` },
    { id: 'invoice', label: 'Tax Invoice', to: `/inward/${inwardId}/invoice` },
    { id: 'packing-slip', label: 'Packing Slip', to: `/inward/${inwardId}/packing-slip` },
  ]
  return (
    <div className="border-b border-slate-200 bg-white print:hidden">
      <div className="mx-auto flex max-w-5xl flex-wrap items-center justify-between gap-3 px-4 py-3">
        <div className="flex flex-wrap items-center gap-3">
          <Link to={`/inward/${inwardId}`} className="inline-flex min-h-10 items-center text-sm font-semibold text-indigo-700 hover:underline">
            ‹ {inwardNo}
          </Link>
          <div className="inline-flex rounded-lg border border-slate-300 bg-slate-50 p-0.5" role="tablist" aria-label="Document type">
            {tabs.map((t) => (
              <Link
                key={t.id}
                to={t.to}
                role="tab"
                aria-selected={active === t.id}
                className={cx(
                  'rounded-md px-3 py-1.5 text-xs font-semibold transition sm:text-sm',
                  active === t.id ? 'bg-indigo-600 text-white shadow-sm' : 'text-slate-700 hover:bg-white',
                )}
              >
                {t.label}
              </Link>
            ))}
          </div>
        </div>
        <div className="flex items-center gap-2">
          {extraControls}
          <Button onClick={() => window.print()}>{printLabel}</Button>
        </div>
      </div>
    </div>
  )
}

/** Single Inward Printable Sheet (Bill & Transport details + Fabrics summary) */
export function InwardSheetPrint() {
  const { id } = useParams()
  const { db } = useData()
  const inw = db.inwards.find((i) => i.id === id)

  if (!inw) {
    return (
      <div className="p-6">
        <Link to="/inward" className="font-semibold text-indigo-700">
          ‹ Inward
        </Link>
        <p className="mt-4">Inward not found.</p>
      </div>
    )
  }

  const measure = inwardUnit(inw)
  const u = measure === 'kg' ? 'kg' : 'm'
  const summary = inwardFabricTotals(inw)
  const fmtSepQty = (kgVal: number, mVal: number) =>
    [kgVal > 0 ? `${num3(kgVal)} KG` : '', mVal > 0 ? `${num3(mVal)} MTR` : ''].filter(Boolean).join(' + ') || `0 ${u.toUpperCase()}`
  const matchQty = measure === 'kg' ? summary.totalKg : summary.totalM
  const chk = checkQty(matchQty, inw.billQty)
  const valueDiff = round2(summary.totalValue - (inw.billAmount || 0))
  const cell = 'border border-slate-800 px-2 py-1.5 text-xs'

  return (
    <div className="min-h-dvh bg-slate-100 print:bg-white">
      <InwardDocHeaderBar inwardId={inw.id} inwardNo={inw.no} active="inward" printLabel="🖨 Print Inward" />

      <div className="mx-auto my-4 max-w-5xl bg-white p-6 text-sm text-black shadow-sm print:my-0 print:max-w-none print:p-0 print:shadow-none">
        <div className="flex items-start justify-between gap-4 border-b-2 border-black pb-3">
          <div>
            <p className="text-xl font-bold">{COMPANY.name}</p>
            <p className="text-xs text-slate-700">{COMPANY.address.join(', ')}</p>
          </div>
          <div className="text-right">
            <p className="text-lg font-bold tracking-wide uppercase">FABRIC INWARD REPORT</p>
            <p className="font-semibold">{inw.no}</p>
            <p className="text-xs text-slate-600">GRD {fmtDate(inwardDate(inw))}</p>
          </div>
        </div>

        <dl className="mt-3 grid grid-cols-2 gap-x-6 gap-y-2 border border-slate-800 p-3 text-xs sm:grid-cols-4">
          <div>
            <dt className="font-semibold uppercase text-slate-600">Goods Received Date (GRD)</dt>
            <dd className="font-semibold">{fmtDate(inwardDate(inw))}</dd>
          </div>
          <div>
            <dt className="font-semibold uppercase text-slate-600">Inward No</dt>
            <dd className="font-bold">{inw.no}</dd>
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
            <dt className="font-semibold uppercase text-slate-600">LOT (Parcels)</dt>
            <dd>{inw.lot != null ? inw.lot : inw.bags || '—'}</dd>
          </div>
          <div>
            <dt className="font-semibold uppercase text-slate-600">Bill No</dt>
            <dd className="font-semibold">{inw.billNo || '—'}</dd>
          </div>
          <div>
            <dt className="font-semibold uppercase text-slate-600">Bill Date</dt>
            <dd>{inw.billDate ? fmtDate(inw.billDate) : '—'}</dd>
          </div>
          <div>
            <dt className="font-semibold uppercase text-slate-600">Bill Amount</dt>
            <dd className="font-semibold">{inw.billAmount ? money(inw.billAmount) : '—'}</dd>
          </div>
          <div>
            <dt className="font-semibold uppercase text-slate-600">Bill Quantity</dt>
            <dd className="font-semibold">
              {qty(inw.billQty, measure)} ({measure === 'kg' ? 'Kgs' : 'Meters'})
            </dd>
          </div>
          <div>
            <dt className="font-semibold uppercase text-slate-600">Entered vs Bill</dt>
            <dd className="font-bold">
              {num3(matchQty)} {u.toUpperCase()} ·{' '}
              {chk.kind === 'matched' ? 'Matched ✓' : `${chk.kind === 'extra' ? 'Extra' : 'Short'} ${num3(chk.diff)} ${u.toUpperCase()}`}
            </dd>
          </div>
        </dl>

        {/* Fabrics Summary */}
        <h3 className="mt-4 mb-1.5 text-xs font-bold uppercase tracking-wide text-slate-700">Fabrics in this bill</h3>
        <table className="w-full border-collapse">
          <thead>
            <tr className="bg-slate-100 print:bg-slate-100">
              <th className={`${cell} text-left font-bold`}>Fabric Name</th>
              <th className={`${cell} text-left font-bold`}>Specs</th>
              <th className={`${cell} text-right font-bold`}>Rate ({`₹/${u}`})</th>
              <th className={`${cell} text-right font-bold`}>Lumps / Rolls</th>
              <th className={`${cell} text-right font-bold`}>Quantity</th>
              <th className={`${cell} text-right font-bold`}>Value (₹)</th>
            </tr>
          </thead>
          <tbody>
            {inw.fabrics.map((fab) => {
              const f = summary.byFabric.find((x) => x.fabricId === fab.id)
              const specs = [fab.colour, fab.gsm && `${fab.gsm} GSM`, fab.width && `W ${fab.width}`].filter(Boolean).join(' · ') || '—'
              return (
                <tr key={fab.id}>
                  <td className={`${cell} font-semibold`}>{fab.name}</td>
                  <td className={cell}>{specs}</td>
                  <td className={`${cell} text-right`}>{money(fab.price)}</td>
                  <td className={`${cell} text-right`}>{f ? `${f.lumps}L · ${f.rolls}R` : '—'}</td>
                  <td className={`${cell} text-right font-semibold`}>{f ? fmtSepQty(f.qtyKg, f.qtyM) : '—'}</td>
                  <td className={`${cell} text-right font-semibold`}>{f ? money(f.value) : '—'}</td>
                </tr>
              )
            })}
          </tbody>
          <tfoot>
            <tr className="bg-slate-50 font-bold print:bg-slate-50">
              <td colSpan={3} className={cell}>
                Total ({inw.fabrics.length} fabric{inw.fabrics.length === 1 ? '' : 's'})
              </td>
              <td className={`${cell} text-right`}>
                {summary.lumps}L · {summary.rolls}R
              </td>
              <td className={`${cell} text-right`}>{fmtSepQty(summary.totalKg, summary.totalM)}</td>
              <td className={`${cell} text-right`}>
                {money(summary.totalValue)}
                {inw.billAmount > 0 && valueDiff !== 0 && (
                  <span className="block text-[10px] font-normal text-slate-600">
                    Bill {money(inw.billAmount)} ({valueDiff > 0 ? '+' : '−'}
                    {money(Math.abs(valueDiff))})
                  </span>
                )}
              </td>
            </tr>
          </tfoot>
        </table>

        <InwardShortageExcessFooter inw={inw} className="mt-4" />

        <div className="mt-10 grid grid-cols-2 gap-10 text-xs">
          <div className="border-t border-black pt-1 font-semibold">Prepared by / Store In-charge</div>
          <div className="border-t border-black pt-1 text-right font-semibold">Authorised Signatory</div>
        </div>
      </div>
    </div>
  )
}

interface InvoiceLineRow {
  id: string
  sr: string
  itemName: string
  colour: string
  hsn: string
  baleNo: string
  pcs: string
  weight: string
  rate: string
  amount: string
}

interface InvoiceConfig {
  companyGstin: string
  copyType: string
  companyName: string
  companyAddress: string
  supplierName: string
  supplierAddress: string
  supplierGstin: string
  salesmanName: string
  lrNo: string
  inwardNo: string
  jwSalesNo: string
  invoiceNo: string
  invoiceDate: string
  grRrNo: string
  transport: string
  vehicleNo: string
  station: string
  eWayBillNo: string
  transportName: string
  noOfPkg: string
  materialStore: string
  parcelsLots: string
  terms: string
  grdDate: string
  discountPct: string
  freight: string
  cgstPct: string
  sgstPct: string
  igstPct: string
  tcs: string
  autoRoundOff: boolean
  rows: InvoiceLineRow[]
}

const invoiceStorageKey = (inwardId: string) => `garments_inward_invoice_${inwardId}`

const newEmptyInvoiceRow = (sr = ''): InvoiceLineRow => ({
  id: `${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
  sr,
  itemName: '',
  colour: '',
  hsn: '60063200',
  baleNo: '',
  pcs: '',
  weight: '',
  rate: '',
  amount: '',
})

const buildRowsFromInward = (inw: ReturnType<typeof useData>['db']['inwards'][number]): InvoiceLineRow[] => {
  const map = new Map<string, { sr: number; itemName: string; colour: string; baleNo: string; pcs: number; weight: number; rate: number }>()
  const list: typeof map extends Map<string, infer V> ? V[] : never = []
  for (const pc of inw.pieces) {
    const fab = inwardFabricOfPiece(inw, pc)
    const clr = (pieceColour(inw, pc) || fab.colour || '').trim()
    const bale = (pc.parcelNo || '').trim()
    const pUnit = pieceUnit(inw, pc)
    const rate = fab.price || pc.rate || 0
    const key = `${fab.id}::${clr.toLowerCase()}::${bale.toLowerCase()}::${pUnit}`
    let item = map.get(key)
    if (!item) {
      item = {
        sr: list.length + 1,
        itemName: fab.name,
        colour: clr.toUpperCase(),
        baleNo: bale,
        pcs: 0,
        weight: 0,
        rate,
      }
      map.set(key, item)
      list.push(item)
    }
    item.pcs += piecePcsCount(pc)
    item.weight = round3(item.weight + pc.qty)
  }
  if (list.length === 0) return [newEmptyInvoiceRow('1')]
  return list.map((x) => ({
    id: `row_${x.sr}_${Math.random().toString(36).slice(2, 6)}`,
    sr: String(x.sr),
    itemName: x.itemName,
    colour: x.colour,
    hsn: '60063200',
    baleNo: x.baleNo || '—',
    pcs: String(x.pcs),
    weight: String(round3(x.weight)),
    rate: String(x.rate),
    amount: String(round2(x.weight * x.rate)),
  }))
}

const defaultInvoiceConfig = (inw: ReturnType<typeof useData>['db']['inwards'][number]): InvoiceConfig => ({
  companyGstin: '36ACGFA8768H1ZY',
  copyType: 'Original for Recipient',
  companyName: COMPANY.name,
  companyAddress: COMPANY.address.join(', '),
  supplierName: inw.supplier,
  supplierAddress: inw.supplierLocation ?? inw.location ?? '',
  supplierGstin: '',
  salesmanName: '',
  lrNo: inw.lrNo ?? '',
  inwardNo: inw.no,
  jwSalesNo: '',
  invoiceNo: inw.billNo || inw.no,
  invoiceDate: fmtDate(inw.billDate || inwardDate(inw)),
  grRrNo: inw.lrNo ?? '',
  transport: inw.transport ?? '',
  vehicleNo: '',
  station: inw.supplierLocation ?? inw.location ?? '',
  eWayBillNo: '',
  transportName: inw.transport ?? '',
  noOfPkg: String(inw.lot != null ? inw.lot : inw.pieces.length),
  materialStore: 'KNR STORE',
  parcelsLots: String(inw.lot != null ? inw.lot : inw.pieces.length),
  terms: `E.& O.E. · Goods checked on inward receipt (${inw.no}).`,
  grdDate: fmtDate(inwardDate(inw)),
  discountPct: '0',
  freight: '0',
  cgstPct: '0',
  sgstPct: '0',
  igstPct: '5',
  tcs: '0',
  autoRoundOff: true,
  rows: buildRowsFromInward(inw),
})

const blankInvoiceConfig = (): InvoiceConfig => ({
  companyGstin: '36ACGFA8768H1ZY',
  copyType: 'Original for Recipient',
  companyName: COMPANY.name,
  companyAddress: COMPANY.address.join(', '),
  supplierName: '',
  supplierAddress: '',
  supplierGstin: '',
  salesmanName: '',
  lrNo: '',
  inwardNo: '',
  jwSalesNo: '',
  invoiceNo: '',
  invoiceDate: '',
  grRrNo: '',
  transport: '',
  vehicleNo: '',
  station: '',
  eWayBillNo: '',
  transportName: '',
  noOfPkg: '',
  materialStore: 'KNR STORE',
  parcelsLots: '',
  terms: 'E.& O.E.',
  grdDate: '',
  discountPct: '0',
  freight: '0',
  cgstPct: '0',
  sgstPct: '0',
  igstPct: '5',
  tcs: '0',
  autoRoundOff: true,
  rows: [newEmptyInvoiceRow('1')],
})

const inlineInputCls =
  'w-full min-w-0 rounded-xs border-b border-dashed border-indigo-300/80 bg-indigo-50/35 px-1 py-0.5 text-inherit font-inherit focus:border-indigo-600 focus:bg-white focus:outline-none print:rounded-none print:border-0 print:bg-transparent print:p-0'

/** Standalone Inline-Editable Printable GST Tax Invoice */
export function InwardInvoicePrint() {
  const { id } = useParams()
  const { db } = useData()
  const inw = db.inwards.find((i) => i.id === id)
  const [cfg, setCfg] = useState<InvoiceConfig | null>(null)

  useEffect(() => {
    if (!inw) return
    const def = defaultInvoiceConfig(inw)
    try {
      const saved = localStorage.getItem(invoiceStorageKey(inw.id))
      if (saved) {
        const parsed = JSON.parse(saved)
        setCfg({
          ...def,
          ...parsed,
          rows: Array.isArray(parsed.rows) && parsed.rows.length > 0 ? parsed.rows : def.rows,
        })
      } else {
        setCfg(def)
      }
    } catch {
      setCfg(def)
    }
  }, [inw])

  if (!inw || !cfg) {
    return (
      <div className="p-6">
        <Link to="/inward" className="font-semibold text-indigo-700">
          ‹ Inward
        </Link>
        <p className="mt-4">Inward not found.</p>
      </div>
    )
  }

  const persistCfg = (next: InvoiceConfig) => {
    try {
      localStorage.setItem(invoiceStorageKey(inw.id), JSON.stringify(next))
    } catch {
      /* ignore storage quota */
    }
  }

  const updateCfg = (patch: Partial<InvoiceConfig>) => {
    setCfg((prev) => {
      if (!prev) return prev
      const next = { ...prev, ...patch }
      persistCfg(next)
      return next
    })
  }

  const updateRow = (rowId: string, patch: Partial<InvoiceLineRow>) => {
    setCfg((prev) => {
      if (!prev) return prev
      const nextRows = prev.rows.map((r) => {
        if (r.id !== rowId) return r
        const updated = { ...r, ...patch }
        if ((patch.weight !== undefined || patch.rate !== undefined) && patch.amount === undefined) {
          updated.amount = String(round2(toNum(updated.weight) * toNum(updated.rate)))
        }
        return updated
      })
      const next = { ...prev, rows: nextRows }
      persistCfg(next)
      return next
    })
  }

  const addInvoiceRow = () => {
    setCfg((prev) => {
      if (!prev) return prev
      const next = { ...prev, rows: [...prev.rows, newEmptyInvoiceRow(String(prev.rows.length + 1))] }
      persistCfg(next)
      return next
    })
  }

  const removeInvoiceRow = (rowId: string) => {
    setCfg((prev) => {
      if (!prev || prev.rows.length <= 1) return prev
      const next = { ...prev, rows: prev.rows.filter((r) => r.id !== rowId) }
      persistCfg(next)
      return next
    })
  }

  const discPct = toNum(cfg.discountPct)
  const freight = round2(toNum(cfg.freight))
  const cgstPct = toNum(cfg.cgstPct)
  const sgstPct = toNum(cfg.sgstPct)
  const igstPct = toNum(cfg.igstPct)
  const tcs = round2(toNum(cfg.tcs))

  const totalPcs = round2(cfg.rows.reduce((s, r) => s + toNum(r.pcs), 0))
  const totalWeight = round3(cfg.rows.reduce((s, r) => s + toNum(r.weight), 0))
  const grossAmt = round2(cfg.rows.reduce((s, r) => s + toNum(r.amount), 0))
  const totalDisc = round2(grossAmt * (discPct / 100))
  const taxableAmt = round2(grossAmt - totalDisc + freight)
  const cgstAmt = round2((taxableAmt * cgstPct) / 100)
  const sgstAmt = round2((taxableAmt * sgstPct) / 100)
  const igstAmt = round2((taxableAmt * igstPct) / 100)
  const beforeRound = round2(taxableAmt + cgstAmt + sgstAmt + igstAmt + tcs)
  const grandTotal = cfg.autoRoundOff ? Math.round(beforeRound) : beforeRound
  const roundOff = round2(grandTotal - beforeRound)

  const cell = 'border border-black px-1.5 py-1 text-xs'

  return (
    <div className="min-h-dvh bg-slate-100 print:bg-white">
      <InwardDocHeaderBar
        inwardId={inw.id}
        inwardNo={inw.no}
        active="invoice"
        printLabel="🖨 Print Tax Invoice"
        extraControls={
          <div className="flex items-center gap-2">
            <Button
              variant="secondary"
              className="!min-h-9 !px-3 text-xs"
              onClick={() => updateCfg(defaultInvoiceConfig(inw))}
              title="Re-fill from inward data"
            >
              ↺ Load from Inward
            </Button>
            <Button
              variant="secondary"
              className="!min-h-9 !px-3 text-xs"
              onClick={() => updateCfg(blankInvoiceConfig())}
              title="Clear all fields to type a fresh independent invoice"
            >
              Clear Blank
            </Button>
          </div>
        }
      />

      <div className="mx-auto my-4 max-w-5xl bg-white p-6 text-xs text-black shadow-sm print:my-0 print:max-w-none print:p-0 print:shadow-none">
        <p className="mb-2 text-[11px] font-medium text-indigo-700 print:hidden">
          Every field below is directly editable in place (independent of Inward). Highlights disappear automatically when printed.
        </p>

        {/* Top GSTIN & Company Banner */}
        <div className="border-x border-t border-black px-3 py-2">
          <div className="grid grid-cols-[1fr_auto_1fr] items-center gap-2 text-[11px] font-semibold">
            <div className="flex items-center gap-1">
              <span className="shrink-0">GSTIN :</span>
              <input
                aria-label="Company GSTIN"
                value={cfg.companyGstin}
                onChange={(e) => updateCfg({ companyGstin: e.target.value })}
                className={cx(inlineInputCls, 'max-w-44 font-semibold uppercase')}
              />
            </div>
            <span className="uppercase tracking-wider">TAX INVOICE</span>
            <div className="flex justify-end">
              <input
                aria-label="Copy type"
                value={cfg.copyType}
                onChange={(e) => updateCfg({ copyType: e.target.value })}
                className={cx(inlineInputCls, 'max-w-44 text-right font-semibold')}
              />
            </div>
          </div>
          <div className="mt-1 space-y-1 text-center">
            <input
              aria-label="Company Name"
              value={cfg.companyName}
              onChange={(e) => updateCfg({ companyName: e.target.value })}
              className={cx(inlineInputCls, 'text-center text-xl font-bold uppercase tracking-wide')}
            />
            <input
              aria-label="Company Address"
              value={cfg.companyAddress}
              onChange={(e) => updateCfg({ companyAddress: e.target.value })}
              className={cx(inlineInputCls, 'text-center text-[11px] text-slate-700')}
            />
          </div>
        </div>

        {/* Supplier Details + Invoice Metadata (2-column box, all inline editable) */}
        <div className="grid grid-cols-1 border border-black md:grid-cols-2 print:grid-cols-2">
          <div className="border-b border-black p-2.5 md:border-r md:border-b-0 print:border-r print:border-b-0">
            <p className="text-[11px] font-bold italic underline">Supplier Details :</p>
            <input
              aria-label="Supplier Name"
              value={cfg.supplierName}
              placeholder="Supplier / Party Name"
              onChange={(e) => updateCfg({ supplierName: e.target.value })}
              className={cx(inlineInputCls, 'mt-1 text-sm font-bold')}
            />
            <input
              aria-label="Supplier Address"
              value={cfg.supplierAddress}
              placeholder="Supplier Address / City"
              onChange={(e) => updateCfg({ supplierAddress: e.target.value })}
              className={cx(inlineInputCls, 'mt-0.5 text-[11px] text-slate-700')}
            />
            <dl className="mt-2 grid grid-cols-[7.5rem_1fr] items-center gap-y-1 text-[11px]">
              <dt className="font-semibold">GSTIN / UIN</dt>
              <dd className="flex items-center gap-1">
                <span>:</span>
                <input
                  aria-label="Supplier GSTIN"
                  value={cfg.supplierGstin}
                  placeholder="GSTIN"
                  onChange={(e) => updateCfg({ supplierGstin: e.target.value })}
                  className={inlineInputCls}
                />
              </dd>
              <dt className="font-semibold">Salesman Name</dt>
              <dd className="flex items-center gap-1">
                <span>:</span>
                <input
                  aria-label="Salesman Name"
                  value={cfg.salesmanName}
                  placeholder="—"
                  onChange={(e) => updateCfg({ salesmanName: e.target.value })}
                  className={inlineInputCls}
                />
              </dd>
              <dt className="font-semibold">Lr No</dt>
              <dd className="flex items-center gap-1">
                <span>:</span>
                <input
                  aria-label="LR No"
                  value={cfg.lrNo}
                  placeholder="—"
                  onChange={(e) => updateCfg({ lrNo: e.target.value })}
                  className={inlineInputCls}
                />
              </dd>
              <dt className="font-semibold">Inward No</dt>
              <dd className="flex items-center gap-1 font-bold">
                <span>:</span>
                <input
                  aria-label="Inward No"
                  value={cfg.inwardNo}
                  placeholder="—"
                  onChange={(e) => updateCfg({ inwardNo: e.target.value })}
                  className={cx(inlineInputCls, 'font-bold')}
                />
              </dd>
              <dt className="font-semibold">J W Sales No</dt>
              <dd className="flex items-center gap-1">
                <span>:</span>
                <input
                  aria-label="JW Sales No"
                  value={cfg.jwSalesNo}
                  placeholder="—"
                  onChange={(e) => updateCfg({ jwSalesNo: e.target.value })}
                  className={inlineInputCls}
                />
              </dd>
            </dl>
          </div>

          <div className="p-2.5">
            <dl className="grid grid-cols-[8rem_1fr] items-center gap-y-1 text-[11px]">
              <dt className="font-semibold">Invoice No.</dt>
              <dd className="flex items-center gap-1 font-bold">
                <span>:</span>
                <input
                  aria-label="Invoice No"
                  value={cfg.invoiceNo}
                  onChange={(e) => updateCfg({ invoiceNo: e.target.value })}
                  className={cx(inlineInputCls, 'font-bold')}
                />
              </dd>
              <dt className="font-semibold">Dated</dt>
              <dd className="flex items-center gap-1">
                <span>:</span>
                <input
                  aria-label="Invoice Date"
                  value={cfg.invoiceDate}
                  onChange={(e) => updateCfg({ invoiceDate: e.target.value })}
                  className={inlineInputCls}
                />
              </dd>
              <dt className="font-semibold">GR/RR No.</dt>
              <dd className="flex items-center gap-1">
                <span>:</span>
                <input
                  aria-label="GR/RR No"
                  value={cfg.grRrNo}
                  placeholder="—"
                  onChange={(e) => updateCfg({ grRrNo: e.target.value })}
                  className={inlineInputCls}
                />
              </dd>
              <dt className="font-semibold">Transport</dt>
              <dd className="flex items-center gap-1">
                <span>:</span>
                <input
                  aria-label="Transport"
                  value={cfg.transport}
                  placeholder="—"
                  onChange={(e) => updateCfg({ transport: e.target.value })}
                  className={inlineInputCls}
                />
              </dd>
              <dt className="font-semibold">Vehicle No.</dt>
              <dd className="flex items-center gap-1">
                <span>:</span>
                <input
                  aria-label="Vehicle No"
                  value={cfg.vehicleNo}
                  placeholder="—"
                  onChange={(e) => updateCfg({ vehicleNo: e.target.value })}
                  className={inlineInputCls}
                />
              </dd>
              <dt className="font-semibold">Station</dt>
              <dd className="flex items-center gap-1">
                <span>:</span>
                <input
                  aria-label="Station"
                  value={cfg.station}
                  placeholder="—"
                  onChange={(e) => updateCfg({ station: e.target.value })}
                  className={inlineInputCls}
                />
              </dd>
              <dt className="font-semibold">E-Way Bill No.</dt>
              <dd className="flex items-center gap-1">
                <span>:</span>
                <input
                  aria-label="E-Way Bill No"
                  value={cfg.eWayBillNo}
                  placeholder="—"
                  onChange={(e) => updateCfg({ eWayBillNo: e.target.value })}
                  className={inlineInputCls}
                />
              </dd>
              <dt className="font-semibold">Transport Name</dt>
              <dd className="flex items-center gap-1">
                <span>:</span>
                <input
                  aria-label="Transport Name"
                  value={cfg.transportName}
                  placeholder="—"
                  onChange={(e) => updateCfg({ transportName: e.target.value })}
                  className={inlineInputCls}
                />
              </dd>
              <dt className="font-semibold">No of Pkg</dt>
              <dd className="flex items-center gap-1">
                <span>:</span>
                <input
                  aria-label="No of Pkg"
                  value={cfg.noOfPkg}
                  placeholder="0"
                  onChange={(e) => updateCfg({ noOfPkg: e.target.value })}
                  className={inlineInputCls}
                />
              </dd>
              <dt className="font-semibold">Material Store</dt>
              <dd className="flex items-center gap-1">
                <span>:</span>
                <input
                  aria-label="Material Store"
                  value={cfg.materialStore}
                  onChange={(e) => updateCfg({ materialStore: e.target.value })}
                  className={inlineInputCls}
                />
              </dd>
            </dl>
          </div>
        </div>

        {/* Item Table — exact 9 columns, every cell inline editable */}
        <table className="w-full border-collapse">
          <thead>
            <tr className="bg-slate-100 print:bg-slate-100">
              <th className={`${cell} w-12 text-center font-bold`}>SR</th>
              <th className={`${cell} text-left font-bold`}>Item Name</th>
              <th className={`${cell} w-28 text-left font-bold`}>Colour</th>
              <th className={`${cell} w-24 text-center font-bold`}>HSN</th>
              <th className={`${cell} w-20 text-center font-bold`}>Bale No</th>
              <th className={`${cell} w-16 text-right font-bold`}>Pcs</th>
              <th className={`${cell} w-24 text-right font-bold`}>Weight</th>
              <th className={`${cell} w-20 text-right font-bold`}>Rate</th>
              <th className={`${cell} w-28 text-right font-bold`}>Amount</th>
              <th className="w-7 border-y border-r border-black print:hidden" />
            </tr>
          </thead>
          <tbody>
            {cfg.rows.map((r, idx) => (
              <tr key={r.id}>
                <td className={`${cell} text-center`}>
                  <input
                    aria-label={`Row ${idx + 1} SR`}
                    value={r.sr}
                    onChange={(e) => updateRow(r.id, { sr: e.target.value })}
                    className={cx(inlineInputCls, 'text-center tabular-nums')}
                  />
                </td>
                <td className={cell}>
                  <input
                    aria-label={`Row ${idx + 1} Item Name`}
                    value={r.itemName}
                    placeholder="Item Name"
                    onChange={(e) => updateRow(r.id, { itemName: e.target.value })}
                    className={cx(inlineInputCls, 'font-semibold uppercase')}
                  />
                </td>
                <td className={cell}>
                  <input
                    aria-label={`Row ${idx + 1} Colour`}
                    value={r.colour}
                    placeholder="Colour"
                    onChange={(e) => updateRow(r.id, { colour: e.target.value })}
                    className={cx(inlineInputCls, 'uppercase')}
                  />
                </td>
                <td className={cell}>
                  <input
                    aria-label={`Row ${idx + 1} HSN`}
                    value={r.hsn}
                    onChange={(e) => updateRow(r.id, { hsn: e.target.value })}
                    className={cx(inlineInputCls, 'text-center')}
                  />
                </td>
                <td className={cell}>
                  <input
                    aria-label={`Row ${idx + 1} Bale No`}
                    value={r.baleNo}
                    placeholder="—"
                    onChange={(e) => updateRow(r.id, { baleNo: e.target.value })}
                    className={cx(inlineInputCls, 'text-center')}
                  />
                </td>
                <td className={cell}>
                  <input
                    aria-label={`Row ${idx + 1} Pcs`}
                    value={r.pcs}
                    inputMode="decimal"
                    placeholder="0"
                    onChange={(e) => updateRow(r.id, { pcs: e.target.value })}
                    className={cx(inlineInputCls, 'text-right tabular-nums')}
                  />
                </td>
                <td className={cell}>
                  <input
                    aria-label={`Row ${idx + 1} Weight`}
                    value={r.weight}
                    inputMode="decimal"
                    placeholder="0"
                    onChange={(e) => updateRow(r.id, { weight: e.target.value })}
                    className={cx(inlineInputCls, 'text-right font-medium tabular-nums')}
                  />
                </td>
                <td className={cell}>
                  <input
                    aria-label={`Row ${idx + 1} Rate`}
                    value={r.rate}
                    inputMode="decimal"
                    placeholder="0"
                    onChange={(e) => updateRow(r.id, { rate: e.target.value })}
                    className={cx(inlineInputCls, 'text-right tabular-nums')}
                  />
                </td>
                <td className={cell}>
                  <input
                    aria-label={`Row ${idx + 1} Amount`}
                    value={r.amount}
                    inputMode="decimal"
                    placeholder="0"
                    onChange={(e) => updateRow(r.id, { amount: e.target.value })}
                    className={cx(inlineInputCls, 'text-right font-semibold tabular-nums')}
                  />
                </td>
                <td className="border-y border-r border-black px-1 text-center print:hidden">
                  <button
                    type="button"
                    aria-label={`Remove invoice row ${idx + 1}`}
                    disabled={cfg.rows.length <= 1}
                    onClick={() => removeInvoiceRow(r.id)}
                    className="grid size-5 place-items-center rounded text-slate-400 hover:bg-red-50 hover:text-red-600 disabled:opacity-30"
                  >
                    ×
                  </button>
                </td>
              </tr>
            ))}
            <tr className="print:hidden">
              <td colSpan={10} className="border border-black bg-slate-50/70 px-2 py-1">
                <button type="button" onClick={addInvoiceRow} className="text-xs font-semibold text-indigo-700 hover:underline">
                  + Add Row
                </button>
              </td>
            </tr>
            {/* Empty spacer row for printed sheet proportions */}
            <tr className="hidden print:table-row">
              <td className={`${cell} h-14`} />
              <td className={cell} />
              <td className={cell} />
              <td className={cell} />
              <td className={cell} />
              <td className={cell} />
              <td className={cell} />
              <td className={cell} />
              <td className={cell} />
            </tr>
          </tbody>
          <tfoot>
            <tr className="bg-slate-50 font-bold print:bg-slate-50">
              <td colSpan={5} className={`${cell} text-right`}>
                Total :
              </td>
              <td className={`${cell} text-right tabular-nums`}>{num(totalPcs)}</td>
              <td className={`${cell} text-right whitespace-nowrap tabular-nums`}>{num(totalWeight)}</td>
              <td className={cell} />
              <td className={`${cell} text-right tabular-nums`}>{num(grossAmt)}</td>
              <td className="border-y border-r border-black print:hidden" />
            </tr>
          </tfoot>
        </table>

        {/* Bottom 2-column Summary & Tax Breakdown (inline editable) */}
        <div className="grid grid-cols-1 border-x border-b border-black md:grid-cols-[1.2fr_1fr] print:grid-cols-[1.2fr_1fr]">
          <div className="flex flex-col justify-between border-b border-black p-2.5 text-[11px] md:border-r md:border-b-0 print:border-r print:border-b-0">
            <div className="space-y-1.5">
              <div className="flex flex-wrap items-center gap-x-6 gap-y-1">
                <span className="inline-flex items-center gap-1 whitespace-nowrap">
                  <b>Parcels / Lots :</b>
                  <input
                    aria-label="Parcels / Lots"
                    value={cfg.parcelsLots}
                    onChange={(e) => updateCfg({ parcelsLots: e.target.value })}
                    className={cx(inlineInputCls, '!w-16 font-semibold')}
                  />
                </span>
                <span>
                  <b>Total Pcs :</b> {num(totalPcs)}
                </span>
              </div>
              <p className="border-y border-slate-300 py-1.5 text-xs font-bold">{inWordsINR(grandTotal)}</p>
              <div>
                <p className="font-bold underline">TERMS &amp; CONDITION</p>
                <textarea
                  aria-label="Terms and Conditions"
                  rows={2}
                  value={cfg.terms}
                  onChange={(e) => updateCfg({ terms: e.target.value })}
                  className={cx(inlineInputCls, 'mt-0.5 resize-none text-[10px] text-slate-700')}
                />
              </div>
            </div>
            <div className="mt-4 flex flex-wrap items-center justify-between gap-2 pt-2 text-[10px] text-slate-600">
              <span>Receiver&apos;s Signature : ___________________</span>
              <span className="inline-flex items-center gap-1 whitespace-nowrap">
                <span>GRD</span>
                <input
                  aria-label="GRD Date"
                  value={cfg.grdDate}
                  onChange={(e) => updateCfg({ grdDate: e.target.value })}
                  className={cx(inlineInputCls, '!w-24 text-[10px]')}
                />
              </span>
            </div>
          </div>

          <div className="flex flex-col justify-between p-2.5 text-[11px]">
            <div className="space-y-1">
              <div className="flex items-center justify-between gap-2">
                <span className="inline-flex items-center gap-1 whitespace-nowrap">
                  DISCOUNT AMT (
                  <input
                    aria-label="Discount %"
                    value={cfg.discountPct}
                    onChange={(e) => updateCfg({ discountPct: e.target.value })}
                    className={cx(inlineInputCls, '!w-12 text-center tabular-nums')}
                  />
                  %)
                </span>
                <span className="tabular-nums">{num(totalDisc)}</span>
              </div>
              <div className="flex items-center justify-between gap-2">
                <span className="whitespace-nowrap">FREIGHT / ADD AMOUNT</span>
                <input
                  aria-label="Freight / Add Amount"
                  value={cfg.freight}
                  onChange={(e) => updateCfg({ freight: e.target.value })}
                  className={cx(inlineInputCls, '!w-24 text-right tabular-nums')}
                />
              </div>
              <div className="flex justify-between border-y border-slate-300 py-1 font-bold">
                <span>TOTAL AMOUNT</span>
                <span className="tabular-nums">{num(taxableAmt)}</span>
              </div>
              <div className="flex items-center justify-between gap-2">
                <span className="inline-flex items-center gap-1 whitespace-nowrap">
                  CGST (
                  <input
                    aria-label="CGST %"
                    value={cfg.cgstPct}
                    onChange={(e) => updateCfg({ cgstPct: e.target.value })}
                    className={cx(inlineInputCls, '!w-12 text-center tabular-nums')}
                  />
                  %)
                </span>
                <span className="tabular-nums">{num(cgstAmt)}</span>
              </div>
              <div className="flex items-center justify-between gap-2">
                <span className="inline-flex items-center gap-1 whitespace-nowrap">
                  SGST (
                  <input
                    aria-label="SGST %"
                    value={cfg.sgstPct}
                    onChange={(e) => updateCfg({ sgstPct: e.target.value })}
                    className={cx(inlineInputCls, '!w-12 text-center tabular-nums')}
                  />
                  %)
                </span>
                <span className="tabular-nums">{num(sgstAmt)}</span>
              </div>
              <div className="flex items-center justify-between gap-2 font-semibold">
                <span className="inline-flex items-center gap-1 whitespace-nowrap">
                  IGST (
                  <input
                    aria-label="IGST %"
                    value={cfg.igstPct}
                    onChange={(e) => updateCfg({ igstPct: e.target.value })}
                    className={cx(inlineInputCls, '!w-12 text-center tabular-nums')}
                  />
                  %)
                </span>
                <span className="tabular-nums">{num(igstAmt)}</span>
              </div>
              <div className="flex items-center justify-between gap-2">
                <span>TCS</span>
                <input
                  aria-label="TCS"
                  value={cfg.tcs}
                  onChange={(e) => updateCfg({ tcs: e.target.value })}
                  className={cx(inlineInputCls, '!w-24 text-right tabular-nums')}
                />
              </div>
              <div className="flex items-center justify-between gap-2">
                <label className="inline-flex items-center gap-1.5">
                  <span>ROUNDED OFF</span>
                  <input
                    type="checkbox"
                    checked={cfg.autoRoundOff}
                    onChange={(e) => updateCfg({ autoRoundOff: e.target.checked })}
                    className="print:hidden"
                  />
                </label>
                <span className="tabular-nums">{roundOff >= 0 ? `+${num(roundOff)}` : num(roundOff)}</span>
              </div>
              <div className="flex justify-between border-t-2 border-black pt-1.5 text-sm font-bold">
                <span>Net Amt</span>
                <span className="tabular-nums">{money(grandTotal)}</span>
              </div>
            </div>

            <div className="mt-6 text-right">
              <p className="font-bold">For {cfg.companyName}</p>
              <p className="mt-4 text-[10px] font-semibold">Authorised Signatory</p>
            </div>
          </div>
        </div>
      </div>
    </div>
  )
}
