import type { Attention, HistoryEntry, ItemStatus, Order, OrderItem, State } from './types'

/**
 * Fuente única de datos de demostración. El servidor la usa para llenar D1 la
 * primera vez y al reiniciar la demo. Las horas son relativas a `now` para que
 * siempre haya pedidos normales, próximos a demorarse y demorados.
 */
export function createInitialData(now: number): State {
  const ago = (minutes: number) => now - minutes * 60_000

  const state: State = {
    settings: [{ id: 'main', restaurantName: 'Sazón de Barrio', restrictTables: true, qrOrders: false, lastOrderNumber: 0 }],
    users: [
      { id: 'u-admin', username: 'rosa', name: 'Rosa Medina', role: 'admin', active: true, shiftType: null, shiftStart: null, shiftEnd: null, available: true },
      { id: 'u-mozo1', username: 'luis', name: 'Luis Quispe', role: 'mozo', active: true, shiftType: 'completo', shiftStart: '08:00', shiftEnd: '17:00', available: true },
      { id: 'u-mozo2', username: 'carla', name: 'Carla Rojas', role: 'mozo', active: true, shiftType: 'medio', shiftStart: '12:00', shiftEnd: '16:00', available: true },
      { id: 'u-mozo3', username: 'diego', name: 'Diego Salas', role: 'mozo', active: true, shiftType: 'medio', shiftStart: '17:00', shiftEnd: '21:00', available: true },
      { id: 'u-caja', username: 'elena', name: 'Elena Torres', role: 'caja', active: true, shiftType: null, shiftStart: null, shiftEnd: null, available: true },
      { id: 'u-cocina', username: 'marco', name: 'Marco Huamán', role: 'cocina', active: true, shiftType: null, shiftStart: null, shiftEnd: null, available: true },
    ],
    tables: [
      ['1', 'Salón', 4, 'u-mozo1'], ['2', 'Salón', 4, 'u-mozo1'], ['3', 'Salón', 2, 'u-mozo1'], ['4', 'Salón', 6, 'u-mozo2'],
      ['5', 'Salón', 4, 'u-mozo2'], ['6', 'Terraza', 2, 'u-mozo2'], ['7', 'Terraza', 4, 'u-mozo3'], ['8', 'Terraza', 4, 'u-mozo3'],
      ['9', 'Terraza', 8, null],
    ].map(([n, zone, capacity, waiterId]) => ({
      id: `t-${n}`, name: `Mesa ${n}`, zone: zone as string, capacity: capacity as number,
      active: true, waiterId: waiterId as string | null, qrToken: `demo-mesa-${n}`,
    })),
    categories: [
      { id: 'c-entradas', name: 'Entradas', sort: 1, active: true },
      { id: 'c-fondos', name: 'Platos de fondo', sort: 2, active: true },
      { id: 'c-bebidas', name: 'Bebidas', sort: 3, active: true },
      { id: 'c-postres', name: 'Postres', sort: 4, active: true },
    ],
    dishes: ([
      ['ceviche', 'c-entradas', 'Ceviche clásico', 'Pescado fresco en limón, con choclo y camote.', 3200, 12],
      ['causa', 'c-entradas', 'Causa limeña', 'Papa amarilla, ají, pollo y palta.', 1800, 8],
      ['papa-huancaina', 'c-entradas', 'Papa a la huancaína', 'Papa sancochada con crema de ají amarillo.', 1500, 6],
      ['anticuchos', 'c-entradas', 'Anticuchos', 'Corazón de res a la parrilla, con papa y choclo.', 2400, 14],
      ['lomo-saltado', 'c-fondos', 'Lomo saltado', 'Lomo al wok con cebolla, tomate, papas fritas y arroz.', 3600, 15],
      ['pollo-brasa', 'c-fondos', 'Pollo a la brasa', 'Un cuarto de pollo con papas fritas y ensalada.', 2600, 25],
      ['aji-gallina', 'c-fondos', 'Ají de gallina', 'Gallina deshilachada en crema de ají amarillo.', 2800, 12],
      ['arroz-chaufa', 'c-fondos', 'Arroz chaufa', 'Arroz salteado con pollo, huevo y cebolla china.', 2500, 12],
      ['tallarines', 'c-fondos', 'Tallarines verdes', 'Salsa de albahaca y espinaca con queso fresco.', 2700, 16],
      ['limonada', 'c-bebidas', 'Limonada', 'Vaso de limonada fresca.', 900, 5],
      ['chicha', 'c-bebidas', 'Chicha morada', 'Maíz morado, piña, canela y clavo.', 900, 3],
      ['maracuya', 'c-bebidas', 'Jugo de maracuyá', 'Maracuyá natural, poca azúcar.', 1000, 5],
      ['suspiro', 'c-postres', 'Suspiro a la limeña', 'Manjar de yemas con merengue al oporto.', 1400, 8],
      ['picarones', 'c-postres', 'Picarones', 'Aros de zapallo y camote con miel de chancaca.', 1600, 8],
    ] as const).map(([id, categoryId, name, description, priceCents, prepMinutes]) => ({
      id: `d-${id}`, categoryId, name, description, priceCents, prepMinutes,
      image: `/platos/${id}.webp`, active: true, soldOut: id === 'picarones',
    })),
    promotions: [
      { id: 'p-criollo', name: 'Almuerzo criollo', description: '15% menos en ají de gallina y causa limeña.', discountPct: 15, dishIds: ['d-aji-gallina', 'd-causa'], active: true },
      { id: 'p-bebidas', name: 'Hora fresca', description: '20% menos en chicha morada y limonada.', discountPct: 20, dishIds: ['d-chicha', 'd-limonada'], active: false },
    ],
    attentions: [], orders: [], orderItems: [], payments: [], history: [],
  }

  const attention = (id: string, data: Partial<Attention>) =>
    state.attentions.push({
      id, kind: 'mesa', tableId: null, waiterId: null, customerName: null, customerPhone: null,
      openedBy: 'u-mozo1', openedAt: now, closedBy: null, closedAt: null, ...data,
    })

  type Line = [dish: string, qty: number, status: ItemStatus, notes?: string, reason?: string]
  const order = (data: Partial<Order> & Pick<Order, 'attentionId' | 'status' | 'createdAt'>, lines: Line[]) => {
    const settings = state.settings[0]
    const number = ++settings.lastOrderNumber
    const id = `o-${number}`
    const row: Order = {
      id, number, origin: 'mozo', createdBy: 'u-mozo1', waiterId: null,
      startedAt: null, readyAt: null, deliveredAt: null, deliveredBy: null, cancelledBy: null, ...data,
    }
    state.orders.push(row)
    const log = (itemId: string | null, fromStatus: ItemStatus | null, toStatus: ItemStatus, actor: string, at: number, reason: string | null = null) =>
      state.history.push({ id: `h-${state.history.length + 1}`, orderId: id, itemId, fromStatus, toStatus, actor, reason, at } satisfies HistoryEntry)
    log(null, null, 'pendiente', row.createdBy, row.createdAt)
    if (row.startedAt) log(null, 'pendiente', 'en_preparacion', 'u-cocina', row.startedAt)
    if (row.readyAt) log(null, 'en_preparacion', 'listo', 'u-cocina', row.readyAt)
    if (row.deliveredAt) log(null, 'listo', 'entregado', row.deliveredBy!, row.deliveredAt)
    lines.forEach(([dishId, qty, status, notes = '', reason], index) => {
      const dish = state.dishes.find((d) => d.id === `d-${dishId}`)!
      const item: OrderItem = {
        id: `${id}-${index + 1}`, orderId: id, dishId: dish.id, name: dish.name,
        unitCents: priceWithPromo(dish.id, dish.priceCents), qty, notes, prepMinutes: dish.prepMinutes, status,
        reason: reason ?? null,
        deliveredBy: status === 'entregado' ? row.deliveredBy : null,
        cancelledBy: status === 'cancelado' ? row.createdBy : null,
      }
      state.orderItems.push(item)
      if (status === 'cancelado') log(item.id, 'pendiente', 'cancelado', row.createdBy, row.createdAt + 60_000, reason)
    })
  }
  const priceWithPromo = (dishId: string, cents: number) => {
    const promo = state.promotions.find((p) => p.active && p.dishIds.includes(dishId))
    return promo ? Math.round((cents * (100 - promo.discountPct)) / 100) : cents
  }

  // Mesa 1: ya comió, con pago parcial y un postre pendiente.
  attention('a-1', { tableId: 't-1', waiterId: 'u-mozo1', openedAt: ago(58) })
  order({ attentionId: 'a-1', status: 'entregado', waiterId: 'u-mozo1', createdAt: ago(55), startedAt: ago(53), readyAt: ago(38), deliveredAt: ago(36), deliveredBy: 'u-mozo1' },
    [['lomo-saltado', 2, 'entregado', 'Uno sin cebolla'], ['chicha', 2, 'entregado'], ['anticuchos', 1, 'cancelado', '', 'El cliente cambió de opinión']])
  state.payments.push({ id: 'pay-1', attentionId: 'a-1', amountCents: 4000, method: 'billetera', registeredBy: 'u-caja', createdAt: ago(10) })
  order({ attentionId: 'a-1', status: 'pendiente', waiterId: 'u-mozo1', createdAt: ago(2) }, [['suspiro', 2, 'pendiente']])

  // Mesa 2: demorado en cocina.
  attention('a-2', { tableId: 't-2', waiterId: 'u-mozo1', openedAt: ago(34) })
  order({ attentionId: 'a-2', status: 'en_preparacion', waiterId: 'u-mozo1', createdAt: ago(31), startedAt: ago(28) },
    [['pollo-brasa', 2, 'en_preparacion', 'Papas bien crocantes'], ['limonada', 2, 'listo']])

  // Mesa 4: todo listo, esperando al mozo.
  attention('a-4', { tableId: 't-4', waiterId: 'u-mozo2', openedAt: ago(20), openedBy: 'u-mozo2' })
  order({ attentionId: 'a-4', status: 'listo', createdBy: 'u-mozo2', waiterId: 'u-mozo2', createdAt: ago(13), startedAt: ago(12), readyAt: ago(1) },
    [['ceviche', 1, 'listo', 'Poco picante'], ['aji-gallina', 2, 'listo'], ['maracuya', 3, 'listo']])

  // Para llevar: próximo a demorarse.
  attention('a-l1', { kind: 'llevar', customerName: 'Andrea Paredes', customerPhone: '987 654 321', openedBy: 'u-caja', openedAt: ago(10) })
  order({ attentionId: 'a-l1', status: 'en_preparacion', origin: 'llevar', createdBy: 'u-caja', createdAt: ago(10), startedAt: ago(8) },
    [['arroz-chaufa', 2, 'en_preparacion', 'Sin sillao extra']])

  // Cuenta ya cerrada: alimenta las ventas del panel.
  attention('a-5', { tableId: 't-5', waiterId: 'u-mozo2', openedBy: 'u-mozo2', openedAt: ago(110), closedAt: ago(52), closedBy: 'u-caja' })
  order({ attentionId: 'a-5', status: 'entregado', createdBy: 'u-mozo2', waiterId: 'u-mozo2', createdAt: ago(106), startedAt: ago(104), readyAt: ago(90), deliveredAt: ago(88), deliveredBy: 'u-mozo2' },
    [['lomo-saltado', 1, 'entregado'], ['tallarines', 1, 'entregado'], ['limonada', 2, 'entregado']])
  state.payments.push({ id: 'pay-2', attentionId: 'a-5', amountCents: 8100, method: 'tarjeta', registeredBy: 'u-caja', createdAt: ago(53) })

  return state
}
