import { Check, ShoppingBag } from 'lucide-react'
import { useState } from 'react'
import { canMove, isOpen, paceOf } from '../../shared/domain'
import type { ItemStatus, Order, OrderItem } from '../../shared/types'
import { itemsOf } from '../orders'
import { clock, dispatch, placeOf, useData, useNow } from '../store'
import { ActionButton, Button, matches, PaceMeter, ReasonModal, SearchBox, StatusBadge, Switch, Tabs } from '../ui'

const COLUMNS: { status: ItemStatus; title: string; empty: string }[] = [
  { status: 'pendiente', title: 'Pendiente', empty: 'Sin pedidos nuevos' },
  { status: 'en_preparacion', title: 'En preparación', empty: 'Nada en el fuego' },
  { status: 'listo', title: 'Listo', empty: 'Nada por recoger' },
]

export function Kitchen() {
  const state = useData()
  const now = useNow()
  const [view, setView] = useState<'tablero' | 'entregado' | 'cancelado' | 'no_entregado' | 'carta'>('tablero')
  const [query, setQuery] = useState('')
  const count = (s: ItemStatus) => state.orders.filter((o) => o.status === s).length
  const late = state.orders.filter((o) => (o.status === 'pendiente' || o.status === 'en_preparacion') && paceOf(o, itemsOf(state, o.id), now).pace === 'demorado').length
  return (
    <div className="min-h-dvh bg-ink p-4 text-white sm:p-6">
      <header className="mb-5 flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-baseline gap-4"><h1 className="text-3xl font-bold">Cocina</h1>{late > 0 && <p className="font-semibold text-aji">{late} {late === 1 ? 'pedido demorado' : 'pedidos demorados'}</p>}</div>
        <Tabs dark label="Vista de cocina" value={view} onChange={setView} options={[{ value: 'tablero', label: 'Tablero' }, { value: 'entregado', label: 'Entregados', count: count('entregado') }, { value: 'cancelado', label: 'Cancelados', count: count('cancelado') }, { value: 'no_entregado', label: 'No entregados', count: count('no_entregado') }, { value: 'carta', label: 'Agotados' }]} />
      </header>
      {view === 'tablero' ? (
        <div className="grid gap-6 md:grid-cols-3 md:gap-4">
          {COLUMNS.map(({ status, title, empty }) => {
            const orders = state.orders.filter((o) => o.status === status).sort((a, b) => a.createdAt - b.createdAt)
            return (
              <section key={status} className="min-w-0"><h2 className="mb-3 flex items-center justify-between border-b border-white/25 pb-2 text-lg font-bold">{title}<span className="tabular-nums">{orders.length}</span></h2>
                {orders.length ? <div className="space-y-4">{orders.map((o) => <Ticket key={o.id} order={o} />)}</div> : <p className="py-6 text-white/65">{empty}</p>}</section>
            )
          })}
        </div>
      ) : view === 'carta' ? (
        <div className="max-w-2xl">
          <SearchBox value={query} onChange={setQuery} label="Buscar plato" />
          <ul className="mt-4 divide-y divide-line rounded-xl bg-white px-4 text-ink">{state.dishes.filter((d) => d.active && matches(query, d.name)).map((d) => <li key={d.id} className="flex items-center justify-between gap-3 py-2"><span className="font-semibold">{d.name}</span><Switch label={d.soldOut ? 'Agotado' : 'Disponible'} checked={!d.soldOut} onChange={(ok) => dispatch({ type: 'dish.soldOut', dishId: d.id, soldOut: !ok }, `${d.name}: ${ok ? 'disponible' : 'agotado'}`)} /></li>)}</ul>
        </div>
      ) : (
        <div className="grid items-start gap-4 sm:grid-cols-2 xl:grid-cols-4">
          {state.orders.filter((o) => o.status === view).reverse().map((o) => <Ticket key={o.id} order={o} />)}
          {!count(view) && <p className="text-white/65">No hay pedidos en este estado.</p>}
        </div>
      )}
    </div>
  )
}

function Ticket({ order }: { order: Order }) {
  const state = useData()
  const [cancel, setCancel] = useState<OrderItem[] | null>(null)
  const items = itemsOf(state, order.id)
  const move = (list: OrderItem[], to: 'en_preparacion' | 'listo', done?: string) => dispatch({ type: 'items.status', orderId: order.id, itemIds: list.map((i) => i.id), to }, done)
  const pending = items.filter((i) => i.status === 'pendiente')
  const cooking = items.filter((i) => canMove(i.status, 'listo'))
  return (
    <article className="ticket bg-white p-4 text-ink">
      <header className="flex items-start justify-between gap-2">
        <div className="min-w-0"><h3 className="flex items-center gap-2 text-xl leading-tight font-bold">{order.origin === 'llevar' && <ShoppingBag size={20} className="shrink-0" />}{placeOf(state, order.attentionId)}</h3><p className="text-muted">Recibido {clock(order.createdAt)}{order.origin === 'qr' && ' · QR'}</p></div>
        <span className="font-display text-2xl leading-none font-bold tabular-nums">#{order.number}</span>
      </header>
      <div className="my-3">{isOpen(order.status) ? <PaceMeter order={order} items={items} /> : <StatusBadge status={order.status} />}</div>
      <ul className="divide-y divide-dashed divide-[#a9b7ae] border-y border-dashed border-[#a9b7ae]">
        {items.map((item) => {
          const off = item.status === 'cancelado' || item.status === 'no_entregado'
          return (
            <li key={item.id} className="flex items-center gap-3 py-2">
              <div className="min-w-0 flex-1"><p className={`text-lg leading-snug font-semibold ${off ? 'text-muted line-through' : ''}`}>{item.qty} × {item.name}</p>
                {item.notes && <p className="mt-0.5 w-fit rounded bg-aji-soft px-2 font-semibold">{item.notes}</p>}{item.reason && <p className="text-sm text-rocoto">{item.reason}</p>}</div>
              {canMove(item.status, 'listo') ? <ActionButton variant="outline" aria-label={`Marcar ${item.name} como listo`} className="px-3" action={() => move([item], 'listo')}><Check size={18} />Listo</ActionButton> : <StatusBadge status={item.status} />}
            </li>
          )
        })}
      </ul>
      {cooking.length > 0 && (
        <footer className="mt-3 flex flex-wrap gap-2">
          {order.status === 'pendiente' ? <ActionButton variant="accent" className="flex-1" action={() => move(pending, 'en_preparacion')}>Empezar</ActionButton>
            : <ActionButton className="flex-1" action={() => move(cooking, 'listo', `Pedido #${order.number} listo`)}>Todo listo</ActionButton>}
          <Button variant="ghost" className="text-rocoto" onClick={() => setCancel(cooking)}>Cancelar</Button>
        </footer>
      )}
      {cancel && <CancelChoice order={order} items={cancel} onClose={() => setCancel(null)} />}
    </article>
  )
}

/** Cocina puede cancelar lo que falta del pedido o un solo producto. */
function CancelChoice({ order, items, onClose }: { order: Order; items: OrderItem[]; onClose: () => void }) {
  const [chosen, setChosen] = useState<OrderItem[] | null>(items.length === 1 ? items : null)
  if (chosen) return <ReasonModal to="cancelado" subject={chosen.length === 1 ? chosen[0].name : `pedido #${order.number}`} onClose={onClose}
    onConfirm={(reason) => dispatch({ type: 'items.status', orderId: order.id, itemIds: chosen.map((i) => i.id), to: 'cancelado', reason }, 'Cancelación registrada')} />
  return (
    <div className="mt-3 grid gap-2" role="group" aria-label="Qué cancelar">
      <p className="font-semibold">¿Qué quieres cancelar?</p>
      {items.map((i) => <Button key={i.id} variant="outline" onClick={() => setChosen([i])}>{i.qty} × {i.name}</Button>)}
      <Button variant="danger" onClick={() => setChosen(items)}>Todo lo pendiente</Button><Button variant="ghost" onClick={onClose}>Volver</Button>
    </div>
  )
}
