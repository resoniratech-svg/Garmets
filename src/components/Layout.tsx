import { useState } from 'react'
import { Link, NavLink, Outlet, useLocation } from 'react-router'
import { unitCounts } from '../pages/unit/UnitList'
import { useData } from '../data/store'
import { cx, Icon, Modal, UnitTag } from './ui'

type NavItem = {
  to: string
  label: string
  phoneLabel?: string
  icon: Parameters<typeof Icon>[0]['name']
  count?: number
}

function useNav(): NavItem[] {
  const { db, user } = useData()
  if (!user) return []
  if (user.role === 'owner')
    return [
      { to: '/home', label: 'Home', icon: 'home' },
      { to: '/inward', label: 'Inward', icon: 'inward' },
      { to: '/masters', label: 'Masters', icon: 'masters' },
      { to: '/production', label: 'Production', icon: 'productions' },
      { to: '/people', label: 'People', icon: 'workers' },
      { to: '/finished-goods', label: 'Finished Goods', icon: 'finished' },
    ]
  const counts = unitCounts(db.productions, user.role)
  return [
    { to: '/u/new', label: 'New', icon: 'inbox', count: counts.new },
    { to: '/u/working', label: 'Working', icon: 'clock', count: counts.working },
    { to: '/u/done', label: 'Done', icon: 'done' },
  ]
}

function Brand({ to }: { to: string }) {
  return (
    <Link to={to} className="flex min-w-0 items-center gap-2 rounded-lg focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500">
      <span className="grid size-8 shrink-0 place-items-center rounded-lg bg-indigo-600 text-xs font-bold text-white">G</span>
      <span className="truncate font-bold whitespace-nowrap text-slate-900">Garments</span>
    </Link>
  )
}

/** Owner's phone bar: Home · Inward · Masters · Production · More */
const PHONE_MAIN = ['/home', '/inward', '/masters', '/production']

export default function Layout() {
  const { user, logout, syncStatus, syncError, pushToSupabase } = useData()
  const nav = useNav()
  const { pathname } = useLocation()
  const [moreOpen, setMoreOpen] = useState(false)
  if (!user) return null
  const owner = user.role === 'owner'
  const homePath = owner ? '/home' : '/u/new'
  const phoneNav = owner ? PHONE_MAIN.map((to) => nav.find((n) => n.to === to)!) : nav
  const moreNav = owner ? nav.filter((n) => !PHONE_MAIN.includes(n.to)) : []
  const moreActive = moreNav.some((n) => pathname.startsWith(n.to))
  const who = user.role === 'owner' ? <span className="text-sm font-semibold text-slate-700">Owner</span> : <UnitTag unit={user.role} />

  return (
    <div className="min-h-dvh bg-white">
      {/* Desktop sidebar */}
      <aside className="fixed inset-y-0 left-0 hidden w-60 flex-col border-r border-slate-200 bg-slate-50 md:flex">
        <div className="px-5 py-5">
          <Brand to={homePath} />
        </div>
        <nav className="flex-1 space-y-1 overflow-y-auto px-3 pb-3">
          {nav.map((n) => (
            <NavLink
              key={n.to}
              to={n.to}
              className={({ isActive }) =>
                cx(
                  'flex min-h-11 items-center gap-3 rounded-lg px-3 text-sm font-semibold',
                  isActive || (n.to === '/masters' && (pathname.startsWith('/product-master') || pathname.startsWith('/fabric-master')))
                    ? 'bg-indigo-600 text-white'
                    : 'text-slate-700 hover:bg-white',
                )
              }
            >
              <Icon name={n.icon} />
              <span className="flex-1">{n.label}</span>
              {!!n.count && <span className="rounded-full bg-amber-400 px-2 text-xs font-bold text-slate-900">{n.count}</span>}
            </NavLink>
          ))}
        </nav>
        <div className="border-t border-slate-200 p-4">
          <div className="mb-2 flex items-center justify-between gap-2 text-[11px]">
            <span className="inline-flex items-center gap-1.5 font-medium text-slate-600" title={syncError ?? undefined}>
              <span
                className={cx(
                  'size-2 rounded-full',
                  syncStatus === 'synced'
                    ? 'bg-emerald-500'
                    : syncStatus === 'syncing' || syncStatus === 'connecting'
                      ? 'bg-indigo-500 animate-pulse'
                      : syncStatus === 'error'
                        ? 'bg-red-500'
                        : 'bg-slate-400',
                )}
              />
              {syncStatus === 'synced'
                ? 'Supabase Synced'
                : syncStatus === 'syncing'
                  ? 'Syncing…'
                  : syncStatus === 'connecting'
                    ? 'Connecting DB…'
                    : syncStatus === 'error'
                      ? 'Sync Error'
                      : 'Local DB only'}
            </span>
            {syncStatus === 'error' && (
              <button
                type="button"
                onClick={() => void pushToSupabase()}
                className="font-semibold text-indigo-700 hover:underline"
              >
                Retry
              </button>
            )}
          </div>
          <div className="mb-3 text-xs text-slate-500">Logged in as</div>
          <div className="mb-3">{who}</div>
          <button
            type="button"
            onClick={logout}
            className="flex min-h-11 w-full items-center gap-2 rounded-lg px-3 text-sm font-semibold text-slate-600 hover:bg-white"
          >
            <Icon name="logout" /> Log out
          </button>
        </div>
      </aside>

      {/* Phone header */}
      <header className="sticky top-0 z-30 flex h-14 items-center justify-between gap-2 border-b border-slate-200 bg-white px-4 md:hidden">
        <Brand to={homePath} />
        <div className="flex shrink-0 items-center gap-1">
          <span>{user.role === 'owner' ? who : <UnitTag unit={user.role} short />}</span>
          <button type="button" onClick={logout} aria-label="Log out" className="grid size-11 place-items-center rounded-lg text-slate-600 hover:bg-slate-100">
            <Icon name="logout" />
          </button>
        </div>
      </header>

      <main className="md:pl-60">
        <div className="mx-auto max-w-6xl px-4 pt-4 pb-44 md:px-8 md:py-8">
          <Outlet />
        </div>
      </main>

      {/* Phone bottom menu */}
      <nav
        className="fixed inset-x-0 bottom-0 z-30 grid border-t border-slate-200 bg-white pb-[env(safe-area-inset-bottom)] md:hidden"
        style={{ gridTemplateColumns: `repeat(${phoneNav.length + (moreNav.length ? 1 : 0)}, minmax(0, 1fr))` }}
      >
        {phoneNav.map((n) => (
          <NavLink
            key={n.to}
            to={n.to}
            className={({ isActive }) =>
              cx(
                'relative flex h-16 flex-col items-center justify-center gap-0.5 px-0.5 text-center text-[10px] leading-tight font-semibold',
                isActive ? 'text-indigo-700' : 'text-slate-500',
              )
            }
          >
            <Icon name={n.icon} className="size-5 shrink-0" />
            <span className="max-w-full leading-none">{n.phoneLabel ?? n.label}</span>
            {!!n.count && (
              <span className="absolute top-1.5 left-1/2 ml-2 rounded-full bg-amber-400 px-1.5 text-[10px] font-bold text-slate-900">
                {n.count}
              </span>
            )}
          </NavLink>
        ))}
        {moreNav.length > 0 && (
          <button
            type="button"
            onClick={() => setMoreOpen(true)}
            className={cx('flex h-16 flex-col items-center justify-center gap-0.5 text-[11px] font-semibold', moreActive ? 'text-indigo-700' : 'text-slate-500')}
          >
            <Icon name="more" className="size-5" />
            More
          </button>
        )}
      </nav>

      <Modal open={moreOpen} onClose={() => setMoreOpen(false)} title="More">
        <div className="space-y-2">
          {moreNav.map((n) => (
            <NavLink
              key={n.to}
              to={n.to}
              onClick={() => setMoreOpen(false)}
              className={({ isActive }) =>
                cx('flex min-h-14 items-center gap-3 rounded-xl border px-4 text-base font-semibold', isActive ? 'border-indigo-300 bg-indigo-50 text-indigo-700' : 'border-slate-200 text-slate-800')
              }
            >
              <Icon name={n.icon} />
              <span className="flex-1">{n.label}</span>
              <Icon name="chevron" className="text-slate-400" />
            </NavLink>
          ))}
          {owner && (
            <button
              type="button"
              onClick={() => {
                setMoreOpen(false)
                logout()
              }}
              className="flex min-h-14 w-full items-center gap-3 rounded-xl border border-slate-200 px-4 text-base font-semibold text-red-700 hover:bg-red-50"
            >
              <Icon name="logout" />
              <span className="flex-1 text-left">Log out</span>
            </button>
          )}
        </div>
      </Modal>
    </div>
  )
}
