import { useMemo, useState } from 'react'
import { Link } from 'react-router'
import { StatusBadge } from '../../components/shared'
import { Badge, Button, Combo, cx, DataList, EmptyState, Field, Input, Modal, NumInput, PageTitle, Segmented, TextArea, useRun } from '../../components/ui'
import type { StyleInput } from '../../data/api'
import { PRODUCTS, SLEEVES, STYLE_STATUSES } from '../../data/constants'
import { currentCode, isStopped, normCode, usesOfStyle, withUsed, type Tone } from '../../data/derived'
import { fmtDate, num, toNum } from '../../data/format'
import { useData } from '../../data/store'
import type { Measure, StyleMaster } from '../../data/types'

const EMPTY: StyleInput = { styleName: '', styleNo: '', styleNoRevised: '', product: '', sleeves: '', fabric: '', pattern: '', status: 'Regular', boxMode: '' }

export const statusTone = (status: string): Tone => {
  const s = status.trim().toLowerCase()
  if (s === 'regular') return 'green'
  if (s === 'suspense') return 'amber'
  if (isStopped(s)) return 'grey'
  return 'indigo'
}

export default function Styles() {
  const { db } = useData()
  const [q, setQ] = useState('')
  const [status, setStatus] = useState('All')
  const [editing, setEditing] = useState<StyleMaster | 'new' | null>(null)
  const [pasting, setPasting] = useState(false)

  const statuses = useMemo(() => ['All', ...withUsed([], db.styles.map((s) => s.status))], [db.styles])
  const rows = db.styles
    .filter((s) => status === 'All' || s.status.toLowerCase() === status.toLowerCase())
    .filter((s) => {
      if (!q.trim()) return true
      const t = q.trim().toLowerCase()
      return (
        [s.styleName, s.styleNo, s.styleNoRevised, s.product, s.sleeves, s.fabric, s.pattern, s.status].some((v) => v.toLowerCase().includes(t)) ||
        normCode(currentCode(s)).includes(normCode(q))
      )
    })
    .sort((a, b) => normCode(currentCode(a)).localeCompare(normCode(currentCode(b)), undefined, { numeric: true }))

  return (
    <>
      <PageTitle
        title="Product Master"
        sub="Every style you make – pick from here in New Production"
        action={
          <div className="flex gap-2">
            <Button variant="secondary" onClick={() => setPasting(true)}>
              Paste from sheet
            </Button>
            <Button onClick={() => setEditing('new')}>+ Add style</Button>
          </div>
        }
      />

      <div className="mb-4 flex flex-col gap-3 sm:flex-row sm:items-center">
        <Input className="sm:max-w-xs" placeholder="Search style no, fabric, pattern…" value={q} onChange={(e) => setQ(e.target.value)} />
        <div className="flex flex-wrap gap-2">
          {statuses.map((s) => (
            <button
              key={s}
              type="button"
              onClick={() => setStatus(s)}
              className={cx(
                'min-h-9 rounded-full border px-3 text-sm font-semibold',
                status === s ? 'border-indigo-600 bg-indigo-600 text-white' : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-50',
              )}
            >
              {s}
              {s !== 'All' && <span className="ml-1 opacity-70">{db.styles.filter((x) => x.status.toLowerCase() === s.toLowerCase()).length}</span>}
            </button>
          ))}
        </div>
      </div>

      {rows.length === 0 ? (
        <EmptyState title={db.styles.length ? 'No style matches' : 'No styles yet'} text="Add a style, or paste rows from your PRODUCT MASTER sheet." />
      ) : (
        <DataList
          rows={rows}
          rowKey={(s) => s.id}
          onOpen={(s) => setEditing(s)}
          columns={[
            { label: 'Style Name (old)', cell: (s) => <span className="whitespace-nowrap">{s.styleName}</span> },
            { label: 'Style No (new)', cell: (s) => <span className="font-semibold whitespace-nowrap text-slate-900">{s.styleNo}</span> },
            { label: 'Revised', cell: (s) => (s.styleNoRevised ? <span className="whitespace-nowrap">{s.styleNoRevised}</span> : <span className="text-slate-300">—</span>) },
            { label: 'Product', cell: (s) => s.product },
            { label: 'Sleeves', cell: (s) => s.sleeves },
            { label: 'Fabric', cell: (s) => s.fabric },
            { label: 'Pattern', cell: (s) => <span className="text-slate-600">{s.pattern}</span> },
            { label: 'Status', cell: (s) => <Badge tone={statusTone(s.status)}>{s.status || '—'}</Badge> },
            {
              label: 'Fabric / pc',
              cell: (s) => (s.fabricPerPiece ? <span className="whitespace-nowrap">{num(s.fabricPerPiece)} {s.fabricPerPieceUnit ?? 'kg'}</span> : <span className="text-slate-300">—</span>),
            },
            {
              label: 'Box Mode',
              cell: (s) => (s.boxMode ? <span className="font-semibold whitespace-nowrap text-slate-900">{s.boxMode} pcs</span> : <span className="text-slate-300">—</span>),
            },
            { label: '', cell: (s) => <EditButton onClick={() => setEditing(s)} />, className: 'w-20' },
          ]}
          card={(s) => (
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0">
                <div className="font-bold text-slate-900">
                  {currentCode(s)} <span className="text-sm font-medium text-slate-500">· {s.product}</span>
                </div>
                <div className="text-sm text-slate-600">
                  {s.sleeves} · {s.fabric}
                </div>
                <div className="text-xs text-slate-500">
                  {s.pattern}
                  {s.boxMode && ` · ${s.boxMode} pcs / box`}
                  {s.fabricPerPiece ? ` · ${num(s.fabricPerPiece)} ${s.fabricPerPieceUnit ?? 'kg'} / pc` : ''}
                </div>
              </div>
              <div className="flex shrink-0 flex-col items-end gap-2">
                <Badge tone={statusTone(s.status)}>{s.status || '—'}</Badge>
                <EditButton onClick={() => setEditing(s)} />
              </div>
            </div>
          )}
        />
      )}

      {editing && <StyleModal style={editing === 'new' ? null : editing} onClose={() => setEditing(null)} />}
      {pasting && <PasteModal onClose={() => setPasting(false)} />}
    </>
  )
}

function EditButton({ onClick }: { onClick: () => void }) {
  return (
    <button
      type="button"
      onClick={(e) => {
        e.stopPropagation()
        onClick()
      }}
      className="inline-flex min-h-9 items-center gap-1 rounded-lg border whitespace-nowrap border-slate-300 bg-white px-3 text-sm font-semibold text-indigo-700 hover:bg-indigo-50"
    >
      ✎ Edit
    </button>
  )
}

function StyleModal({ style, onClose }: { style: StyleMaster | null; onClose: () => void }) {
  const { db, saveStyle, deleteStyle } = useData()
  const run = useRun()
  const [f, setF] = useState<StyleInput>(() => (style ? { ...style } : { ...EMPTY }))
  const [error, setError] = useState('')
  const [fpp, setFpp] = useState(style?.fabricPerPiece ? String(style.fabricPerPiece) : '')
  const [fppUnit, setFppUnit] = useState<Measure>(style?.fabricPerPieceUnit ?? 'kg')
  const set = (k: Exclude<keyof StyleInput, 'fabricPerPiece' | 'fabricPerPieceUnit'>, v: string) => {
    setF((x) => ({ ...x, [k]: v }))
    setError('')
  }
  const uses = style ? usesOfStyle(db, style) : []
  const opts = {
    product: withUsed(PRODUCTS, db.styles.map((s) => s.product)),
    sleeves: withUsed(SLEEVES, db.styles.map((s) => s.sleeves)),
    status: withUsed(STYLE_STATUSES.filter((s) => s !== 'N/A'), db.styles.map((s) => s.status)),
    fabric: withUsed([], [...db.styles.map((s) => s.fabric), ...db.inwards.map((i) => i.fabric)]),
    pattern: withUsed([], db.styles.map((s) => s.pattern)),
    boxMode: withUsed(['10', '12', '20', '24', '25', '50'], db.styles.map((s) => s.boxMode)),
  }

  const save = () => {
    if (!f.styleNo.trim() && !f.styleName.trim()) return setError('Enter the Style No')
    const input = { ...f, fabricPerPiece: toNum(fpp) > 0 ? toNum(fpp) : undefined, fabricPerPieceUnit: toNum(fpp) > 0 ? fppUnit : undefined }
    if (run(() => saveStyle(input, style?.id), style ? 'Style updated ✓' : 'Style added ✓')) onClose()
  }
  const remove = () => {
    if (style && window.confirm(`Delete ${currentCode(style)} from the Product Master?`) && run(() => deleteStyle(style.id), 'Style deleted')) onClose()
  }

  return (
    <Modal
      open
      onClose={onClose}
      title={style ? `Edit style ${currentCode(style)}` : 'Add style'}
      footer={
        <>
          {style && uses.length === 0 && (
            <Button variant="danger" onClick={remove}>
              Delete
            </Button>
          )}
          <Button variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button onClick={save}>Save</Button>
        </>
      }
    >
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <Field label="Style Name (old)">
          <Input value={f.styleName} onChange={(e) => set('styleName', e.target.value)} placeholder="e.g. TRN 1000" />
        </Field>
        <Field label="Style No (new)" required error={error}>
          <Input value={f.styleNo} onChange={(e) => set('styleNo', e.target.value)} placeholder="e.g. TRN 1000" />
        </Field>
        <Field label="Style No (revised)">
          <Input value={f.styleNoRevised} onChange={(e) => set('styleNoRevised', e.target.value)} placeholder="Only if the code changed again" />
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
          <Combo value={f.pattern} options={opts.pattern} onValue={(v) => set('pattern', v)} placeholder="e.g. Chest printing" />
        </Field>
        <Field label="Status">
          <Combo value={f.status} options={opts.status} onValue={(v) => set('status', v)} placeholder="e.g. Regular" />
        </Field>
        <Field label="Box Mode (pieces per box)">
          <Combo numeric value={f.boxMode ?? ''} options={opts.boxMode} onValue={(v) => set('boxMode', v)} placeholder="e.g. 20" />
        </Field>
        <Field label="Fabric per piece">
          <div className="flex gap-2">
            <NumInput value={fpp} onValue={setFpp} placeholder="e.g. 0.5" />
            <Segmented
              value={fppUnit}
              onChange={setFppUnit}
              options={[
                { value: 'kg', label: 'kg' },
                { value: 'm', label: 'm' },
              ]}
            />
          </div>
        </Field>
      </div>

      {style && (
        <div className="mt-5">
          <p className="mb-2 text-sm font-semibold text-slate-700">Productions of this style ({uses.length})</p>
          {uses.length === 0 ? (
            <p className="text-sm text-slate-500">Not made yet.</p>
          ) : (
            <ul className="divide-y divide-slate-100 rounded-lg border border-slate-200">
              {uses.map((p) => (
                <li key={p.id}>
                  <Link to={`/productions/${p.id}`} className="flex items-center justify-between gap-3 px-3 py-2 hover:bg-slate-50">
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
        </div>
      )}
    </Modal>
  )
}

/** Columns in the same order as the PRODUCT MASTER sheet */
type TextKey = Exclude<keyof StyleInput, 'fabricPerPiece' | 'fabricPerPieceUnit'>
const PASTE_COLS: TextKey[] = ['styleName', 'styleNo', 'styleNoRevised', 'product', 'sleeves', 'fabric', 'pattern', 'status', 'boxMode']

/** "0.5", "0.5 kg", "0.3m" → number + unit */
function parseFpp(v: string): Pick<StyleInput, 'fabricPerPiece' | 'fabricPerPieceUnit'> {
  const n = parseFloat(v.replace(/[^0-9.]/g, ''))
  if (!(n > 0)) return {}
  return { fabricPerPiece: n, fabricPerPieceUnit: /m/i.test(v.replace(/kg/i, '')) ? 'm' : 'kg' }
}

/** Fixes ALL-CAPS from the sheet: "ROUND NECK TSHIRT" → "Round Neck Tshirt" (keeps codes like TRN 1000) */
const tidy = (k: TextKey, v: string) => {
  const t = v.replace(/\s+/g, ' ').trim()
  if (k === 'styleName' || k === 'styleNo' || k === 'styleNoRevised') return t
  if (k === 'boxMode') return t.replace(/[^0-9]/g, '')
  if (k === 'status') {
    const fixed = STATUS_FIX[t.toLowerCase().replace(/\s+/g, '')]
    if (fixed) return fixed
  }
  // Title Case, but keep short codes like PC, R/N in capitals
  return t
    .split(' ')
    .map((w) => (w.replace(/[^a-z]/gi, '').length <= 2 && w === w.toUpperCase() ? w : w.toLowerCase().replace(/(^|[(/&-])([a-z])/g, (_, a, b) => a + b.toUpperCase())))
    .join(' ')
}

/** Spellings used in the sheet → standard status */
const STATUS_FIX: Record<string, string> = {
  close: 'Close',
  clouse: 'Close',
  closed: 'Close',
  regular: 'Regular',
  suspense: 'Suspense',
  suspence: 'Suspense',
  sportteam: 'Sport Team',
  sportteem: 'Sport Team',
}

export function parsePasted(text: string): StyleInput[] {
  return text
    .split(/\r?\n/)
    .map((line) => line.split('\t'))
    .filter((cells) => cells.some((c) => c.trim()))
    .filter((cells) => !/style\s*(name|no)|^old$|^new$/i.test(cells[0]?.trim() ?? '') && !/^(style\s*no|new)$/i.test(cells[1]?.trim() ?? ''))
    .map((cells) => {
      const row = { ...EMPTY, status: '' }
      PASTE_COLS.forEach((k, i) => (row[k] = tidy(k, cells[i] ?? '')))
      return { ...row, ...parseFpp(cells[9] ?? '') }
    })
    .filter((r) => r.styleNo || r.styleName)
}

function PasteModal({ onClose }: { onClose: () => void }) {
  const { importStyles } = useData()
  const run = useRun()
  const [text, setText] = useState('')
  const rows = parsePasted(text)

  const doImport = () => {
    let res = { added: 0, updated: 0 }
    if (run(() => (res = importStyles(rows)), () => `Imported ✓ · ${res.added} added, ${res.updated} updated`)) onClose()
  }

  return (
    <Modal
      open
      onClose={onClose}
      title="Paste from sheet"
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button disabled={rows.length === 0} onClick={doImport}>
            Import {rows.length} row{rows.length === 1 ? '' : 's'}
          </Button>
        </>
      }
    >
      <ol className="mb-3 list-decimal space-y-1 pl-5 text-sm text-slate-600">
        <li>In your PRODUCT MASTER Google Sheet, select the rows (columns A to H, or up to J with Box Mode and Fabric per piece).</li>
        <li>Copy (Ctrl+C / ⌘C) and paste below.</li>
      </ol>
      <p className="mb-2 text-xs text-slate-500">
        Column order: Style Name (old) · Style No (new) · Style No (revised) · Product · Sleeves · Fabric · Pattern · Status · Box Mode (optional) · Fabric per piece (optional, e.g. 0.5 kg). Header rows are skipped. A row with
        the same Style No and Pattern as an existing one updates it.
      </p>
      <TextArea rows={8} value={text} onChange={(e) => setText(e.target.value)} placeholder="Paste here…" className="font-mono text-xs" />
      {rows.length > 0 && (
        <div className="mt-3 max-h-48 overflow-auto rounded-lg border border-slate-200 text-xs">
          <table className="w-full">
            <tbody>
              {rows.slice(0, 50).map((r, i) => (
                <tr key={i} className="border-b border-slate-100">
                  <td className="px-2 py-1 font-semibold">{currentCode(r)}</td>
                  <td className="px-2 py-1">{r.product}</td>
                  <td className="px-2 py-1">{r.sleeves}</td>
                  <td className="px-2 py-1">{r.fabric}</td>
                  <td className="px-2 py-1">{r.pattern}</td>
                  <td className="px-2 py-1">{r.status}</td>
                  <td className="px-2 py-1">{r.boxMode && `${r.boxMode} pcs`}</td>
                  <td className="px-2 py-1">{r.fabricPerPiece ? `${r.fabricPerPiece} ${r.fabricPerPieceUnit}/pc` : ''}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </Modal>
  )
}
