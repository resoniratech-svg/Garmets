import { useState } from 'react'
import { Link, useNavigate, useParams, useSearchParams } from 'react-router'
import {
  BomPerPieceEditor,
  ChargesEditor,
  fromBomDraft,
  fromChargesDraft,
  SizeGroupsEditor,
  toBomDraft,
  toChargesDraft,
  type BomDraft,
  type ChargesDraft,
} from '../../components/Controls'
import { BackLink, StatusBadge } from '../../components/shared'
import { ActionBar, Button, Card, Combo, cx, EmptyState, Field, Input, NumInput, PageTitle, Segmented, useRun } from '../../components/ui'
import { uid } from '../../data/api'
import { COLOURS, emptyCharges, emptyProcessCharges, PRODUCTS, SLEEVES, STYLE_STATUSES, UNITS } from '../../data/constants'
import { bomPerPiece, CATEGORY_DEFAULT_PRODUCT, chargesPerPiece, currentCode, styleCategory, usesOfStyle, withUsed, type ProductCategory } from '../../data/derived'
import { fmtDate, money, round2, toNum } from '../../data/format'
import { useData } from '../../data/store'
import type { ManufacturingMethod, Measure, ProcessChargeConfig, SizeGroup, UnitId } from '../../data/types'

export default function StyleDetail() {
  const { id } = useParams()
  const [search] = useSearchParams()
  const isNew = !id || id === 'new'
  const { db, saveStyle, deleteStyle } = useData()
  const navigate = useNavigate()
  const run = useRun()

  const existing = isNew ? undefined : db.styles.find((s) => s.id === id)
  const prefillFabric = search.get('fabric') ?? ''
  const prefillCategory = (search.get('category') ?? '') as ProductCategory | ''
  const prefillProduct =
    prefillCategory && prefillCategory !== 'Other' && prefillCategory in CATEGORY_DEFAULT_PRODUCT
      ? CATEGORY_DEFAULT_PRODUCT[prefillCategory as Exclude<ProductCategory, 'Other'>]
      : ''

  const [f, setF] = useState(() => ({
    styleName: existing?.styleName ?? '',
    styleNo: existing?.styleNo ?? '',
    product: existing?.product ?? prefillProduct,
    sleeves: existing?.sleeves ?? '',
    fabric: existing?.fabric ?? prefillFabric,
    colour: existing?.colour ?? '',
    gsm: existing?.gsm ?? '',
    width: existing?.width ?? '',
    pattern: existing?.pattern ?? '',
    status: existing?.status ?? 'Regular',
    boxMode: existing?.boxMode ?? '',
  }))
  const [measure, setMeasure] = useState<Measure>(() => existing?.fabricPerPieceUnit ?? 'kg')
  const [defaultMethod, setDefaultMethod] = useState<ManufacturingMethod>(() => existing?.defaultMethod ?? 'inHouse')
  const [inHousePerPiece, setInHousePerPiece] = useState(() => (existing?.inHousePerPiece ?? existing?.fabricPerPiece ? String(existing?.inHousePerPiece ?? existing?.fabricPerPiece) : ''))
  const [outsidePerPiece, setOutsidePerPiece] = useState(() => (existing?.outsidePerPiece ? String(existing.outsidePerPiece) : ''))
  const [sizeGroups, setSizeGroups] = useState<SizeGroup[]>(() => existing?.sizeGroups ?? [])
  const [applicableUnits, setApplicableUnits] = useState<UnitId[]>(() => existing?.applicableUnits ?? ['cutting', 'stitching', 'packing', 'dispatch'])
  const [bom, setBom] = useState<BomDraft[]>(() => toBomDraft(existing?.bom ?? []))
  const [charges, setCharges] = useState<ChargesDraft>(() => toChargesDraft(existing?.charges ?? emptyCharges()))
  const [processCharges, setProcessCharges] = useState<ProcessChargeConfig[]>(() =>
    existing?.processCharges?.length ? existing.processCharges : emptyProcessCharges(existing?.charges),
  )
  const [error, setError] = useState('')

  if (!isNew && !existing) {
    return (
      <>
        <BackLink to="/product-master" label="Product Master" />
        <EmptyState title="Style not found" />
      </>
    )
  }

  const set = (k: keyof typeof f, v: string) => {
    setF((prev) => ({ ...prev, [k]: v }))
    if (k === 'styleNo' || k === 'styleName') setError('')
  }

  const resolvedCategory = prefillCategory || (f.product.trim() || f.styleNo.trim() ? styleCategory(f.product, f.styleNo || f.styleName) : '')
  const backUrl = resolvedCategory ? `/product-master/category/${encodeURIComponent(resolvedCategory)}` : '/product-master'
  const backLabel = resolvedCategory || 'Product Master'

  const uses = existing ? usesOfStyle(db, existing) : []
  const opts = {
    product: withUsed(PRODUCTS, db.styles.map((s) => s.product)),
    sleeves: withUsed(SLEEVES, db.styles.map((s) => s.sleeves)),
    status: withUsed(STYLE_STATUSES.filter((s) => s !== 'N/A'), db.styles.map((s) => s.status)),
    fabric: withUsed(
      [],
      [...db.styles.map((s) => s.fabric), ...db.inwards.flatMap((i) => (i.fabrics ?? []).map((x) => x.name)), ...db.inwards.map((i) => i.fabric)],
    ),
    pattern: withUsed([], db.styles.map((s) => s.pattern)),
    boxMode: withUsed(['10', '12', '20', '24', '25', '50'], db.styles.map((s) => s.boxMode)),
  }

  const bomPc = bomPerPiece(fromBomDraft(bom))
  const chargesPc = chargesPerPiece(fromChargesDraft(charges))
  const stdCost = round2(bomPc + chargesPc)

  const save = () => {
    if (!f.styleNo.trim() && !f.styleName.trim()) {
      setError('Enter the Style No')
      window.scrollTo({ top: 0, behavior: 'smooth' })
      return
    }
    if (bom.some((b) => !b.item.trim() && (toNum(b.qtyPerPiece) > 0 || toNum(b.rate) > 0))) {
      setError('Every BOM row needs an item name')
      return
    }
    const inHouseNum = toNum(inHousePerPiece)
    const outsideNum = toNum(outsidePerPiece)
    const input = {
      ...f,
      styleNoRevised: '',
      fabricPerPiece: (defaultMethod === 'outside' ? outsideNum : inHouseNum) || inHouseNum || outsideNum || undefined,
      fabricPerPieceUnit: measure,
      defaultMethod,
      inHousePerPiece: inHouseNum > 0 ? inHouseNum : undefined,
      outsidePerPiece: outsideNum > 0 ? outsideNum : undefined,
      sizeGroups,
      applicableUnits,
      bom: fromBomDraft(bom),
      charges: fromChargesDraft(charges),
      processCharges,
    }
    let savedId = existing?.id
    if (
      run(() => {
        const st = saveStyle(input, existing?.id)
        savedId = st.id
      }, existing ? 'Style updated ✓' : 'Style added ✓')
    ) {
      const destCategory = styleCategory(f.product, f.styleNo || f.styleName)
      if (isNew && savedId) {
        navigate(`/product-master/category/${encodeURIComponent(destCategory)}`)
      }
    }
  }

  const remove = () => {
    if (!existing) return
    if (window.confirm(`Delete ${currentCode(existing)} from the Product Master?`) && run(() => deleteStyle(existing.id), 'Style deleted')) {
      navigate(backUrl)
    }
  }

  return (
    <>
      <BackLink to={backUrl} label={backLabel} />
      <PageTitle
        title={existing ? currentCode(existing) : 'New Style'}
        sub={existing ? `${existing.fabric || 'Product Master'} · ${existing.product || 'Style details, BOM & charges'}` : 'Add style to Product Master'}
      />

      <div className="space-y-4">
        {/* 1. Style details */}
        <Card title="1. Style details">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <Field label="Style Name">
              <Input value={f.styleName} onChange={(e) => set('styleName', e.target.value)} placeholder="e.g. TRN 1000" />
            </Field>
            <Field label="Style No" required error={error}>
              <Input value={f.styleNo} onChange={(e) => set('styleNo', e.target.value)} placeholder="e.g. TRN 1000" />
            </Field>
            <Field label="Product">
              <Combo value={f.product} options={opts.product} onValue={(v) => set('product', v)} placeholder="e.g. Round Neck Tshirt" />
            </Field>
            <Field label="Sleeves">
              <Combo value={f.sleeves} options={opts.sleeves} onValue={(v) => set('sleeves', v)} placeholder="e.g. Half" />
            </Field>
            <Field label="Fabric">
              <Combo value={f.fabric} options={opts.fabric} onValue={(v) => set('fabric', v)} placeholder="e.g. Dot Net" />
            </Field>
            <Field label="Pattern / Style">
              <Combo value={f.pattern} options={opts.pattern} onValue={(v) => set('pattern', v)} placeholder="e.g. Solid plain logo" />
            </Field>
            <Field label="Status">
              <Combo value={f.status} options={opts.status} onValue={(v) => set('status', v)} placeholder="e.g. Regular" />
            </Field>
            <Field label="Box Mode (pieces per box)">
              <Combo numeric value={f.boxMode} options={opts.boxMode} onValue={(v) => set('boxMode', v)} placeholder="e.g. 20" />
            </Field>
          </div>
        </Card>

        {/* 2. Fabric Specs, Method Consumption & Size Groups */}
        <Card title="2. Fabric specs, consumption & size groups">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <Field label="Colour">
              <Combo value={f.colour} options={COLOURS} onValue={(v) => set('colour', v)} placeholder="e.g. Navy" />
            </Field>
            <Field label="GSM">
              <Input value={f.gsm} onChange={(e) => set('gsm', e.target.value)} placeholder="e.g. 180" />
            </Field>
            <Field label="Fabric Width">
              <Input value={f.width} onChange={(e) => set('width', e.target.value)} placeholder="e.g. 58&quot;" />
            </Field>
            <Field label="Fabric Unit">
              <Segmented
                value={measure}
                onChange={setMeasure}
                options={[
                  { value: 'kg', label: 'Kgs' },
                  { value: 'm', label: 'Meters' },
                ]}
              />
            </Field>
            <Field label="Default Method">
              <Segmented
                value={defaultMethod}
                onChange={setDefaultMethod}
                options={[
                  { value: 'inHouse', label: 'In-house' },
                  { value: 'outside', label: 'Outside' },
                ]}
              />
            </Field>
            <Field label={`In-house consumption (${measure}/pc)`}>
              <NumInput value={inHousePerPiece} onValue={setInHousePerPiece} placeholder="e.g. 1.25" />
            </Field>
            <Field label={`Outside consumption (${measure}/pc)`}>
              <NumInput value={outsidePerPiece} onValue={setOutsidePerPiece} placeholder="e.g. 1.60" />
            </Field>
          </div>

          <div className="mt-5 border-t border-slate-100 pt-4">
            <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-slate-500">Configurable Size Groups</p>
            <SizeGroupsEditor value={sizeGroups} onChange={setSizeGroups} measure={measure} newId={uid} />
          </div>

          <div className="mt-5 border-t border-slate-100 pt-4">
            <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-slate-500">Applicable Manufacturing Processes</p>
            <div className="flex flex-wrap gap-2">
              {UNITS.map((u) => {
                const fixed = u.id === 'dispatch'
                const on = fixed || applicableUnits.includes(u.id)
                return (
                  <button
                    key={u.id}
                    type="button"
                    disabled={fixed}
                    onClick={() =>
                      setApplicableUnits((prev) => (prev.includes(u.id) ? prev.filter((x) => x !== u.id) : [...prev, u.id]))
                    }
                    className={cx(
                      'rounded-full border px-3 py-1 text-xs font-semibold transition',
                      on ? 'border-indigo-500 bg-indigo-50 text-indigo-800' : 'border-slate-200 bg-white text-slate-500 hover:border-slate-300',
                    )}
                  >
                    {on ? '✓ ' : ''}
                    {u.short}
                  </button>
                )
              })}
            </div>
          </div>
        </Card>

        {/* 3. Bill of Materials (standard, per piece) */}
        <Card title="3. Bill of Materials (standard, per piece)">
          <BomPerPieceEditor value={bom} onChange={setBom} newId={uid} />
        </Card>

        {/* 4. Charges (per piece / basis) */}
        <Card title="4. Process charges" action={<span className="text-xs text-slate-500">Optional · per piece, kg, m, design or batch</span>}>
          <ChargesEditor value={charges} onChange={setCharges} processCharges={processCharges} onProcessChange={setProcessCharges} measure={measure} />
        </Card>

        {/* Summary box (shown on existing style page) */}
        {!isNew && (
          <Card title="Standard cost summary (per piece)">
            <dl className="divide-y divide-slate-100 text-sm">
              <div className="flex justify-between py-2">
                <dt className="text-slate-600">BOM per piece</dt>
                <dd className="font-semibold text-slate-900">{money(bomPc)}/pc</dd>
              </div>
              <div className="flex justify-between py-2">
                <dt className="text-slate-600">Charges per piece</dt>
                <dd className="font-semibold text-slate-900">{money(chargesPc)}/pc</dd>
              </div>
              <div className="flex items-center justify-between py-3">
                <dt className="font-semibold text-slate-900">Standard cost per piece (without fabric)</dt>
                <dd className="text-xl font-bold text-indigo-700">{money(stdCost)}/pc</dd>
              </div>
            </dl>
          </Card>
        )}

        {/* Productions of this style */}
        {existing && (
          <Card title={`Productions of this style (${uses.length})`}>
            {uses.length === 0 ? (
              <p className="text-sm text-slate-500">Not made yet.</p>
            ) : (
              <ul className="divide-y divide-slate-100">
                {uses.map((p) => (
                  <li key={p.id}>
                    <Link to={`/production/${p.id}`} className="flex items-center justify-between gap-3 py-2.5 hover:bg-slate-50">
                      <span className="text-sm">
                        <b>{p.no}</b> · {p.miId} · {fmtDate(p.createdAt)}
                      </span>
                      <StatusBadge p={p} />
                    </Link>
                  </li>
                ))}
              </ul>
            )}
            {uses.length > 0 && <p className="mt-2 text-xs text-slate-500">A style used in productions can’t be deleted. Set its status to Close instead.</p>}
          </Card>
        )}
      </div>

      <ActionBar>
        {existing && uses.length === 0 && (
          <Button size="lg" variant="danger" onClick={remove}>
            Delete
          </Button>
        )}
        <Link to={backUrl} className="inline-flex">
          <Button size="lg" variant="secondary" full>
            Back to {backLabel}
          </Button>
        </Link>
        <Button size="lg" onClick={save}>
          Save Style
        </Button>
      </ActionBar>
    </>
  )
}
