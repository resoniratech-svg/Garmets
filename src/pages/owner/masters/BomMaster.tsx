import { useState } from 'react'
import { BackLink } from '../../../components/shared'
import {
  Badge,
  Button,
  Card,
  cx,
  EmptyState,
  Field,
  Input,
  NumInput,
  PageTitle,
  useRun,
} from '../../../components/ui'
import { uid } from '../../../data/api'
import { money, round2, toNum } from '../../../data/format'
import { ensureMasters } from '../../../data/mastersSeed'
import { useData } from '../../../data/store'
import type { BomTemplate, BomTemplateCharge, BomTemplateMaterial, BomTemplateSizeRow } from '../../../data/types'

const sumItems = (rows: { qty: number; rate: number }[]) =>
  round2(rows.reduce((s, r) => s + (r.qty || 0) * (r.rate || 0), 0))

export default function BomMaster() {
  const { db, saveBomTemplate, deleteBomTemplate } = useData()
  const run = useRun()
  const boms = ensureMasters(db.masters).boms
  const [selectedId, setSelectedId] = useState<string | null>(boms[0]?.id ?? null)
  const [creating, setCreating] = useState(false)

  const active = creating ? null : boms.find((b) => b.id === selectedId) ?? boms[0] ?? null

  const createNew = () => {
    setCreating(true)
    setSelectedId(null)
  }

  return (
    <>
      <BackLink to="/masters" label="Masters" />
      <PageTitle
        title="BOM Master"
        sub="Bill of Material templates: Product Details, Materials (A), Job Work (B), Additional (C) & Size-Wise Landing Price"
        action={<Button onClick={createNew}>+ New BOM</Button>}
      />

      {/* Template selector strip */}
      {boms.length > 0 && (
        <div className="mb-5 flex flex-wrap gap-2">
          {boms.map((b) => {
            const totalA = sumItems(b.materials)
            const totalB = sumItems(b.jobWorkCharges)
            const totalC = sumItems(b.additionalCharges)
            const isSel = !creating && active?.id === b.id
            return (
              <div
                key={b.id}
                onClick={() => {
                  setCreating(false)
                  setSelectedId(b.id)
                }}
                className={cx(
                  'cursor-pointer rounded-xl border px-4 py-2.5 text-left transition',
                  isSel
                    ? 'border-indigo-500 bg-indigo-50 ring-2 ring-indigo-200'
                    : 'border-slate-200 bg-white hover:border-indigo-300',
                )}
              >
                <div className="font-bold text-slate-900">{b.name}</div>
                <div className="mt-0.5 flex flex-wrap items-center gap-1.5 text-xs text-slate-600">
                  <span>{[b.productCategory, b.productType, b.fabricType].filter(Boolean).join(' · ')}</span>
                  <Badge tone="indigo">A+B+C: {money(totalA + totalB + totalC)}</Badge>
                </div>
                <div className="mt-2 flex gap-1.5 border-t border-slate-200/70 pt-2" onClick={(e) => e.stopPropagation()}>
                  <Button
                    variant="secondary"
                    className="!min-h-7 !px-2.5 text-[11px]"
                    onClick={() => {
                      setCreating(false)
                      setSelectedId(b.id)
                      setTimeout(() => document.getElementById('bom-editor-card')?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 40)
                    }}
                  >
                    Edit
                  </Button>
                  <Button
                    variant="danger"
                    className="!min-h-7 !px-2.5 text-[11px]"
                    onClick={() => {
                      if (!window.confirm(`Delete BOM "${b.name}"?`)) return
                      run(() => {
                        deleteBomTemplate(b.id)
                        const next = boms.find((x) => x.id !== b.id)
                        setSelectedId(next?.id ?? null)
                      }, 'BOM deleted')
                    }}
                  >
                    Delete
                  </Button>
                </div>
              </div>
            )
          })}
        </div>
      )}

      {!active && !creating ? (
        <EmptyState
          title="No BOM templates yet"
          text="Create a BOM template with product details, materials, job work charges, additional charges & size-wise landing price."
          action={<Button onClick={createNew}>+ New BOM</Button>}
        />
      ) : (
        <BomEditor
          key={creating ? 'new' : active!.id}
          initial={creating ? null : active!}
          onSaved={(saved) => {
            setCreating(false)
            setSelectedId(saved.id)
          }}
          onDelete={
            !creating && active
              ? () => {
                  run(() => {
                    deleteBomTemplate(active.id)
                    const next = boms.find((x) => x.id !== active.id)
                    setSelectedId(next?.id ?? null)
                  }, 'BOM deleted')
                }
              : undefined
          }
          onSave={(data, id) => saveBomTemplate(data, id)}
        />
      )}
    </>
  )
}

function BomEditor({
  initial,
  onSave,
  onSaved,
  onDelete,
}: {
  initial: BomTemplate | null
  onSave: (data: Omit<BomTemplate, 'id'>, id?: string) => BomTemplate
  onSaved: (saved: BomTemplate) => void
  onDelete?: () => void
}) {
  const run = useRun()
  const [name, setName] = useState(initial?.name ?? '')
  const [styleName, setStyleName] = useState(initial?.styleName ?? '')
  const [styleNo, setStyleNo] = useState(initial?.styleNo ?? '')
  const [brand, setBrand] = useState(initial?.brand ?? '')
  const [productCategory, setProductCategory] = useState(initial?.productCategory ?? '')
  const [productType, setProductType] = useState(initial?.productType ?? '')
  const [fabricType, setFabricType] = useState(initial?.fabricType ?? '')
  const [fabricRate, setFabricRate] = useState(initial?.fabricRate ? String(initial.fabricRate) : '')

  const [materials, setMaterials] = useState<BomTemplateMaterial[]>(() =>
    initial ? initial.materials.map((r) => ({ ...r })) : [{ id: uid(), name: '', qty: 1, unit: 'pcs', rate: 0 }],
  )
  const [jobWork, setJobWork] = useState<BomTemplateCharge[]>(() =>
    initial ? initial.jobWorkCharges.map((r) => ({ ...r })) : [{ id: uid(), name: 'Cutting', qty: 1, rate: 0 }],
  )
  const [additional, setAdditional] = useState<BomTemplateCharge[]>(() =>
    initial ? initial.additionalCharges.map((r) => ({ ...r })) : [],
  )
  const [sizePrices, setSizePrices] = useState<BomTemplateSizeRow[]>(() =>
    initial ? initial.sizePrices.map((r) => ({ ...r })) : [],
  )
  type SizeNumKey = 'fabAvg' | 'rmCost' | 'abcAmount' | 'landingPrice'
  const [sizeDrafts, setSizeDrafts] = useState<Record<string, Partial<Record<SizeNumKey, string>>>>(() => {
    const out: Record<string, Partial<Record<SizeNumKey, string>>> = {}
    for (const r of initial?.sizePrices ?? []) {
      out[r.id] = {
        fabAvg: r.fabAvg ? String(r.fabAvg) : '',
        rmCost: r.rmCost != null ? String(r.rmCost) : '',
        abcAmount: r.abcAmount != null ? String(r.abcAmount) : '',
        landingPrice: r.landingPrice != null ? String(r.landingPrice) : '',
      }
    }
    return out
  })

  const getSizeDraft = (row: BomTemplateSizeRow, key: SizeNumKey) => {
    const entry = sizeDrafts[row.id]
    if (entry && key in entry) return entry[key] ?? ''
    if (key === 'fabAvg') return row.fabAvg ? String(row.fabAvg) : ''
    return row[key] != null ? String(row[key]) : ''
  }

  const setSizeNum = (id: string, key: SizeNumKey, raw: string) => {
    setSizeDrafts((prev) => ({ ...prev, [id]: { ...prev[id], [key]: raw } }))
    const trimmed = raw.trim()
    setSizePrices((p) =>
      p.map((x) => {
        if (x.id !== id) return x
        if (key === 'fabAvg') return { ...x, fabAvg: trimmed === '' || trimmed === '.' ? 0 : toNum(trimmed) }
        if (trimmed === '' || trimmed === '.') {
          const copy = { ...x }
          delete copy[key]
          return copy
        }
        return { ...x, [key]: toNum(trimmed) }
      }),
    )
  }

  const totalA = sumItems(materials)
  const totalB = sumItems(jobWork)
  const totalC = sumItems(additional)
  const grandABC = round2(totalA + totalB + totalC)
  const fabRateNum = toNum(fabricRate)

  const handleSave = () => {
    let saved: BomTemplate | undefined
    if (
      run(() => {
        saved = onSave(
          {
            name,
            styleName,
            styleNo,
            brand,
            productCategory,
            productType,
            fabricType,
            fabricRate: fabRateNum,
            materials,
            jobWorkCharges: jobWork,
            additionalCharges: additional,
            sizePrices,
          },
          initial?.id,
        )
      }, initial ? 'BOM updated ✓' : 'BOM created ✓')
    ) {
      if (saved) onSaved(saved)
    }
  }

  return (
    <div id="bom-editor-card" className="scroll-mt-4 space-y-5">
      {/* Product Details */}
      <Card
        title="Product Details"
        action={
          <div className="flex gap-2">
            {onDelete && (
              <Button variant="danger" className="!min-h-9 !px-3 text-sm" onClick={onDelete}>
                Delete
              </Button>
            )}
            <Button className="!min-h-9 !px-4 text-sm" onClick={handleSave}>
              Save BOM
            </Button>
          </div>
        }
      >
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <Field label="BOM Template Name" className="sm:col-span-2">
            <Input value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. Shirts — Formal Shirt" />
          </Field>
          <Field label="Style Name">
            <Input value={styleName} onChange={(e) => setStyleName(e.target.value)} />
          </Field>
          <Field label="Style No">
            <Input value={styleNo} onChange={(e) => setStyleNo(e.target.value)} />
          </Field>
          <Field label="Brand">
            <Input value={brand} onChange={(e) => setBrand(e.target.value)} placeholder="e.g. TORCHBEARER" />
          </Field>
          <Field label="Product Category">
            <Input value={productCategory} onChange={(e) => setProductCategory(e.target.value)} placeholder="e.g. MENS WEAR" />
          </Field>
          <Field label="Product Type">
            <Input value={productType} onChange={(e) => setProductType(e.target.value)} placeholder="e.g. FORMAL SHIRT" />
          </Field>
          <Field label="Fabric Type">
            <Input value={fabricType} onChange={(e) => setFabricType(e.target.value)} placeholder="e.g. COTTON / 4way lycra" />
          </Field>
          <Field label="Fabric Rate (₹)">
            <NumInput value={fabricRate} onValue={setFabricRate} placeholder="0.00" />
          </Field>
        </div>
      </Card>

      {/* Materials (A) */}
      <Card
        title={
          <span className="flex flex-wrap items-center gap-2">
            <span>A · Material Cost</span>
            <Badge tone="green">Total A: {money(totalA)}</Badge>
          </span>
        }
        action={
          <Button
            variant="secondary"
            className="!min-h-9 !px-3 text-sm"
            onClick={() => setMaterials((p) => [...p, { id: uid(), name: '', qty: 1, unit: 'pcs', rate: 0 }])}
          >
            + Add Row
          </Button>
        }
      >
        <div className="overflow-x-auto">
          <table className="w-full min-w-[540px] text-sm">
            <thead>
              <tr className="border-b border-slate-200 text-left text-xs font-semibold uppercase text-slate-500">
                <th className="py-2 pr-2">Material Name</th>
                <th className="w-24 py-2 px-2">Qty</th>
                <th className="w-24 py-2 px-2">Unit</th>
                <th className="w-28 py-2 px-2">Rate (₹)</th>
                <th className="w-28 py-2 px-2 text-right">Amount</th>
                <th className="w-10" />
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {materials.map((row) => (
                <tr key={row.id}>
                  <td className="py-1.5 pr-2">
                    <Input
                      className="!min-h-9 text-sm"
                      value={row.name}
                      onChange={(e) => setMaterials((p) => p.map((x) => (x.id === row.id ? { ...x, name: e.target.value } : x)))}
                    />
                  </td>
                  <td className="px-2 py-1.5">
                    <NumInput
                      className="!min-h-9 text-sm"
                      value={String(row.qty)}
                      onValue={(v) => setMaterials((p) => p.map((x) => (x.id === row.id ? { ...x, qty: toNum(v) } : x)))}
                    />
                  </td>
                  <td className="px-2 py-1.5">
                    <Input
                      className="!min-h-9 text-sm"
                      value={row.unit}
                      onChange={(e) => setMaterials((p) => p.map((x) => (x.id === row.id ? { ...x, unit: e.target.value } : x)))}
                    />
                  </td>
                  <td className="px-2 py-1.5">
                    <NumInput
                      className="!min-h-9 text-sm"
                      value={String(row.rate)}
                      onValue={(v) => setMaterials((p) => p.map((x) => (x.id === row.id ? { ...x, rate: toNum(v) } : x)))}
                    />
                  </td>
                  <td className="px-2 py-1.5 text-right font-semibold text-slate-900">
                    {money(round2((row.qty || 0) * (row.rate || 0)))}
                  </td>
                  <td className="py-1.5 text-center">
                    <button
                      type="button"
                      onClick={() => setMaterials((p) => p.filter((x) => x.id !== row.id))}
                      className="rounded px-2 py-1 text-slate-400 hover:bg-red-50 hover:text-red-600"
                    >
                      ×
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
            <tfoot>
              <tr className="border-t border-slate-200">
                <td colSpan={4} className="py-2.5 pr-2 text-right text-sm font-bold text-slate-700">
                  Total Material Cost
                </td>
                <td className="px-2 py-2.5 text-right text-sm font-extrabold text-emerald-700">
                  {money(totalA)}
                </td>
                <td />
              </tr>
            </tfoot>
          </table>
        </div>
      </Card>

      {/* Job Work (B) & Additional Charges (C) */}
      <div className="grid gap-5 lg:grid-cols-2">
        <ChargeSection
          title="B · Job Work Charges"
          badge={`Total B: ${money(totalB)}`}
          rows={jobWork}
          setRows={setJobWork}
          total={totalB}
        />
        <ChargeSection
          title="C · Additional Charges"
          badge={`Total C: ${money(totalC)}`}
          rows={additional}
          setRows={setAdditional}
          total={totalC}
        />
      </div>

      {/* Summary Bar */}
      <div className="grid grid-cols-2 gap-3 rounded-xl border border-indigo-200 bg-indigo-50/60 p-4 sm:grid-cols-4">
        <div>
          <div className="text-xs font-medium text-slate-600">A · Material Total</div>
          <div className="text-lg font-bold text-slate-900">{money(totalA)}</div>
        </div>
        <div>
          <div className="text-xs font-medium text-slate-600">B · Job Work Total</div>
          <div className="text-lg font-bold text-slate-900">{money(totalB)}</div>
        </div>
        <div>
          <div className="text-xs font-medium text-slate-600">C · Additional Total</div>
          <div className="text-lg font-bold text-slate-900">{money(totalC)}</div>
        </div>
        <div>
          <div className="text-xs font-medium text-indigo-700">A + B + C Amount</div>
          <div className="text-xl font-extrabold text-indigo-800">{money(grandABC)}</div>
        </div>
      </div>

      {/* One Pcs Size Wise Landing Price */}
      <Card
        title="One Pcs Size Wise Landing Price"
        action={
          <Button
            variant="secondary"
            className="!min-h-9 !px-3 text-sm"
            onClick={() => {
              const id = uid()
              setSizePrices((p) => [...p, { id, sizeLabel: '', fabAvg: 0 }])
              setSizeDrafts((d) => ({ ...d, [id]: { fabAvg: '', rmCost: '', abcAmount: '', landingPrice: '' } }))
            }}
          >
            + Add Size
          </Button>
        }
      >
        {sizePrices.length === 0 ? (
          <p className="text-sm text-slate-500">No size rows added. Click "+ Add Size" to calculate size-wise landing price.</p>
        ) : (
          <div className="space-y-2">
            <p className="text-xs text-slate-500">
              Decimals supported in all fields. Leave R/M Cost, A+B+C Amount, or Landing Price blank to auto-calculate, or type any value directly.
            </p>
            <div className="overflow-x-auto">
              <table className="w-full min-w-[640px] text-sm">
                <thead>
                  <tr className="border-b border-slate-200 text-left text-xs font-semibold uppercase text-slate-500">
                    <th className="py-2 pr-2">Size Wise</th>
                    <th className="w-28 py-2 px-2">FAB AVG</th>
                    <th className="w-32 py-2 px-2 text-right">R/M Cost</th>
                    <th className="w-36 py-2 px-2 text-right">A+B+C Amount</th>
                    <th className="w-32 py-2 px-2 text-right">Landing Price</th>
                    <th className="w-10" />
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {sizePrices.map((row) => {
                    const autoRm = round2((row.fabAvg || 0) * fabRateNum)
                    const effectiveRm = row.rmCost != null ? row.rmCost : autoRm
                    const effectiveAbc = row.abcAmount != null ? row.abcAmount : grandABC
                    const autoLanding = round2(effectiveRm + effectiveAbc)
                    return (
                      <tr key={row.id}>
                        <td className="py-1.5 pr-2">
                          <Input
                            className="!min-h-9 text-sm"
                            value={row.sizeLabel}
                            placeholder="e.g. 20.22.24"
                            onChange={(e) => setSizePrices((p) => p.map((x) => (x.id === row.id ? { ...x, sizeLabel: e.target.value } : x)))}
                          />
                        </td>
                        <td className="px-2 py-1.5">
                          <NumInput
                            className="!min-h-9 text-sm"
                            placeholder="0.00"
                            value={getSizeDraft(row, 'fabAvg')}
                            onValue={(v) => setSizeNum(row.id, 'fabAvg', v)}
                          />
                        </td>
                        <td className="px-2 py-1.5">
                          <NumInput
                            className="!min-h-9 text-right text-sm"
                            placeholder={String(autoRm)}
                            value={getSizeDraft(row, 'rmCost')}
                            onValue={(v) => setSizeNum(row.id, 'rmCost', v)}
                          />
                        </td>
                        <td className="px-2 py-1.5">
                          <NumInput
                            className="!min-h-9 text-right text-sm"
                            placeholder={String(grandABC)}
                            value={getSizeDraft(row, 'abcAmount')}
                            onValue={(v) => setSizeNum(row.id, 'abcAmount', v)}
                          />
                        </td>
                        <td className="px-2 py-1.5">
                          <NumInput
                            className="!min-h-9 text-right text-sm font-bold text-indigo-700"
                            placeholder={String(autoLanding)}
                            value={getSizeDraft(row, 'landingPrice')}
                            onValue={(v) => setSizeNum(row.id, 'landingPrice', v)}
                          />
                        </td>
                        <td className="py-1.5 text-center">
                          <button
                            type="button"
                            onClick={() => {
                              setSizePrices((p) => p.filter((x) => x.id !== row.id))
                              setSizeDrafts((d) => {
                                const next = { ...d }
                                delete next[row.id]
                                return next
                              })
                            }}
                            className="rounded px-2 py-1 text-slate-400 hover:bg-red-50 hover:text-red-600"
                          >
                            ×
                          </button>
                        </td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </Card>
    </div>
  )
}

function ChargeSection({
  title,
  badge,
  rows,
  setRows,
  total,
}: {
  title: string
  badge: string
  rows: BomTemplateCharge[]
  setRows: React.Dispatch<React.SetStateAction<BomTemplateCharge[]>>
  total: number
}) {
  return (
    <Card
      title={
        <span className="flex flex-wrap items-center gap-2">
          <span>{title}</span>
          <Badge tone="amber">{badge}</Badge>
        </span>
      }
      action={
        <Button
          variant="secondary"
          className="!min-h-9 !px-3 text-sm"
          onClick={() => setRows((p) => [...p, { id: uid(), name: '', qty: 1, rate: 0 }])}
        >
          + Add Row
        </Button>
      }
    >
      {rows.length === 0 ? (
        <p className="text-sm text-slate-500">No rows yet.</p>
      ) : (
        <div className="space-y-2">
          {rows.map((row) => (
            <div key={row.id} className="grid grid-cols-[1fr_64px_84px_76px_28px] items-center gap-2">
              <Input
                className="!min-h-9 text-sm"
                value={row.name}
                placeholder="Charge name"
                onChange={(e) => setRows((p) => p.map((x) => (x.id === row.id ? { ...x, name: e.target.value } : x)))}
              />
              <NumInput
                className="!min-h-9 text-sm"
                value={String(row.qty)}
                onValue={(v) => setRows((p) => p.map((x) => (x.id === row.id ? { ...x, qty: toNum(v) } : x)))}
              />
              <NumInput
                className="!min-h-9 text-sm"
                value={String(row.rate)}
                onValue={(v) => setRows((p) => p.map((x) => (x.id === row.id ? { ...x, rate: toNum(v) } : x)))}
              />
              <div className="text-right text-sm font-semibold text-slate-900">
                {money(round2((row.qty || 0) * (row.rate || 0)))}
              </div>
              <button
                type="button"
                onClick={() => setRows((p) => p.filter((x) => x.id !== row.id))}
                className="rounded px-1.5 py-1 text-slate-400 hover:bg-red-50 hover:text-red-600"
              >
                ×
              </button>
            </div>
          ))}
          <div className="flex justify-end border-t border-slate-100 pt-2 text-sm font-bold text-slate-900">
            Total: {money(total)}
          </div>
        </div>
      )}
    </Card>
  )
}
