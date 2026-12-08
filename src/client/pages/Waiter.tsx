import { ArrowLeft, Users } from 'lucide-react'
import { useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router'
import { accountOf, canUseTable, isOpen } from '../../shared/domain'
import { CartPanel, MenuGrid, useCart } from '../menu'
import { AccountSummary, itemsOf, OrderCard } from '../orders'
import { dispatch, duration, minutesSince, money, personName, useData, useMe, useNow } from '../store'
import { ActionButton, Badge, Empty, Field, matches, Page, SearchBox, ShiftBadge, Tabs } from '../ui'

export function WaiterTables() {
  const state = useData()
  const me = useMe()
  const now = useNow()
  const restrict = state.settings[0].restrictTables
  const [view, setView] = useState<'mias' | 'todas'>('mias')
  const user = state.users.find((u) => u.id === me.id)!
  const active = state.tables.filter((t) => t.active)
  const mine = active.filter((t) => t.waiterId === me.id || state.attentions.some((a) => a.tableId === t.id && !a.closedAt && a.waiterId === me.id))
  const shown = view === 'mias' ? mine : active
  return (
    <Page title="Mesas" actions={<ShiftBadge user={user} />}>
      <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
        <Tabs label="Mesas visibles" value={view} onChange={setView} options={[{ value: 'mias', label: 'Mis mesas', count: mine.length }, { value: 'todas', label: 'Todas', count: active.length }]} />
        <p className="text-muted">{restrict ? 'Solo puedes atender tus mesas asignadas.' : 'Puedes atender cualquier mesa.'}</p>
      </div>
      {!shown.length && <Empty title="No tienes mesas asignadas">{restrict ? 'Pide al administrador que te asigne una.' : 'Mira "Todas" para atender cualquier mesa.'}</Empty>}
      <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-4">
        {shown.map((table) => {
          const attention = state.attentions.find((a) => a.tableId === table.id && !a.closedAt)
          const account = attention && accountOf(state, attention.id)
          const ready = account?.items.filter((i) => i.status === 'listo').length ?? 0
          const allowed = canUseTable(me, table, restrict)
          const body = (
            <>
              <div className="flex items-start justify-between gap-2"><h2 className="text-xl font-bold">{table.name}</h2><span className="flex items-center gap-1 text-sm opacity-80"><Users size={15} />{table.capacity}</span></div>
              <p className="text-sm opacity-80">{table.zone}</p>
              <div className="mt-auto pt-4">
                {attention && account ? <><p className="font-bold tabular-nums">{money(account.totalCents)}</p><p className="text-sm opacity-80">{duration(minutesSince(attention.openedAt, now))} en mesa</p></> : <p className="font-semibold">Libre</p>}
                {ready > 0 && <Badge className="mt-2 bg-aji text-ink">{ready} por entregar</Badge>}
                {view === 'todas' && <p className="mt-1 text-sm opacity-80">{personName(state, attention ? attention.waiterId : table.waiterId)}</p>}
              </div>
            </>
          )
          const style = `flex h-full min-h-40 flex-col rounded-xl p-4 ${attention ? 'bg-leaf text-white' : 'border border-line bg-white'}`
          return <li key={table.id}>{allowed ? <Link to={`/mozo/mesa/${table.id}`} className={`${style} hover:ring-2 hover:ring-aji`}>{body}</Link> : <div className={`${style} opacity-55`} aria-label={`${table.name}, asignada a otro mozo`}>{body}</div>}</li>
        })}
      </ul>
    </Page>
  )
}

export function WaiterTable() {
  const { id } = useParams()
  const state = useData()
  const me = useMe()
  const now = useNow()
  const cart = useCart()
  const [tab, setTab] = useState<'carta' | 'pedidos' | 'cuenta'>('carta')
  const table = state.tables.find((t) => t.id === id && t.active)
  const back = <Link to="/mozo" className="mb-3 inline-flex min-h-11 items-center gap-2 font-medium text-muted hover:text-ink"><ArrowLeft size={18} />Mesas</Link>
  if (!table || !canUseTable(me, table, state.settings[0].restrictTables))
    return <Page title="Mesa no disponible">{back}<Empty title="Esta mesa ya no está asignada a ti" /></Page>
  const attention = state.attentions.find((a) => a.tableId === table.id && !a.closedAt)
  if (!attention) return (
    <Page title={table.name}>{back}
      <div className="card flex flex-col items-start gap-4 p-6"><p className="text-lg">La mesa está libre. Tiene {table.capacity} asientos en {table.zone}.</p>
        <ActionButton action={() => dispatch({ type: 'attention.open', tableId: table.id }, `Atención iniciada en ${table.name}`)}>Iniciar atención</ActionButton></div>
    </Page>
  )
  const orders = state.orders.filter((o) => o.attentionId === attention.id).sort((a, b) => b.number - a.number)
  const account = accountOf(state, attention.id)
  return (
    <Page title={table.name} actions={<p className="text-muted">{duration(minutesSince(attention.openedAt, now))} en mesa · Responsable: <strong className="text-ink">{personName(state, attention.waiterId)}</strong></p>}>
      {back}
      <div className="mb-5"><Tabs label="Secciones de la mesa" value={tab} onChange={setTab} options={[{ value: 'carta', label: 'Carta' }, { value: 'pedidos', label: 'Pedidos', count: orders.length }, { value: 'cuenta', label: 'Cuenta' }]} /></div>
      {tab === 'carta' && (
        <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_22rem]">
          <MenuGrid {...state} cart={cart} />
          <div><CartPanel cart={cart} {...state} label="Enviar a cocina" lifted onConfirm={async () => {
            const ok = await dispatch({ type: 'order.create', id: cart.requestId, tableId: table.id, items: cart.lines.map(({ dishId, qty, notes }) => ({ dishId, qty, notes })) }, 'Pedido enviado a cocina')
            if (ok) setTab('pedidos')
            return ok
          }} /></div>
        </div>
      )}
      {tab === 'pedidos' && (orders.length ? <div className="grid items-start gap-4 lg:grid-cols-2">{orders.map((o) => <OrderCard key={o.id} order={o} />)}</div> : <Empty title="Todavía no hay pedidos">Agrégalos desde la carta.</Empty>)}
      {tab === 'cuenta' && (
        <div className="card max-w-lg p-5">
          <ul className="mb-4 space-y-2">{account.items.filter((i) => i.status !== 'cancelado' && i.status !== 'no_entregado').map((i) => <li key={i.id} className="flex justify-between gap-3"><span>{i.qty} × {i.name}</span><span className="tabular-nums">{money(i.unitCents * i.qty)}</span></li>)}</ul>
          <AccountSummary attentionId={attention.id} />
          {account.totalCents || account.paidCents ? <p className="mt-4 text-muted">El pago se registra en caja.</p>
            : !account.openItems && <ActionButton variant="outline" className="mt-4" action={() => dispatch({ type: 'attention.close', attentionId: attention.id }, 'Mesa liberada')}>Liberar mesa sin consumo</ActionButton>}
        </div>
      )}
    </Page>
  )
}

export function WaiterOrders() {
  const state = useData()
  const me = useMe()
  const [filter, setFilter] = useState<'listos' | 'curso' | 'cerrados'>('listos')
  const [query, setQuery] = useState('')
  const restrict = state.settings[0].restrictTables
  const visible = state.orders.filter((o) => {
    const a = state.attentions.find((x) => x.id === o.attentionId)!
    const table = state.tables.find((t) => t.id === a.tableId)
    return (!table || canUseTable(me, table, restrict)) && matches(query, `#${o.number}`, table?.name, a.customerName)
  })
  const groups = {
    listos: visible.filter((o) => itemsOf(state, o.id).some((i) => i.status === 'listo')),
    curso: visible.filter((o) => isOpen(o.status)),
    cerrados: visible.filter((o) => !isOpen(o.status)).reverse(),
  }
  return (
    <Page title="Pedidos">
      <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
        <Tabs label="Filtrar pedidos" value={filter} onChange={setFilter} options={[{ value: 'listos', label: 'Por entregar', count: groups.listos.length }, { value: 'curso', label: 'En curso', count: groups.curso.length }, { value: 'cerrados', label: 'Terminados', count: groups.cerrados.length }]} />
        <SearchBox value={query} onChange={setQuery} label="Buscar mesa, cliente o número" />
      </div>
      {groups[filter].length ? <div className="grid items-start gap-4 md:grid-cols-2 xl:grid-cols-3">{groups[filter].map((o) => <OrderCard key={o.id} order={o} showPlace />)}</div>
        : <Empty title={filter === 'listos' ? 'Nada por entregar' : 'No hay pedidos aquí'}>{filter === 'listos' && 'Te avisaremos cuando cocina termine un pedido.'}</Empty>}
    </Page>
  )
}

export function NewTakeaway() {
  const state = useData()
  const me = useMe()
  const navigate = useNavigate()
  const cart = useCart()
  const [name, setName] = useState('')
  const [phone, setPhone] = useState('')
  return (
    <Page title="Pedido para llevar">
      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_22rem]">
        <div className="min-w-0">
          <div className="card mb-5 grid gap-4 p-4 sm:grid-cols-2">
            <Field label="Nombre del cliente"><input className="input" maxLength={60} value={name} onChange={(e) => setName(e.target.value)} autoComplete="off" /></Field>
            <Field label="Teléfono (opcional)"><input className="input" type="tel" maxLength={20} value={phone} onChange={(e) => setPhone(e.target.value)} autoComplete="off" /></Field>
          </div>
          <MenuGrid {...state} cart={cart} />
        </div>
        <div><CartPanel cart={cart} {...state} label="Enviar a cocina" lifted onConfirm={async () => {
          const ok = await dispatch({ type: 'takeaway.create', id: cart.requestId, customerName: name, customerPhone: phone, items: cart.lines.map(({ dishId, qty, notes }) => ({ dishId, qty, notes })) }, 'Pedido para llevar enviado a cocina')
          if (ok) navigate(me.role === 'caja' ? '/caja' : '/mozo/pedidos')
          return ok
        }} /></div>
      </div>
    </Page>
  )
}
