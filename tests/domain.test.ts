import { beforeEach, describe, expect, it } from 'vitest'
import { commandSchema, type CommandInput } from '../src/shared/commands'
import { createInitialData } from '../src/shared/data'
import { accountOf, applyPatch, deriveOrderStatus, execute, paceOf, publicView, shiftStatus } from '../src/shared/domain'
import type { Actor, State } from '../src/shared/types'

const NOW = Date.parse('2026-12-08T18:00:00Z') // 13:00 en Lima
const admin: Actor = { id: 'u-admin', role: 'admin' }
const luis: Actor = { id: 'u-mozo1', role: 'mozo' }
const carla: Actor = { id: 'u-mozo2', role: 'mozo' }
const caja: Actor = { id: 'u-caja', role: 'caja' }
const cocina: Actor = { id: 'u-cocina', role: 'cocina' }
const cliente = (tableId: string): Actor => ({ id: 'cliente', role: 'cliente', tableId })

let state: State
const run = (actor: Actor, cmd: CommandInput, at = NOW) => { state = applyPatch(state, execute(state, commandSchema.parse(cmd), actor, at)) }
const uuid = () => crypto.randomUUID()
const order = (actor: Actor, tableId: string, ...dishes: string[]) => {
  const id = uuid()
  run(actor, { type: 'order.create', id, tableId, items: dishes.map((dishId) => ({ dishId, qty: 1 })) })
  return id
}
const items = (orderId: string) => state.orderItems.filter((i) => i.orderId === orderId)
const move = (actor: Actor, orderId: string, to: 'en_preparacion' | 'listo' | 'entregado' | 'cancelado' | 'no_entregado', which = items(orderId), reason = '') =>
  run(actor, { type: 'items.status', orderId, itemIds: which.map((i) => i.id), to, reason })
const find = (orderId: string) => state.orders.find((o) => o.id === orderId)!
const attentionAt = (tableId: string) => state.attentions.find((a) => a.tableId === tableId && !a.closedAt)

beforeEach(() => { state = createInitialData(NOW) })

describe('datos iniciales', () => {
  it('guardan el mismo estado que se deduce de los productos', () => {
    for (const o of state.orders) expect([o.number, o.status]).toEqual([o.number, deriveOrderStatus(items(o.id).map((i) => i.status))])
  })
  it('dejan en cero la cuenta que figura cerrada', () => expect(accountOf(state, 'a-5').balanceCents).toBe(0))
})

describe('flujo completo', () => {
  it('va de mesa libre a mesa libre, con pedidos por QR activados', () => {
    run(admin, { type: 'settings.save', qrOrders: true })
    run(luis, { type: 'attention.open', tableId: 't-3' })
    const attention = attentionAt('t-3')!
    const id = order(cliente('t-3'), 't-3', 'd-lomo-saltado', 'd-chicha')
    expect(find(id)).toMatchObject({ origin: 'qr', createdBy: 'cliente', waiterId: 'u-mozo1', status: 'pendiente' })
    move(cocina, id, 'en_preparacion')
    move(cocina, id, 'listo', [items(id)[0]])
    expect(find(id).status).toBe('en_preparacion')
    move(cocina, id, 'listo', [items(id)[1]])
    expect(find(id).status).toBe('listo')
    move(luis, id, 'entregado')
    expect(find(id)).toMatchObject({ status: 'entregado', deliveredBy: 'u-mozo1' })
    const extra = order(luis, 't-3', 'd-suspiro')
    move(cocina, extra, 'listo'); move(luis, extra, 'entregado')
    expect(accountOf(state, attention.id).totalCents).toBe(3600 + 900 + 1400)
    run(caja, { type: 'payment.add', id: uuid(), attentionId: attention.id, amountCents: 2000, method: 'efectivo' })
    expect(() => run(caja, { type: 'attention.close', attentionId: attention.id })).toThrow('saldo pendiente')
    run(caja, { type: 'payment.add', id: uuid(), attentionId: attention.id, amountCents: 3900, method: 'tarjeta' })
    run(caja, { type: 'attention.close', attentionId: attention.id })
    expect(attentionAt('t-3')).toBeUndefined()
  })
})

describe('pedidos', () => {
  it('pasa a listo cuando lo que faltaba se cancela', () => {
    const id = order(luis, 't-3', 'd-lomo-saltado', 'd-chicha')
    move(cocina, id, 'listo', [items(id)[0]])
    move(luis, id, 'cancelado', [items(id)[1]], 'Se acabó')
    expect(find(id).status).toBe('listo')
  })
  it('exige motivo y conserva lo cancelado', () => {
    const id = order(luis, 't-3', 'd-causa')
    expect(() => move(luis, id, 'cancelado')).toThrow('motivo')
    move(luis, id, 'cancelado', items(id), 'Error al pedir')
    expect(find(id)).toMatchObject({ status: 'cancelado', cancelledBy: 'u-mozo1' })
    expect(items(id)[0].reason).toBe('Error al pedir')
    expect(state.history.some((h) => h.orderId === id && h.toStatus === 'cancelado' && h.reason === 'Error al pedir')).toBe(true)
  })
  it('avanza con el resto si un producto se canceló en ese instante', () => {
    const id = order(luis, 't-3', 'd-causa', 'd-ceviche')
    const seenByKitchen = items(id)
    move(luis, id, 'cancelado', [items(id)[0]], 'Cambio')
    move(cocina, id, 'en_preparacion', seenByKitchen)
    expect(items(id).map((i) => i.status)).toEqual(['cancelado', 'en_preparacion'])
    expect(() => move(luis, id, 'cancelado', seenByKitchen, 'Otra vez')).toThrow('ya cambió')
    expect(() => move(cocina, id, 'listo', [seenByKitchen[0]])).toThrow('ya cambió')
  })
  it('no cobra lo no entregado', () => {
    const id = order(luis, 't-3', 'd-causa', 'd-ceviche')
    move(cocina, id, 'listo')
    move(luis, id, 'no_entregado', [items(id)[0]], 'Se cayó')
    move(luis, id, 'entregado', [items(id)[1]])
    expect(find(id).status).toBe('entregado')
    expect(accountOf(state, attentionAt('t-3')!.id).totalCents).toBe(3200)
  })
  it('no se duplica al reenviar', () => {
    const cmd: CommandInput = { type: 'order.create', id: uuid(), tableId: 't-3', items: [{ dishId: 'd-causa', qty: 1 }] }
    run(luis, cmd); const count = state.orders.length
    run(luis, cmd)
    expect(state.orders.length).toBe(count)
  })
  it('rechaza agotados y desactivados', () => {
    expect(() => order(luis, 't-3', 'd-picarones')).toThrow('agotado')
    const dish = state.dishes.find((d) => d.id === 'd-causa')!
    run(admin, { type: 'dish.save', data: { ...dish, active: false } })
    expect(() => order(luis, 't-3', 'd-causa')).toThrow('carta')
    expect(publicView(state, state.tables[0]).dishes.some((d) => d.id === 'd-causa')).toBe(false)
  })
  it('aplica la promoción y mantiene el precio ya pedido', () => {
    const id = order(luis, 't-3', 'd-causa')
    expect(items(id)[0].unitCents).toBe(1530)
    run(admin, { type: 'promotion.save', data: { ...state.promotions[0], active: false } })
    expect(items(id)[0].unitCents).toBe(1530)
    expect(items(order(luis, 't-3', 'd-causa'))[0].unitCents).toBe(1800)
  })
  it('para llevar llega a cocina y caja puede entregarlo', () => {
    const id = uuid()
    run(caja, { type: 'takeaway.create', id, customerName: 'Ana', items: [{ dishId: 'd-causa', qty: 2 }] })
    move(cocina, id, 'listo'); move(caja, id, 'entregado')
    expect(find(id)).toMatchObject({ origin: 'llevar', deliveredBy: 'u-caja', waiterId: null })
  })
})

describe('caja', () => {
  it('rechaza cobrar de más y no repite un pago reenviado', () => {
    const id = order(luis, 't-3', 'd-ceviche'); const attentionId = attentionAt('t-3')!.id
    expect(find(id).status).toBe('pendiente')
    expect(() => run(caja, { type: 'payment.add', id: uuid(), attentionId, amountCents: 3201, method: 'efectivo' })).toThrow('supera')
    const pay: CommandInput = { type: 'payment.add', id: uuid(), attentionId, amountCents: 1000, method: 'efectivo' }
    run(caja, pay); run(caja, pay)
    expect(accountOf(state, attentionId).paidCents).toBe(1000)
  })
  it('pide devolución si se cancela algo ya pagado', () => {
    const id = order(luis, 't-3', 'd-ceviche'); const attentionId = attentionAt('t-3')!.id
    run(caja, { type: 'payment.add', id: uuid(), attentionId, amountCents: 3200, method: 'efectivo' })
    expect(() => run(caja, { type: 'attention.close', attentionId })).toThrow('Faltan resolver')
    move(caja, id, 'cancelado', items(id), 'Sin insumos')
    expect(() => run(caja, { type: 'attention.close', attentionId })).toThrow('devolución')
    run(caja, { type: 'payment.refund', id: uuid(), attentionId, amountCents: 3200, method: 'efectivo' })
    run(caja, { type: 'attention.close', attentionId })
    expect(attentionAt('t-3')).toBeUndefined()
  })
})

describe('permisos y asignación', () => {
  it('por defecto el QR solo muestra la carta', () => {
    const view = publicView(state, state.tables[0])
    expect(view).toMatchObject({ canOrder: false, orders: [], totalCents: 0 })
    expect(view.dishes.length).toBeGreaterThan(0)
    expect(() => order(cliente('t-1'), 't-1', 'd-causa')).toThrow('desactivados')
  })
  it('exige usuario único y contraseña al crear, y no la guarda en el estado', () => {
    const data = { username: 'sofia', name: 'Sofía', role: 'caja' as const, active: true, shiftType: null, shiftStart: null, shiftEnd: null, available: true }
    expect(() => run(admin, { type: 'user.save', data })).toThrow('contraseña')
    expect(() => run(admin, { type: 'user.save', data: { ...data, username: 'LUIS' }, password: 'secreta-123' })).toThrow('ya existe')
    run(admin, { type: 'user.save', data, password: 'secreta-123' })
    expect(JSON.stringify(state)).not.toContain('secreta-123')
  })
  it('limita al mozo a sus mesas solo si la restricción está activa', () => {
    expect(() => order(carla, 't-3', 'd-causa')).toThrow('no está asignada')
    run(admin, { type: 'settings.save', restrictTables: false })
    expect(find(order(carla, 't-3', 'd-causa')).waiterId).toBe('u-mozo2')
  })
  it('reasignar traslada solo los pedidos en curso', () => {
    run(admin, { type: 'table.assign', tableId: 't-1', waiterId: 'u-mozo2' })
    const [done, current] = state.orders.filter((o) => o.attentionId === 'a-1')
    expect([done.waiterId, current.waiterId]).toEqual(['u-mozo1', 'u-mozo2'])
    expect(attentionAt('t-1')!.waiterId).toBe('u-mozo2')
  })
  it('separa las funciones por rol', () => {
    run(admin, { type: 'settings.save', qrOrders: true })
    const id = order(luis, 't-3', 'd-causa')
    expect(() => move(luis, id, 'listo')).toThrow('rol')
    expect(() => run(luis, { type: 'payment.add', id: uuid(), attentionId: 'a-1', amountCents: 100, method: 'efectivo' })).toThrow('rol')
    expect(() => run(cocina, { type: 'settings.save', restrictTables: false })).toThrow('rol')
    expect(() => order(cliente('t-1'), 't-2', 'd-causa')).toThrow('no está asignada')
  })
  it('no desactiva mozos ni mesas en atención', () => {
    const user = state.users.find((u) => u.id === 'u-mozo1')!
    expect(() => run(admin, { type: 'user.save', data: { ...user, active: false } })).toThrow('reasígnalas')
    expect(() => run(admin, { type: 'table.save', data: { ...state.tables[0], active: false } })).toThrow('atención abierta')
  })
})

describe('tiempos y turnos', () => {
  it('clasifica el avance del pedido', () => {
    const id = order(luis, 't-3', 'd-lomo-saltado') // 15 min
    const at = (m: number) => paceOf(find(id), items(id), NOW + m * 60_000).pace
    expect([at(0), at(11), at(12), at(15)]).toEqual(['normal', 'normal', 'proximo', 'demorado'])
  })
  it('usa la hora de Lima y admite turnos de noche', () => {
    const [, full, , night] = state.users
    expect(shiftStatus(full, NOW)).toBe('disponible')
    expect(shiftStatus(night, NOW)).toBe('fuera_de_turno')
    expect(shiftStatus({ ...full, available: false }, NOW)).toBe('no_disponible')
    expect(shiftStatus({ ...night, shiftStart: '20:00', shiftEnd: '02:00' }, Date.parse('2026-12-08T06:00:00Z'))).toBe('disponible')
  })
})
