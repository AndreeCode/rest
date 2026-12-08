import type { Command } from './commands'
import {
  CLIENT_ID, type Actor, type Attention, type Dish, type Entity, type ItemStatus, type Order, type OrderItem,
  type Patch, type Promotion, type PublicView, type State, type Table, type User,
} from './types'

/** Error esperado de negocio: su mensaje se muestra tal cual al usuario. */
export class DomainError extends Error {
  constructor(message: string, readonly status: 403 | 404 | 409 = 409) { super(message) }
}

// ───────────── Consultas puras (las comparten el servidor y las pantallas) ─────────────

const TRANSITIONS: Record<ItemStatus, ItemStatus[]> = {
  pendiente: ['en_preparacion', 'listo', 'cancelado'],
  en_preparacion: ['listo', 'cancelado', 'no_entregado'],
  listo: ['entregado', 'cancelado', 'no_entregado'],
  entregado: [], cancelado: [], no_entregado: [],
}
export const canMove = (from: ItemStatus, to: ItemStatus) => TRANSITIONS[from].includes(to)
export const isOpen = (s: ItemStatus) => TRANSITIONS[s].length > 0
export const isBilled = (s: ItemStatus) => s !== 'cancelado' && s !== 'no_entregado'

/** El estado del pedido siempre sale de sus productos. */
export function deriveOrderStatus(statuses: ItemStatus[]): ItemStatus {
  const live = statuses.filter((s) => s !== 'cancelado')
  if (!live.length) return 'cancelado'
  if (live.every((s) => !isOpen(s))) return live.includes('entregado') ? 'entregado' : 'no_entregado'
  if (live.every((s) => s === 'listo' || !isOpen(s))) return 'listo'
  return live.every((s) => s === 'pendiente') ? 'pendiente' : 'en_preparacion'
}

export function accountOf(state: Pick<State, 'orders' | 'orderItems' | 'payments'>, attentionId: string) {
  const orderIds = new Set(state.orders.filter((o) => o.attentionId === attentionId).map((o) => o.id))
  const items = state.orderItems.filter((i) => orderIds.has(i.orderId))
  const totalCents = items.filter((i) => isBilled(i.status)).reduce((sum, i) => sum + i.unitCents * i.qty, 0)
  const paidCents = state.payments.filter((p) => p.attentionId === attentionId).reduce((sum, p) => sum + p.amountCents, 0)
  return { items, totalCents, paidCents, balanceCents: totalCents - paidCents, openItems: items.filter((i) => isOpen(i.status)).length }
}

export const bestPromo = (dishId: string, promotions: Promotion[]) =>
  promotions.filter((p) => p.active && p.dishIds.includes(dishId)).sort((a, b) => b.discountPct - a.discountPct)[0]

export function priceOf(dish: Dish, promotions: Promotion[]) {
  const promo = bestPromo(dish.id, promotions)
  return promo ? Math.round((dish.priceCents * (100 - promo.discountPct)) / 100) : dish.priceCents
}

export type Pace = 'normal' | 'proximo' | 'demorado'
/** La cocina trabaja en paralelo: el estimado es el del producto más lento. */
export const estimateMinutes = (items: OrderItem[]) =>
  Math.max(1, ...items.filter((i) => i.status !== 'cancelado').map((i) => i.prepMinutes))

export function paceOf(order: Order, items: OrderItem[], now: number) {
  // El cliente espera hasta que le entregan, no hasta que cocina termina.
  const end = isOpen(order.status) ? now : order.deliveredAt ?? order.readyAt ?? order.createdAt
  const minutes = Math.max(0, Math.floor((end - order.createdAt) / 60_000))
  const estimate = estimateMinutes(items)
  const pace: Pace = minutes >= estimate ? 'demorado' : minutes >= estimate * 0.75 ? 'proximo' : 'normal'
  return { minutes, estimate, pace }
}

const limaTime = new Intl.DateTimeFormat('en-GB', { timeZone: 'America/Lima', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' })
export function shiftStatus(user: User, now: number): 'disponible' | 'no_disponible' | 'fuera_de_turno' {
  if (user.shiftStart && user.shiftEnd) {
    const time = limaTime.format(now)
    const inside = user.shiftStart <= user.shiftEnd
      ? time >= user.shiftStart && time < user.shiftEnd
      : time >= user.shiftStart || time < user.shiftEnd // turno que cruza la medianoche
    if (!inside) return 'fuera_de_turno'
  }
  return user.available ? 'disponible' : 'no_disponible'
}

export const canUseTable = (actor: Pick<Actor, 'id' | 'role'>, table: Table, restrict: boolean) =>
  actor.role === 'admin' || (actor.role === 'mozo' && (!restrict || table.waiterId === actor.id))

export function publicView(state: State, table: Table): PublicView {
  const canOrder = state.settings[0].qrOrders
  // Sin pedidos por QR, la carta no muestra nada del consumo de la mesa.
  const attention = canOrder ? state.attentions.find((a) => a.tableId === table.id && !a.closedAt) : undefined
  const categories = state.categories.filter((c) => c.active).sort((a, b) => a.sort - b.sort)
  const visible = new Set(categories.map((c) => c.id))
  const dishes = state.dishes.filter((d) => d.active && visible.has(d.categoryId))
  const account = attention ? accountOf(state, attention.id) : null
  return {
    restaurantName: state.settings[0].restaurantName, canOrder,
    table: { name: table.name, zone: table.zone },
    categories, dishes,
    promotions: state.promotions.filter((p) => p.active && p.dishIds.some((id) => dishes.some((d) => d.id === id))),
    orders: !attention ? [] : state.orders.filter((o) => o.attentionId === attention.id).map((o) => ({
      id: o.id, number: o.number, status: o.status, createdAt: o.createdAt,
      items: account!.items.filter((i) => i.orderId === o.id)
        .map(({ id, name, qty, unitCents, notes, status, prepMinutes }) => ({ id, name, qty, unitCents, notes, status, prepMinutes })),
    })),
    totalCents: account?.totalCents ?? 0,
    paidCents: account?.paidCents ?? 0,
  }
}

export function applyPatch(state: State, patch: Patch): State {
  const next = { ...state }
  for (const entity of Object.keys(patch) as Entity[]) {
    const rows = new Map<string, { id: string }>(state[entity].map((r) => [r.id, r]))
    for (const row of patch[entity]!) rows.set(row.id, row)
    Object.assign(next, { [entity]: [...rows.values()] })
  }
  return next
}

// ───────────── Operaciones ─────────────

/** Acumula cambios sobre un estado sin modificarlo; el resultado es un parche. */
class Tx {
  readonly patch: Patch = {}
  constructor(public state: State, readonly actor: Actor, readonly now: number) {}

  find<K extends Entity>(entity: K, id: string, label: string): State[K][number] {
    const row = (this.state[entity] as { id: string }[]).find((r) => r.id === id)
    if (!row) throw new DomainError(`${label}: no existe o ya no está disponible`, 404)
    return row as State[K][number]
  }
  put<K extends Entity>(entity: K, ...rows: State[K][number][]) {
    this.state = applyPatch(this.state, { [entity]: rows } as Patch)
    const merged = new Map<string, { id: string }>((this.patch[entity] ?? []).map((r) => [r.id, r]))
    for (const row of rows) merged.set(row.id, row)
    Object.assign(this.patch, { [entity]: [...merged.values()] })
  }
  allow(...roles: Actor['role'][]) {
    if (this.actor.role !== 'admin' && !roles.includes(this.actor.role)) throw new DomainError('Tu rol no permite esta operación', 403)
  }
  log(orderId: string, itemId: string | null, fromStatus: ItemStatus | null, toStatus: ItemStatus, reason: string | null = null) {
    this.put('history', { id: crypto.randomUUID(), orderId, itemId, fromStatus, toStatus, actor: this.actor.id, reason, at: this.now })
  }
}

export function execute(state: State, cmd: Command, actor: Actor, now: number): Patch {
  const tx = new Tx(state, actor, now)
  run(tx, cmd)
  return tx.patch
}

function run(tx: Tx, cmd: Command) {
  const { actor, now } = tx
  switch (cmd.type) {
    case 'attention.open': {
      tx.allow('mozo')
      const table = usableTable(tx, cmd.tableId)
      if (openAttention(tx, table.id)) throw new DomainError(`${table.name} ya tiene una atención abierta`)
      startAttention(tx, table)
      return
    }
    case 'attention.close': {
      tx.allow('caja', 'mozo')
      const attention = activeAttention(tx, cmd.attentionId)
      const account = accountOf(tx.state, attention.id)
      if (actor.role === 'mozo') {
        assertAttentionAccess(tx, attention)
        // El mozo solo libera mesas sin consumo; el cobro es de caja.
        if (account.totalCents || account.paidCents) throw new DomainError('La cuenta tiene consumo: debe cerrarla caja', 403)
      }
      if (account.openItems) throw new DomainError(`Faltan resolver ${account.openItems} producto(s) antes de cerrar`)
      if (account.balanceCents > 0) throw new DomainError('La cuenta tiene saldo pendiente')
      if (account.balanceCents < 0) throw new DomainError('Hay un saldo a favor del cliente: registra la devolución')
      tx.put('attentions', { ...attention, closedAt: now, closedBy: actor.id })
      return
    }
    case 'order.create': {
      tx.allow('mozo', 'cliente')
      if (tx.state.orders.some((o) => o.id === cmd.id)) return // reenvío
      if (actor.role === 'cliente' && !tx.state.settings[0].qrOrders) throw new DomainError('Pide a tu mozo: los pedidos por QR están desactivados', 403)
      const table = usableTable(tx, cmd.tableId)
      let attention = openAttention(tx, table.id) ?? startAttention(tx, table)
      if (actor.role === 'cliente') {
        const waiting = tx.state.orders.filter((o) => o.attentionId === attention.id && o.origin === 'qr' && o.status === 'pendiente')
        if (waiting.length >= 5) throw new DomainError('Ya tienes 5 pedidos por atender. Espera a que cocina empiece o llama al mozo')
      } else if (actor.role === 'mozo' && !attention.waiterId) {
        attention = { ...attention, waiterId: actor.id }
        tx.put('attentions', attention)
      }
      createOrder(tx, cmd.id, attention, actor.role === 'cliente' ? 'qr' : 'mozo', cmd.items)
      return
    }
    case 'takeaway.create': {
      tx.allow('mozo', 'caja')
      if (tx.state.orders.some((o) => o.id === cmd.id)) return
      const attention: Attention = {
        id: crypto.randomUUID(), kind: 'llevar', tableId: null, waiterId: actor.role === 'mozo' ? actor.id : null,
        customerName: cmd.customerName, customerPhone: cmd.customerPhone || null,
        openedBy: actor.id, openedAt: now, closedBy: null, closedAt: null,
      }
      tx.put('attentions', attention)
      createOrder(tx, cmd.id, attention, 'llevar', cmd.items)
      return
    }
    case 'items.status':
      return moveItems(tx, cmd)
    case 'payment.add':
    case 'payment.refund': {
      tx.allow('caja')
      if (tx.state.payments.some((p) => p.id === cmd.id)) return
      const attention = activeAttention(tx, cmd.attentionId)
      const { balanceCents } = accountOf(tx.state, attention.id)
      const refund = cmd.type === 'payment.refund'
      if (cmd.amountCents > (refund ? -balanceCents : balanceCents))
        throw new DomainError(refund ? 'La devolución supera el saldo a favor' : 'El monto supera el saldo pendiente')
      tx.put('payments', {
        id: cmd.id, attentionId: attention.id, amountCents: refund ? -cmd.amountCents : cmd.amountCents,
        method: cmd.method, registeredBy: actor.id, createdAt: now,
      })
      return
    }
    case 'dish.soldOut':
      tx.allow('cocina')
      tx.put('dishes', { ...tx.find('dishes', cmd.dishId, 'Plato'), soldOut: cmd.soldOut })
      return
    case 'table.assign': {
      tx.allow()
      const table = tx.find('tables', cmd.tableId, 'Mesa')
      if (cmd.waiterId) {
        const waiter = tx.find('users', cmd.waiterId, 'Mozo')
        if (waiter.role !== 'mozo' || !waiter.active) throw new DomainError('Elige un mozo activo')
      }
      tx.put('tables', { ...table, waiterId: cmd.waiterId })
      // La responsabilidad pasa al nuevo mozo solo en lo que sigue en curso.
      const attention = openAttention(tx, table.id)
      if (!attention) return
      tx.put('attentions', { ...attention, waiterId: cmd.waiterId })
      const current = tx.state.orders.filter((o) => o.attentionId === attention.id && isOpen(o.status))
      if (current.length) tx.put('orders', ...current.map((o) => ({ ...o, waiterId: cmd.waiterId })))
      return
    }
    case 'settings.save':
      tx.allow()
      tx.put('settings', { ...tx.state.settings[0], ...(cmd.restrictTables !== undefined && { restrictTables: cmd.restrictTables }), ...(cmd.qrOrders !== undefined && { qrOrders: cmd.qrOrders }) })
      return
    case 'category.save':
      tx.allow()
      if (cmd.data.id) tx.find('categories', cmd.data.id, 'Categoría')
      tx.put('categories', { ...cmd.data, id: cmd.data.id ?? crypto.randomUUID() })
      return
    case 'dish.save':
      tx.allow()
      if (cmd.data.id) tx.find('dishes', cmd.data.id, 'Plato')
      tx.find('categories', cmd.data.categoryId, 'Categoría')
      tx.put('dishes', { ...cmd.data, id: cmd.data.id ?? crypto.randomUUID() })
      return
    case 'promotion.save':
      tx.allow()
      if (cmd.data.id) tx.find('promotions', cmd.data.id, 'Promoción')
      cmd.data.dishIds.forEach((id) => tx.find('dishes', id, 'Plato'))
      tx.put('promotions', { ...cmd.data, id: cmd.data.id ?? crypto.randomUUID() })
      return
    case 'table.save': {
      tx.allow()
      const { data } = cmd
      const previous = data.id ? tx.find('tables', data.id, 'Mesa') : null
      if (tx.state.tables.some((t) => t.id !== data.id && t.name.toLowerCase() === data.name.toLowerCase()))
        throw new DomainError(`Ya existe "${data.name}"`)
      if (previous && !data.active && openAttention(tx, previous.id)) throw new DomainError('No puedes desactivar una mesa con atención abierta')
      tx.put('tables', {
        waiterId: null, qrToken: crypto.randomUUID(), ...previous, ...data, id: previous?.id ?? crypto.randomUUID(),
      })
      return
    }
    case 'user.save': {
      tx.allow()
      const { data } = cmd
      const previous = data.id ? tx.find('users', data.id, 'Usuario') : null
      if (!previous && !cmd.password) throw new DomainError('Escribe una contraseña para el usuario nuevo')
      if (tx.state.users.some((u) => u.id !== data.id && u.username === data.username)) throw new DomainError(`El usuario "${data.username}" ya existe`)
      if (previous?.id === actor.id && (!data.active || data.role !== 'admin'))
        throw new DomainError('No puedes quitarte tu propio acceso de administrador')
      const isWaiter = data.role === 'mozo'
      if (isWaiter && (!data.shiftType || !data.shiftStart || !data.shiftEnd)) throw new DomainError('Completa la jornada y el horario del mozo')
      if (isWaiter && data.shiftStart === data.shiftEnd) throw new DomainError('La entrada y la salida no pueden ser iguales')
      if (previous?.role === 'mozo' && (!isWaiter || !data.active)) {
        if (tx.state.attentions.some((a) => !a.closedAt && a.tableId && a.waiterId === previous.id))
          throw new DomainError('Este mozo tiene mesas en atención: reasígnalas primero')
        const assigned = tx.state.tables.filter((t) => t.waiterId === previous.id)
        if (assigned.length) tx.put('tables', ...assigned.map((t) => ({ ...t, waiterId: null })))
      }
      tx.put('users', {
        ...data, id: previous?.id ?? crypto.randomUUID(),
        ...(isWaiter ? {} : { shiftType: null, shiftStart: null, shiftEnd: null, available: true }),
      })
    }
  }
}

const openAttention = (tx: Tx, tableId: string) => tx.state.attentions.find((a) => a.tableId === tableId && !a.closedAt)

function activeAttention(tx: Tx, id: string) {
  const attention = tx.find('attentions', id, 'Cuenta')
  if (attention.closedAt) throw new DomainError('Esta cuenta ya está cerrada')
  return attention
}

function usableTable(tx: Tx, tableId: string) {
  const table = tx.find('tables', tableId, 'Mesa')
  if (!table.active) throw new DomainError(`${table.name} está desactivada`)
  const allowed = tx.actor.role === 'cliente' ? tx.actor.tableId === table.id : canUseTable(tx.actor, table, tx.state.settings[0].restrictTables)
  if (!allowed) throw new DomainError(`${table.name} no está asignada a ti`, 403)
  return table
}

function assertAttentionAccess(tx: Tx, attention: Attention) {
  if (tx.actor.role === 'mozo' && attention.tableId) usableTable(tx, attention.tableId)
}

function startAttention(tx: Tx, table: Table): Attention {
  const { actor, now, state } = tx
  const restrict = state.settings[0].restrictTables
  const attention: Attention = {
    id: crypto.randomUUID(), kind: 'mesa', tableId: table.id,
    // Sin restricción, responde quien abre la mesa; con ella, el mozo asignado.
    waiterId: actor.role === 'mozo' ? actor.id : restrict ? table.waiterId : null,
    customerName: null, customerPhone: null, openedBy: actor.role === 'cliente' ? CLIENT_ID : actor.id,
    openedAt: now, closedBy: null, closedAt: null,
  }
  tx.put('attentions', attention)
  return attention
}

function createOrder(tx: Tx, id: string, attention: Attention, origin: Order['origin'], lines: { dishId: string; qty: number; notes: string }[]) {
  const settings = tx.state.settings[0]
  const number = settings.lastOrderNumber + 1
  const items = lines.map((line): OrderItem => {
    const dish = tx.find('dishes', line.dishId, 'Plato')
    const category = tx.find('categories', dish.categoryId, 'Categoría')
    if (!dish.active || !category.active) throw new DomainError(`${dish.name} ya no está en la carta`)
    if (dish.soldOut) throw new DomainError(`${dish.name} está agotado`)
    return {
      id: crypto.randomUUID(), orderId: id, dishId: dish.id, name: dish.name, unitCents: priceOf(dish, tx.state.promotions),
      qty: line.qty, notes: line.notes, prepMinutes: dish.prepMinutes, status: 'pendiente', reason: null, deliveredBy: null, cancelledBy: null,
    }
  })
  tx.put('settings', { ...settings, lastOrderNumber: number })
  tx.put('orders', {
    id, number, attentionId: attention.id, origin, status: 'pendiente', createdBy: tx.actor.id, waiterId: attention.waiterId,
    createdAt: tx.now, startedAt: null, readyAt: null, deliveredAt: null, deliveredBy: null, cancelledBy: null,
  })
  tx.put('orderItems', ...items)
  tx.log(id, null, null, 'pendiente')
}

function moveItems(tx: Tx, cmd: Extract<Command, { type: 'items.status' }>) {
  const { actor, now } = tx
  const { to } = cmd
  const order = tx.find('orders', cmd.orderId, 'Pedido')
  const attention = activeAttention(tx, order.attentionId)
  if (to === 'en_preparacion' || to === 'listo') tx.allow('cocina')
  else if (to === 'cancelado') tx.allow('mozo', 'caja', 'cocina')
  else tx.allow('mozo', ...(attention.kind === 'llevar' ? ['caja' as const] : []))
  assertAttentionAccess(tx, attention)

  const needsReason = to === 'cancelado' || to === 'no_entregado'
  if (needsReason && !cmd.reason) throw new DomainError('Indica el motivo')
  const reason = needsReason ? cmd.reason : null

  const requested = [...new Set(cmd.itemIds)].map((id) => tx.find('orderItems', id, 'Producto'))
  if (requested.some((i) => i.orderId !== order.id)) throw new DomainError('El producto no pertenece a este pedido')
  const movable = requested.filter((i) => canMove(i.status, to))
  // Si otra persona canceló un producto en ese instante, el resto avanza igual.
  // Cancelar o marcar no entregado sí exige que nada haya cambiado.
  const stale = requested.find((i) => !movable.includes(i))
  if (stale && (needsReason || !movable.length)) throw new DomainError(`${stale.name} ya cambió de estado. Revisa el pedido`)

  for (const item of movable) {
    tx.put('orderItems', {
      ...item, status: to, reason,
      deliveredBy: to === 'entregado' ? actor.id : null, cancelledBy: needsReason ? actor.id : null,
    })
    tx.log(order.id, item.id, item.status, to, reason)
  }

  const status = deriveOrderStatus(tx.state.orderItems.filter((i) => i.orderId === order.id).map((i) => i.status))
  const kitchenStarted = to === 'en_preparacion' || to === 'listo'
  const next: Order = {
    ...order, status,
    startedAt: order.startedAt ?? (kitchenStarted ? now : null),
    readyAt: order.readyAt ?? (status === 'listo' || status === 'entregado' ? now : null),
    deliveredAt: status === 'entregado' ? now : order.deliveredAt,
    deliveredBy: to === 'entregado' ? actor.id : order.deliveredBy,
    cancelledBy: status === 'cancelado' ? actor.id : order.cancelledBy,
  }
  tx.put('orders', next)
  if (status !== order.status) tx.log(order.id, null, order.status, status, reason)
  // Al entregar sin mozo responsable (pedido QR en mesa libre), responde quien entrega.
  if (to === 'entregado' && actor.role === 'mozo' && attention.kind === 'mesa' && !attention.waiterId) {
    tx.put('attentions', { ...attention, waiterId: actor.id })
    tx.put('orders', { ...next, waiterId: actor.id })
  }
}
