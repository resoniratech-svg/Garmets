import { useEffect, useRef, useState } from 'react'
import { useNavigate, useParams } from 'react-router'
import { BackLink, CheckLine } from '../../components/shared'
import { ActionBar, Button, Card, Combo, cx, EmptyState, Field, Input, NumInput, PageTitle, Segmented, useRun } from '../../components/ui'
import { nextInwardNo, uid } from '../../data/api'
import { inwardDate, inwardFabricOfPiece, inwardUnit, pieceColour, pieceUnit, pieceUsed, withUsed } from '../../data/derived'
import { fmtDate, money, round2, round3, toNum, todayISO } from '../../data/format'
import { useData } from '../../data/store'
import type { Inward, Measure, PieceType } from '../../data/types'

interface RollRow {
  id: string
  existingId?: string
  usedQty?: number
  type: PieceType
  qty: string
  unit: Measure
  parcelNo: string
  altQty?: number
  altMeasure?: Measure
  remarks: string
}

interface ColourGroup {
  id: string
  fabricId: string
  fabricName: string
  price: string
  gsm: string
  width: string
  colour: string
  image?: string
  rolls: RollRow[]
}

const fmtClean = (n: number) => new Intl.NumberFormat('en-IN', { maximumFractionDigits: 3 }).format(round3(n))

const parsePastedWeights = (raw: string): number[] =>
  raw
    .split(/[\s,;|\t\n]+/)
    .map((s) => parseFloat(s.trim()))
    .filter((n) => Number.isFinite(n) && n > 0)
    .map((n) => round3(n))

function buildInitialGroups(existing: Inward | undefined, defaultUnit: Measure): ColourGroup[] {
  if (!existing?.pieces?.length) {
    const firstFab = existing?.fabrics?.[0]
    return [
      {
        id: uid(),
        fabricId: firstFab?.id || uid(),
        fabricName: firstFab?.name ?? existing?.fabric ?? '',
        price: firstFab?.price ? String(firstFab.price) : '',
        gsm: firstFab?.gsm ?? '',
        width: firstFab?.width ?? '',
        colour: firstFab?.colour ?? '',
        image: firstFab?.image,
        rolls: [{ id: uid(), type: 'Roll', qty: '', unit: defaultUnit, parcelNo: '', remarks: '' }],
      },
    ]
  }
  const groups: ColourGroup[] = []
  const byKey = new Map<string, ColourGroup>()
  for (const p of existing.pieces) {
    const fab = inwardFabricOfPiece(existing, p)
    const fabId = p.fabricId ?? fab.id
    const colourName = pieceColour(existing, p) || fab.colour?.trim() || ''
    const key = `${fabId}::${colourName.trim().toLowerCase()}`
    let g = byKey.get(key)
    if (!g) {
      g = {
        id: uid(),
        fabricId: fabId,
        fabricName: fab.name ?? '',
        price: fab.price ? String(fab.price) : '',
        gsm: fab.gsm ?? '',
        width: fab.width ?? '',
        colour: colourName,
        image: fab.image,
        rolls: [],
      }
      byKey.set(key, g)
      groups.push(g)
    }
    const unit = pieceUnit(existing, p)
    g.rolls.push({
      id: p.id,
      existingId: p.id,
      usedQty: pieceUsed(p),
      type: p.type,
      qty: p.qty ? String(round3(p.qty)) : '',
      unit,
      parcelNo: p.parcelNo ?? '',
      altQty: p.altQty,
      altMeasure: p.altMeasure,
      remarks: p.remarks ?? '',
    })
  }
  for (const g of groups) {
    const last = g.rolls[g.rolls.length - 1]
    g.rolls.push({ id: uid(), type: last?.type ?? 'Roll', qty: '', unit: last?.unit ?? defaultUnit, parcelNo: '', remarks: '' })
  }
  return groups
}

export default function InwardNew() {
  const { id } = useParams()
  const { db, addInward, updateInward, saveColourImage } = useData()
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

  const [colourGroups, setColourGroups] = useState<ColourGroup[]>(() =>
    buildInitialGroups(existing, existingUnit),
  )

  const [pasteGroupId, setPasteGroupId] = useState<string | null>(null)
  const [pasteText, setPasteText] = useState('')
  const [pasteUnit, setPasteUnit] = useState<Measure>(existingUnit)
  const [errors, setErrors] = useState<Record<string, string>>({})
  const qtyRefs = useRef<Record<string, HTMLInputElement | null>>({})
  const focusNext = useRef<string | null>(null)

  useEffect(() => {
    if (focusNext.current) {
      qtyRefs.current[focusNext.current]?.focus()
      focusNext.current = null
    }
  }, [colourGroups])

  if (id && !existing) {
    return (
      <>
        <BackLink to="/inward" label="Inward" />
        <EmptyState title="Inward not found" />
      </>
    )
  }

  const set = <K extends keyof typeof f>(k: K, v: (typeof f)[K]) => {
    setF((prev) => ({ ...prev, [k]: v }))
    setErrors((e) => ({ ...e, [k]: '' }))
    if (k === 'billUnit' && !existing) {
      const nextUnit = v as Measure
      setColourGroups((gs) =>
        gs.map((g) => ({
          ...g,
          rolls: g.rolls.map((r) => (!r.qty.trim() && !(r.usedQty && r.usedQty > 0.004) ? { ...r, unit: nextUnit } : r)),
        })),
      )
    }
  }

  const setGroup = (groupId: string, patch: Partial<ColourGroup>) => {
    setColourGroups((gs) => gs.map((g) => (g.id === groupId ? { ...g, ...patch } : g)))
    setErrors((e) => ({ ...e, pieces: '' }))
  }

  const addColourGroup = () => {
    const prevGroup = colourGroups[colourGroups.length - 1]
    const rollId = uid()
    focusNext.current = rollId
    setColourGroups((gs) => [
      ...gs,
      {
        id: uid(),
        fabricId: uid(),
        fabricName: prevGroup?.fabricName ?? '',
        price: prevGroup?.price ?? '',
        gsm: prevGroup?.gsm ?? '',
        width: prevGroup?.width ?? '',
        colour: '',
        rolls: [{ id: rollId, type: prevGroup?.rolls[0]?.type ?? 'Roll', qty: '', unit: prevGroup?.rolls[0]?.unit ?? f.billUnit, parcelNo: '', remarks: '' }],
      },
    ])
    setErrors((e) => ({ ...e, pieces: '' }))
  }

  const removeColourGroup = (groupId: string) => {
    if (colourGroups.length <= 1) return
    const target = colourGroups.find((g) => g.id === groupId)
    if (!target) return
    if (target.rolls.some((r) => (r.usedQty ?? 0) > 0.004)) return
    setColourGroups((gs) => gs.filter((g) => g.id !== groupId))
    if (pasteGroupId === groupId) setPasteGroupId(null)
    setErrors((e) => ({ ...e, pieces: '' }))
  }

  const setRoll = (groupId: string, rollId: string, patch: Partial<RollRow>) => {
    setColourGroups((gs) =>
      gs.map((g) => {
        if (g.id !== groupId) return g
        const nextRolls = g.rolls.map((r) => (r.id === rollId ? { ...r, ...patch } : r))
        while (
          nextRolls.length >= 2 &&
          !nextRolls[nextRolls.length - 1].qty.trim() &&
          !nextRolls[nextRolls.length - 1].existingId &&
          !nextRolls[nextRolls.length - 2].qty.trim() &&
          !nextRolls[nextRolls.length - 2].existingId
        ) {
          nextRolls.pop()
        }
        const last = nextRolls[nextRolls.length - 1]
        if (last && last.qty.trim() !== '') {
          nextRolls.push({
            id: uid(),
            type: last.type ?? 'Roll',
            qty: '',
            unit: last.unit ?? f.billUnit,
            parcelNo: last.parcelNo ?? '',
            remarks: '',
          })
        }
        return { ...g, rolls: nextRolls }
      }),
    )
    setErrors((e) => ({ ...e, pieces: '' }))
  }

  const setGroupUnit = (groupId: string, nextUnit: Measure) => {
    setColourGroups((gs) =>
      gs.map((g) =>
        g.id === groupId
          ? { ...g, rolls: g.rolls.map((r) => ((r.usedQty ?? 0) > 0.004 ? r : { ...r, unit: nextUnit })) }
          : g,
      ),
    )
    setErrors((e) => ({ ...e, pieces: '' }))
  }

  const setGroupType = (groupId: string, nextType: PieceType) => {
    setColourGroups((gs) =>
      gs.map((g) =>
        g.id === groupId
          ? { ...g, rolls: g.rolls.map((r) => ((r.usedQty ?? 0) > 0.004 ? r : { ...r, type: nextType })) }
          : g,
      ),
    )
    setErrors((e) => ({ ...e, pieces: '' }))
  }

  const setGroupParcel = (groupId: string, parcelNo: string) => {
    setColourGroups((gs) =>
      gs.map((g) => (g.id === groupId ? { ...g, rolls: g.rolls.map((r) => ({ ...r, parcelNo })) } : g)),
    )
    setErrors((e) => ({ ...e, pieces: '' }))
  }

  const addRoll = (groupId: string, fromRoll?: RollRow) => {
    const group = colourGroups.find((g) => g.id === groupId)
    const prev = fromRoll ?? group?.rolls[group.rolls.length - 1]
    const rollId = uid()
    focusNext.current = rollId
    setColourGroups((gs) =>
      gs.map((g) =>
        g.id === groupId
          ? {
              ...g,
              rolls: [
                ...g.rolls,
                {
                  id: rollId,
                  type: prev?.type ?? 'Roll',
                  qty: '',
                  unit: prev?.unit ?? f.billUnit,
                  parcelNo: prev?.parcelNo ?? '',
                  remarks: '',
                },
              ],
            }
          : g,
      ),
    )
    setErrors((e) => ({ ...e, pieces: '' }))
  }

  const removeRoll = (groupId: string, rollId: string) => {
    setColourGroups((gs) =>
      gs.map((g) => {
        if (g.id !== groupId || g.rolls.length <= 1) return g
        const target = g.rolls.find((r) => r.id === rollId)
        if (target?.usedQty && target.usedQty > 0.004) return g
        return { ...g, rolls: g.rolls.filter((r) => r.id !== rollId) }
      }),
    )
    setErrors((e) => ({ ...e, pieces: '' }))
  }

  const applyPasteRolls = (groupId: string) => {
    const weights = parsePastedWeights(pasteText)
    if (weights.length === 0) return
    const targetGroup = colourGroups.find((g) => g.id === groupId)
    const pasteType: PieceType = targetGroup?.rolls[0]?.type ?? 'Roll'
    const created: RollRow[] = weights.map((w) => ({
      id: uid(),
      type: pasteType,
      qty: String(w),
      unit: pasteUnit,
      parcelNo: '',
      remarks: '',
    }))
    setColourGroups((gs) =>
      gs.map((g) => {
        if (g.id !== groupId) return g
        const nonEmpty = g.rolls.filter((r) => r.qty.trim() !== '' || Boolean(r.existingId))
        const nextRolls = [
          ...nonEmpty,
          ...created,
          { id: uid(), type: pasteType, qty: '', unit: pasteUnit, parcelNo: '', remarks: '' },
        ]
        return { ...g, rolls: nextRolls }
      }),
    )
    setPasteText('')
    setPasteGroupId(null)
    setErrors((e) => ({ ...e, pieces: '' }))
  }

  const u = f.billUnit === 'kg' ? 'kg' : 'm'

  const allRolls = colourGroups.flatMap((g) => g.rolls.map((r) => ({ group: g, roll: r })))
  const validRolls = allRolls.filter(({ roll }) => toNum(roll.qty) > 0)
  const overallKg = round3(allRolls.reduce((s, { roll }) => (roll.unit === 'kg' ? s + Math.max(0, toNum(roll.qty)) : s), 0))
  const overallM = round3(allRolls.reduce((s, { roll }) => (roll.unit === 'm' ? s + Math.max(0, toNum(roll.qty)) : s), 0))
  const billCompareTotal = f.billUnit === 'kg' ? overallKg : overallM

  const totalValue = round2(
    validRolls.reduce((s, { group, roll }) => s + toNum(roll.qty) * toNum(group.price), 0),
  )
  const billAmt = toNum(f.billAmount)
  const valueDiff = round2(totalValue - billAmt)

  const submit = (openPrint: boolean) => {
    const e: Record<string, string> = {}
    if (!f.grd.trim()) e.grd = 'Required'
    if (!f.no.trim()) e.no = 'Required'
    if (!f.supplier.trim()) e.supplier = 'Required'
    if (!(toNum(f.billQty) > 0)) e.billQty = 'Enter the bill quantity'

    const emptyColourGroup = colourGroups.find((g) => !g.rolls.some((r) => toNum(r.qty) > 0))
    const invalidRoll = colourGroups.some((g) =>
      g.rolls.some((r, idx) => {
        const isTrailingBlank = idx === g.rolls.length - 1 && !r.qty.trim() && !r.existingId
        if (isTrailingBlank) return false
        return !(toNum(r.qty) > 0)
      }),
    )
    const missingFabric = colourGroups.find((g) => !g.fabricName.trim())

    if (colourGroups.length === 0 || validRolls.length === 0) {
      e.pieces = 'Add at least one cloth group and roll weight'
    } else if (missingFabric) {
      e.pieces = `Enter Fabric Name for ${missingFabric.colour.trim() || 'every cloth'}`
    } else if (emptyColourGroup) {
      e.pieces = `Enter at least one roll quantity for ${emptyColourGroup.colour.trim() || 'every cloth'}`
    } else if (invalidRoll) {
      e.pieces = 'Every entered roll must be greater than 0 (delete any unwanted blank rows)'
    }

    setErrors(e)
    if (Object.values(e).some(Boolean)) return

    // Deduplicate fabric specs across cloth boxes while preserving distinct rates/fabrics/GSM/widths/images
    const fabricBySpec = new Map<string, { id: string; name: string; price: number; gsm?: string; width?: string; image?: string }>()
    const fabricIdByGroup = new Map<string, string>()
    for (const g of colourGroups) {
      const name = g.fabricName.trim()
      const price = toNum(g.price)
      const gsm = g.gsm.trim()
      const width = g.width.trim()
      const img = g.image || undefined
      const specKey = `${name.toLowerCase()}|${round2(price)}|${gsm.toLowerCase()}|${width.toLowerCase()}|${img ? img.slice(-24) : ''}`
      let entry = fabricBySpec.get(specKey)
      if (!entry) {
        entry = {
          id: g.fabricId || uid(),
          name,
          price,
          ...(gsm ? { gsm } : {}),
          ...(width ? { width } : {}),
          ...(img ? { image: img } : {}),
        }
        fabricBySpec.set(specKey, entry)
      }
      fabricIdByGroup.set(g.id, entry.id)
    }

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
      fabrics: [...fabricBySpec.values()],
      pieces: validRolls.map(({ group, roll }) => ({
        ...(roll.existingId ? { id: roll.existingId } : {}),
        fabricId: fabricIdByGroup.get(group.id) ?? group.fabricId,
        type: roll.type,
        qty: round3(toNum(roll.qty)),
        unit: roll.unit,
        colour: group.colour.trim(),
        ...(roll.parcelNo.trim() ? { parcelNo: roll.parcelNo.trim() } : {}),
        ...(roll.altQty && roll.altQty > 0 ? { altQty: roll.altQty, altMeasure: roll.altMeasure } : {}),
        remarks: roll.remarks.trim(),
      })),
    }
    const ok = run(
      () => {
        saved = existing ? updateInward(existing.id, payload) : addInward(payload)
      },
      existing
        ? `Inward ${f.no.trim()} updated ✓`
        : `Inward ${f.no.trim()} saved ✓ · ${validRolls.length} rolls across ${colourGroups.length} colours added`,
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
  const colourImages = db.colourImages ?? {}

  return (
    <>
      <BackLink to={existing ? `/inward/${existing.id}` : '/inward'} label={existing ? existing.no : 'Inward'} />
      <PageTitle
        title={existing ? `Edit ${existing.no}` : 'New Inward'}
        sub={existing ? `${existing.supplier} · GRD ${fmtDate(inwardDate(existing))}` : 'Fabric bought · Cloth Image & Roll Entry'}
      />

      {/* 1. Bill & transport details */}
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

      {/* 2. Colour-wise Fabric Roll Details */}
      <Card
        className="mt-4"
        title="Fabric Roll Details"
        action={
          <div className="flex flex-wrap items-center gap-2">
            <span className="rounded-full bg-indigo-50 px-2.5 py-1 text-xs font-semibold text-indigo-700 ring-1 ring-indigo-200">
              Cloth Image
            </span>
            <Button variant="secondary" className="!min-h-9 !px-3 text-xs font-semibold" onClick={addColourGroup}>
              + Add Cloth
            </Button>
          </div>
        }
      >
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
          {colourGroups.map((group, gIdx) => {
            const hasUsedRoll = group.rolls.some((r) => (r.usedQty ?? 0) > 0.004)
            const groupUnit: Measure = group.rolls[0]?.unit ?? f.billUnit
            const groupType: PieceType = group.rolls[0]?.type ?? 'Roll'
            const groupUnitCode = groupUnit === 'kg' ? 'kg' : 'm'
            const groupKg = round3(group.rolls.reduce((s, r) => (r.unit === 'kg' ? s + Math.max(0, toNum(r.qty)) : s), 0))
            const groupM = round3(group.rolls.reduce((s, r) => (r.unit === 'm' ? s + Math.max(0, toNum(r.qty)) : s), 0))
            const colourKey = group.colour.trim().toLowerCase()
            const savedImg = group.image || (colourKey ? colourImages[colourKey] : undefined)
            const isPasteOpen = pasteGroupId === group.id
            const onClothImagePick = (file: File | undefined) => {
              if (!file) return
              const reader = new FileReader()
              reader.onload = () => {
                if (typeof reader.result === 'string') {
                  setGroup(group.id, { image: reader.result })
                  if (colourKey) saveColourImage(group.colour, reader.result)
                }
              }
              reader.readAsDataURL(file)
            }

            return (
              <div key={group.id} className="flex flex-col rounded-xl border border-slate-200 bg-white">
                {/* Cloth Image uploader on the left | 4 Fabric Fields on the right */}
                <div className="flex items-start gap-3 rounded-t-xl border-b border-slate-200 bg-slate-50/70 p-3">
                  <div className="flex w-28 shrink-0 flex-col items-center gap-1.5">
                    <div className="relative">
                      <span className="absolute -left-1.5 -top-1.5 z-10 grid size-5 place-items-center rounded-full bg-indigo-600 text-[10px] font-bold text-white shadow-xs">
                        {gIdx + 1}
                      </span>
                      <label className="group relative flex size-24 cursor-pointer flex-col items-center justify-center overflow-hidden rounded-xl border-2 border-dashed border-slate-300 bg-white text-center transition hover:border-indigo-400 hover:bg-indigo-50/30">
                        <input
                          type="file"
                          accept="image/*"
                          capture="environment"
                          className="sr-only"
                          aria-label={`Upload cloth image ${gIdx + 1}`}
                          onChange={(e) => {
                            onClothImagePick(e.target.files?.[0])
                            e.target.value = ''
                          }}
                        />
                        {savedImg ? (
                          <img src={savedImg} alt={`Cloth ${gIdx + 1}`} className="size-full object-cover" />
                        ) : (
                          <span className="px-1.5 text-[11px] font-semibold leading-tight text-slate-500 group-hover:text-indigo-700">
                            📷
                            <span className="mt-1 block">Add Cloth Photo</span>
                          </span>
                        )}
                      </label>
                    </div>
                    <div className="flex w-full items-center justify-center gap-1.5">
                      <label className="cursor-pointer rounded-md border border-indigo-200 bg-indigo-50 px-2 py-1 text-[10px] font-semibold text-indigo-700 hover:bg-indigo-100">
                        <input
                          type="file"
                          accept="image/*"
                          capture="environment"
                          className="sr-only"
                          onChange={(e) => {
                            onClothImagePick(e.target.files?.[0])
                            e.target.value = ''
                          }}
                        />
                        {savedImg ? 'Change' : 'Upload'}
                      </label>
                      {savedImg && (
                        <button
                          type="button"
                          onClick={() => {
                            setGroup(group.id, { image: undefined })
                            if (colourKey) saveColourImage(group.colour, '')
                          }}
                          className="rounded-md border border-red-200 bg-red-50 px-2 py-1 text-[10px] font-semibold text-red-700 hover:bg-red-100"
                        >
                          Remove
                        </button>
                      )}
                    </div>
                  </div>

                  <div className="min-w-0 flex-1 space-y-2">
                    <div className="grid grid-cols-2 gap-2">
                      <div>
                        <label className="mb-0.5 block text-[11px] font-medium text-slate-600">
                          Fabric Name <span className="text-red-600">*</span>
                        </label>
                        <Combo
                          aria-label={`Colour ${gIdx + 1} fabric name`}
                          value={group.fabricName}
                          options={knownFabrics}
                          placeholder="e.g. ZURIC 4 way lycra"
                          onValue={(v) => setGroup(group.id, { fabricName: v })}
                          className="!min-h-8 h-8 text-xs font-medium"
                        />
                      </div>
                      <div>
                        <label className="mb-0.5 block text-[11px] font-medium text-slate-600">
                          Unit Price (₹/{groupUnitCode})
                        </label>
                        <NumInput
                          aria-label={`Colour ${gIdx + 1} unit price`}
                          value={group.price}
                          placeholder="245"
                          onValue={(v) => setGroup(group.id, { price: v })}
                          className="!min-h-8 h-8 text-xs font-medium"
                        />
                      </div>
                      <div>
                        <label className="mb-0.5 block text-[11px] font-medium text-slate-600">GSM</label>
                        <Input
                          aria-label={`Colour ${gIdx + 1} GSM`}
                          value={group.gsm}
                          placeholder="220"
                          onChange={(e) => setGroup(group.id, { gsm: e.target.value })}
                          className="!min-h-8 h-8 text-xs font-medium"
                        />
                      </div>
                      <div>
                        <label className="mb-0.5 block text-[11px] font-medium text-slate-600">Width</label>
                        <Input
                          aria-label={`Colour ${gIdx + 1} Width`}
                          value={group.width}
                          placeholder="58"
                          onChange={(e) => setGroup(group.id, { width: e.target.value })}
                          className="!min-h-8 h-8 text-xs font-medium"
                        />
                      </div>
                      <div className="col-span-2">
                        <label className="mb-0.5 block text-[11px] font-medium text-slate-600">Bale / Parcel No.</label>
                        <Input
                          aria-label={`Colour ${gIdx + 1} Bale No`}
                          value={group.rolls[0]?.parcelNo ?? ''}
                          placeholder="e.g. 1"
                          onChange={(e) => setGroupParcel(group.id, e.target.value)}
                          onKeyDown={(e) => {
                            if (e.key !== 'Enter') return
                            e.preventDefault()
                            const firstRoll = group.rolls[0]
                            if (firstRoll) qtyRefs.current[firstRoll.id]?.focus()
                          }}
                          className="!min-h-8 h-8 text-xs font-medium"
                        />
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-2 pt-0.5 text-[11px]">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <div
                          role="radiogroup"
                          aria-label={`Colour ${gIdx + 1} type`}
                          className="inline-flex rounded border border-slate-300 bg-white p-0.5"
                        >
                          {(['Lump', 'Roll'] as const).map((tp) => (
                            <button
                              key={tp}
                              type="button"
                              role="radio"
                              aria-checked={groupType === tp}
                              disabled={hasUsedRoll && groupType !== tp}
                              onClick={() => setGroupType(group.id, tp)}
                              className={cx(
                                'h-5 rounded px-1.5 text-[10px] font-bold transition disabled:opacity-40',
                                groupType === tp ? 'bg-indigo-600 text-white' : 'text-slate-600 hover:bg-slate-100',
                              )}
                            >
                              {tp}
                            </button>
                          ))}
                        </div>
                        <div
                          role="radiogroup"
                          aria-label={`Colour ${gIdx + 1} unit`}
                          className="inline-flex rounded border border-slate-300 bg-white p-0.5"
                        >
                          {(
                            [
                              { value: 'kg', label: 'KG' },
                              { value: 'm', label: 'MTR' },
                            ] as const
                          ).map((opt) => (
                            <button
                              key={opt.value}
                              type="button"
                              role="radio"
                              aria-checked={groupUnit === opt.value}
                              disabled={hasUsedRoll && groupUnit !== opt.value}
                              onClick={() => setGroupUnit(group.id, opt.value)}
                              className={cx(
                                'h-5 rounded px-1.5 text-[10px] font-bold transition disabled:opacity-40',
                                groupUnit === opt.value ? 'bg-indigo-600 text-white' : 'text-slate-600 hover:bg-slate-100',
                              )}
                            >
                              {opt.label}
                            </button>
                          ))}
                        </div>
                      </div>
                      <div className="flex items-center gap-2.5">
                        <button
                          type="button"
                          onClick={() => {
                            setPasteGroupId(isPasteOpen ? null : group.id)
                            setPasteText('')
                            setPasteUnit(groupUnit)
                          }}
                          className="font-semibold text-indigo-600 hover:underline"
                        >
                          {isPasteOpen ? 'Close' : 'Paste'}
                        </button>
                        <button
                          type="button"
                          aria-label={`Delete colour ${group.colour || gIdx + 1}`}
                          disabled={colourGroups.length <= 1 || hasUsedRoll}
                          onClick={() => removeColourGroup(group.id)}
                          title={hasUsedRoll ? 'Used in production' : colourGroups.length <= 1 ? 'At least one colour required' : 'Delete colour'}
                          className="font-semibold text-red-600 hover:underline disabled:cursor-not-allowed disabled:text-slate-300 disabled:no-underline"
                        >
                          Delete
                        </button>
                      </div>
                    </div>
                  </div>
                </div>

                {isPasteOpen && (
                  <div className="flex items-center gap-1.5 border-b border-indigo-200 bg-indigo-50/60 px-2.5 py-2">
                    <Input
                      value={pasteText}
                      placeholder="26, 25.2, 26.2, 25.5"
                      onChange={(e) => setPasteText(e.target.value)}
                      className="!min-h-7 h-7 flex-1 text-xs"
                    />
                    <Button className="!min-h-7 h-7 px-2.5 text-xs" onClick={() => applyPasteRolls(group.id)}>
                      Add
                    </Button>
                  </div>
                )}

                {/* Plain single-colour data entry table */}
                <table className="w-full border-collapse text-sm">
                  <thead>
                    <tr className="border-b border-slate-200 bg-slate-50 text-[11px] font-bold uppercase tracking-wide text-slate-600">
                      <th className="w-16 border-r border-slate-200 px-2 py-1.5 text-center">Sl No</th>
                      <th className="px-2.5 py-1.5 text-left">
                        {groupUnit === 'kg' ? 'Weight (KG)' : 'Length (MTR)'}
                      </th>
                      <th className="w-8 px-1 py-1.5" />
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200">
                    {group.rolls.map((r, rIdx) => {
                      const rowUsed = (r.usedQty ?? 0) > 0.004
                      const qtyVal = toNum(r.qty)
                      const isTrailingBlank = rIdx === group.rolls.length - 1 && !r.qty.trim() && !r.existingId
                      const invalidEmpty = errors.pieces && !isTrailingBlank && !(qtyVal > 0)
                      return (
                        <tr key={r.id} className={invalidEmpty ? 'bg-red-50/40' : 'hover:bg-slate-50/50'}>
                          <td className="border-r border-slate-200 px-2 py-0.5 text-center text-xs font-semibold text-slate-500 whitespace-nowrap tabular-nums">
                            {r.type} {rIdx + 1}
                          </td>
                          <td className="p-0">
                            <NumInput
                              aria-label={`${group.colour || `Colour ${gIdx + 1}`} Roll ${rIdx + 1}`}
                              ref={(el) => {
                                qtyRefs.current[r.id] = el
                              }}
                              value={r.qty}
                              enterKeyHint="next"
                              placeholder="0"
                              onValue={(v) => setRoll(group.id, r.id, { qty: v })}
                              onKeyDown={(e) => {
                                if (e.key === 'ArrowDown') {
                                  const nextRoll = group.rolls[rIdx + 1]
                                  if (nextRoll) {
                                    e.preventDefault()
                                    qtyRefs.current[nextRoll.id]?.focus()
                                  }
                                  return
                                }
                                if (e.key === 'ArrowUp') {
                                  const prevRoll = group.rolls[rIdx - 1]
                                  if (prevRoll) {
                                    e.preventDefault()
                                    qtyRefs.current[prevRoll.id]?.focus()
                                  }
                                  return
                                }
                                if (e.key !== 'Enter') return
                                e.preventDefault()
                                const nextRoll = group.rolls[rIdx + 1]
                                if (nextRoll) {
                                  const nextEl = qtyRefs.current[nextRoll.id]
                                  if (nextEl) nextEl.focus()
                                  else focusNext.current = nextRoll.id
                                } else if (e.currentTarget.value.trim() !== '') {
                                  addRoll(group.id, r)
                                }
                              }}
                              className="!min-h-8 h-8 w-full !rounded-none !border-0 bg-transparent px-2.5 text-sm font-semibold tabular-nums focus:bg-indigo-50/40 focus:!ring-0"
                            />
                          </td>
                          <td className="px-1 text-center">
                            <button
                              type="button"
                              aria-label={`Delete Roll ${rIdx + 1} of ${group.colour || `Colour ${gIdx + 1}`}`}
                              disabled={group.rolls.length <= 1 || rowUsed}
                              onClick={() => removeRoll(group.id, r.id)}
                              className="grid size-6 place-items-center rounded text-sm text-slate-400 hover:bg-red-50 hover:text-red-600 disabled:cursor-not-allowed disabled:opacity-30"
                            >
                              ×
                            </button>
                          </td>
                        </tr>
                      )
                    })}
                  </tbody>
                </table>

                {/* Table footer */}
                <div className="mt-auto flex items-center justify-between rounded-b-xl border-t border-slate-200 bg-slate-50 px-2.5 py-2 text-xs">
                  <span className="text-[11px] text-slate-500">
                    {group.rolls.filter((r) => toNum(r.qty) > 0).length} filled · Enter to next row
                  </span>
                  <div className="flex items-center gap-1.5 font-bold tabular-nums">
                    {(groupKg > 0 || groupM === 0) && (
                      <span className="rounded bg-emerald-50 px-1.5 py-0.5 text-emerald-700">{fmtClean(groupKg)} KG</span>
                    )}
                    {groupM > 0 && <span className="rounded bg-indigo-50 px-1.5 py-0.5 text-indigo-700">{fmtClean(groupM)} MTR</span>}
                  </div>
                </div>
              </div>
            )
          })}
        </div>

        {errors.pieces && <p className="mt-3 text-sm font-medium text-red-600">{errors.pieces}</p>}

        {/* Bottom Overall Totals Summary (KG and MTR completely separate) */}
        <div className="mt-5 space-y-3 rounded-xl border border-slate-200 bg-slate-50 p-4 text-sm">
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            <div className="rounded-lg bg-white p-3 ring-1 ring-slate-200/70">
              <div className="text-xs font-medium text-slate-500">Total Colours</div>
              <div className="mt-0.5 text-lg font-bold text-slate-900 tabular-nums">{colourGroups.length}</div>
            </div>
            <div className="rounded-lg bg-white p-3 ring-1 ring-slate-200/70">
              <div className="text-xs font-medium text-slate-500">Total Rolls</div>
              <div className="mt-0.5 text-lg font-bold text-slate-900 tabular-nums">{validRolls.length}</div>
            </div>
            <div className="rounded-lg bg-white p-3 ring-1 ring-emerald-200/80">
              <div className="text-xs font-medium text-emerald-700">Overall KG Total</div>
              <div className="mt-0.5 text-lg font-bold text-emerald-700 tabular-nums">{fmtClean(overallKg)} KG</div>
            </div>
            <div className="rounded-lg bg-white p-3 ring-1 ring-indigo-200/80">
              <div className="text-xs font-medium text-indigo-700">Overall Meters Total</div>
              <div className="mt-0.5 text-lg font-bold text-indigo-700 tabular-nums">{fmtClean(overallM)} MTR</div>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-200 pt-2.5">
            <span className="text-slate-700">
              Bill comparison ({u.toUpperCase()}): <b>{fmtClean(billCompareTotal)} {u.toUpperCase()}</b> vs Bill{' '}
              <b>{fmtClean(toNum(f.billQty))} {u.toUpperCase()}</b>
            </span>
            <CheckLine total={billCompareTotal} bill={toNum(f.billQty)} measure={f.billUnit} />
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 text-slate-600">
            <span>
              Estimated Value <b className="text-slate-900">{money(totalValue)}</b>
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
