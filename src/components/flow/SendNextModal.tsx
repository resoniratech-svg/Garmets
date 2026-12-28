import { useMemo, useState } from 'react'
import { allNextSections } from '../../data/constants'
import { canSend, cuttingLabel, cuttingsOf, partsReadyForNext, personName, sectionChargeOf, sectionName, sizeStates, sortSizes } from '../../data/derived'
import { money, num, toNum } from '../../data/format'
import { useData } from '../../data/store'
import type { Cutting, JobCardBomItem, Production, SectionId } from '../../data/types'
import { CameraCaptureModal, CameraIcon } from '../CameraCaptureModal'
import { Button, cx, Field, Modal, NumInput, Select, TextArea, useRun } from '../ui'

interface Row {
  key: string
  cutting: Cutting
  sizes: string[]
  pcs: Record<string, number>
  /** why it can't move now (it is with someone) */
  busy?: string
  from: string
}

/** Downscales a photo so it fits in browser storage */
export async function photoToDataUrl(file: File, max = 900): Promise<string> {
  const url = URL.createObjectURL(file)
  try {
    const img = await new Promise<HTMLImageElement>((res, rej) => {
      const i = new Image()
      i.onload = () => res(i)
      i.onerror = rej
      i.src = url
    })
    const k = Math.min(1, max / Math.max(img.width, img.height))
    const canvas = document.createElement('canvas')
    canvas.width = Math.round(img.width * k)
    canvas.height = Math.round(img.height * k)
    canvas.getContext('2d')!.drawImage(img, 0, 0, canvas.width, canvas.height)
    return canvas.toDataURL('image/jpeg', 0.75)
  } finally {
    URL.revokeObjectURL(url)
  }
}

export function SendNextModal({ p, onClose }: { p: Production; onClose: () => void }) {
  const { db, flow } = useData()
  const run = useRun()
  const people = db.people ?? []
  const cs = cuttingsOf(p)

  const rows: Row[] = useMemo(() => {
    const ready = partsReadyForNext(p).map((r) => ({
      key: r.key,
      cutting: cs.find((c) => c.id === r.cuttingId)!,
      sizes: r.sizes,
      pcs: Object.fromEntries(r.pcsBySize.map((x) => [x.size, x.pcs])),
      from: r.from === 'cutting' ? 'Cutting' : sectionName(r.from),
    }))
    // Parts that are with someone right now: listed so the owner sees why they can't go
    const busy = new Map<string, Row>()
    for (const s of sizeStates(p)) {
      if (s.state !== 'active' || !s.issue) continue
      const key = `${s.cuttingId}|busy|${s.issue.id}`
      const row = busy.get(key) ?? {
        key,
        cutting: cs.find((c) => c.id === s.cuttingId)!,
        sizes: [],
        pcs: {},
        busy: `with ${personName(people, s.issue.personId)} in ${sectionName(s.issue.section)}`,
        from: sectionName(s.issue.section),
      }
      row.sizes.push(s.size)
      row.pcs[s.size] = s.pcs
      busy.set(key, row)
    }
    return [...ready, ...busy.values()]
  }, [p, cs, people])

  const [picked, setPicked] = useState<Record<string, string[]>>({})
  const [section, setSection] = useState<SectionId | ''>('')
  const [personId, setPersonId] = useState('')
  const [work, setWork] = useState('')
  const [how, setHow] = useState('')
  const [photos, setPhotos] = useState<string[]>([])
  const [cameraOpen, setCameraOpen] = useState(false)
  const [bomPick, setBomPick] = useState<Record<string, { on: boolean; qty: string; unit: string }>>({})
  const [charge, setCharge] = useState<string | null>(null)

  const selection = Object.entries(picked)
    .filter(([, sizes]) => sizes.length)
    .map(([key, sizes]) => ({ cuttingId: rows.find((r) => r.key === key)!.cutting.id, sizes }))
  const check = canSend(p, selection, section, personId, people)
  const firstCut = selection[0] && cs.find((c) => c.id === selection[0].cuttingId)
  const defaultCharge = section && firstCut ? sectionChargeOf(firstCut, section) : 0
  const chargeVal = charge ?? (defaultCharge ? String(defaultCharge) : '')

  const lines = Object.entries(picked).flatMap(([key, sizes]) => {
    const r = rows.find((x) => x.key === key)!
    return sizes.map((z) => ({ cutting: r.cutting, size: z, pcs: r.pcs[z] ?? 0 }))
  })
  const issued = lines.reduce((s, l) => s + l.pcs, 0)

  const bomOptions = useMemo(() => {
    const map = new Map<string, { item: string; qty: number; unit: string }>()
    for (const sel of selection) {
      const c = cs.find((x) => x.id === sel.cuttingId)
      for (const b of c?.bom ?? []) if (!map.has(b.item.toLowerCase())) map.set(b.item.toLowerCase(), { item: b.item, qty: b.qtyPerPiece, unit: b.unit })
    }
    return [...map.values()]
  }, [selection, cs])

  const sectionPeople = people.filter((x) => section && x.sections.includes(section) && x.active)

  const toggleRow = (r: Row, on: boolean) => setPicked((cur) => ({ ...cur, [r.key]: on ? [...r.sizes] : [] }))
  const setSizes = (r: Row, sizes: string[]) => setPicked((cur) => ({ ...cur, [r.key]: sizes }))

  const send = () => {
    const bomItems: JobCardBomItem[] = bomOptions
      .filter((b) => bomPick[b.item]?.on)
      .map((b) => ({ item: b.item, qty: toNum(bomPick[b.item]?.qty ?? String(b.qty)), unit: bomPick[b.item]?.unit ?? b.unit }))
    let no = ''
    if (
      run(
        () => {
          const iss = flow.sendToNextSection(p.id, {
            parts: selection,
            section: section as SectionId,
            personId,
            jobCard: { work, how, photos, bomItems, chargePerPc: toNum(chargeVal) },
          })
          no = iss.miStage
        },
        () => `Sent ${no} to ${personName(people, personId)} ✓`,
      )
    )
      onClose()
  }

  return (
    <>
    <Modal
      open
      onClose={onClose}
      title="Send to next section"
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button onClick={send} disabled={!check.ok}>
            Send {issued > 0 ? `${num(issued)} pcs` : ''}
          </Button>
        </>
      }
    >
      <div className="space-y-5">
        <section>
          <h3 className="mb-2 text-sm font-semibold text-slate-900">1 · Cuttings</h3>
          <div className="space-y-2">
            {rows.map((r) => {
              const sel = picked[r.key] ?? []
              const on = sel.length > 0
              const groups = (r.cutting.sizeGroups ?? []).filter((g) => g.sizes.some((z) => r.sizes.includes(z)))
              const mode = !on ? '' : sel.length === r.sizes.length ? 'all' : groups.find((g) => g.sizes.filter((z) => r.sizes.includes(z)).length === sel.length && sel.every((z) => g.sizes.includes(z)))?.name ?? 'pick'
              const total = r.sizes.reduce((s, z) => s + (r.pcs[z] ?? 0), 0)
              return (
                <div key={r.key} className={cx('rounded-lg border p-3', on ? 'border-indigo-300 bg-indigo-50/40' : 'border-slate-200', r.busy && 'bg-slate-50')}>
                  <label className="flex min-h-11 cursor-pointer items-start gap-3">
                    <input type="checkbox" className="mt-1 size-5 shrink-0 accent-indigo-600" checked={on} onChange={(e) => toggleRow(r, e.target.checked)} />
                    <span className="min-w-0 flex-1">
                      <span className="block font-semibold text-slate-900">
                        {cuttingLabel(r.cutting)} · {r.cutting.colour} · {r.cutting.styleSnapshot.styleName}
                      </span>
                      <span className="block text-sm text-slate-600">
                        {sortSizes(r.sizes).map((z) => `${z} ${r.pcs[z] ?? 0}`).join(' · ')} = {num(total)} pcs · {r.busy ? <span className="font-semibold text-amber-700">{r.busy}</span> : `from ${r.from}`}
                      </span>
                    </span>
                  </label>
                  {on && groups.length > 0 && (
                    <div className="mt-2 flex flex-wrap gap-1.5 pl-8">
                      <Chip on={mode === 'all'} onClick={() => setSizes(r, [...r.sizes])}>
                        All sizes
                      </Chip>
                      {groups.map((g) => (
                        <Chip key={g.name} on={mode === g.name} onClick={() => setSizes(r, g.sizes.filter((z) => r.sizes.includes(z)))}>
                          only {g.name}
                        </Chip>
                      ))}
                    </div>
                  )}
                  {on && (
                    <div className="mt-2 flex flex-wrap gap-1.5 pl-8">
                      {sortSizes(r.sizes).map((z) => (
                        <Chip key={z} small on={sel.includes(z)} onClick={() => setSizes(r, sel.includes(z) ? sel.filter((x) => x !== z) : [...sel, z])}>
                          {z}
                        </Chip>
                      ))}
                    </div>
                  )}
                </div>
              )
            })}
            {!rows.length && <p className="text-sm text-slate-500">No confirmed cuttings yet.</p>}
          </div>
        </section>

        <section className="grid gap-4 md:grid-cols-2">
          <Field label="2 · Section" required>
            <Select
              value={section}
              onChange={(e) => {
                setSection(e.target.value as SectionId)
                setPersonId('')
                setCharge(null)
              }}
            >
              <option value="">Choose the section…</option>
              {allNextSections(db).map((s) => (
                <option key={s} value={s}>
                  {sectionName(s)}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="3 · Person" required>
            <Select value={personId} onChange={(e) => setPersonId(e.target.value)} disabled={!section}>
              <option value="">{section ? 'Choose the person…' : 'Choose the section first'}</option>
              {sectionPeople.map((x) => (
                <option key={x.id} value={x.id}>
                  {x.name} ({x.type === 'inhouse' ? 'in-house' : 'outside'})
                </option>
              ))}
            </Select>
            {section && !sectionPeople.length && <span className="mt-1 block text-xs text-amber-700">No active person works in {sectionName(section)}. Add one on the People page.</span>}
          </Field>
        </section>

        <section className="space-y-3">
          <h3 className="text-sm font-semibold text-slate-900">4 · Job card</h3>
          <Field label="Work to do">
            <TextArea rows={2} value={work} onChange={(e) => setWork(e.target.value)} placeholder="e.g. Front chest print, 2 colours, logo 8 cm" />
          </Field>
          <Field label="How to do it">
            <TextArea rows={3} value={how} onChange={(e) => setHow(e.target.value)} placeholder="Placement, colours, thread, sample to follow…" />
          </Field>
          <div>
            <span className="mb-1 block text-sm font-medium text-slate-700">Photos of the design or sample</span>
            <div className="flex flex-wrap items-center gap-2">
              {photos.map((src, i) => (
                <div key={i} className="relative">
                  <img src={src} alt={`Design ${i + 1}`} className="size-20 rounded-lg border border-slate-200 object-cover" />
                  <button type="button" aria-label="Remove photo" onClick={() => setPhotos(photos.filter((_, j) => j !== i))} className="absolute -top-2 -right-2 grid size-7 place-items-center rounded-full border border-slate-300 bg-white text-sm">
                    ×
                  </button>
                </div>
              ))}
              {photos.length < 4 && (
                <>
                  <label className="grid size-20 cursor-pointer place-items-center rounded-lg border border-dashed border-slate-400 text-center text-xs font-semibold text-slate-600 hover:bg-slate-50">
                    + Photo
                    <input
                      type="file"
                      accept="image/*"
                      className="sr-only"
                      onChange={async (e) => {
                        const f = e.target.files?.[0]
                        e.target.value = ''
                        if (f) setPhotos([...photos, await photoToDataUrl(f)])
                      }}
                    />
                  </label>
                  <button
                    type="button"
                    onClick={() => setCameraOpen(true)}
                    className="flex size-20 cursor-pointer flex-col items-center justify-center gap-1 rounded-lg border border-dashed border-emerald-400 bg-emerald-50/40 text-center text-xs font-semibold text-emerald-700 hover:bg-emerald-50"
                  >
                    <CameraIcon className="size-5" />
                    Camera
                  </button>
                </>
              )}
            </div>
          </div>
          {bomOptions.length > 0 && (
            <div>
              <span className="mb-1 block text-sm font-medium text-slate-700">BOM items for this work</span>
              <div className="space-y-1.5">
                {bomOptions.map((b) => {
                  const st = bomPick[b.item] ?? { on: false, qty: String(b.qty), unit: b.unit }
                  return (
                    <div key={b.item} className="flex flex-wrap items-center gap-2">
                      <label className="flex min-h-11 flex-1 items-center gap-2 text-sm">
                        <input type="checkbox" className="size-5 accent-indigo-600" checked={st.on} onChange={(e) => setBomPick({ ...bomPick, [b.item]: { ...st, on: e.target.checked } })} />
                        {b.item}
                      </label>
                      {st.on && (
                        <span className="flex items-center gap-1 text-sm">
                          <NumInput aria-label={`${b.item} qty per piece`} className="w-24" value={st.qty} onValue={(v) => setBomPick({ ...bomPick, [b.item]: { ...st, qty: v } })} />
                          {st.unit}/pc
                        </span>
                      )}
                    </div>
                  )
                })}
              </div>
            </div>
          )}
          <Field label="Job charge ₹/pc (owner only)">
            <NumInput value={chargeVal} onValue={(v) => setCharge(v)} placeholder="0" />
            <span className="mt-1 block text-sm text-slate-600">
              {money(toNum(chargeVal))} × {num(issued)} pcs = <b>{money(toNum(chargeVal) * issued)}</b>
            </span>
          </Field>
        </section>

        <section>
          <h3 className="mb-2 text-sm font-semibold text-slate-900">5 · Issued QTY = {num(issued)}</h3>
          {lines.length > 0 ? (
            <div className="flex flex-wrap gap-1.5 text-sm">
              {lines.map((l) => (
                <span key={`${l.cutting.id}${l.size}`} className="rounded-md border border-slate-200 px-2 py-1">
                  C{l.cutting.no} <b>{l.size}</b> {num(l.pcs)}
                </span>
              ))}
            </div>
          ) : (
            <p className="text-sm text-slate-500">Tick a cutting above.</p>
          )}
        </section>

        {!check.ok && (selection.length > 0 || section || personId) && (
          <ul className="space-y-1 rounded-lg bg-red-50 px-3 py-2 text-sm text-red-800" role="alert">
            {check.reasons.map((r) => (
              <li key={r}>{r}</li>
            ))}
          </ul>
        )}
      </div>
    </Modal>
    <CameraCaptureModal
      open={cameraOpen}
      title="Capture Design / Sample Photo"
      onClose={() => setCameraOpen(false)}
      onCapture={(dataUrl) => setPhotos((prev) => (prev.length < 4 ? [...prev, dataUrl] : prev))}
    />
    </>
  )
}

function Chip({ on, onClick, children, small }: { on: boolean; onClick: () => void; children: React.ReactNode; small?: boolean }) {
  return (
    <button
      type="button"
      aria-pressed={on}
      onClick={onClick}
      className={cx('rounded-full border px-3 font-semibold', small ? 'min-h-9 text-sm' : 'min-h-10 text-sm', on ? 'border-indigo-600 bg-indigo-600 text-white' : 'border-slate-300 bg-white text-slate-700')}
    >
      {children}
    </button>
  )
}
