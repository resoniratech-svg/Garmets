import { useEffect, useRef, useState } from 'react'
import { useNavigate, useParams } from 'react-router'
import { BackLink, CheckLine } from '../../components/shared'
import { ActionBar, Button, Card, Combo, cx, EmptyState, Field, Input, NumInput, PageTitle, Segmented, Select, useRun } from '../../components/ui'
import { nextInwardNo, uid } from '../../data/api'
import { COLOURS } from '../../data/constants'
import { inwardDate, inwardFabricOfPiece, inwardUnit, pieceUsed, withUsed } from '../../data/derived'
import { fmtDate, money, qty, round2, toNum, todayISO } from '../../data/format'
import { useData } from '../../data/store'
import type { Inward, Measure, PieceType } from '../../data/types'

interface FabricRow {
  id: string
  name: string
  price: string
  colour: string
  gsm: string
  width: string
}

interface PieceRow {
  id: string
  existingId?: string
  usedQty?: number
  fabricId: string
  type: PieceType
  qty: string
  parcelNo: string
  altQty: string
  remarks: string
}

export default function InwardNew() {
  const { id } = useParams()
  const { db, addInward, updateInward } = useData()
  const navigate = useNavigate()
  const run = useRun()

  const existing = id ? db.inwards.find((i) => i.id === id) : undefined
  const existingUnit = existing ? inwardUnit(existing) : ('kg' as Measure)
  const anyPieceUsed = existing ? existing.pieces.some((p) => pieceUsed(p) > 0.004 || Boolean(p.usedIn)) : false

  const [f, setF] = useState(() =>
    existing
      ? {
          grd: inwardDate(existing),
          no: existing.no,
          supplier: existing.supplier,
          supplierLocation: existing.supplierLocation ?? existing.location ?? '',
          transport: existing.transport ?? '',
          lrNo: existing.lrNo ?? '',
          lot: existing.lot != null ? String(existing.lot) : existing.bags != null ? String(existing.bags) : '',
          billNo: existing.billNo ?? '',
          billDate: existing.billDate || inwardDate(existing),
          billAmount: existing.billAmount ? String(existing.billAmount) : '',
          billQty: existing.billQty ? String(existing.billQty) : '',
          billUnit: existingUnit,
        }
      : {
          grd: todayISO(),
          no: nextInwardNo(db),
          supplier: '',
          supplierLocation: '',
          transport: '',
          lrNo: '',
          lot: '',
          billNo: '',
          billDate: todayISO(),
          billAmount: '',
          billQty: '',
          billUnit: 'kg' as Measure,
        },
  )

  const firstFabId = useRef(uid())
  const [fabrics, setFabrics] = useState<FabricRow[]>(() =>
    existing?.fabrics?.length
      ? existing.fabrics.map((x) => ({
          id: x.id,
          name: x.name,
          price: x.price ? String(x.price) : '',
          colour: x.colour ?? '',
          gsm: x.gsm ?? '',
          width: x.width ?? '',
        }))
      : [{ id: firstFabId.current, name: '', price: '', colour: '', gsm: '', width: '' }],
  )
  const [rows, setRows] = useState<PieceRow[]>(() =>
    existing?.pieces?.length
      ? existing.pieces.map((p) => ({
          id: p.id,
          existingId: p.id,
          usedQty: pieceUsed(p),
          fabricId: p.fabricId ?? inwardFabricOfPiece(existing, p).id,
          type: p.type,
          qty: p.qty ? String(p.qty) : '',
          parcelNo: p.parcelNo ?? '',
          altQty: p.altQty ? String(p.altQty) : '',
          remarks: p.remarks ?? '',
        }))
      : [{ id: uid(), fabricId: firstFabId.current, type: 'Lump', qty: '', parcelNo: '', altQty: '', remarks: '' }],
  )
  const [errors, setErrors] = useState<Record<string, string>>({})
  const qtyRefs = useRef<Record<string, HTMLInputElement | null>>({})
  const focusNext = useRef<string | null>(null)

  if (id && !existing) {
    return (
      <>
        <BackLink to="/inward" label="Inward" />
        <EmptyState title="Inward not found" />
      </>
    )
  }

  useEffect(() => {
    if (focusNext.current) {
      qtyRefs.current[focusNext.current]?.focus()
      focusNext.current = null
    }
  }, [rows])

  const set = <K extends keyof typeof f>(k: K, v: (typeof f)[K]) => {
    setF((prev) => ({ ...prev, [k]: v }))
    setErrors((e) => ({ ...e, [k]: '' }))
  }

  const setFabric = (id: string, patch: Partial<FabricRow>) => {
    setFabrics((fs) => fs.map((x) => (x.id === id ? { ...x, ...patch } : x)))
    setErrors((e) => ({ ...e, fabrics: '' }))
  }

  const addFabric = () => {
    setFabrics((fs) => [...fs, { id: uid(), name: '', price: '', colour: '', gsm: '', width: '' }])
  }

  const removeFabric = (id: string) => {
    if (fabrics.length <= 1) return
    const next = fabrics.filter((x) => x.id !== id)
    setFabrics(next)
    setRows((rs) => rs.map((r) => (r.fabricId === id ? { ...r, fabricId: next[0]?.id ?? '' } : r)))
  }

  const setRow = (id: string, patch: Partial<PieceRow>) => {
    setRows((rs) => rs.map((r) => (r.id === id ? { ...r, ...patch } : r)))
    setErrors((e) => ({ ...e, pieces: '' }))
  }

  const addRow = (fromRow?: PieceRow) => {
    const prev = fromRow ?? rows[rows.length - 1]
    const id = uid()
    focusNext.current = id
    setRows((rs) => [
      ...rs,
      {
        id,
        fabricId: prev?.fabricId || fabrics[0]?.id || '',
        type: prev?.type ?? 'Lump',
        qty: '',
        parcelNo: prev?.parcelNo ?? '',
        altQty: '',
        remarks: '',
      },
    ])
  }

  const removeRow = (id: string) =>
    setRows((rs) => {
      const target = rs.find((r) => r.id === id)
      if (target?.usedQty && target.usedQty > 0.004) return rs
      return rs.length > 1 ? rs.filter((r) => r.id !== id) : rs
    })

  const validFabrics = fabrics.filter((x) => x.name.trim())
  const filled = rows.filter((r) => toNum(r.qty) > 0)
  const totalQty = round2(filled.reduce((s, r) => s + toNum(r.qty), 0))
  const unitLabel = f.billUnit === 'kg' ? 'Kgs' : 'Meters'
  const u = f.billUnit === 'kg' ? 'kg' : 'm'

  const fabricMap = new Map(fabrics.map((x) => [x.id, x]))
  const perFabricSummary = validFabrics.map((fab) => {
    const mine = filled.filter((r) => r.fabricId === fab.id)
    const lumps = mine.filter((r) => r.type === 'Lump').length
    const rolls = mine.filter((r) => r.type === 'Roll').length
    const q = round2(mine.reduce((s, r) => s + toNum(r.qty), 0))
    const val = round2(q * toNum(fab.price))
    return { ...fab, lumps, rolls, qty: q, val }
  })
  const totalValue = round2(
    filled.reduce((s, r) => {
      const fab = fabricMap.get(r.fabricId)
      return s + toNum(r.qty) * toNum(fab?.price ?? 0)
    }, 0),
  )
  const billAmt = toNum(f.billAmount)
  const valueDiff = round2(totalValue - billAmt)

  const submit = (openPrint: boolean) => {
    const e: Record<string, string> = {}
    if (!f.grd.trim()) e.grd = 'Required'
    if (!f.no.trim()) e.no = 'Required'
    if (!f.supplier.trim()) e.supplier = 'Required'
    if (!(toNum(f.billQty) > 0)) e.billQty = 'Enter the bill quantity'
    if (validFabrics.length === 0) e.fabrics = 'Add at least one fabric with a name'
    if (filled.length === 0) e.pieces = 'Add at least one piece with a quantity'
    else if (filled.some((r) => !fabricMap.get(r.fabricId)?.name.trim())) {
      e.pieces = 'Every piece needs a Particular (fabric)'
    }
    setErrors(e)
    if (Object.values(e).some(Boolean)) return

    let saved: Inward | null = null
    const payload = {
      grd: f.grd,
      no: f.no.trim(),
      supplier: f.supplier.trim(),
      supplierLocation: f.supplierLocation.trim(),
      transport: f.transport.trim(),
      lrNo: f.lrNo.trim(),
      lot: f.lot.trim() ? parseInt(f.lot, 10) : undefined,
      billNo: f.billNo.trim(),
      billDate: f.billDate,
      billAmount: billAmt,
      billUnit: f.billUnit,
      billQty: toNum(f.billQty),
      fabrics: validFabrics.map((x) => ({
        id: x.id,
        name: x.name.trim(),
        price: toNum(x.price),
        ...(x.colour.trim() ? { colour: x.colour.trim() } : {}),
        ...(x.gsm.trim() ? { gsm: x.gsm.trim() } : {}),
        ...(x.width.trim() ? { width: x.width.trim() } : {}),
      })),
      pieces: filled.map((r) => ({
        ...(r.existingId ? { id: r.existingId } : {}),
        fabricId: r.fabricId,
        type: r.type,
        qty: toNum(r.qty),
        ...(r.parcelNo.trim() ? { parcelNo: r.parcelNo.trim() } : {}),
        ...(toNum(r.altQty) > 0 ? { altQty: toNum(r.altQty), altMeasure: f.billUnit === 'kg' ? ('m' as const) : ('kg' as const) } : {}),
        remarks: r.remarks.trim(),
      })),
    }
    const ok = run(
      () => {
        saved = existing ? updateInward(existing.id, payload) : addInward(payload)
      },
      existing ? `Inward ${f.no.trim()} updated ✓` : `Inward ${f.no.trim()} saved ✓ · ${filled.length} pieces added to Fabric Master`,
    )
    if (ok && saved) {
      navigate(openPrint ? `/inward/${(saved as Inward).id}/packing-slip` : existing ? `/inward/${(saved as Inward).id}` : '/inward')
    }
  }

  const suppliers = withUsed([], db.inwards.filter((i) => i.kind !== 'balanceReturn').map((i) => i.supplier))
  const locations = withUsed([], db.inwards.map((i) => i.supplierLocation ?? i.location))
  const transports = withUsed([], db.inwards.map((i) => i.transport))
  const knownFabrics = withUsed(
    [],
    [
      ...db.inwards.flatMap((i) => (i.fabrics ?? []).map((x) => x.name)),
      ...db.inwards.map((i) => i.fabric),
      ...db.styles.map((s) => s.fabric),
    ],
  )

  return (
    <>
      <BackLink to={existing ? `/inward/${existing.id}` : '/inward'} label={existing ? existing.no : 'Inward'} />
      <PageTitle
        title={existing ? `Edit ${existing.no}` : 'New Inward'}
        sub={existing ? `${existing.supplier} · GRD ${fmtDate(inwardDate(existing))}` : 'Fabric bought · Packing Slip'}
      />

      {/* 2.1 Card "Bill & transport details" — exact order 1..11 */}
      <Card title="Bill & transport details">
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <Field label="Goods Received Date (GRD)" required error={errors.grd}>
            <Input type="date" value={f.grd} onChange={(e) => set('grd', e.target.value)} />
          </Field>
          <Field label="Inward No" required error={errors.no}>
            <Input value={f.no} onChange={(e) => set('no', e.target.value)} />
          </Field>
          <Field label="Supplier Name" required error={errors.supplier}>
            <Combo value={f.supplier} options={suppliers} onValue={(v) => set('supplier', v)} placeholder="e.g. Tirupathi" />
          </Field>
          <Field label="Supplier Location">
            <Combo value={f.supplierLocation} options={locations} onValue={(v) => set('supplierLocation', v)} placeholder="e.g. Tiruppur" />
          </Field>
          <Field label="Transport Name">
            <Combo value={f.transport} options={transports} onValue={(v) => set('transport', v)} placeholder="e.g. VRL Logistics" />
          </Field>
          <Field label="LR No">
            <Input value={f.lrNo} onChange={(e) => set('lrNo', e.target.value)} placeholder="e.g. LR 44812" />
          </Field>
          <Field label="LOT (parcels)">
            <NumInput inputMode="numeric" value={f.lot} onValue={(v) => set('lot', v.replace('.', ''))} placeholder="e.g. 6" />
          </Field>
          <Field label="Bill No">
            <Input value={f.billNo} onChange={(e) => set('billNo', e.target.value)} />
          </Field>
          <Field label="Bill Date">
            <Input type="date" value={f.billDate} onChange={(e) => set('billDate', e.target.value)} />
          </Field>
          <Field label="Bill Amount (₹)">
            <NumInput value={f.billAmount} onValue={(v) => set('billAmount', v)} placeholder="e.g. 55800" />
          </Field>
          <Field label="Bill Quantity" required error={errors.billQty} className="sm:col-span-2">
            <div className="flex gap-2">
              <NumInput value={f.billQty} onValue={(v) => set('billQty', v)} placeholder="e.g. 310" className="min-w-0 flex-1" />
              <Segmented
                value={f.billUnit}
                onChange={(v) => {
                  if (anyPieceUsed && v !== f.billUnit) return
                  set('billUnit', v)
                }}
                options={[
                  { value: 'kg', label: 'Kgs' },
                  { value: 'm', label: 'Meters' },
                ]}
              />
            </div>
          </Field>
        </div>
      </Card>

      {/* 2.2 Card "Fabrics in this bill" */}
      <Card title="Fabrics in this bill" className="mt-4">
        <div className="space-y-3">
          {fabrics.map((fab, idx) => (
            <div key={fab.id} className="grid grid-cols-2 items-end gap-2 rounded-lg border border-slate-100 bg-slate-50/40 p-2.5 sm:grid-cols-[1.5fr_9rem_9rem_7rem_7rem_2.75rem]">
              <Field label={idx === 0 ? 'Fabric Name' : `Fabric ${idx + 1} Name`} required={idx === 0} className="col-span-2 sm:col-span-1">
                <Combo value={fab.name} options={knownFabrics} onValue={(v) => setFabric(fab.id, { name: v })} placeholder="e.g. Dot Net" />
              </Field>
              <Field label={`Price (₹/${u})`}>
                <NumInput value={fab.price} onValue={(v) => setFabric(fab.id, { price: v })} placeholder="e.g. 180" />
              </Field>
              <Field label="Colour">
                <Combo value={fab.colour} options={COLOURS} onValue={(v) => setFabric(fab.id, { colour: v })} placeholder="e.g. Navy" />
              </Field>
              <Field label="GSM">
                <Input value={fab.gsm} onChange={(e) => setFabric(fab.id, { gsm: e.target.value })} placeholder="e.g. 180" />
              </Field>
              <Field label="Width">
                <Input value={fab.width} onChange={(e) => setFabric(fab.id, { width: e.target.value })} placeholder="e.g. 58&quot;" />
              </Field>
              <button
                type="button"
                aria-label={`Remove fabric ${idx + 1}`}
                disabled={fabrics.length === 1}
                onClick={() => removeFabric(fab.id)}
                className="grid size-11 place-items-center rounded-lg text-xl text-slate-400 hover:bg-red-50 hover:text-red-600 disabled:opacity-30"
              >
                ×
              </button>
            </div>
          ))}
        </div>
        {errors.fabrics && <p className="mt-2 text-sm text-red-600">{errors.fabrics}</p>}
        <Button variant="secondary" className="mt-3 border-dashed" onClick={addFabric}>
          + Add fabric
        </Button>
      </Card>

      {/* 2.3 Card "Pieces": this is also the Packing Slip */}
      <Card
        className="mt-4"
        title={`Pieces · Packing Slip (${filled.length})`}
        action={<span className="text-xs text-slate-500">Enter after {unitLabel} adds the next row</span>}
      >
        <div className="hidden grid-cols-[2rem_minmax(8rem,1.2fr)_7.5rem_6rem_5.5rem_5.5rem_minmax(7rem,1.2fr)_2.5rem] items-center gap-2 px-1 pb-1 text-xs font-semibold uppercase tracking-wide text-slate-500 md:grid">
          <span>Sl No</span>
          <span>Particular</span>
          <span>Lump / Roll</span>
          <span>{unitLabel}</span>
          <span>Parcel</span>
          <span>{f.billUnit === 'kg' ? 'Eqv (m)' : 'Eqv (kg)'}</span>
          <span>Remarks</span>
          <span />
        </div>

        <div className="space-y-3 md:space-y-2">
          {rows.map((r, i) => (
            <div
              key={r.id}
              className="grid grid-cols-2 gap-2 rounded-lg border border-slate-200 p-3 md:grid-cols-[2rem_minmax(8rem,1.2fr)_7.5rem_6rem_5.5rem_5.5rem_minmax(7rem,1.2fr)_2.5rem] md:items-center md:border-0 md:p-0"
            >
              <div className="flex items-center justify-between md:justify-center">
                <span className="text-xs font-semibold uppercase text-slate-400 md:hidden">Sl No #{i + 1}</span>
                <span className="hidden text-sm font-medium text-slate-500 md:inline">{i + 1}</span>
              </div>
              <div className="flex justify-end md:hidden">
                <button
                  type="button"
                  aria-label={`Remove piece ${i + 1}`}
                  onClick={() => removeRow(r.id)}
                  disabled={rows.length === 1 || (r.usedQty ?? 0) > 0.004}
                  className="grid size-9 place-items-center rounded-lg text-xl text-slate-400 hover:bg-red-50 hover:text-red-600 disabled:opacity-30"
                >
                  ×
                </button>
              </div>

              <div className="col-span-2 md:col-span-1">
                <span className="mb-1 block text-xs font-medium text-slate-500 md:hidden">Particular</span>
                <Select
                  aria-label={`Piece ${i + 1} particular`}
                  value={r.fabricId}
                  onChange={(e) => setRow(r.id, { fabricId: e.target.value })}
                >
                  {fabrics.map((fab, fi) => (
                    <option key={fab.id} value={fab.id}>
                      {fab.name.trim() || `Fabric ${fi + 1} (unnamed)`}
                    </option>
                  ))}
                </Select>
              </div>

              <div>
                <span className="mb-1 block text-xs font-medium text-slate-500 md:hidden">Lump / Roll</span>
                <div className="inline-flex w-full rounded-lg border border-slate-300 bg-slate-50 p-0.5" role="radiogroup" aria-label={`Piece ${i + 1} type`}>
                  {(['Lump', 'Roll'] as const).map((t) => (
                    <button
                      key={t}
                      type="button"
                      role="radio"
                      aria-checked={r.type === t}
                      onClick={() => setRow(r.id, { type: t })}
                      className={cx(
                        'min-h-10 flex-1 rounded-md px-2 text-xs font-semibold transition',
                        r.type === t ? 'bg-indigo-600 text-white shadow-sm' : 'text-slate-700 hover:bg-white',
                      )}
                    >
                      {t}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <span className="mb-1 block text-xs font-medium text-slate-500 md:hidden">{unitLabel}</span>
                <NumInput
                  aria-label={`Piece ${i + 1} ${unitLabel}`}
                  ref={(el) => {
                    qtyRefs.current[r.id] = el
                  }}
                  value={r.qty}
                  enterKeyHint="next"
                  placeholder="0"
                  onValue={(v) => setRow(r.id, { qty: v })}
                  onKeyDown={(e) => {
                    if (e.key !== 'Enter') return
                    e.preventDefault()
                    const next = rows[i + 1]
                    if (next) qtyRefs.current[next.id]?.focus()
                    else addRow(r)
                  }}
                  className="px-2"
                />
              </div>

              <div>
                <span className="mb-1 block text-xs font-medium text-slate-500 md:hidden">Parcel No</span>
                <Input
                  aria-label={`Piece ${i + 1} parcel`}
                  value={r.parcelNo}
                  placeholder="P1"
                  onChange={(e) => setRow(r.id, { parcelNo: e.target.value })}
                />
              </div>

              <div>
                <span className="mb-1 block text-xs font-medium text-slate-500 md:hidden">
                  Recorded eqv ({f.billUnit === 'kg' ? 'm' : 'kg'})
                </span>
                <NumInput
                  aria-label={`Piece ${i + 1} recorded conversion`}
                  value={r.altQty}
                  placeholder="opt."
                  onValue={(v) => setRow(r.id, { altQty: v })}
                  className="px-2"
                />
              </div>

              <div className="col-span-2 md:col-span-1">
                <span className="mb-1 block text-xs font-medium text-slate-500 md:hidden">Remarks</span>
                <Input
                  aria-label={`Piece ${i + 1} remarks`}
                  value={r.remarks}
                  placeholder="e.g. colour Navy"
                  onChange={(e) => setRow(r.id, { remarks: e.target.value })}
                />
              </div>

              <button
                type="button"
                aria-label={`Remove piece ${i + 1}`}
                onClick={() => removeRow(r.id)}
                disabled={rows.length === 1}
                className="hidden size-11 place-items-center rounded-lg text-xl text-slate-400 hover:bg-red-50 hover:text-red-600 disabled:opacity-30 md:grid"
              >
                ×
              </button>
            </div>
          ))}
        </div>

        {errors.pieces && <p className="mt-2 text-sm text-red-600">{errors.pieces}</p>}
        <Button variant="secondary" full className="mt-3 border-dashed" onClick={() => addRow()}>
          + Add piece
        </Button>

        {/* Summary strip */}
        <div className="mt-4 space-y-2 rounded-lg bg-slate-50 p-3 text-sm">
          {perFabricSummary.length > 0 && (
            <div className="flex flex-wrap gap-x-4 gap-y-1 text-slate-700">
              {perFabricSummary.map((s) => (
                <span key={s.id}>
                  <b>{s.name}:</b> {s.lumps} lump{s.lumps === 1 ? '' : 's'} · {s.rolls} roll{s.rolls === 1 ? '' : 's'} · <b>{qty(s.qty, f.billUnit)}</b>
                </span>
              ))}
            </div>
          )}
          <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-200 pt-2">
            <span className="text-slate-700">
              Grand total <b>{qty(totalQty, f.billUnit)}</b> vs Bill <b>{qty(toNum(f.billQty), f.billUnit)}</b>
            </span>
            <CheckLine total={totalQty} bill={toNum(f.billQty)} measure={f.billUnit} />
          </div>
          <div className="flex flex-wrap items-center justify-between gap-2 text-slate-600">
            <span>
              Value <b className="text-slate-900">{money(totalValue)}</b>
              {billAmt > 0 && (
                <>
                  {' '}
                  vs Bill Amount <b>{money(billAmt)}</b>{' '}
                  <span className="text-xs text-slate-500">
                    ({valueDiff === 0 ? 'exact match' : `${valueDiff > 0 ? '+' : '−'}${money(Math.abs(valueDiff))} info only`})
                  </span>
                </>
              )}
            </span>
          </div>
        </div>
      </Card>

      <ActionBar>
        <Button size="lg" variant="secondary" onClick={() => submit(false)}>
          Save Inward
        </Button>
        <Button size="lg" onClick={() => submit(true)}>
          Save &amp; Print Packing Slip
        </Button>
      </ActionBar>
    </>
  )
}
