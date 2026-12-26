import { useState } from 'react'
import { SECTION_ORDER } from '../../data/constants'
import { chargesByPerson, personLoad, sectionName } from '../../data/derived'
import type { PersonInput } from '../../data/flowApi'
import { money, nowStamp, num } from '../../data/format'
import { useData } from '../../data/store'
import type { Person, SectionId } from '../../data/types'
import { Badge, Button, cx, EmptyState, Field, Input, Modal, PageTitle, Segmented, Select, UnitTag, useRun } from '../../components/ui'

const blank = (): PersonInput => ({ name: '', type: 'outside', sections: [], phone: '', active: true })

export default function People() {
  const { db, flow } = useData()
  const run = useRun()
  const people = db.people ?? []
  const [editing, setEditing] = useState<{ id?: string; v: PersonInput } | null>(null)
  const [section, setSection] = useState<SectionId | ''>('')
  const [showInactive, setShowInactive] = useState(false)
  const today = nowStamp()
  const charges = chargesByPerson(db.productions, people)
  const list = people
    .filter((x) => (!section || x.sections.includes(section)) && (showInactive || x.active))
    .sort((a, b) => SECTION_ORDER.indexOf(a.sections[0]) - SECTION_ORDER.indexOf(b.sections[0]) || a.name.localeCompare(b.name))

  const save = () => {
    if (!editing) return
    if (run(() => flow.savePerson(editing.v, editing.id), `${editing.v.name.trim()} saved ✓`)) setEditing(null)
  }

  return (
    <div className="space-y-4">
      <PageTitle title="People" sub="Who does the work, in-house or outside, by section" />
      <div className="flex flex-wrap items-end gap-3">
        <Field label="Section" className="w-full sm:w-56">
          <Select value={section} onChange={(e) => setSection(e.target.value as SectionId | '')}>
            <option value="">All sections</option>
            {SECTION_ORDER.map((s) => (
              <option key={s} value={s}>
                {sectionName(s)}
              </option>
            ))}
          </Select>
        </Field>
        <label className="flex min-h-11 items-center gap-2 text-sm font-medium text-slate-700">
          <input type="checkbox" className="size-5 accent-indigo-600" checked={showInactive} onChange={(e) => setShowInactive(e.target.checked)} />
          Show inactive
        </label>
        <Button className="w-full sm:ml-auto sm:w-auto" onClick={() => setEditing({ v: blank() })}>
          + Add person
        </Button>
      </div>

      {list.length === 0 ? (
        <EmptyState title="No people yet" text="Add the people who cut, print, stitch… They are picked when you send work." />
      ) : (
        <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
          {list.map((x) => (
            <PersonCard key={x.id} person={x} load={personLoad(db.productions, x.id, today)} charge={charges.find((c) => c.personId === x.id)?.amount ?? 0} onEdit={() => setEditing({ id: x.id, v: { ...x, phone: x.phone ?? '' } })} />
          ))}
        </div>
      )}

      {editing && (
        <Modal
          open
          onClose={() => setEditing(null)}
          title={editing.id ? `Edit ${editing.v.name}` : 'Add person'}
          footer={
            <>
              {editing.id && (
                <Button variant="danger" onClick={() => run(() => flow.deletePerson(editing.id!), 'Removed') && setEditing(null)}>
                  Remove
                </Button>
              )}
              <Button onClick={save}>Save</Button>
            </>
          }
        >
          <PersonForm value={editing.v} onChange={(v) => setEditing({ ...editing, v })} />
        </Modal>
      )}
    </div>
  )
}

function PersonForm({ value, onChange }: { value: PersonInput; onChange: (v: PersonInput) => void }) {
  const set = (p: Partial<PersonInput>) => onChange({ ...value, ...p })
  return (
    <div className="space-y-4">
      <Field label="Name" required>
        <Input value={value.name} onChange={(e) => set({ name: e.target.value })} placeholder="e.g. Ramesh or Ravi Prints" autoFocus />
      </Field>
      <Field label="Works">
        <Segmented
          value={value.type}
          onChange={(type) => set({ type })}
          options={[
            { value: 'inhouse', label: 'In-house' },
            { value: 'outside', label: 'Outside' },
          ]}
        />
      </Field>
      <div>
        <span className="mb-1 block text-sm font-medium text-slate-700">
          Sections they work in <span className="text-red-600">*</span>
        </span>
        <div className="grid grid-cols-2 gap-2 md:grid-cols-3">
          {SECTION_ORDER.map((s) => {
            const on = value.sections.includes(s)
            return (
              <label key={s} className={cx('flex min-h-11 cursor-pointer items-center gap-2 rounded-lg border px-3 text-sm font-medium', on ? 'border-indigo-400 bg-indigo-50' : 'border-slate-200')}>
                <input type="checkbox" className="size-5 accent-indigo-600" checked={on} onChange={(e) => set({ sections: e.target.checked ? [...value.sections, s] : value.sections.filter((x) => x !== s) })} />
                {sectionName(s)}
              </label>
            )
          })}
        </div>
      </div>
      <Field label="Phone (optional)">
        <Input inputMode="tel" value={value.phone ?? ''} onChange={(e) => set({ phone: e.target.value })} />
      </Field>
      <label className="flex min-h-11 items-center gap-2 text-sm font-medium text-slate-700">
        <input type="checkbox" className="size-5 accent-indigo-600" checked={value.active} onChange={(e) => set({ active: e.target.checked })} />
        Active (can be picked for new work)
      </label>
    </div>
  )
}

function PersonCard({ person, load, charge, onEdit }: { person: Person; load: ReturnType<typeof personLoad>; charge: number; onEdit: () => void }) {
  return (
    <article className={cx('rounded-xl border border-slate-200 bg-white p-4 shadow-sm', !person.active && 'opacity-60')}>
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <h2 className="truncate text-lg font-bold text-slate-900">{person.name}</h2>
          <div className="mt-1 flex flex-wrap gap-1.5">
            <Badge tone={person.type === 'inhouse' ? 'grey' : 'amber'}>{person.type === 'inhouse' ? 'In-house' : 'Outside'}</Badge>
            {!person.active && <Badge tone="red">Inactive</Badge>}
          </div>
        </div>
        <Button variant="secondary" onClick={onEdit}>
          Edit
        </Button>
      </div>
      <div className="mt-3 flex flex-wrap gap-1.5">
        {person.sections.map((s) => (
          <UnitTag key={s} unit={s} short />
        ))}
      </div>
      <div className="mt-3 grid grid-cols-3 gap-2 text-center">
        <div className="rounded-lg bg-slate-50 px-2 py-2">
          <div className="text-xs text-slate-500">Pieces with them</div>
          <div className="text-lg font-bold text-slate-900">{num(load.pieces)}</div>
        </div>
        <div className="rounded-lg bg-slate-50 px-2 py-2">
          <div className="text-xs text-slate-500">Oldest pending</div>
          <div className={cx('text-lg font-bold', (load.oldestDays ?? 0) > 7 ? 'text-red-700' : 'text-slate-900')}>{load.oldestDays == null ? '—' : `${load.oldestDays} d`}</div>
        </div>
        <div className="rounded-lg bg-slate-50 px-2 py-2">
          <div className="text-xs text-slate-500">Job charges</div>
          <div className="text-lg font-bold text-slate-900">{money(charge)}</div>
        </div>
      </div>
      {load.cuttings > 0 && <p className="mt-2 text-sm text-slate-600">{load.cuttings} cutting(s) with them now</p>}
      {person.phone && <p className="mt-1 text-sm text-slate-600">📞 {person.phone}</p>}
    </article>
  )
}
