import { useEffect, useMemo, useState } from 'react'
import { emptyCharges, emptyProcessCharges, productionTypeInfo, resolveColourSwatchHex } from '../data/constants'
import {
  bomPerPiece,
  currentCode,
  estimatePieces,
  fabricSummaries,
  inwardDate,
  inwardFabricOfPiece,
  isStopped,
  pieceAvailable,
  pieceCode,
  pieceColour,
  pieceUnit,
  processChargesSummary,
  styleConsumptionForMethod,
  totals,
} from '../data/derived'
import { fmtDate, money, num3, qty, round2, toNum } from '../data/format'
import { uid } from '../data/api'
import { useData } from '../data/store'
import type { CuttingEntry, Inward, ManufacturingMethod, Measure, Piece, ProcessChargeConfig, Production, ProductionType, StyleDetails } from '../data/types'
import { BomPerPieceEditor, ChargesEditor, fromBomDraft, fromChargesDraft, toBomDraft, toChargesDraft, type BomDraft, type ChargesDraft } from './Controls'
import { Badge, Button, cx, Field, Input, Modal, NumInput, Segmented, Select, useRun } from './ui'

const pieceKey = (inwardId: string, pieceId: string) => `${inwardId}::${pieceId}`

const blankStyle = (): StyleDetails => ({
  styleName: '',
  styleId: '',
  product: '',
  gender: '',
  model: '',
  boxMode: '',
  status: '',
  sleeves: '',
  fabric: '',
  hiddenFields: [],
  customFields: [],
})

export function CuttingEntryModal({
  open,
  production,
  entry,
  onClose,
}: {
  open: boolean
  production: Production
  entry: CuttingEntry | null
  onClose: () => void
}) {
  const { db, addCuttingEntry, updateCuttingEntry } = useData()
  const run = useRun()
  const editing = Boolean(entry)

  const [name, setName] = useState('')
  const [measure, setMeasure] = useState<Measure>('kg')
  const [productionType, setProductionType] = useState<ProductionType>('knitted')
  const [manufacturingMethod, setManufacturingMethod] = useState<ManufacturingMethod>('inHouse')
  const [fabricPick, setFabricPick] = useState<string | null>(null)
  const [takeMap, setTakeMap] = useState<Record<string, string>>({})
  const [style, setStyle] = useState<StyleDetails>(blankStyle)
  const [bom, setBom] = useState<BomDraft[]>([])
  const [charges, setCharges] = useState<ChargesDraft>(() => toChargesDraft(emptyCharges()))
  const [processCharges, setProcessCharges] = useState<ProcessChargeConfig[]>(() => emptyProcessCharges())
  const [error, setError] = useState('')

  useEffect(() => {
    if (!open) return
    setError('')
    if (entry) {
      setName(entry.name)
      setMeasure(entry.measure)
      setProductionType(entry.productionType ?? (entry.measure === 'm' ? 'woven' : 'knitted'))
      setManufacturingMethod(entry.manufacturingMethod)
      const map: Record<string, string> = {}
      let fabName: string | null = entry.style.fabric || null
      for (const t of entry.takes) {
        const inw = t.inwardId
          ? db.inwards.find((i) => i.id === t.inwardId)
          : db.inwards.find((i) => i.pieces.some((pc) => pc.id === t.pieceId))
        const pc = inw?.pieces.find((x) => x.id === t.pieceId)
        if (inw && pc) {
          map[pieceKey(inw.id, pc.id)] = String(t.qty)
          fabName = inwardFabricOfPiece(inw, pc).name
        }
      }
      setFabricPick(fabName)
      setTakeMap(map)
      setStyle(entry.style)
      setBom(toBomDraft(entry.bom ?? []).map((b) => ({ ...b, id: b.id || uid() })))
      setCharges(toChargesDraft(entry.charges ?? emptyCharges()))
      setProcessCharges(entry.processCharges?.length ? structuredClone(entry.processCharges) : emptyProcessCharges(entry.charges))
    } else {
      const nextIdx = (production.cuttingEntries?.length ?? 1) + 1
      const sum = fabricSummaries(db)
      const defMeasure: Measure = sum.some((f) => f.measure === 'kg' && f.left > 0)
        ? 'kg'
        : sum.some((f) => f.measure === 'm' && f.left > 0)
          ? 'm'
          : production.measure
      setName(`Cut #${nextIdx}`)
      setMeasure(defMeasure)
      setProductionType(defMeasure === 'm' ? 'woven' : 'knitted')
      setManufacturingMethod('inHouse')
      setFabricPick(null)
      setTakeMap({})
      setStyle(blankStyle())
      setBom([])
      setCharges(toChargesDraft(emptyCharges()))
      setProcessCharges(emptyProcessCharges())
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, entry?.id])

  // Released quantities from the entry currently being edited
  const releasedByPiece = useMemo(() => {
    const map = new Map<string, number>()
    if (!entry) return map
    for (const t of entry.takes) {
      map.set(t.pieceId, round2((map.get(t.pieceId) ?? 0) + t.qty))
    }
    return map
  }, [entry])

  const fabrics = useMemo(() => {
    const byName = new Map<string, { name: string; qty: number; pieces: number }>()
    for (const inw of db.inwards) {
      for (const pc of inw.pieces) {
        if (pieceUnit(inw, pc) !== measure) continue
        const avail = round2(pieceAvailable(pc) + (releasedByPiece.get(pc.id) ?? 0))
        if (avail <= 0.004) continue
        const fab = inwardFabricOfPiece(inw, pc).name.trim()
        const k = fab.toLowerCase()
        const cur = byName.get(k) ?? { name: fab, qty: 0, pieces: 0 }
        cur.qty = round2(cur.qty + avail)
        cur.pieces += 1
        byName.set(k, cur)
      }
    }
    return [...byName.values()].sort((a, b) => a.name.localeCompare(b.name))
  }, [db.inwards, measure, releasedByPiece])

  const fabric = fabricPick && fabrics.some((f) => f.name.toLowerCase() === fabricPick.toLowerCase())
    ? fabricPick
    : fabrics.length === 1
      ? fabrics[0].name
      : null

  const groups = useMemo(() => {
    if (!fabric) return []
    const out: { inward: Inward; pieces: { piece: Piece; avail: number; rate: number }[] }[] = []
    const sorted = [...db.inwards].sort((a, b) => inwardDate(a).localeCompare(inwardDate(b)) || a.createdAt.localeCompare(b.createdAt))
    for (const inw of sorted) {
      const pcs = [...inw.pieces]
        .sort((a, b) => a.sno - b.sno)
        .map((piece) => ({
          piece,
          avail: round2(pieceAvailable(piece) + (releasedByPiece.get(piece.id) ?? 0)),
          rate: inwardFabricOfPiece(inw, piece).price || piece.rate,
        }))
        .filter(
          (x) =>
            pieceUnit(inw, x.piece) === measure &&
            inwardFabricOfPiece(inw, x.piece).name.trim().toLowerCase() === fabric.toLowerCase() &&
            x.avail > 0.004,
        )
      if (pcs.length > 0) out.push({ inward: inw, pieces: pcs })
    }
    return out
  }, [db.inwards, measure, fabric, releasedByPiece])

  const selected = useMemo(() => {
    const out: { inwardId: string; pieceId: string; qty: number; rate: number }[] = []
    for (const g of groups) {
      for (const x of g.pieces) {
        const q = round2(toNum(takeMap[pieceKey(g.inward.id, x.piece.id)] ?? ''))
        if (q > 0) out.push({ inwardId: g.inward.id, pieceId: x.piece.id, qty: q, rate: x.rate })
      }
    }
    return out
  }, [groups, takeMap])

  const t = totals(selected.map((s) => ({ qty: s.qty, rate: s.rate })))
  const pickedStyle = db.styles.find((s) => s.id === style.masterId)
  const estPcs = estimatePieces(t.qty, styleConsumptionForMethod(pickedStyle, manufacturingMethod))
  const bomPc = bomPerPiece(fromBomDraft(bom))
  const chargesPc = processChargesSummary({ charges: fromChargesDraft(charges), processCharges, measure }, estPcs, t.qty).perPiece
  const uUpper = measure === 'kg' ? 'KG' : 'MTR'
  const u = measure === 'kg' ? 'kg' : 'm'

  const pickStyle = (stId: string) => {
    const st = db.styles.find((s) => s.id === stId)
    if (!st) {
      setStyle((s) => ({ ...s, masterId: undefined }))
      return
    }
    setManufacturingMethod(st.defaultMethod ?? manufacturingMethod)
    setStyle({
      masterId: st.id,
      styleName: st.styleName,
      styleId: currentCode(st),
      product: st.product,
      gender: 'Men',
      model: 'Regular',
      boxMode: st.boxMode || '',
      status: st.status,
      sleeves: st.sleeves,
      fabric: st.fabric || fabric || '',
      colour: st.colour,
      gsm: st.gsm,
      width: st.width,
      pattern: st.pattern,
      hiddenFields: st.hiddenFields ?? [],
      customFields: (st.customFields ?? []).map((cf) => ({ ...cf, id: uid() })),
    })
    setBom(toBomDraft(st.bom ?? []).map((b) => ({ ...b, id: uid() })))
    setCharges(toChargesDraft(st.charges ?? emptyCharges()))
    setProcessCharges(st.processCharges?.length ? structuredClone(st.processCharges) : emptyProcessCharges(st.charges))
    setError('')
  }

  const handleSave = () => {
    if (selected.length === 0) return setError('Select at least one fabric roll/lump and quantity')
    if (!style.styleName.trim() && !style.styleId.trim()) return setError('Select a style or enter a Style Name')
    const badCharge = processCharges.find(
      (pc) => pc.enabled && pc.rate > 0 && ((pc.basis === 'per_kg' && measure !== 'kg') || (pc.basis === 'per_m' && measure !== 'm')),
    )
    if (badCharge) {
      return setError(`Cannot use ${badCharge.basis === 'per_kg' ? 'Per KG' : 'Per Meter'} charge on a ${uUpper} cutting entry`)
    }
    const payload = {
      name: name.trim() || undefined,
      measure,
      productionType,
      manufacturingMethod,
      colour: style.colour?.trim(),
      takes: selected.map((s) => ({ inwardId: s.inwardId, pieceId: s.pieceId, qty: s.qty })),
      style: { ...style, styleName: style.styleName.trim() || style.styleId.trim(), styleId: style.styleId.trim(), fabric: style.fabric.trim() || fabric || '' },
      bom: fromBomDraft(bom),
      charges: fromChargesDraft(charges),
      processCharges,
    }
    const ok = run(
      () => (entry ? updateCuttingEntry(production.id, entry.id, payload) : addCuttingEntry(production.id, payload)),
      entry ? `${name || entry.name} updated ✓` : `${name || 'Cutting entry'} added ✓`,
    )
    if (ok) onClose()
  }

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={editing ? `Edit ${entry?.name} · ${production.no}` : `Add Cutting Entry · ${production.no}`}
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button onClick={handleSave}>{editing ? 'Save changes' : 'Add Cutting Entry'}</Button>
        </>
      }
    >
      <div className="space-y-4">
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
          <Field label="Cutting Label">
            <Input value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. Cut #2" />
          </Field>
          <Field label="Unit (never mixed)">
            <Segmented
              value={measure}
              onChange={(m) => {
                if (m === measure) return
                setMeasure(m)
                setProductionType(m === 'm' ? 'woven' : 'knitted')
                setFabricPick(null)
                setTakeMap({})
              }}
              options={[
                { value: 'kg', label: 'Kgs' },
                { value: 'm', label: 'Meters' },
              ]}
            />
          </Field>
          <Field label="Production Method">
            <Segmented
              value={manufacturingMethod}
              onChange={setManufacturingMethod}
              options={[
                { value: 'inHouse', label: 'In-house' },
                { value: 'outside', label: 'Outside' },
              ]}
            />
          </Field>
        </div>

        <div>
          <label className="mb-1 block text-xs font-semibold uppercase tracking-wide text-slate-600">
            1. Fabric Stock ({uUpper})
          </label>
          {fabrics.length === 0 ? (
            <p className="rounded-lg bg-slate-50 px-3 py-2 text-xs text-slate-500">No {uUpper} fabric available in stock.</p>
          ) : (
            <div className="flex flex-wrap gap-1.5">
              {fabrics.map((f) => {
                const on = fabric?.toLowerCase() === f.name.toLowerCase()
                return (
                  <button
                    key={f.name}
                    type="button"
                    onClick={() => {
                      setFabricPick(f.name)
                      setTakeMap({})
                      setStyle((s) => ({ ...s, fabric: f.name }))
                    }}
                    className={cx(
                      'rounded-lg border px-2.5 py-1.5 text-left text-xs font-semibold transition',
                      on ? 'border-indigo-600 bg-indigo-600 text-white' : 'border-slate-300 bg-white text-slate-700 hover:border-indigo-400',
                    )}
                  >
                    {f.name} ({qty(f.qty, measure)})
                  </button>
                )
              })}
            </div>
          )}
        </div>

        {groups.length > 0 && (
          <div className="max-h-64 space-y-2 overflow-y-auto rounded-xl border border-slate-200 bg-slate-50/50 p-2.5">
            {groups.map(({ inward, pieces }) => (
              <div key={inward.id} className="overflow-hidden rounded-lg border border-slate-200 bg-white">
                <div className="flex items-center justify-between border-b border-slate-200 bg-slate-50 px-3 py-1.5 text-xs">
                  <span className="font-semibold text-slate-900">
                    {inward.supplier} · {inward.no} <span className="font-normal text-slate-500">({fmtDate(inwardDate(inward))})</span>
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      const next = { ...takeMap }
                      const allOn = pieces.every((x) => toNum(next[pieceKey(inward.id, x.piece.id)] ?? '') > 0)
                      for (const x of pieces) {
                        const k = pieceKey(inward.id, x.piece.id)
                        if (allOn) delete next[k]
                        else next[k] = String(x.avail)
                      }
                      setTakeMap(next)
                      setError('')
                    }}
                    className="font-semibold text-indigo-700 hover:underline"
                  >
                    {pieces.every((x) => toNum(takeMap[pieceKey(inward.id, x.piece.id)] ?? '') > 0) ? 'Untick all' : 'Tick all'}
                  </button>
                </div>
                <table className="w-full border-collapse text-left text-[11px]">
                  <thead className="bg-slate-50 text-[10px] uppercase text-slate-500">
                    <tr className="border-b border-slate-200">
                      <th className="w-7 px-1.5 py-1 text-center" />
                      <th className="px-2 py-1">ID / Colour</th>
                      <th className="px-2 py-1">Bale</th>
                      <th className="px-2 py-1 text-right">Avail</th>
                      <th className="w-20 px-2 py-1 text-right">Take ({u})</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {pieces.map((x) => {
                      const k = pieceKey(inward.id, x.piece.id)
                      const val = takeMap[k] ?? ''
                      const col = pieceColour(inward, x.piece)
                      return (
                        <tr key={x.piece.id} className={toNum(val) > 0 ? 'bg-indigo-50/40' : ''}>
                          <td className="px-1.5 py-1 text-center">
                            <input
                              type="checkbox"
                              checked={toNum(val) > 0}
                              onChange={() => {
                                const next = { ...takeMap }
                                if (toNum(val) > 0) delete next[k]
                                else next[k] = String(x.avail)
                                setTakeMap(next)
                                setError('')
                              }}
                              className="size-3.5 accent-indigo-600"
                            />
                          </td>
                          <td className="px-2 py-1">
                            <span className="font-mono font-semibold text-slate-800">{pieceCode(inward, x.piece)}</span>
                            {col && (
                              <span className="ml-1.5 inline-flex items-center gap-1 text-slate-600">
                                <span
                                  className="inline-block size-3 rounded-full border border-slate-300"
                                  style={{ backgroundColor: resolveColourSwatchHex(col)[0] }}
                                />
                                {col}
                              </span>
                            )}
                          </td>
                          <td className="px-2 py-1 text-indigo-700">{x.piece.parcelNo ? `Bale ${x.piece.parcelNo}` : '—'}</td>
                          <td className="px-2 py-1 text-right font-semibold tabular-nums">{num3(x.avail)}</td>
                          <td className="p-0.5">
                            <NumInput
                              value={val}
                              placeholder="0"
                              onValue={(v) => {
                                const n = toNum(v)
                                const clamped = n > x.avail ? String(x.avail) : v
                                const next = { ...takeMap, [k]: clamped }
                                if (!clamped || toNum(clamped) <= 0) delete next[k]
                                setTakeMap(next)
                                setError('')
                              }}
                              className="!min-h-0 h-7 w-full text-right text-[11px] font-semibold"
                            />
                          </td>
                        </tr>
                      )
                    })}
                  </tbody>
                </table>
              </div>
            ))}
          </div>
        )}

        {selected.length > 0 && (
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-indigo-50 px-3 py-2 text-xs text-indigo-950">
            <span>
              Allocated: <b>{selected.length}</b> piece{selected.length === 1 ? '' : 's'} · <b>{qty(t.qty, measure)}</b> @ {money(t.avg)}/{u}
            </span>
            <b>Fabric Cost: {money(t.cost)}</b>
          </div>
        )}

        <div className="grid grid-cols-1 gap-3 border-t border-slate-200 pt-3 sm:grid-cols-2">
          <Field label="2. Pick Style from Product Master">
            <Select value={style.masterId ?? ''} onChange={(e) => pickStyle(e.target.value)}>
              <option value="">— Custom / Manual Style —</option>
              {db.styles
                .filter((s) => !isStopped(s.status))
                .map((s) => (
                  <option key={s.id} value={s.id}>
                    {currentCode(s)} · {s.styleName} ({s.product})
                  </option>
                ))}
            </Select>
          </Field>
          <Field label="Style Name" required>
            <Input
              value={style.styleName}
              placeholder="e.g. Rock Star / Lower"
              onChange={(e) => {
                setStyle((s) => ({ ...s, styleName: e.target.value, masterId: undefined }))
                setError('')
              }}
            />
          </Field>
        </div>

        <div className="space-y-3 border-t border-slate-200 pt-3">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold uppercase tracking-wide text-slate-600">3. Bill of Materials ({money(bomPc)}/pc)</span>
            <Badge tone="grey">{productionTypeInfo(productionType).label}</Badge>
          </div>
          <BomPerPieceEditor value={bom} pieces={estPcs} onChange={setBom} newId={uid} />
        </div>

        <div className="space-y-3 border-t border-slate-200 pt-3">
          <span className="block text-xs font-semibold uppercase tracking-wide text-slate-600">4. Process Charges ({money(chargesPc)}/pc)</span>
          <ChargesEditor
            value={charges}
            onChange={setCharges}
            processCharges={processCharges}
            onProcessChange={setProcessCharges}
            measure={measure}
            fabricQty={t.qty}
            pieces={estPcs}
            styleContext={style}
          />
        </div>

        {error && <p className="rounded-lg bg-red-50 px-3 py-2 text-xs font-semibold text-red-700">{error}</p>}
      </div>
    </Modal>
  )
}
