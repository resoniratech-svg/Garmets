import { useEffect, useRef, useState } from 'react'
import { useNavigate } from 'react-router'
import { BackLink, CheckLine } from '../../components/shared'
import { ActionBar, Button, Card, Combo, Field, Input, NumInput, PageTitle, Segmented, Select, useRun } from '../../components/ui'
import { nextInwardNo, uid } from '../../data/api'
import { money, num, round2, toNum, todayISO } from '../../data/format'
import { useData } from '../../data/store'
import type { Measure, PieceType } from '../../data/types'

interface Row {
  id: string
  type: PieceType
  qty: string
  rate: string
  rateEdited: boolean
}

export default function InwardNew() {
  const { db, addInward } = useData()
  const navigate = useNavigate()
  const run = useRun()

  const [f, setF] = useState(() => ({
    no: nextInwardNo(db),
    date: todayISO(),
    supplier: '',
    billNo: '',
    billDate: todayISO(),
    fabric: '',
    measure: 'kg' as Measure,
    billQty: '',
    rate: '',
    billAmount: '',
    lrNo: '',
    transport: '',
    location: '',
    bookingDate: '',
    bags: '',
  }))
  const [amountEdited, setAmountEdited] = useState(false)
  const [rows, setRows] = useState<Row[]>(() => [{ id: uid(), type: 'Lump', qty: '', rate: '', rateEdited: false }])
  const [errors, setErrors] = useState<Record<string, string>>({})
  const qtyRefs = useRef<Record<string, HTMLInputElement | null>>({})
  const focusNext = useRef<string | null>(null)

  useEffect(() => {
    if (focusNext.current) {
      qtyRefs.current[focusNext.current]?.focus()
      focusNext.current = null
    }
  }, [rows])

  const set = (k: keyof typeof f, v: string) => {
    setF((prev) => {
      const next = { ...prev, [k]: v }
      if ((k === 'billQty' || k === 'rate') && !amountEdited) {
        const amt = toNum(next.billQty) * toNum(next.rate)
        next.billAmount = amt ? String(round2(amt)) : ''
      }
      return next
    })
    if (k === 'rate') setRows((rs) => rs.map((r) => (r.rateEdited ? r : { ...r, rate: v })))
    setErrors((e) => ({ ...e, [k]: '' }))
  }

  const setRow = (id: string, patch: Partial<Row>) => setRows((rs) => rs.map((r) => (r.id === id ? { ...r, ...patch } : r)))
  const addRow = (type: PieceType = rows[rows.length - 1]?.type ?? 'Lump') => {
    const id = uid()
    focusNext.current = id
    setRows((rs) => [...rs, { id, type, qty: '', rate: f.rate, rateEdited: false }])
  }
  const removeRow = (id: string) => setRows((rs) => (rs.length > 1 ? rs.filter((r) => r.id !== id) : rs))

  const filled = rows.filter((r) => toNum(r.qty) > 0)
  const total = round2(filled.reduce((s, r) => s + toNum(r.qty), 0))
  const unit = f.measure === 'kg' ? 'kg' : 'm'

  const save = () => {
    const e: Record<string, string> = {}
    if (!f.no.trim()) e.no = 'Required'
    if (!f.supplier.trim()) e.supplier = 'Required'
    if (!f.fabric.trim()) e.fabric = 'Required'
    if (!(toNum(f.billQty) > 0)) e.billQty = 'Enter the bill quantity'
    if (!(toNum(f.rate) > 0)) e.rate = 'Enter the rate'
    if (filled.length === 0) e.pieces = 'Add at least one piece with a quantity'
    setErrors(e)
    if (Object.values(e).some(Boolean)) return
    const ok = run(
      () =>
        addInward({
          no: f.no.trim(),
          date: f.date,
          supplier: f.supplier.trim(),
          billNo: f.billNo.trim(),
          billDate: f.billDate,
          fabric: f.fabric.trim(),
          measure: f.measure,
          billQty: toNum(f.billQty),
          rate: toNum(f.rate),
          billAmount: toNum(f.billAmount) || round2(toNum(f.billQty) * toNum(f.rate)),
          lrNo: f.lrNo.trim(),
          transport: f.transport.trim(),
          location: f.location.trim(),
          bookingDate: f.bookingDate,
          bags: f.bags,
          pieces: filled.map((r) => ({ type: r.type, qty: toNum(r.qty), rate: toNum(r.rate) || toNum(f.rate) })),
        }),
      `Inward ${f.no.trim()} saved ✓ · ${filled.length} pieces added to Stock`,
    )
    if (ok) navigate('/inward')
  }

  const suppliers = [...new Set(db.inwards.map((i) => i.supplier))]
  const fabrics = [...new Set(db.inwards.map((i) => i.fabric))]
  const transports = [...new Set(db.inwards.map((i) => i.transport).filter(Boolean) as string[])]
  const locations = [...new Set(db.inwards.map((i) => i.location).filter(Boolean) as string[])]

  return (
    <>
      <BackLink to="/inward" label="Inward" />
      <PageTitle title="New Inward" sub="Fabric bought" />

      <Card title="Bill & transport details">
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <Field label="Inward No" required error={errors.no}>
            <Input value={f.no} onChange={(e) => set('no', e.target.value)} />
          </Field>
          <Field label="Date">
            <Input type="date" value={f.date} onChange={(e) => set('date', e.target.value)} />
          </Field>
          <Field label="Supplier" required error={errors.supplier}>
            <Combo value={f.supplier} options={suppliers} onValue={(v) => set('supplier', v)} placeholder="e.g. Tirupathi" />
          </Field>
          <Field label="Bill No">
            <Input value={f.billNo} onChange={(e) => set('billNo', e.target.value)} />
          </Field>
          <Field label="Bill Date">
            <Input type="date" value={f.billDate} onChange={(e) => set('billDate', e.target.value)} />
          </Field>
          <Field label="Fabric Name" required error={errors.fabric}>
            <Combo value={f.fabric} options={fabrics} onValue={(v) => set('fabric', v)} placeholder="e.g. Imported Lycra" />
          </Field>
          <Field label="Unit">
            <Segmented
              className="flex w-full"
              value={f.measure}
              onChange={(v) => set('measure', v)}
              options={[
                { value: 'kg', label: 'Kg' },
                { value: 'm', label: 'Metre' },
              ]}
            />
          </Field>
          <Field label={`Bill Qty (${unit})`} required error={errors.billQty}>
            <NumInput value={f.billQty} onValue={(v) => set('billQty', v)} />
          </Field>
          <Field label={`Rate (₹ per ${unit})`} required error={errors.rate}>
            <NumInput value={f.rate} onValue={(v) => set('rate', v)} />
          </Field>
          <Field label="Bill Amount (₹)">
            <NumInput
              value={f.billAmount}
              onValue={(v) => {
                setAmountEdited(true)
                setF((p) => ({ ...p, billAmount: v }))
              }}
            />
          </Field>
          <Field label="LR No">
            <Input value={f.lrNo} onChange={(e) => set('lrNo', e.target.value)} placeholder="e.g. LR 44812" />
          </Field>
          <Field label="Transport Name">
            <Combo value={f.transport} options={transports} onValue={(v) => set('transport', v)} placeholder="e.g. VRL Logistics" />
          </Field>
          <Field label="Location">
            <Combo value={f.location} options={locations} onValue={(v) => set('location', v)} placeholder="e.g. Tiruppur" />
          </Field>
          <Field label="Booking Date">
            <Input type="date" value={f.bookingDate} onChange={(e) => set('bookingDate', e.target.value)} />
          </Field>
          <Field label="No. of Bags (parcels)">
            <NumInput inputMode="numeric" value={f.bags} onValue={(v) => set('bags', v.replace('.', ''))} placeholder="e.g. 4" />
          </Field>
        </div>
      </Card>

      <Card
        className="mt-4"
        title={`Pieces (${filled.length})`}
        action={<span className="text-xs text-slate-500">Enter after Qty adds the next row</span>}
      >
        <div className="grid grid-cols-[1.5rem_6.5rem_1fr_1fr_2.75rem] items-center gap-2 px-1 pb-1 text-xs font-semibold uppercase tracking-wide text-slate-500">
          <span>#</span>
          <span>Type</span>
          <span>Qty ({unit})</span>
          <span>Rate ₹</span>
          <span />
        </div>
        <div className="space-y-2">
          {rows.map((r, i) => (
            <div key={r.id} className="grid grid-cols-[1.5rem_6.5rem_1fr_1fr_2.75rem] items-center gap-2">
              <span className="text-center text-sm text-slate-500">{i + 1}</span>
              <Select aria-label={`Piece ${i + 1} type`} value={r.type} onChange={(e) => setRow(r.id, { type: e.target.value as PieceType })} className="pr-7 pl-2">
                <option>Lump</option>
                <option>Roll</option>
              </Select>
              <NumInput
                aria-label={`Piece ${i + 1} qty`}
                ref={(el) => {
                  qtyRefs.current[r.id] = el
                }}
                value={r.qty}
                enterKeyHint="next"
                onValue={(v) => setRow(r.id, { qty: v })}
                onKeyDown={(e) => {
                  if (e.key !== 'Enter') return
                  e.preventDefault()
                  const next = rows[i + 1]
                  if (next) qtyRefs.current[next.id]?.focus()
                  else addRow(r.type)
                }}
                className="px-2"
              />
              <NumInput
                aria-label={`Piece ${i + 1} rate`}
                value={r.rate}
                placeholder={f.rate || '0'}
                onValue={(v) => setRow(r.id, { rate: v, rateEdited: v !== '' })}
                className="px-2"
              />
              <button
                type="button"
                aria-label={`Remove piece ${i + 1}`}
                onClick={() => removeRow(r.id)}
                disabled={rows.length === 1}
                className="grid size-11 place-items-center rounded-lg text-xl text-slate-400 hover:bg-red-50 hover:text-red-600 disabled:opacity-30"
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

        <div className="mt-4 flex flex-wrap items-center justify-between gap-2 rounded-lg bg-slate-50 p-3">
          <span className="text-sm text-slate-700">
            Total <b>{num(total)} {unit}</b> vs Bill <b>{num(toNum(f.billQty))} {unit}</b>
            {filled.length > 0 && (
              <span className="text-slate-500">
                {' '}
                · {money(filled.reduce((s, r) => s + toNum(r.qty) * (toNum(r.rate) || toNum(f.rate)), 0))}
              </span>
            )}
          </span>
          <CheckLine total={total} bill={toNum(f.billQty)} measure={f.measure} />
        </div>
      </Card>

      <ActionBar>
        <Button size="lg" onClick={save}>
          Save Inward
        </Button>
      </ActionBar>
    </>
  )
}
