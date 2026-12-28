import { useRef, useState } from 'react'
import { allSectionOrder, isCustomSection, sectionSortIndex, unitInfo } from '../../data/constants'
import { chargesByPerson, personLoad, sectionName } from '../../data/derived'
import type { PersonInput } from '../../data/flowApi'
import { money, nowStamp, num } from '../../data/format'
import { useData } from '../../data/store'
import type { Person, SectionId } from '../../data/types'
import { Badge, Button, Card, cx, EmptyState, Field, Input, Modal, PageTitle, Segmented, Select, UnitTag, useRun } from '../../components/ui'

const blank = (): PersonInput => ({ name: '', type: 'outside', sections: [], phone: '', active: true })

export default function People() {
  const { db, flow } = useData()
  const run = useRun()
  const people = db.people ?? []
  const sections = allSectionOrder(db)
  const customSections = sections.filter((s) => isCustomSection(s))
  const [editing, setEditing] = useState<{ id?: string; v: PersonInput } | null>(null)
  const [newSectionDraft, setNewSectionDraft] = useState('')
  const [section, setSection] = useState<SectionId | ''>('')
  const [search, setSearch] = useState('')
  const [showInactive, setShowInactive] = useState(false)
  const [showSections, setShowSections] = useState(false)
  const today = nowStamp()
  const charges = chargesByPerson(db.productions, people)
  const query = search.trim().toLowerCase()
  const list = people
    .filter((x) => {
      if (section && !x.sections.includes(section)) return false
      if (!showInactive && !x.active) return false
      if (!query) return true
      const sectionLabels = x.sections.map((s) => sectionName(s).toLowerCase()).join(' ')
      const typeLabel = x.type === 'inhouse' ? 'in-house inhouse' : 'outside'
      return (
        x.name.toLowerCase().includes(query) ||
        (x.phone ?? '').toLowerCase().includes(query) ||
        sectionLabels.includes(query) ||
        typeLabel.includes(query)
      )
    })
    .sort((a, b) => sectionSortIndex(sections, a.sections[0]) - sectionSortIndex(sections, b.sections[0]) || a.name.localeCompare(b.name))

  const closeModal = () => {
    setEditing(null)
    setNewSectionDraft('')
  }

  const save = () => {
    if (!editing) return
    const pendingLabel = newSectionDraft.trim().replace(/\s+/g, ' ')
    const saved = run(
      () => {
        let nextSections = editing.v.sections
        if (pendingLabel) {
          const added = flow.addCustomSection(pendingLabel)
          nextSections = nextSections.includes(added.id) ? nextSections : [...nextSections, added.id]
        }
        flow.savePerson({ ...editing.v, sections: nextSections }, editing.id)
      },
      `${editing.v.name.trim()} saved ✓`,
    )
    if (saved) closeModal()
  }

  return (
    <div className="space-y-4">
      <PageTitle title="People" sub="Who does the work, in-house or outside, by section (each person can work in multiple sections)" />
      <div className="flex flex-wrap items-end gap-3">
        <Field label="Search" className="w-full sm:w-64">
          <div className="relative">
            <Input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search name, phone, section…"
            />
          </div>
        </Field>
        <Field label="Section" className="w-full sm:w-52">
          <Select value={section} onChange={(e) => setSection(e.target.value as SectionId | '')}>
            <option value="">All sections</option>
            {sections.map((s) => (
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
        <div className="flex w-full gap-2 sm:ml-auto sm:w-auto">
          <Button variant="secondary" className="flex-1 sm:flex-none" onClick={() => setShowSections((v) => !v)}>
            {showSections ? 'Hide Sections' : `Manage Sections${customSections.length ? ` (${customSections.length})` : ''}`}
          </Button>
          <Button className="flex-1 sm:flex-none" onClick={() => { setNewSectionDraft(''); setEditing({ v: blank() }) }}>
            + Add person
          </Button>
        </div>
      </div>

      {showSections && (
        <ManageSectionsCard
          sections={sections}
          activeFilter={section}
          onRenamed={(oldId, newId) => {
            if (section === oldId) setSection(newId)
          }}
          onDeleted={(id) => {
            if (section === id) setSection('')
          }}
        />
      )}

      {list.length === 0 ? (
        people.length === 0 ? (
          <EmptyState title="No people yet" text="Add the people who cut, print, stitch… They are picked when you send work." />
        ) : (
          <EmptyState
            title="No matching people"
            text={`Try clearing the search${section ? ' or section filter' : ''}.`}
            action={
              <Button variant="secondary" onClick={() => { setSearch(''); setSection('') }}>
                Clear filters
              </Button>
            }
          />
        )
      ) : (
        <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
          {list.map((x) => (
            <PersonCard key={x.id} person={x} load={personLoad(db.productions, x.id, today)} charge={charges.find((c) => c.personId === x.id)?.amount ?? 0} onEdit={() => { setNewSectionDraft(''); setEditing({ id: x.id, v: { ...x, phone: x.phone ?? '' } }) }} />
          ))}
        </div>
      )}

      {editing && (
        <Modal
          open
          onClose={closeModal}
          title={editing.id ? `Edit ${editing.v.name}` : 'Add person'}
          footer={
            <>
              {editing.id && (
                <Button variant="danger" onClick={() => run(() => flow.deletePerson(editing.id!), 'Removed') && closeModal()}>
                  Remove
                </Button>
              )}
              <Button onClick={save}>Save</Button>
            </>
          }
        >
          <PersonForm
            value={editing.v}
            onChange={(v) => setEditing({ ...editing, v })}
            newSection={newSectionDraft}
            onNewSectionChange={setNewSectionDraft}
            onSectionRenamed={(oldId, newId) => {
              if (section === oldId) setSection(newId)
            }}
            onSectionDeleted={(id) => {
              if (section === id) setSection('')
            }}
          />
        </Modal>
      )}
    </div>
  )
}

function ManageSectionsCard({
  sections,
  onRenamed,
  onDeleted,
}: {
  sections: SectionId[]
  activeFilter: SectionId | ''
  onRenamed: (oldId: SectionId, newId: SectionId) => void
  onDeleted: (id: SectionId) => void
}) {
  const { db, flow } = useData()
  const run = useRun()
  const [newName, setNewName] = useState('')
  const newNameRef = useRef<HTMLInputElement>(null)
  const [editingId, setEditingId] = useState<SectionId | null>(null)
  const [editDraft, setEditDraft] = useState('')

  const peopleCount = (id: SectionId) => (db.people ?? []).filter((p) => p.sections.includes(id)).length

  const handleAdd = () => {
    const label = newName.trim().replace(/\s+/g, ' ')
    if (!label) {
      newNameRef.current?.focus()
      return
    }
    let res: { id: SectionId; created: boolean } | undefined
    if (run(() => { res = flow.addCustomSection(label) }, undefined) && res) {
      setNewName('')
    }
  }

  const handleSaveRename = (oldId: SectionId) => {
    const label = editDraft.trim().replace(/\s+/g, ' ')
    if (!label) return
    let newId: SectionId | undefined
    if (
      run(
        () => {
          newId = flow.renameCustomSection(oldId, label)
        },
        `Renamed to "${label}" ✓`,
      ) &&
      newId
    ) {
      onRenamed(oldId, newId)
      setEditingId(null)
      setEditDraft('')
    }
  }

  return (
    <Card title="Manage Sections" action={<span className="text-xs text-slate-500">Edit or delete any section</span>}>
      <div className="space-y-3">
        <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
          <Input
            ref={newNameRef}
            className="flex-1"
            value={newName}
            onChange={(e) => setNewName(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault()
                handleAdd()
              }
            }}
            placeholder="Add new section (e.g. Button Attach, Fusing, Thread Cutting)"
          />
          <Button variant="secondary" className="shrink-0" onClick={handleAdd}>
            + Add Section
          </Button>
        </div>

        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3">
          {sections.map((s) => {
            const count = peopleCount(s)
            const isEditing = editingId === s
            return (
              <div
                key={s}
                className={cx(
                  'flex items-center justify-between gap-2 rounded-lg border px-3 py-2',
                  isEditing ? 'border-indigo-400 bg-indigo-50/40' : 'border-slate-200 bg-white',
                )}
              >
                {isEditing ? (
                  <div className="flex w-full items-center gap-1.5">
                    <Input
                      autoFocus
                      className="!min-h-8 flex-1 bg-white text-sm"
                      value={editDraft}
                      onChange={(e) => setEditDraft(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') {
                          e.preventDefault()
                          handleSaveRename(s)
                        } else if (e.key === 'Escape') {
                          setEditingId(null)
                        }
                      }}
                    />
                    <Button className="!min-h-8 !px-2.5 text-xs" onClick={() => handleSaveRename(s)}>
                      Save
                    </Button>
                    <Button variant="ghost" className="!min-h-8 !px-2 text-xs" onClick={() => setEditingId(null)}>
                      Cancel
                    </Button>
                  </div>
                ) : (
                  <>
                    <div className="min-w-0 flex-1">
                      <UnitTag unit={s} short />
                      <span className="ml-2 text-xs text-slate-500">
                        {count} {count === 1 ? 'person' : 'people'}
                      </span>
                    </div>
                    <div className="flex shrink-0 items-center gap-1">
                      <Button
                        variant="secondary"
                        className="!min-h-7 !px-2 text-xs"
                        onClick={() => {
                          setEditingId(s)
                          setEditDraft(unitInfo(s).short)
                        }}
                      >
                        Edit
                      </Button>
                      <Button
                        variant="danger"
                        className="!min-h-7 !px-2 text-xs"
                        onClick={() => {
                          if (!window.confirm(`Delete section "${unitInfo(s).short}"?`)) return
                          if (run(() => flow.deleteCustomSection(s), `${unitInfo(s).short} deleted`)) {
                            onDeleted(s)
                          }
                        }}
                      >
                        Delete
                      </Button>
                    </div>
                  </>
                )}
              </div>
            )
          })}
        </div>
      </div>
    </Card>
  )
}

function PersonForm({
  value,
  onChange,
  newSection,
  onNewSectionChange,
  onSectionRenamed,
  onSectionDeleted,
}: {
  value: PersonInput
  onChange: (v: PersonInput) => void
  newSection: string
  onNewSectionChange: (v: string) => void
  onSectionRenamed: (oldId: SectionId, newId: SectionId) => void
  onSectionDeleted: (id: SectionId) => void
}) {
  const { db, flow } = useData()
  const run = useRun()
  const newSectionRef = useRef<HTMLInputElement>(null)
  const [editingSecId, setEditingSecId] = useState<SectionId | null>(null)
  const [editSecDraft, setEditSecDraft] = useState('')
  const sections = allSectionOrder(db)
  const set = (p: Partial<PersonInput>) => onChange({ ...value, ...p })

  const handleAddSection = () => {
    const label = newSection.trim().replace(/\s+/g, ' ')
    if (!label) {
      newSectionRef.current?.focus()
      return
    }
    let added: { id: SectionId; created: boolean } | undefined
    if (
      run(
        () => {
          added = flow.addCustomSection(label)
        },
        added ? undefined : `"${label}" added & selected ✓`,
      ) &&
      added
    ) {
      const id = added.id
      if (!value.sections.includes(id)) {
        set({ sections: [...value.sections, id] })
      }
      onNewSectionChange('')
    }
  }

  const handleRenameSection = (oldId: SectionId) => {
    const label = editSecDraft.trim().replace(/\s+/g, ' ')
    if (!label) return
    let newId: SectionId | undefined
    if (
      run(
        () => {
          newId = flow.renameCustomSection(oldId, label)
        },
        `Renamed to "${label}" ✓`,
      ) &&
      newId
    ) {
      if (value.sections.includes(oldId)) {
        set({ sections: [...new Set(value.sections.map((x) => (x === oldId ? newId! : x)))] })
      }
      onSectionRenamed(oldId, newId)
      setEditingSecId(null)
      setEditSecDraft('')
    }
  }

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <Field label="Name" required>
          <Input value={value.name} onChange={(e) => set({ name: e.target.value })} placeholder="e.g. Ramesh or Ravi Prints" autoFocus />
        </Field>
        <Field label="Mobile Number (optional)">
          <Input inputMode="tel" value={value.phone ?? ''} onChange={(e) => set({ phone: e.target.value })} placeholder="e.g. 9876543210" />
        </Field>
      </div>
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
      <div className="space-y-2">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="text-sm font-medium text-slate-700">
            Sections they work in <span className="text-red-600">*</span>
            <span className="ml-1.5 text-xs font-normal text-slate-500">(you can check multiple)</span>
          </span>
          {value.sections.length > 0 && <Badge tone="indigo">{value.sections.length} selected</Badge>}
        </div>
        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 md:grid-cols-3">
          {sections.map((s) => {
            const on = value.sections.includes(s)
            const isRenaming = editingSecId === s
            if (isRenaming) {
              return (
                <div key={s} className="flex min-h-11 items-center gap-1 rounded-lg border border-indigo-400 bg-indigo-50/50 px-2 py-1">
                  <Input
                    autoFocus
                    className="!min-h-8 flex-1 bg-white text-xs"
                    value={editSecDraft}
                    onChange={(e) => setEditSecDraft(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        e.preventDefault()
                        handleRenameSection(s)
                      } else if (e.key === 'Escape') {
                        setEditingSecId(null)
                      }
                    }}
                  />
                  <Button type="button" className="!min-h-7 !px-2 text-[11px]" onClick={() => handleRenameSection(s)}>
                    Save
                  </Button>
                  <button
                    type="button"
                    onClick={() => setEditingSecId(null)}
                    className="rounded px-1.5 py-1 text-xs text-slate-500 hover:bg-slate-200"
                  >
                    ×
                  </button>
                </div>
              )
            }
            return (
              <div
                key={s}
                className={cx(
                  'flex min-h-11 items-center gap-2 rounded-lg border px-3 text-sm font-medium',
                  on ? 'border-indigo-400 bg-indigo-50' : 'border-slate-200',
                )}
              >
                <label className="flex min-w-0 flex-1 cursor-pointer items-center gap-2 py-2">
                  <input
                    type="checkbox"
                    className="size-5 shrink-0 accent-indigo-600"
                    checked={on}
                    onChange={(e) =>
                      set({
                        sections: e.target.checked
                          ? [...value.sections, s]
                          : value.sections.filter((x) => x !== s),
                      })
                    }
                  />
                  <span className="truncate">{sectionName(s)}</span>
                </label>
                <div className="flex shrink-0 items-center gap-1">
                  <button
                    type="button"
                    title={`Edit ${unitInfo(s).short}`}
                    onClick={() => {
                      setEditingSecId(s)
                      setEditSecDraft(unitInfo(s).short)
                    }}
                    className="rounded border border-slate-200 bg-white px-1.5 py-0.5 text-[11px] font-semibold text-slate-600 hover:border-indigo-300 hover:text-indigo-700"
                  >
                    Edit
                  </button>
                  <button
                    type="button"
                    title={`Delete ${unitInfo(s).short}`}
                    onClick={() => {
                      if (!window.confirm(`Delete section "${unitInfo(s).short}"?`)) return
                      if (run(() => flow.deleteCustomSection(s), `${unitInfo(s).short} deleted`)) {
                        set({ sections: value.sections.filter((x) => x !== s) })
                        onSectionDeleted(s)
                      }
                    }}
                    className="rounded border border-red-200 bg-white px-1.5 py-0.5 text-[11px] font-semibold text-red-600 hover:bg-red-50"
                  >
                    Delete
                  </button>
                </div>
              </div>
            )
          })}
        </div>
        <div className="space-y-1.5 rounded-lg border border-dashed border-indigo-300 bg-indigo-50/40 p-2.5">
          <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
            <Input
              ref={newSectionRef}
              className="flex-1 bg-white"
              value={newSection}
              onChange={(e) => onNewSectionChange(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault()
                  handleAddSection()
                }
              }}
              placeholder="Add new section (e.g. Button Attach, Fusing, Thread Cutting)"
            />
            <Button
              type="button"
              variant="secondary"
              className="shrink-0 border-indigo-300 font-semibold text-indigo-700 hover:bg-indigo-100"
              onClick={handleAddSection}
            >
              + Add Section
            </Button>
          </div>
          <p className="text-[11px] text-slate-500">
            Click <b>+ Add Section</b> to create & select it right away — or just click <b>Save</b> directly.
          </p>
        </div>
      </div>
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
