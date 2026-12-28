import { Link } from 'react-router'
import { Badge, Card, Icon, PageTitle } from '../../../components/ui'
import { fabricSummaries, styleCategoryGroups } from '../../../data/derived'
import { ensureMasters } from '../../../data/mastersSeed'
import { useData } from '../../../data/store'

export default function MastersHub() {
  const { db } = useData()
  const m = ensureMasters(db.masters)
  const productCategories = styleCategoryGroups(db.styles)
  const stockFabrics = fabricSummaries(db)

  const cards = [
    {
      to: '/masters/party',
      icon: 'party' as const,
      title: 'Party Master',
      sub: 'Suppliers, customers & job work units with full GST & address details',
      stats: `${m.suppliers.length} suppliers · ${m.customers.length} customers · ${m.jobUnits.length} job units`,
      accent: 'bg-amber-50 text-amber-800 border-amber-200',
    },
    {
      to: '/product-master',
      icon: 'styles' as const,
      title: 'Product Master',
      sub: 'Styles & designs categorized by product, with BOM & making charges',
      stats: `${productCategories.length} categories · ${db.styles.length} styles`,
      accent: 'bg-emerald-50 text-emerald-700 border-emerald-200',
    },
    {
      to: '/masters/transport',
      icon: 'truck' as const,
      title: 'Transport Master',
      sub: 'Carriers, routes, crossing delivery, charge/kg & fixed parcel rates',
      stats: `${m.transports.length} transports`,
      accent: 'bg-sky-50 text-sky-700 border-sky-200',
    },
    {
      to: '/masters/fabric',
      icon: 'layers' as const,
      title: 'Fabric Master',
      sub: 'Fabric types, categories, descriptions, GSM, width, mode & images',
      stats: `${m.fabrics.length} fabrics`,
      accent: 'bg-purple-50 text-purple-700 border-purple-200',
    },
    {
      to: '/fabric-master',
      icon: 'stock' as const,
      title: 'Fabric Stock',
      sub: 'Fabric stock, leftover pieces & raw material inventory',
      stats: `${stockFabrics.length} fabrics · ${(db.materials ?? []).length} raw materials`,
      accent: 'bg-teal-50 text-teal-700 border-teal-200',
    },
    {
      to: '/masters/purchase',
      icon: 'inward' as const,
      title: 'Purchase Master',
      sub: 'Purchase Orders (PO) & live inward purchase ledger linked to Suppliers, Transports & Fabrics',
      stats: `${(m.purchaseOrders ?? []).length} POs · ${db.inwards.filter((i) => i.kind !== 'balanceReturn').length} inward bills`,
      accent: 'bg-rose-50 text-rose-700 border-rose-200',
    },
    {
      to: '/masters/bom',
      icon: 'masters' as const,
      title: 'BOM Master',
      sub: 'Bill of Material templates, job work, additional charges & size-wise landing price',
      stats: `${m.boms.length} templates`,
      accent: 'bg-indigo-50 text-indigo-700 border-indigo-200',
    },
  ]

  return (
    <>
      <PageTitle
        title="Masters"
        sub="Central master data for Products, Parties, Transports, Fabrics & BOM templates"
      />
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {cards.map((c) => (
          <Link
            key={c.to}
            to={c.to}
            className="group flex flex-col justify-between rounded-xl border border-slate-200 bg-white p-5 shadow-sm transition hover:border-indigo-300 hover:bg-indigo-50/20"
          >
            <div>
              <div className="mb-3 flex items-center justify-between gap-2">
                <span className={`grid size-10 place-items-center rounded-lg border ${c.accent}`}>
                  <Icon name={c.icon} className="size-5" />
                </span>
                <Icon name="chevron" className="text-slate-300 transition group-hover:translate-x-0.5 group-hover:text-indigo-500" />
              </div>
              <h2 className="text-lg font-bold text-slate-900">{c.title}</h2>
              <p className="mt-1 text-sm text-slate-600">{c.sub}</p>
            </div>
            <div className="mt-4 pt-3 border-t border-slate-100">
              <Badge tone="grey">{c.stats}</Badge>
            </div>
          </Link>
        ))}
      </div>

      <Card title="Quick links" className="mt-6">
        <div className="flex flex-wrap gap-3 text-sm">
          <Link to="/job-workers" className="rounded-lg border border-slate-200 px-3 py-2 font-semibold text-indigo-700 hover:bg-indigo-50">
            Job Workers &amp; Rate Card →
          </Link>
        </div>
      </Card>
    </>
  )
}
