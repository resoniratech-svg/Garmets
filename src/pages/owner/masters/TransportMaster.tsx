import { useMemo, useState } from 'react'
import { Link, useSearchParams } from 'react-router'
import { BackLink } from '../../../components/shared'
import {
  Badge,
  Button,
  Combo,
  DataList,
  EmptyState,
  Field,
  Input,
  Modal,
  PageTitle,
  useRun,
} from '../../../components/ui'
import { withUsed } from '../../../data/derived'
import { ensureMasters, TRANSPORT_TYPES } from '../../../data/mastersSeed'
import { transportPurchaseStats } from '../../../data/purchaseStats'
import { useData } from '../../../data/store'
import type { TransportMaster as TransportRecord } from '../../../data/types'

const EMPTY_TRANSPORT: Omit<TransportRecord, 'id'> = {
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

export default function TransportMaster() {
  const { db, saveTransport, deleteTransport } = useData()
  const run = useRun()
  const m = ensureMasters(db.masters)
  const [params] = useSearchParams()
  const [q, setQ] = useState(params.get('q') ?? '')
  const [editing, setEditing] = useState<TransportRecord | 'new' | null>(null)
  const [form, setForm] = useState(EMPTY_TRANSPORT)

  const typeOpts = useMemo(
    () => withUsed(TRANSPORT_TYPES, m.transports.map((t) => t.transportType)),
    [m.transports],
  )

  const rows = m.transports.filter((t) => {
    if (!q.trim()) return true
    const s = q.trim().toLowerCase()
    return [
      t.name,
      t.code,
      t.city,
      t.gstNo,
      t.transportType,
      t.contactPerson,
      t.mobile,
      t.bookingLocation,
      t.deliveryLocation,
    ].some((v) => v.toLowerCase().includes(s))
  })

  const openNew = () => {
    setForm(EMPTY_TRANSPORT)
    setEditing('new')
  }
  const openEdit = (t: TransportRecord) => {
    setForm({
      name: t.name,
      code: t.code,
      address: t.address,
      city: t.city,
      gstNo: t.gstNo,
      gstStateCode: t.gstStateCode ?? '',
      transportType: t.transportType,
      contactPerson: t.contactPerson,
      mobile: t.mobile,
      bookingLocation: t.bookingLocation,
      deliveryLocation: t.deliveryLocation,
      crossingDelivery: t.crossingDelivery,
      chargePerKg: t.chargePerKg,
      fixedParcelRate: t.fixedParcelRate,
    })
    setEditing(t)
  }
  const submit = () => {
    const id = editing && editing !== 'new' ? editing.id : undefined
    if (run(() => saveTransport(form, id), id ? 'Transport updated ✓' : 'Transport added ✓')) {
      setEditing(null)
    }
  }

  return (
    <>
      <BackLink to="/masters" label="Masters" />
      <PageTitle
        title="Transport Master"
        sub="Transport carriers, vehicle types (Lorry / DCM / Trali / Auto), routes & parcel rates"
        action={<Button onClick={openNew}>+ Add Transport</Button>}
      />

      <div className="mb-4">
        <Input
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder="Search transport name, code, city, type, location…"
          className="max-w-sm"
        />
      </div>

      {rows.length === 0 ? (
        <EmptyState
          title="No transports yet"
          text="Add transport carriers with booking/delivery locations, crossing delivery, charge per kg & fixed parcel rate."
          action={<Button onClick={openNew}>+ Add Transport</Button>}
        />
      ) : (
        <DataList
          rows={rows}
          rowKey={(r) => r.id}
          onOpen={openEdit}
          columns={[
            { label: 'Transport Name', cell: (r) => <span className="font-semibold text-slate-900">{r.name}</span> },
            { label: 'Code', cell: (r) => r.code || '—' },
            { label: 'Type', cell: (r) => (r.transportType ? <Badge tone="indigo">{r.transportType}</Badge> : '—') },
            { label: 'Contact / Mobile', cell: (r) => [r.contactPerson, r.mobile].filter(Boolean).join(' · ') || '—' },
            {
              label: 'Booking → Delivery',
              cell: (r) => [r.bookingLocation, r.deliveryLocation].filter(Boolean).join(' → ') || '—',
            },
            {
              label: 'Rates',
              cell: (r) =>
                [
                  r.chargePerKg ? `₹${r.chargePerKg}/kg` : '',
                  r.fixedParcelRate ? `₹${r.fixedParcelRate}/parcel` : '',
                ]
                  .filter(Boolean)
                  .join(' · ') || '—',
            },
            {
              label: 'Inwards',
              cell: (r) => {
                const st = transportPurchaseStats(db.inwards, r.name)
                if (!st.bills) return <span className="text-slate-400">0 bills</span>
                return (
                  <div onClick={(e) => e.stopPropagation()} className="text-xs">
                    <Link
                      to={`/masters/purchase?tab=history&q=${encodeURIComponent(r.name)}`}
                      className="font-semibold text-sky-700 hover:underline"
                    >
                      {st.bills} {st.bills === 1 ? 'bill' : 'bills'}
                    </Link>
                    <div className="text-slate-500">
                      {st.rolls} rolls{st.lastLr ? ` · LR ${st.lastLr}` : ''}
                    </div>
                  </div>
                )
              },
            },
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
                      if (!window.confirm(`Delete transport "${r.name}"?`)) return
                      run(() => deleteTransport(r.id), 'Transport deleted')
                    }}
                  >
                    Delete
                  </Button>
                </div>
              ),
            },
          ]}
          card={(r) => (
            <div className="space-y-1.5">
              <div className="flex items-start justify-between gap-2">
                <p className="font-bold text-slate-900">{r.name}</p>
                {r.transportType && <Badge tone="indigo">{r.transportType}</Badge>}
              </div>
              <p className="text-sm text-slate-600">
                {[r.bookingLocation, r.deliveryLocation].filter(Boolean).join(' → ') || r.city || '—'}
              </p>
              <p className="text-xs text-slate-500">
                {[r.contactPerson, r.mobile, r.chargePerKg ? `₹${r.chargePerKg}/kg` : ''].filter(Boolean).join(' · ')}
              </p>
              <div className="flex gap-2 border-t border-slate-100 pt-2" onClick={(e) => e.stopPropagation()}>
                <Button variant="secondary" className="!min-h-8 flex-1 text-xs" onClick={() => openEdit(r)}>Edit</Button>
                <Button
                  variant="danger"
                  className="!min-h-8 flex-1 text-xs"
                  onClick={() => {
                    if (!window.confirm(`Delete transport "${r.name}"?`)) return
                    run(() => deleteTransport(r.id), 'Transport deleted')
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
        title={editing === 'new' ? 'Add Transport' : `Edit Transport · ${editing?.name ?? ''}`}
        footer={
          <>
            {editing && editing !== 'new' && (
              <Button
                variant="danger"
                onClick={() => {
                  run(() => deleteTransport(editing.id), 'Transport deleted')
                  setEditing(null)
                }}
              >
                Delete
              </Button>
            )}
            <Button variant="secondary" onClick={() => setEditing(null)}>
              Cancel
            </Button>
            <Button onClick={submit}>Save Transport</Button>
          </>
        }
      >
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <Field label="Transport Name" required>
            <Input value={form.name} onChange={(e) => setForm((p) => ({ ...p, name: e.target.value }))} />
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
            <Input value={form.mobile} onChange={(e) => setForm((p) => ({ ...p, mobile: e.target.value }))} />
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
    </>
  )
}
