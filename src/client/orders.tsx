import { History } from 'lucide-react'
import { useState } from 'react'
import { accountOf, canMove, canUseTable, isBilled, isOpen } from '../shared/domain'
import type { Order, OrderItem, State } from '../shared/types'
import { clock, dispatch, money, personName, placeOf, useData, useMe } from './store'
import { ActionButton, Button, Modal, PaceMeter, ReasonModal, STATUS_NAMES, StatusBadge } from './ui'

export const itemsOf = (state: State, orderId: string) => state.orderItems.filter((i) => i.orderId === orderId)

type Exit = { to: 'cancelado' | 'no_entregado'; items: OrderItem[]; subject: string }

/** Pedido con productos y acciones según el rol. Lo usan mozo, caja y administrador. */
export function OrderCard({ order, showPlace }: { order: Order; showPlace?: boolean }) {
  const state = useData()
  const me = useMe()
  const [exit, setExit] = useState<Exit | null>(null)
  const [trace, setTrace] = useState(false)
  const items = itemsOf(state, order.id)
  const attention = state.attentions.find((a) => a.id === order.attentionId)!
  const table = state.tables.find((t) => t.id === attention.tableId)
  const editable = !attention.closedAt && (me.role !== 'mozo' || !table || canUseTable(me, table, state.settings[0].restrictTables))
  const canDeliver = editable && (me.role === 'mozo' || me.role === 'admin' || (me.role === 'caja' && !table))
  const ready = items.filter((i) => i.status === 'listo')
  const cancellable = items.filter((i) => canMove(i.status, 'cancelado'))
  const deliver = (list: OrderItem[]) => dispatch({ type: 'items.status', orderId: order.id, itemIds: list.map((i) => i.id), to: 'entregado' }, 'Entrega registrada')
  return (
    <article className="card p-4">
      <header className="flex items-start justify-between gap-3">
        <div><h3 className="text-lg font-bold">#{order.number}{showPlace && ` · ${placeOf(state, order.attentionId)}`}</h3>
          <p className="text-sm text-muted">{clock(order.createdAt)} · Registró {personName(state, order.createdBy)}{table && ` · Responsable ${personName(state, order.waiterId)}`}</p></div>
        <StatusBadge status={order.status} />
      </header>
      {isOpen(order.status) && <div className="mt-3"><PaceMeter order={order} items={items} /></div>}
      <ul className="mt-3 divide-y divide-line border-y border-line">
        {items.map((item) => (
          <li key={item.id} className="py-2.5">
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0"><span className={isBilled(item.status) ? 'font-medium' : 'text-muted line-through'}>{item.qty} × {item.name}</span>
                {item.notes && <p className="text-sm text-muted">{item.notes}</p>}{item.reason && <p className="text-sm text-rocoto">Motivo: {item.reason}</p>}</div>
              <div className="flex flex-col items-end gap-1"><span className="text-sm tabular-nums">{money(item.unitCents * item.qty)}</span><StatusBadge status={item.status} /></div>
            </div>
            {editable && isOpen(item.status) && (
              <div className="mt-1.5 flex flex-wrap gap-2">
                {canDeliver && item.status === 'listo' && <ActionButton variant="outline" className="text-sm" action={() => deliver([item])}>Entregar</ActionButton>}
                {canDeliver && canMove(item.status, 'no_entregado') && <Button variant="ghost" className="text-sm" onClick={() => setExit({ to: 'no_entregado', items: [item], subject: item.name })}>No entregado</Button>}
                <Button variant="ghost" className="text-sm text-rocoto" onClick={() => setExit({ to: 'cancelado', items: [item], subject: item.name })}>Cancelar</Button>
              </div>
            )}
          </li>
        ))}
      </ul>
      <footer className="mt-3 flex flex-wrap gap-2">
        {canDeliver && ready.length > 0 && <ActionButton className="flex-1" action={() => deliver(ready)}>Entregar {ready.length === items.length ? 'todo' : `lo listo (${ready.length})`}</ActionButton>}
        {editable && cancellable.length > 1 && <Button variant="danger" onClick={() => setExit({ to: 'cancelado', items: cancellable, subject: `pedido #${order.number}` })}>Cancelar pedido</Button>}
        <Button variant="ghost" onClick={() => setTrace(true)}><History size={18} />Historial</Button>
      </footer>
      {exit && <ReasonModal to={exit.to} subject={exit.subject} onClose={() => setExit(null)}
        onConfirm={(reason) => dispatch({ type: 'items.status', orderId: order.id, itemIds: exit.items.map((i) => i.id), to: exit.to, reason }, 'Cambio registrado')} />}
      {trace && <TraceModal order={order} onClose={() => setTrace(false)} />}
    </article>
  )
}

export function TraceModal({ order, onClose }: { order: Order; onClose: () => void }) {
  const state = useData()
  const items = itemsOf(state, order.id)
  const payments = state.payments.filter((p) => p.attentionId === order.attentionId)
  const facts = [
    ['Registró', personName(state, order.createdBy)],
    ['Mozo responsable', order.origin === 'llevar' ? 'No aplica (para llevar)' : personName(state, order.waiterId)],
    ['Entregó', order.deliveredBy ? personName(state, order.deliveredBy) : '—'],
    ['Canceló', [...new Set(items.filter((i) => i.cancelledBy).map((i) => personName(state, i.cancelledBy)))].join(', ') || '—'],
    ['Cobró', [...new Set(payments.map((p) => personName(state, p.registeredBy)))].join(', ') || '—'],
    ['Creado', clock(order.createdAt)], ['Inicio de preparación', clock(order.startedAt)], ['Listo', clock(order.readyAt)], ['Entregado', clock(order.deliveredAt)],
  ]
  return (
    <Modal title={`Pedido #${order.number} · ${placeOf(state, order.attentionId)}`} onClose={onClose} wide>
      <dl className="grid grid-cols-2 gap-x-6 gap-y-3 sm:grid-cols-3">{facts.map(([k, v]) => <div key={k}><dt className="text-sm text-muted">{k}</dt><dd className="font-semibold">{v}</dd></div>)}</dl>
      <h3 className="mt-6 mb-2 font-bold">Historial de estados</h3>
      <ol className="space-y-2">
        {state.history.filter((h) => h.orderId === order.id).sort((a, b) => a.at - b.at).map((h) => (
          <li key={h.id} className="flex gap-3"><time className="w-12 shrink-0 text-muted tabular-nums">{clock(h.at)}</time>
            <span><strong>{h.itemId ? items.find((i) => i.id === h.itemId)?.name : 'Pedido'}</strong>: {STATUS_NAMES[h.toStatus].toLowerCase()} · {personName(state, h.actor)}{h.reason && <span className="text-muted"> ({h.reason})</span>}</span></li>
        ))}
      </ol>
    </Modal>
  )
}

export function AccountSummary({ attentionId }: { attentionId: string }) {
  const account = accountOf(useData(), attentionId)
  return (
    <dl className="space-y-1.5">
      <div className="flex justify-between"><dt>Total</dt><dd className="font-semibold tabular-nums">{money(account.totalCents)}</dd></div>
      <div className="flex justify-between"><dt>Pagado</dt><dd className="font-semibold tabular-nums">{money(account.paidCents)}</dd></div>
      <div className="flex justify-between border-t border-line pt-2 text-xl font-bold"><dt>{account.balanceCents < 0 ? 'A favor del cliente' : 'Saldo pendiente'}</dt><dd className="tabular-nums">{money(Math.abs(account.balanceCents))}</dd></div>
    </dl>
  )
}
