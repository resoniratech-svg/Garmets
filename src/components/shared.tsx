import { useEffect, useState, type ChangeEvent } from 'react'
import { Link } from 'react-router'
import { productionTypeInfo, resolveColourSwatchHex, WORK_FIELDS } from '../data/constants'
import { checkQty, prodStatus, productionTypeOf, summarizeColourCuttings } from '../data/derived'
import { num } from '../data/format'
import type { CuttingColourEntry, Measure, Production, StyleDetails, WorkForm } from '../data/types'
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

/** Read-only compact Fabric Roll Details + Cutting columns view for submitted/done/owner screens. */
export function ColourCuttingOutputView({
  colourCuttings,
  colourImages,
}: {
  colourCuttings: CuttingColourEntry[]
  colourImages?: Record<string, string>
}) {
  if (!colourCuttings || colourCuttings.length === 0) return null
  const summary = summarizeColourCuttings(colourCuttings)
  const unitLaySize = colourCuttings.find((c) => c.laySize.trim())?.laySize.trim() ?? ''

  return (
    <div className="space-y-2.5">
      {unitLaySize && (
        <div className="flex flex-wrap items-center gap-2 rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs">
          <span className="font-semibold text-slate-500">Lay Marking Size (Unit):</span>
          <span className="font-bold text-slate-900">{unitLaySize}</span>
          {summary.perColour[0]?.piecesPerLay > 0 && (
            <Badge tone="indigo">{summary.perColour[0].piecesPerLay} pcs/lay</Badge>
          )}
        </div>
      )}
      {summary.perColour.map((c, gIdx) => {
        const img = colourImages?.[c.colour.trim().toLowerCase()]
        return (
          <div key={c.id} className="overflow-hidden rounded-lg border border-slate-200 bg-slate-50/40">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200/80 px-3 py-1.5 text-xs">
              <div className="flex items-center gap-2.5">
                <FabricSwatch colour={c.colour} image={img} size="sm" showLabel={false} />
                <span className="text-xs font-bold text-slate-900">
                  {gIdx + 1}. {c.colour} · {c.rows.length} {c.rows.length === 1 ? 'Roll' : 'Rolls'}
                </span>
              </div>
              <div className="flex items-center gap-2">
                {c.exceedsFabric && (
                  <Badge tone="red">Consumed exceeds fabric by {Math.abs(c.rawBalanceDiff).toFixed(3)} kg</Badge>
                )}
                {c.hasLayAvg && (
                  <span className="rounded bg-indigo-50 px-2 py-0.5 text-[11px] font-semibold tabular-nums text-indigo-700">
                    Lay Avg: {c.layAvgKg.toFixed(2)} kg
                  </span>
                )}
                <span className="rounded bg-emerald-50 px-2 py-0.5 text-[11px] font-bold tabular-nums text-emerald-700">
                  {c.totalFabricWeight.toFixed(3)} KG
                </span>
              </div>
            </div>
            <div className="overflow-x-auto bg-white">
              <table className="w-full border-collapse text-left text-[11px]">
                <thead className="bg-slate-50/70 text-[10px] uppercase tracking-wide text-slate-600">
                  <tr className="border-b border-slate-300">
                    <th className="w-12 whitespace-nowrap border-r border-slate-200 px-2 py-1.5">Roll</th>
                    <th className="min-w-44 whitespace-nowrap border-r border-slate-200 px-2 py-1.5">Fabric / Type</th>
                    <th className="whitespace-nowrap border-r border-slate-300 px-2 py-1.5 text-right">Weight (kg)</th>
                    <th className="whitespace-nowrap border-r border-slate-200 px-2 py-1.5 text-right">Lay QTY</th>
                    <th className="whitespace-nowrap border-r border-slate-200 px-2 py-1.5 text-right">1-Pc Avg</th>
                    <th className="whitespace-nowrap border-r border-slate-200 px-2 py-1.5 text-right">Cutting Quantity</th>
                    <th className="whitespace-nowrap border-r border-slate-200 px-2 py-1.5 text-right">Consumed Fabric</th>
                    <th className="whitespace-nowrap px-2 py-1.5 text-right">Balance</th>
                  </tr>
                </thead>
                <tbody>
                  {c.rows.map((r) => (
                    <tr key={r.id} className="border-b border-slate-200">
                      <td className="whitespace-nowrap border-r border-slate-200 px-2 py-1 font-medium text-slate-500">Roll {r.sNo}</td>
                      <td className="max-w-72 truncate whitespace-nowrap border-r border-slate-200 px-2 py-1 text-slate-800">
                        {r.fabricName ? `${r.fabricName} · ${r.pieceType || 'Roll'}${r.inwardNo ? ` · ${r.inwardNo}` : ''}` : r.pieceType || 'Roll'}
                      </td>
                      <td className="whitespace-nowrap border-r border-slate-300 px-2 py-1 text-right font-semibold tabular-nums">
                        {r.weightKg != null ? `${r.weightKg.toFixed(3)} kg` : '—'}
                      </td>
                      <td className="whitespace-nowrap border-r border-slate-200 px-2 py-1 text-right tabular-nums">{r.layQty > 0 ? num(r.layQty) : '—'}</td>
                      <td className="whitespace-nowrap border-r border-slate-200 px-2 py-1 text-right font-semibold tabular-nums text-indigo-700">
                        {r.hasLayAvg && r.prodQty > 0 ? `${r.onePieceAvgGrams.toFixed(2)} g` : '—'}
                      </td>
                      <td className="whitespace-nowrap border-r border-slate-200 px-2 py-1 text-right font-semibold tabular-nums text-slate-900">
                        {r.prodQty > 0 ? `${num(r.prodQty)} pcs` : '—'}
                      </td>
                      <td className="whitespace-nowrap border-r border-slate-200 px-2 py-1 text-right font-semibold tabular-nums text-slate-900">
                        {r.hasLayAvg && r.consumedQty > 0 ? `${r.consumedQty.toFixed(3)} kg` : '—'}
                      </td>
                      <td
                        className={`whitespace-nowrap px-2 py-1 text-right font-semibold tabular-nums ${
                          !r.hasLayAvg || !(r.consumedQty > 0)
                            ? 'text-slate-400'
                            : r.wastageKg < 0
                              ? 'text-amber-700'
                              : 'text-emerald-700'
                        }`}
                      >
                        {!r.hasLayAvg || !(r.consumedQty > 0) ? '—' : `${r.wastageKg.toFixed(3)} kg`}
                      </td>
                    </tr>
                  ))}
                </tbody>
                <tfoot className="border-t border-slate-300 bg-slate-50 font-bold text-slate-900">
                  <tr>
                    <td className="border-r border-slate-200 px-2 py-1.5" colSpan={2}>
                      Total ({c.colour})
                      {c.piecesPerLay > 0 && (
                        <span className="ml-2 font-normal text-slate-500">· {c.piecesPerLay} pcs/lay</span>
                      )}
                    </td>
                    <td className="whitespace-nowrap border-r border-slate-300 px-2 py-1.5 text-right tabular-nums text-emerald-700">
                      {c.totalFabricWeight.toFixed(3)} KG
                    </td>
                    <td className="whitespace-nowrap border-r border-slate-200 px-2 py-1.5 text-right tabular-nums">{num(c.layQty)}</td>
                    <td className="whitespace-nowrap border-r border-slate-200 px-2 py-1.5 text-right tabular-nums text-indigo-700">
                      {c.onePieceAvgGrams > 0 ? `${c.onePieceAvgGrams.toFixed(2)} g` : '—'}
                    </td>
                    <td className="whitespace-nowrap border-r border-slate-200 px-2 py-1.5 text-right tabular-nums">{num(c.prodQty)} pcs</td>
                    <td className={`whitespace-nowrap border-r border-slate-200 px-2 py-1.5 text-right tabular-nums ${c.exceedsFabric ? 'text-red-600' : ''}`}>
                      {c.consumedQty.toFixed(3)} kg
                    </td>
                    <td className={`whitespace-nowrap px-2 py-1.5 text-right tabular-nums ${c.exceedsFabric ? 'text-red-600' : 'text-emerald-700'}`}>
                      {c.exceedsFabric ? `-${Math.abs(c.rawBalanceDiff).toFixed(3)} kg` : `${c.balanceOrWastage.toFixed(3)} kg`}
                    </td>
                  </tr>
                </tfoot>
              </table>
            </div>
          </div>
        )
      })}

      {summary.perColour.length > 0 && (
        <div className="flex flex-wrap items-center gap-x-5 gap-y-1 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-bold">
          <span>
            Overall KG: <span className="text-emerald-700">{summary.totalFabricWeight.toFixed(3)} KG</span>
          </span>
          <span className="text-slate-700">Lay QTY: {num(summary.totalLayQty)}</span>
          <span className="text-indigo-700">
            1-Pc Avg: {summary.overallOnePieceGrams > 0 ? `${summary.overallOnePieceGrams.toFixed(2)} grams` : '—'}
          </span>
          <span className="text-slate-900">Cutting Quantity: {num(summary.totalProdQty)} pieces</span>
          <span className="text-slate-900">Consumed Fabric: {summary.totalConsumedQty.toFixed(3)} kg</span>
          <span className="text-emerald-700">Balance: {summary.totalBalanceWastage.toFixed(3)} kg</span>
        </div>
      )}
    </div>
  )
}

/** Read-only view of unit form fields, including cutting reusable/scrap breakdown and department tracking. */
export function WorkFormView({ form, colourImages }: { form?: WorkForm; colourImages?: Record<string, string> }) {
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
          <p className="mb-1.5 text-xs font-semibold uppercase tracking-wide text-slate-500">Cutting Sections ({form.cuttingBatches.length})</p>
          <div className="overflow-x-auto rounded-lg border border-slate-200">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 text-slate-500">
                <tr>
                  <th className="px-2.5 py-1.5">Section</th>
                  <th className="px-2.5 py-1.5">Sizes</th>
                  <th className="px-2.5 py-1.5 text-right">Raw Taken</th>
                  <th className="px-2.5 py-1.5 text-right">Pieces</th>
                  <th className="px-2.5 py-1.5 text-right">Consumed Fabric</th>
                  <th className="px-2.5 py-1.5 text-right">Scrap</th>
                  <th className="px-2.5 py-1.5 text-right">Leftover</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {form.cuttingBatches.map((b) => (
                  <tr key={b.id}>
                    <td className="px-2.5 py-1.5 font-medium">
                      {b.batchNo}
                      {b.pieceLabel && <span className="block text-[10px] font-normal text-slate-500">{b.pieceLabel}</span>}
                    </td>
                    <td className="px-2.5 py-1.5">{b.sizeGroup || b.sizes || '—'}</td>
                    <td className="px-2.5 py-1.5 text-right">
                      {num(b.rawQty ?? Math.round((b.consumed + b.scrapWastage + b.reusableLeftover) * 1000) / 1000)}
                    </td>
                    <td className="px-2.5 py-1.5 text-right font-semibold">{num(b.pieces)}</td>
                    <td className="px-2.5 py-1.5 text-right">{num(b.consumed)}</td>
                    <td className="px-2.5 py-1.5 text-right">{num(b.scrapWastage)}</td>
                    <td className="px-2.5 py-1.5 text-right font-semibold text-emerald-700">{num(b.reusableLeftover)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
      {form?.colourCuttings && form.colourCuttings.length > 0 && (
        <ColourCuttingOutputView colourCuttings={form.colourCuttings} colourImages={colourImages} />
      )}
    </div>
  )
}

export function StyleView({ s }: { s: StyleDetails }) {
  const hidden = new Set(s.hiddenFields ?? [])
  const fabricSpecs = [s.fabric, s.colour, s.gsm && `${s.gsm} GSM`, s.width].filter(Boolean).join(' · ')
  const items: [string, string, string][] = [
    ['styleName', 'Style Name', s.styleName],
    ['styleId', 'Style ID', s.styleId],
    ['product', 'Product', s.product],
    ['gender', 'Gender', s.gender],
    ['model', 'Model', s.model],
    ['boxMode', 'Box Mode', s.boxMode ? `${s.boxMode} pcs / box` : ''],
    ['status', 'Status', s.status],
    ['sleeves', 'Sleeves', s.sleeves],
    ['fabric', 'Fabric', fabricSpecs],
    ['pattern', 'Pattern', s.pattern ?? ''],
  ]
  const visible = items
    .filter(([key, , val]) => !hidden.has(key) || !!val?.trim())
    .map(([, label, val]) => [label, val] as [string, string])
  for (const cf of s.customFields ?? []) {
    if (cf.label.trim()) visible.push([cf.label.trim(), cf.value])
  }
  return (
    <dl className="grid flex-1 auto-rows-fr grid-cols-2 gap-2.5">
      {visible.map(([label, val], idx) => (
        <div key={`${label}-${idx}`} className="flex min-w-0 flex-col justify-center rounded-lg border border-slate-100 bg-slate-50/60 px-3 py-2">
          <Info label={label}>{val}</Info>
        </div>
      ))}
    </dl>
  )
}

export function FabricSwatch({
  colour,
  image,
  size = 'md',
  showLabel = true,
  onUpload,
  onClear,
}: {
  colour: string
  image?: string
  size?: 'sm' | 'compact' | 'md'
  showLabel?: boolean
  onUpload?: (dataUrl: string) => void
  onClear?: () => void
}) {
  const [baseHex, shadeHex] = resolveColourSwatchHex(colour)
  const [previewOpen, setPreviewOpen] = useState(false)
  const label = (colour || 'Colour').trim().toUpperCase()
  const boxCls = size === 'sm' ? 'size-12 rounded-xl' : size === 'compact' ? 'size-20 rounded-xl' : 'size-28 sm:size-32 rounded-2xl'

  useEffect(() => {
    if (!previewOpen) return
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setPreviewOpen(false)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [previewOpen])

  const handleFile = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    if (!file || !onUpload) return
    const reader = new FileReader()
    reader.onload = () => {
      if (typeof reader.result === 'string') onUpload(reader.result)
    }
    reader.readAsDataURL(file)
    e.target.value = ''
  }

  const gradId = `sw-${label.replace(/[^a-z0-9]/gi, '')}-${baseHex.slice(1)}`

  return (
    <div className="flex shrink-0 flex-col items-center gap-2">
      <div
        className={`group relative overflow-hidden border border-slate-200/80 shadow-sm ${boxCls} ${image ? 'cursor-zoom-in' : ''}`}
        style={{ backgroundColor: baseHex }}
        title={image ? `Click to view ${label}` : undefined}
        onClick={
          image
            ? (e) => {
                e.stopPropagation()
                setPreviewOpen(true)
              }
            : undefined
        }
      >
        {image ? (
          <img src={image} alt={label} className="size-full object-cover transition group-hover:scale-105" />
        ) : (
          <svg viewBox="0 0 120 120" className="size-full" aria-hidden="true">
            <defs>
              <radialGradient id={gradId} cx="45%" cy="42%" r="65%">
                <stop offset="0%" stopColor="#ffffff" stopOpacity="0.18" />
                <stop offset="45%" stopColor={baseHex} stopOpacity="0.95" />
                <stop offset="100%" stopColor={shadeHex} stopOpacity="1" />
              </radialGradient>
            </defs>
            <rect width="120" height="120" fill={`url(#${gradId})`} />
            <g fill="none" stroke={shadeHex} strokeOpacity="0.45" strokeLinecap="round">
              <path d="M58 56 C42 36, 18 46, 14 70" strokeWidth="7" />
              <path d="M60 58 C78 32, 102 44, 108 72" strokeWidth="7" />
              <path d="M56 62 C36 74, 24 98, 42 114" strokeWidth="7" />
              <path d="M64 60 C84 78, 96 100, 78 116" strokeWidth="7" />
              <path d="M54 52 C48 24, 68 12, 88 22" strokeWidth="6" />
              <path d="M64 66 C48 84, 58 104, 74 114" strokeWidth="5.5" />
            </g>
            <g fill="none" stroke="#ffffff" strokeOpacity="0.12" strokeLinecap="round">
              <path d="M60 55 C44 35, 22 45, 18 68" strokeWidth="2.5" />
              <path d="M61 59 C79 34, 99 46, 104 70" strokeWidth="2.5" />
              <path d="M56 63 C38 75, 28 96, 44 110" strokeWidth="2.5" />
            </g>
          </svg>
        )}
        {onUpload && (
          <label
            title={image ? 'Change colour image' : 'Upload colour photo (saved for reuse)'}
            onClick={(e) => e.stopPropagation()}
            className="absolute inset-x-1.5 bottom-1.5 flex cursor-pointer items-center justify-center rounded-lg bg-slate-900/70 px-2 py-1 text-[10px] font-semibold text-white opacity-0 backdrop-blur-xs transition group-hover:opacity-100"
          >
            {image ? 'Change photo' : 'Upload photo'}
            <input type="file" accept="image/*" className="hidden" onChange={handleFile} />
          </label>
        )}
        {image && onClear && (
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation()
              onClear()
            }}
            title="Use colour swatch instead"
            className="absolute right-1.5 top-1.5 hidden size-5 items-center justify-center rounded-full bg-slate-900/75 text-xs font-bold text-white group-hover:flex"
          >
            ×
          </button>
        )}
      </div>
      {showLabel && (
        <span className="max-w-32 text-center text-xs font-extrabold tracking-wider text-slate-900 break-words">
          {label}
        </span>
      )}
      {previewOpen && image && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={`${label} image preview`}
          onClick={(e) => {
            e.stopPropagation()
            setPreviewOpen(false)
          }}
          className="fixed inset-0 z-[70] flex items-center justify-center bg-slate-950/75 p-4 backdrop-blur-xs"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="relative max-w-lg w-full overflow-hidden rounded-2xl bg-white shadow-2xl"
          >
            <div className="flex items-center justify-between border-b border-slate-200 px-4 py-3">
              <span className="text-sm font-bold tracking-wide text-slate-900">{label}</span>
              <button
                type="button"
                aria-label="Close preview"
                onClick={() => setPreviewOpen(false)}
                className="grid size-8 place-items-center rounded-lg text-xl leading-none text-slate-500 hover:bg-slate-100 hover:text-slate-900"
              >
                ×
              </button>
            </div>
            <div className="flex items-center justify-center bg-slate-100 p-4">
              <img src={image} alt={label} className="max-h-[75dvh] w-full rounded-xl object-contain" />
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
