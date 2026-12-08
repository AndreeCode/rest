import { Armchair, BookOpen, ChefHat, ClipboardList, LayoutDashboard, LogOut, Menu, ReceiptText, ShoppingBag, UserRoundCheck, Users, WifiOff, X, type LucideIcon } from 'lucide-react'
import { useState, type ReactNode } from 'react'
import { NavLink } from 'react-router'
import type { Role } from '../shared/types'
import { logout, ROLE_NAMES, useLiveState, useStore } from './store'

const NAV: Record<Role, { to: string; label: string; icon: LucideIcon }[]> = {
  mozo: [{ to: '/mozo', label: 'Mesas', icon: Armchair }, { to: '/mozo/pedidos', label: 'Pedidos', icon: ClipboardList }, { to: '/mozo/llevar', label: 'Para llevar', icon: ShoppingBag }],
  cocina: [{ to: '/cocina', label: 'Cocina', icon: ChefHat }],
  caja: [{ to: '/caja', label: 'Cuentas', icon: ReceiptText }, { to: '/caja/llevar', label: 'Para llevar', icon: ShoppingBag }],
  admin: [
    { to: '/admin', label: 'Panel', icon: LayoutDashboard }, { to: '/admin/pedidos', label: 'Pedidos', icon: ClipboardList },
    { to: '/admin/carta', label: 'Carta', icon: BookOpen }, { to: '/admin/mesas', label: 'Mesas', icon: Armchair },
    { to: '/admin/asignacion', label: 'Asignación de mesas', icon: UserRoundCheck }, { to: '/admin/usuarios', label: 'Usuarios', icon: Users },
  ],
}

export function Layout({ children }: { children: ReactNode }) {
  useLiveState()
  const user = useStore((s) => s.session!.user)
  const ready = useStore((s) => !!s.state)
  const online = useStore((s) => s.online)
  const restaurant = useStore((s) => s.state?.settings[0].restaurantName ?? 'Comanda')
  const [open, setOpen] = useState(false)
  const nav = NAV[user.role]
  const bottomNav = user.role !== 'admin' && nav.length > 1

  const links = (
    <nav aria-label="Principal" className="flex flex-col gap-1">
      {nav.map(({ to, label, icon: Icon }) => (
        <NavLink key={to} to={to} end={to !== '/mozo' && to !== '/caja' ? true : undefined} onClick={() => setOpen(false)}
          className={({ isActive }) => `flex min-h-11 items-center gap-3 rounded-lg px-3 font-medium ${isCurrent(to, isActive) ? 'bg-aji text-ink' : 'text-white/85 hover:bg-white/10'}`}>
          <Icon size={20} />{label}
        </NavLink>
      ))}
    </nav>
  )
  const account = (
    <div className="mt-auto border-t border-white/15 pt-4">
      <p className="px-3 font-semibold">{user.name}</p><p className="px-3 text-sm text-white/70">{ROLE_NAMES[user.role]}</p>
      <button type="button" onClick={() => logout()} className="mt-2 flex min-h-11 w-full items-center gap-3 rounded-lg px-3 text-white/85 hover:bg-white/10"><LogOut size={20} />Cambiar de usuario</button>
    </div>
  )
  const brand = <div className="min-w-0"><p className="truncate font-display text-xl font-bold">{restaurant}</p></div>

  return (
    <div className={`min-h-dvh lg:grid lg:grid-cols-[15rem_minmax(0,1fr)] ${user.role === 'cocina' ? 'bg-ink' : ''}`}>
      <aside className="no-print sticky top-0 hidden h-dvh flex-col gap-6 border-r border-white/10 bg-ink p-4 text-white lg:flex"><div className="px-3 pt-2">{brand}</div>{links}{account}</aside>
      <header className="no-print sticky top-0 z-30 flex min-h-14 items-center justify-between gap-3 bg-ink px-4 text-white lg:hidden">
        {brand}<button type="button" aria-label="Abrir menú" aria-expanded={open} onClick={() => setOpen(true)} className="-mr-2 grid size-11 place-items-center"><Menu /></button>
      </header>
      {open && (
        <div className="fixed inset-0 z-40 bg-ink/60 lg:hidden" onClick={() => setOpen(false)}>
          <div className="ml-auto flex h-full w-72 flex-col gap-4 overflow-y-auto bg-ink p-4 text-white" onClick={(e) => e.stopPropagation()}>
            <button type="button" aria-label="Cerrar menú" onClick={() => setOpen(false)} className="ml-auto grid size-11 place-items-center"><X /></button>{links}{account}
          </div>
        </div>
      )}
      <main className={`min-w-0 ${bottomNav ? 'pb-24 lg:pb-0' : ''}`}>
        {!online && <p role="alert" className="flex items-center gap-2 bg-rocoto px-4 py-2 font-medium text-white"><WifiOff size={18} />Sin conexión en vivo. Reconectando…</p>}
        {ready ? children : <p className={`p-8 ${user.role === 'cocina' ? 'text-white/70' : 'text-muted'}`}>Cargando datos…</p>}
      </main>
      {bottomNav && (
        <nav aria-label="Accesos rápidos" className="no-print fixed inset-x-0 bottom-0 z-20 flex border-t border-line bg-white pb-[env(safe-area-inset-bottom)] lg:hidden">
          {nav.map(({ to, label, icon: Icon }) => <NavLink key={to} to={to} className={({ isActive }) => `flex min-h-16 flex-1 flex-col items-center justify-center gap-1 text-sm font-semibold ${isCurrent(to, isActive) ? 'text-leaf' : 'text-muted'}`}><Icon size={22} />{label}</NavLink>)}
        </nav>
      )}
    </div>
  )
}

/** "Mesas" y "Cuentas" siguen marcadas dentro de su detalle, pero no en las secciones hermanas. */
function isCurrent(to: string, active: boolean) {
  const path = location.pathname
  if (to === '/mozo') return path === to || path.startsWith('/mozo/mesa/')
  if (to === '/caja') return path === to || path.startsWith('/caja/cuenta/')
  return active
}
