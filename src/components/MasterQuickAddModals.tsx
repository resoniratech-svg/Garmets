import { useEffect, useMemo, useState, type ChangeEvent } from 'react'
import { withUsed } from '../data/derived'
import {
  FABRIC_CATEGORIES,
  FABRIC_DESCRIPTIONS,
  FABRIC_MODES,
  FABRIC_PURCHASE_UNITS,
  FABRIC_TYPES,
  SUPPLIER_CATEGORIES,
  TRANSPORT_TYPES,
  ensureMasters,
} from '../data/mastersSeed'
import { useData } from '../data/store'
import type { FabricMaster, SupplierMaster, TransportMaster } from '../data/types'
import { CameraCaptureModal, CameraIcon } from './CameraCaptureModal'
import { Button, Combo, Field, Input, Modal, NumInput, Select, useRun } from './ui'

const EMPTY_SUPPLIER: Omit<SupplierMaster, 'id'> = {
  name: '',
  mobile: '',
  category: '',
  address: '',
  city: '',
  pinNo: '',
  state: '',
  gstNo: '',
  gstStateCode: '',
  transportName: '',
  crossingTransport: '',
}

const EMPTY_TRANSPORT: Omit<TransportMaster, 'id'> = {
  name: '',
  code: '',
  address: '',
  city: '',
  gstNo: '',
  gstStateCode: '',
  transportType: '',
  contactPerson: '',
  mobile: '',
  bookingLocation: '',
  deliveryLocation: '',
  crossingDelivery: '',
  chargePerKg: '',
  fixedParcelRate: '',
}

type FabricFormState = Omit<FabricMaster, 'id' | 'purchaseRate'> & { purchaseRate: string }

const EMPTY_FABRIC: FabricFormState = {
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

export function QuickAddSupplierModal({
  open,
  initial,
  subtitle,
  onClose,
  onSkip,
  onSaved,
}: {
  open: boolean
  initial?: Partial<Omit<SupplierMaster, 'id'>>
  subtitle?: string
  onClose: () => void
  onSkip?: () => void
  onSaved: (saved: SupplierMaster) => void
}) {
  const { db, saveSupplier } = useData()
  const run = useRun()
  const m = ensureMasters(db.masters)
  const [form, setForm] = useState<Omit<SupplierMaster, 'id'>>(EMPTY_SUPPLIER)

  useEffect(() => {
    if (!open) return
    setForm({ ...EMPTY_SUPPLIER, ...initial })
  }, [open, initial?.name, initial?.city, initial?.transportName])

  const transportOpts = useMemo(
    () =>
      withUsed(
        [],
        [...m.transports.map((t) => t.name), ...db.inwards.map((i) => i.transport ?? '')],
      ),
    [m.transports, db.inwards],
  )
  const categoryOpts = useMemo(
    () => withUsed(SUPPLIER_CATEGORIES, m.suppliers.map((s) => s.category)),
    [m.suppliers],
  )

  const submit = () => {
    let saved: SupplierMaster | undefined
    if (
      run(
        () => {
          saved = saveSupplier(form)
        },
        `Supplier "${form.name.trim()}" saved to Party Master ✓`,
      ) &&
      saved
    ) {
      onSaved(saved)
    }
  }

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Add Supplier"
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          {onSkip && (
            <Button variant="ghost" onClick={onSkip}>
              Skip for now
            </Button>
          )}
          <Button onClick={submit}>Save Supplier</Button>
        </>
      }
    >
      {subtitle && <p className="mb-3 rounded-lg bg-indigo-50 px-3 py-2 text-xs font-medium text-indigo-800">{subtitle}</p>}
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <Field label="Supplier Name" required>
          <Input value={form.name} onChange={(e) => setForm((p) => ({ ...p, name: e.target.value }))} autoFocus />
        </Field>
        <Field label="Mobile No">
          <Input value={form.mobile} onChange={(e) => setForm((p) => ({ ...p, mobile: e.target.value }))} inputMode="tel" />
        </Field>
        <Field label="Supplier Category" className="sm:col-span-2">
          <Combo
            value={form.category}
            options={categoryOpts}
            placeholder="Woven Fabric / Knitted Fabric / Packing Material…"
            onValue={(v) => setForm((p) => ({ ...p, category: v }))}
          />
        </Field>
        <Field label="Address" className="sm:col-span-2">
          <Input value={form.address} onChange={(e) => setForm((p) => ({ ...p, address: e.target.value }))} />
        </Field>
        <Field label="City">
          <Input value={form.city} onChange={(e) => setForm((p) => ({ ...p, city: e.target.value }))} />
        </Field>
        <Field label="Pin No">
          <Input value={form.pinNo} onChange={(e) => setForm((p) => ({ ...p, pinNo: e.target.value }))} />
        </Field>
        <Field label="State">
          <Input value={form.state} onChange={(e) => setForm((p) => ({ ...p, state: e.target.value }))} />
        </Field>
        <Field label="GST No">
          <Input
            value={form.gstNo}
            onChange={(e) => {
              const v = e.target.value
              const codeMatch = v.trim().match(/^(\d{2})/)
              setForm((p) => ({
                ...p,
                gstNo: v,
                gstStateCode: !p.gstStateCode?.trim() && codeMatch ? codeMatch[1] : p.gstStateCode,
              }))
            }}
          />
        </Field>
        <Field label="GST State Code">
          <Input
            value={form.gstStateCode ?? ''}
            onChange={(e) => setForm((p) => ({ ...p, gstStateCode: e.target.value }))}
            placeholder="e.g. 33 / 24 / 36"
            inputMode="numeric"
            maxLength={2}
          />
        </Field>
        <Field label="Transport Name">
          <Combo
            value={form.transportName}
            options={transportOpts}
            onValue={(v) => setForm((p) => ({ ...p, transportName: v }))}
          />
        </Field>
        <Field label="Crossing Transport">
          <Combo
            value={form.crossingTransport}
            options={transportOpts}
            onValue={(v) => setForm((p) => ({ ...p, crossingTransport: v }))}
          />
        </Field>
      </div>
    </Modal>
  )
}

export function QuickAddTransportModal({
  open,
  initial,
  subtitle,
  supplierInfo,
  onClose,
  onSkip,
  onSaved,
}: {
  open: boolean
  initial?: Partial<Omit<TransportMaster, 'id'>>
  subtitle?: string
  supplierInfo?: { name: string; mobile?: string; city?: string; gstNo?: string; address?: string; category?: string }
  onClose: () => void
  onSkip?: () => void
  onSaved: (saved: TransportMaster) => void
}) {
  const { db, saveTransport } = useData()
  const run = useRun()
  const m = ensureMasters(db.masters)
  const [form, setForm] = useState<Omit<TransportMaster, 'id'>>(EMPTY_TRANSPORT)

  useEffect(() => {
    if (!open) return
    setForm({
      ...EMPTY_TRANSPORT,
      ...(supplierInfo?.city ? { bookingLocation: supplierInfo.city } : {}),
      ...initial,
    })
  }, [open, initial?.name, supplierInfo?.city])

  const typeOpts = useMemo(
    () => withUsed(TRANSPORT_TYPES, m.transports.map((t) => t.transportType)),
    [m.transports],
  )

  const submit = () => {
    let saved: TransportMaster | undefined
    if (
      run(
        () => {
          saved = saveTransport(form)
        },
        supplierInfo?.name
          ? `Transport "${form.name.trim()}" saved & linked to ${supplierInfo.name} ✓`
          : `Transport "${form.name.trim()}" saved to Transport Master ✓`,
      ) &&
      saved
    ) {
      onSaved(saved)
    }
  }

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={supplierInfo?.name ? `Add Transport for ${supplierInfo.name}` : 'Add Transport'}
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          {onSkip && (
            <Button variant="ghost" onClick={onSkip}>
              Skip for now
            </Button>
          )}
          <Button onClick={submit}>Save Transport</Button>
        </>
      }
    >
      {subtitle && <p className="mb-3 rounded-lg bg-indigo-50 px-3 py-2 text-xs font-medium text-indigo-800">{subtitle}</p>}
      {supplierInfo?.name && (
        <div className="mb-4 rounded-xl border border-amber-200 bg-amber-50/60 p-3 text-xs">
          <div className="mb-1 font-bold uppercase tracking-wide text-amber-800">Supplier Details (Pre-filled from Party Master)</div>
          <div className="grid grid-cols-1 gap-x-4 gap-y-1 text-slate-700 sm:grid-cols-2">
            <div><span className="text-slate-500">Supplier:</span> <b className="text-slate-900">{supplierInfo.name}</b></div>
            {supplierInfo.mobile && <div><span className="text-slate-500">Mobile:</span> <b>{supplierInfo.mobile}</b></div>}
            {supplierInfo.city && <div><span className="text-slate-500">City:</span> <b>{supplierInfo.city}</b></div>}
            {supplierInfo.gstNo && <div><span className="text-slate-500">GST No:</span> <b>{supplierInfo.gstNo}</b></div>}
            {supplierInfo.category && <div><span className="text-slate-500">Category:</span> <b>{supplierInfo.category}</b></div>}
            {supplierInfo.address && <div className="sm:col-span-2"><span className="text-slate-500">Address:</span> <b>{supplierInfo.address}</b></div>}
          </div>
        </div>
      )}
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <Field label="Transport Name" required>
          <Input value={form.name} onChange={(e) => setForm((p) => ({ ...p, name: e.target.value }))} autoFocus />
        </Field>
        <Field label="Transport Code">
          <Input value={form.code} onChange={(e) => setForm((p) => ({ ...p, code: e.target.value }))} />
        </Field>
        <Field label="Address" className="sm:col-span-2">
          <Input value={form.address} onChange={(e) => setForm((p) => ({ ...p, address: e.target.value }))} />
        </Field>
        <Field label="City">
          <Input value={form.city} onChange={(e) => setForm((p) => ({ ...p, city: e.target.value }))} />
        </Field>
        <Field label="GST No">
          <Input
            value={form.gstNo}
            onChange={(e) => {
              const v = e.target.value
              const codeMatch = v.trim().match(/^(\d{2})/)
              setForm((p) => ({
                ...p,
                gstNo: v,
                gstStateCode: !p.gstStateCode?.trim() && codeMatch ? codeMatch[1] : p.gstStateCode,
              }))
            }}
          />
        </Field>
        <Field label="GST State Code">
          <Input
            value={form.gstStateCode ?? ''}
            onChange={(e) => setForm((p) => ({ ...p, gstStateCode: e.target.value }))}
            placeholder="e.g. 33 / 24 / 36"
            inputMode="numeric"
            maxLength={2}
          />
        </Field>
        <Field label="Transport Type">
          <Combo
            value={form.transportType}
            options={typeOpts}
            placeholder="Lorry / DCM / Trali / Auto"
            onValue={(v) => setForm((p) => ({ ...p, transportType: v }))}
          />
        </Field>
        <Field label="Contact Person Name">
          <Input value={form.contactPerson} onChange={(e) => setForm((p) => ({ ...p, contactPerson: e.target.value }))} />
        </Field>
        <Field label="Mobile No">
          <Input value={form.mobile} onChange={(e) => setForm((p) => ({ ...p, mobile: e.target.value }))} inputMode="tel" />
        </Field>
        <Field label="Booking Location">
          <Input value={form.bookingLocation} onChange={(e) => setForm((p) => ({ ...p, bookingLocation: e.target.value }))} />
        </Field>
        <Field label="Delivery Location">
          <Input value={form.deliveryLocation} onChange={(e) => setForm((p) => ({ ...p, deliveryLocation: e.target.value }))} />
        </Field>
        <Field label="Crossing Delivery">
          <Input value={form.crossingDelivery} onChange={(e) => setForm((p) => ({ ...p, crossingDelivery: e.target.value }))} />
        </Field>
        <Field label="Charge for Kgs (₹/kg)">
          <Input value={form.chargePerKg} onChange={(e) => setForm((p) => ({ ...p, chargePerKg: e.target.value }))} inputMode="decimal" />
        </Field>
        <Field label="Fix Parcel Rate (₹)">
          <Input value={form.fixedParcelRate} onChange={(e) => setForm((p) => ({ ...p, fixedParcelRate: e.target.value }))} inputMode="decimal" />
        </Field>
      </div>
    </Modal>
  )
}

export function QuickAddFabricModal({
  open,
  initial,
  subtitle,
  onClose,
  onSkip,
  onSaved,
}: {
  open: boolean
  initial?: Partial<FabricFormState>
  subtitle?: string
  onClose: () => void
  onSkip?: () => void
  onSaved: (saved: FabricMaster) => void
}) {
  const { db, saveFabricMaster } = useData()
  const run = useRun()
  const m = ensureMasters(db.masters)
  const [form, setForm] = useState<FabricFormState>(EMPTY_FABRIC)

  useEffect(() => {
    if (!open) return
    setForm({ ...EMPTY_FABRIC, ...initial })
  }, [open, initial?.name, initial?.supplierName, initial?.purchaseUnit, initial?.purchaseRate, initial?.gsm, initial?.width, initial?.image])

  const typeOpts = useMemo(() => withUsed(FABRIC_TYPES, m.fabrics.map((f) => f.fabricType)), [m.fabrics])
  const catOpts = useMemo(() => withUsed(FABRIC_CATEGORIES, m.fabrics.map((f) => f.category)), [m.fabrics])
  const descOpts = useMemo(() => withUsed(FABRIC_DESCRIPTIONS, m.fabrics.map((f) => f.description)), [m.fabrics])
  const modeOpts = useMemo(() => withUsed(FABRIC_MODES, m.fabrics.map((f) => f.fabricMode)), [m.fabrics])
  const supplierOpts = useMemo(
    () => withUsed([], [...m.suppliers.map((s) => s.name), ...db.inwards.map((i) => i.supplier)]),
    [m.suppliers, db.inwards],
  )

  const [cameraOpen, setCameraOpen] = useState(false)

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
    let saved: FabricMaster | undefined
    if (
      run(
        () => {
          saved = saveFabricMaster({
            ...form,
            purchaseRate: parseFloat(form.purchaseRate) || 0,
          })
        },
        `Fabric "${form.name.trim()}" saved to Fabric Master ✓`,
      ) &&
      saved
    ) {
      onSaved(saved)
    }
  }

  return (
    <>
    <Modal
      open={open}
      onClose={onClose}
      title="Add Fabric"
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          {onSkip && (
            <Button variant="ghost" onClick={onSkip}>
              Skip for now
            </Button>
          )}
          <Button onClick={submit}>Save Fabric</Button>
        </>
      }
    >
      {subtitle && <p className="mb-3 rounded-lg bg-indigo-50 px-3 py-2 text-xs font-medium text-indigo-800">{subtitle}</p>}
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <Field label="Fabric Name" required className="sm:col-span-2">
          <Input value={form.name} onChange={(e) => setForm((p) => ({ ...p, name: e.target.value }))} autoFocus />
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
