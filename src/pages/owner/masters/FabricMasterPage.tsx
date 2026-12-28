import { useMemo, useState, type ChangeEvent } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router'
import { CameraCaptureModal, CameraIcon } from '../../../components/CameraCaptureModal'
import { BackLink } from '../../../components/shared'
import {
  Badge,
  Button,
  Card,
  Combo,
  DataList,
  EmptyState,
  Field,
  Icon,
  Input,
  Modal,
  NumInput,
  PageTitle,
  Select,
  useRun,
} from '../../../components/ui'
import { fabricSummaries, withUsed, type FabricSummary } from '../../../data/derived'
import { measureName, money, num, qty, round2, toNum } from '../../../data/format'
import {
  ensureMasters,
  FABRIC_CATEGORIES,
  FABRIC_DESCRIPTIONS,
  FABRIC_MODES,
  FABRIC_PURCHASE_UNITS,
  FABRIC_TYPES,
} from '../../../data/mastersSeed'
import { fabricPurchaseStats } from '../../../data/purchaseStats'
import { useData } from '../../../data/store'
import type { FabricMaster as FabricRecord } from '../../../data/types'

const EMPTY_FABRIC = {
  name: '',
  fabricType: '',
  category: '',
  description: '',
  supplierName: '',
  purchaseUnit: 'kgs',
  purchaseRate: '',
  gsm: '',
  width: '',
  composition: '',
  fabricMode: '',
  image: '',
}

export default function FabricMasterPage() {
  const { db, saveFabricMaster, deleteFabricMaster } = useData()
  const navigate = useNavigate()
  const run = useRun()
  const m = ensureMasters(db.masters)
  const [params] = useSearchParams()
  const [q, setQ] = useState(params.get('q') ?? '')
  const [editing, setEditing] = useState<FabricRecord | 'new' | null>(null)
  const [form, setForm] = useState(EMPTY_FABRIC)
  const [cameraOpen, setCameraOpen] = useState(false)

  const stockGroups = useMemo(() => fabricSummaries(db), [db])
  const stockByName = useMemo(() => {
    const map = new Map<string, FabricSummary[]>()
    for (const g of stockGroups) {
      const k = g.fabric.trim().toLowerCase()
      const list = map.get(k) ?? []
      list.push(g)
      map.set(k, list)
    }
    return map
  }, [stockGroups])

  const filteredStock = useMemo(() => {
    if (!q.trim()) return stockGroups
    const t = q.trim().toLowerCase()
    return stockGroups.filter((g) => g.fabric.toLowerCase().includes(t) || measureName(g.measure).toLowerCase().includes(t))
  }, [stockGroups, q])

  const supplierOpts = useMemo(
    () =>
      withUsed(
        [],
        [...m.suppliers.map((s) => s.name), ...db.inwards.map((i) => i.supplier)],
      ),
    [m.suppliers, db.inwards],
  )
  const typeOpts = useMemo(
    () => withUsed(FABRIC_TYPES, m.fabrics.map((f) => f.fabricType)),
    [m.fabrics],
  )
  const catOpts = useMemo(
    () => withUsed(FABRIC_CATEGORIES, m.fabrics.map((f) => f.category)),
    [m.fabrics],
  )
  const descOpts = useMemo(
    () => withUsed(FABRIC_DESCRIPTIONS, m.fabrics.map((f) => f.description)),
    [m.fabrics],
  )
  const modeOpts = useMemo(
    () => withUsed(FABRIC_MODES, m.fabrics.map((f) => f.fabricMode)),
    [m.fabrics],
  )

  const rows = m.fabrics.filter((f) => {
    if (!q.trim()) return true
    const t = q.trim().toLowerCase()
    return [f.name, f.fabricType, f.category, f.description, f.supplierName, f.gsm, f.composition, f.fabricMode].some(
      (v) => v.toLowerCase().includes(t),
    )
  })

  const openNew = (prefill?: { name: string; unit?: string; rate?: number }) => {
    setForm(
      prefill
        ? {
            ...EMPTY_FABRIC,
            name: prefill.name,
            purchaseUnit: prefill.unit === 'm' ? 'mtr' : 'kgs',
            purchaseRate: prefill.rate ? String(round2(prefill.rate)) : '',
          }
        : EMPTY_FABRIC,
    )
    setEditing('new')
  }
  const openEdit = (f: FabricRecord) => {
    setForm({
      name: f.name,
      fabricType: f.fabricType,
      category: f.category,
      description: f.description,
      supplierName: f.supplierName,
      purchaseUnit: f.purchaseUnit || 'kgs',
      purchaseRate: f.purchaseRate ? String(f.purchaseRate) : '',
      gsm: f.gsm,
      width: f.width,
      composition: f.composition,
      fabricMode: f.fabricMode,
      image: f.image ?? '',
    })
    setEditing(f)
  }

  const onImagePick = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    if (!file) return
    const reader = new FileReader()
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        setForm((p) => ({ ...p, image: reader.result as string }))
      }
    }
    reader.readAsDataURL(file)
  }

  const submit = () => {
    const id = editing && editing !== 'new' ? editing.id : undefined
    if (
      run(
        () =>
          saveFabricMaster(
            {
              name: form.name,
              fabricType: form.fabricType,
              category: form.category,
              description: form.description,
              supplierName: form.supplierName,
              purchaseUnit: form.purchaseUnit,
              purchaseRate: toNum(form.purchaseRate),
              gsm: form.gsm,
              width: form.width,
              composition: form.composition,
              fabricMode: form.fabricMode,
              image: form.image || undefined,
            },
            id,
          ),
        id ? 'Fabric updated ✓' : 'Fabric added ✓',
      )
    ) {
      setEditing(null)
    }
  }

  return (
    <>
      <BackLink to="/masters" label="Masters" />
      <PageTitle
        title="Fabric Master"
        sub="Fabric catalog: type, category, description, GSM, width, composition, mode & image"
        action={
          <div className="flex gap-2">
            <Link to="/fabric-master">
              <Button variant="secondary">Full Stock &amp; Materials →</Button>
            </Link>
            <Button onClick={() => openNew()}>+ Add Fabric</Button>
          </div>
        }
      />

      <div className="mb-4">
        <Input
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder="Search fabric name, type, category, description, supplier…"
          className="max-w-sm"
        />
      </div>

      {/* Live Fabric Stock from Inwards */}
      <Card
        title={
          <span className="flex flex-wrap items-center gap-2">
            <span>Fabric Stock</span>
            <Badge tone="green">{filteredStock.length} fabric{filteredStock.length === 1 ? '' : 's'}</Badge>
          </span>
        }
        action={
          <Link to="/inward/new" className="text-sm font-semibold text-indigo-700 hover:underline">
            + Add Inward
          </Link>
        }
        className="mb-6"
      >
        {filteredStock.length === 0 ? (
          <p className="text-sm text-slate-500">No fabric in stock yet. Add an inward to fill stock.</p>
        ) : (
          <DataList
            rows={filteredStock}
            rowKey={(g) => g.key}
            onOpen={(g) => navigate(`/fabric-master/${encodeURIComponent(g.key)}`)}
            columns={[
              { label: 'Fabric', cell: (g) => <span className="font-semibold text-slate-900">{g.fabric}</span> },
              { label: 'Unit', cell: (g) => measureName(g.measure) },
              { label: 'Received', cell: (g) => qty(g.received, g.measure), className: 'text-right' },
              { label: 'Used', cell: (g) => qty(g.used, g.measure), className: 'text-right' },
              {
                label: 'Remaining',
                cell: (g) => <span className="font-bold text-emerald-700">{qty(g.left, g.measure)}</span>,
                className: 'text-right',
              },
              { label: 'Lumps', cell: (g) => num(g.lumps), className: 'text-right' },
              { label: 'Rolls', cell: (g) => num(g.rolls), className: 'text-right' },
              { label: 'Avg Rate', cell: (g) => money(g.avgRate), className: 'text-right' },
              {
                label: '',
                className: 'w-24 text-right',
                cell: (g) => {
                  const hasSpec = m.fabrics.some((f) => f.name.trim().toLowerCase() === g.fabric.trim().toLowerCase())
                  return hasSpec ? (
                    <Icon name="chevron" className="ml-auto text-slate-400" />
                  ) : (
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation()
                        openNew({ name: g.fabric, unit: g.measure, rate: g.avgRate })
                      }}
                      className="rounded-md border border-indigo-200 bg-indigo-50 px-2 py-1 text-xs font-semibold text-indigo-700 hover:bg-indigo-100"
                    >
                      + Spec
                    </button>
                  )
                },
              },
            ]}
            card={(g) => (
              <div className="space-y-1.5">
                <div className="flex items-start justify-between gap-2">
                  <p className="font-bold text-slate-900">{g.fabric}</p>
                  <Badge tone="green">{qty(g.left, g.measure)} left</Badge>
                </div>
                <p className="text-sm text-slate-600">
                  Received {qty(g.received, g.measure)} · Used {qty(g.used, g.measure)} · {measureName(g.measure)}
                </p>
                <div className="flex items-center justify-between text-xs text-slate-500">
                  <span>
                    {num(g.lumps)} lumps · {num(g.rolls)} rolls · Avg {money(g.avgRate)}
                  </span>
                  {!m.fabrics.some((f) => f.name.trim().toLowerCase() === g.fabric.trim().toLowerCase()) && (
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation()
                        openNew({ name: g.fabric, unit: g.measure, rate: g.avgRate })
                      }}
                      className="font-semibold text-indigo-700"
                    >
                      + Add spec
                    </button>
                  )}
                </div>
              </div>
            )}
          />
        )}
      </Card>

      <h2 className="mb-3 text-base font-semibold text-slate-900">Fabric Specs ({rows.length})</h2>

      {rows.length === 0 ? (
        <EmptyState
          title="No fabric specs yet"
          text="Add fabric definitions with type (Woven/Knitted), category (Cotton/Polyester/PC), description (2way/4way Lycra, Dobby, Printed…), GSM, width & mode."
          action={<Button onClick={() => openNew()}>+ Add Fabric</Button>}
        />
      ) : (
        <DataList
          rows={rows}
          rowKey={(r) => r.id}
          onOpen={openEdit}
          columns={[
            {
              label: 'Fabric Name',
              cell: (r) => (
                <div className="flex items-center gap-2.5">
                  {r.image ? (
                    <img src={r.image} alt={r.name} className="size-9 rounded-md border border-slate-200 object-cover" />
                  ) : (
                    <span className="grid size-9 place-items-center rounded-md bg-purple-50 text-xs font-bold text-purple-700">
                      {r.name.slice(0, 2).toUpperCase()}
                    </span>
                  )}
                  <span className="font-semibold text-slate-900">{r.name}</span>
                </div>
              ),
            },
            { label: 'Type / Category', cell: (r) => [r.fabricType, r.category].filter(Boolean).join(' · ') || '—' },
            { label: 'Description', cell: (r) => (r.description ? <Badge tone="indigo">{r.description}</Badge> : '—') },
            { label: 'GSM / Width', cell: (r) => [r.gsm ? `${r.gsm} GSM` : '', r.width].filter(Boolean).join(' · ') || '—' },
            { label: 'Rate', cell: (r) => `${money(r.purchaseRate)} / ${r.purchaseUnit || 'kgs'}` },
            {
              label: 'In Stock & Purchases',
              cell: (r) => {
                const matches = stockByName.get(r.name.trim().toLowerCase()) ?? []
                const ps = fabricPurchaseStats(db.inwards, r.name)
                if (!matches.length && !ps.inwards) return <span className="text-slate-400">—</span>
                return (
                  <div className="space-y-1">
                    {matches.length > 0 && (
                      <div className="flex flex-wrap gap-1">
                        {matches.map((g) => (
                          <Badge key={g.key} tone={g.left > 0 ? 'green' : 'grey'}>
                            {qty(g.left, g.measure)} left
                          </Badge>
                        ))}
                      </div>
                    )}
                    {ps.inwards > 0 && (
                      <div onClick={(e) => e.stopPropagation()} className="text-[11px] text-slate-600">
                        <Link
                          to={`/masters/purchase?tab=history&q=${encodeURIComponent(r.name)}`}
                          className="font-semibold text-purple-700 hover:underline"
                        >
                          {ps.inwards} inward{ps.inwards === 1 ? '' : 's'}
                        </Link>
                        {ps.lastRate > 0 && <span> · last {money(ps.lastRate)}</span>}
                      </div>
                    )}
                  </div>
                )
              },
            },
            { label: 'Mode', cell: (r) => r.fabricMode || '—' },
            {
              label: 'Actions',
              className: 'w-36 text-right',
              cell: (r) => (
                <div className="flex justify-end gap-1.5" onClick={(e) => e.stopPropagation()}>
                  <Button variant="secondary" className="!min-h-8 !px-2.5 text-xs" onClick={() => openEdit(r)}>
                    Edit
                  </Button>
                  <Button
                    variant="danger"
                    className="!min-h-8 !px-2.5 text-xs"
                    onClick={() => {
                      if (!window.confirm(`Delete fabric "${r.name}"?`)) return
                      run(() => deleteFabricMaster(r.id), 'Fabric deleted')
                    }}
                  >
                    Delete
                  </Button>
                </div>
              ),
            },
          ]}
          card={(r) => (
            <div className="space-y-2">
              <div className="flex items-start gap-3">
                {r.image && <img src={r.image} alt={r.name} className="size-12 shrink-0 rounded-lg border border-slate-200 object-cover" />}
                <div className="min-w-0 flex-1 space-y-1">
                  <div className="flex items-start justify-between gap-2">
                    <p className="font-bold text-slate-900">{r.name}</p>
                    {r.description && <Badge tone="indigo">{r.description}</Badge>}
                  </div>
                  <p className="text-sm text-slate-600">
                    {[r.fabricType, r.category, r.gsm ? `${r.gsm} GSM` : ''].filter(Boolean).join(' · ') || '—'}
                  </p>
                  <p className="text-xs text-slate-500">
                    {money(r.purchaseRate)} / {r.purchaseUnit || 'kgs'}
                    {r.fabricMode ? ` · ${r.fabricMode}` : ''}
                  </p>
                </div>
              </div>
              <div className="flex gap-2 border-t border-slate-100 pt-2" onClick={(e) => e.stopPropagation()}>
                <Button variant="secondary" className="!min-h-8 flex-1 text-xs" onClick={() => openEdit(r)}>Edit</Button>
                <Button
                  variant="danger"
                  className="!min-h-8 flex-1 text-xs"
                  onClick={() => {
                    if (!window.confirm(`Delete fabric "${r.name}"?`)) return
                    run(() => deleteFabricMaster(r.id), 'Fabric deleted')
                  }}
                >
                  Delete
                </Button>
              </div>
            </div>
          )}
        />
      )}

      <Modal
        open={editing !== null}
        onClose={() => setEditing(null)}
        title={editing === 'new' ? 'Add Fabric' : `Edit Fabric · ${editing?.name ?? ''}`}
        footer={
          <>
            {editing && editing !== 'new' && (
              <Button
                variant="danger"
                onClick={() => {
                  run(() => deleteFabricMaster(editing.id), 'Fabric deleted')
                  setEditing(null)
                }}
              >
                Delete
              </Button>
            )}
            <Button variant="secondary" onClick={() => setEditing(null)}>
              Cancel
            </Button>
            <Button onClick={submit}>Save Fabric</Button>
          </>
        }
      >
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <Field label="Fabric Name" required className="sm:col-span-2">
            <Input value={form.name} onChange={(e) => setForm((p) => ({ ...p, name: e.target.value }))} />
          </Field>
          <Field label="Fabric Type">
            <Combo
              value={form.fabricType}
              options={typeOpts}
              placeholder="Woven / Knitted / More"
              onValue={(v) => setForm((p) => ({ ...p, fabricType: v }))}
            />
          </Field>
          <Field label="Fabric Category">
            <Combo
              value={form.category}
              options={catOpts}
              placeholder="Cotton / Polyester / PC"
              onValue={(v) => setForm((p) => ({ ...p, category: v }))}
            />
          </Field>
          <Field label="Fabric Description">
            <Combo
              value={form.description}
              options={descOpts}
              placeholder="Solid Plain / 4way Lycra / Dobby…"
              onValue={(v) => setForm((p) => ({ ...p, description: v }))}
            />
          </Field>
          <Field label="Supplier Name">
            <Combo
              value={form.supplierName}
              options={supplierOpts}
              onValue={(v) => setForm((p) => ({ ...p, supplierName: v }))}
            />
          </Field>
          <Field label="Purchase Unit">
            <Select
              value={form.purchaseUnit}
              onChange={(e) => setForm((p) => ({ ...p, purchaseUnit: e.target.value }))}
            >
              {FABRIC_PURCHASE_UNITS.map((u) => (
                <option key={u} value={u}>
                  {u}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="Purchase Rate (₹)">
            <NumInput value={form.purchaseRate} onValue={(v) => setForm((p) => ({ ...p, purchaseRate: v }))} />
          </Field>
          <Field label="Fabric GSM">
            <Input value={form.gsm} onChange={(e) => setForm((p) => ({ ...p, gsm: e.target.value }))} placeholder="e.g. 180" />
          </Field>
          <Field label="Fabric Width">
            <Input value={form.width} onChange={(e) => setForm((p) => ({ ...p, width: e.target.value }))} placeholder='e.g. 58"' />
          </Field>
          <Field label="Fabric Composition">
            <Input
              value={form.composition}
              onChange={(e) => setForm((p) => ({ ...p, composition: e.target.value }))}
              placeholder="e.g. 92% Poly 8% Spandex"
            />
          </Field>
          <Field label="Fabric Mode">
            <Combo
              value={form.fabricMode}
              options={modeOpts}
              placeholder="Open Roll / Tube Format / Lump Format"
              onValue={(v) => setForm((p) => ({ ...p, fabricMode: v }))}
            />
          </Field>
          <Field label="Fabric Image" className="sm:col-span-2">
            <div className="flex flex-wrap items-center gap-3">
              {form.image && (
                <div className="relative">
                  <img src={form.image} alt="Fabric preview" className="size-16 rounded-lg border border-slate-200 object-cover" />
                  <button
                    type="button"
                    onClick={() => setForm((p) => ({ ...p, image: '' }))}
                    className="absolute -top-2 -right-2 grid size-5 place-items-center rounded-full bg-red-600 text-xs font-bold text-white"
                  >
                    ×
                  </button>
                </div>
              )}
              <input
                type="file"
                accept="image/*"
                onChange={onImagePick}
                className="text-sm text-slate-600 file:mr-3 file:rounded-lg file:border file:border-slate-300 file:bg-white file:px-3 file:py-1.5 file:text-sm file:font-semibold file:text-slate-700 hover:file:bg-slate-50"
              />
              <Button type="button" variant="secondary" onClick={() => setCameraOpen(true)}>
                <CameraIcon className="size-4 text-emerald-600" />
                Camera
              </Button>
            </div>
          </Field>
        </div>
      </Modal>
      <CameraCaptureModal
        open={cameraOpen}
        title="Capture Fabric Photo"
        onClose={() => setCameraOpen(false)}
        onCapture={(dataUrl) => setForm((p) => ({ ...p, image: dataUrl }))}
      />
    </>
  )
}
