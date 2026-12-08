export type Role = 'admin' | 'mozo' | 'caja' | 'cocina'
export type ItemStatus = 'pendiente' | 'en_preparacion' | 'listo' | 'entregado' | 'cancelado' | 'no_entregado'
export type PaymentMethod = 'efectivo' | 'tarjeta' | 'transferencia' | 'billetera'

export interface Settings { id: string; restaurantName: string; restrictTables: boolean; qrOrders: boolean; lastOrderNumber: number }
export interface User {
  id: string; username: string; name: string; role: Role; active: boolean
  shiftType: 'completo' | 'medio' | null; shiftStart: string | null; shiftEnd: string | null; available: boolean
}
export interface Table {
  id: string; name: string; zone: string; capacity: number; active: boolean
  waiterId: string | null; qrToken: string
}
export interface Category { id: string; name: string; sort: number; active: boolean }
export interface Dish {
  id: string; categoryId: string; name: string; description: string; priceCents: number
  prepMinutes: number; image: string | null; active: boolean; soldOut: boolean
}
export interface Promotion {
  id: string; name: string; description: string; discountPct: number; dishIds: string[]; active: boolean
}
/** Visita de una mesa o pedido para llevar. Cada atención tiene una sola cuenta. */
export interface Attention {
  id: string; kind: 'mesa' | 'llevar'; tableId: string | null; waiterId: string | null
  customerName: string | null; customerPhone: string | null
  openedBy: string; openedAt: number; closedBy: string | null; closedAt: number | null
}
export interface Order {
  id: string; number: number; attentionId: string; origin: 'mozo' | 'qr' | 'llevar'; status: ItemStatus
  createdBy: string; waiterId: string | null
  createdAt: number; startedAt: number | null; readyAt: number | null
  deliveredAt: number | null; deliveredBy: string | null; cancelledBy: string | null
}
export interface OrderItem {
  id: string; orderId: string; dishId: string; name: string; unitCents: number; qty: number
  notes: string; prepMinutes: number; status: ItemStatus; reason: string | null
  deliveredBy: string | null; cancelledBy: string | null
}
export interface Payment {
  id: string; attentionId: string; amountCents: number; method: PaymentMethod
  registeredBy: string; createdAt: number
}
export interface HistoryEntry {
  id: string; orderId: string; itemId: string | null; fromStatus: ItemStatus | null; toStatus: ItemStatus
  actor: string; reason: string | null; at: number
}

/** El orden respeta las claves foráneas: primero se insertan los padres. */
export interface State {
  settings: Settings[]
  users: User[]
  tables: Table[]
  categories: Category[]
  dishes: Dish[]
  promotions: Promotion[]
  attentions: Attention[]
  orders: Order[]
  orderItems: OrderItem[]
  payments: Payment[]
  history: HistoryEntry[]
}
export type Entity = keyof State
export type Patch = { [K in Entity]?: State[K] }

/** Identificador que se guarda como autor cuando el pedido llega por QR. */
export const CLIENT_ID = 'cliente'
export interface Actor { id: string; role: Role | 'cliente'; tableId?: string }

export interface PublicView {
  restaurantName: string
  /** Si es falso, el cliente solo consulta la carta. */
  canOrder: boolean
  table: { name: string; zone: string }
  categories: Category[]
  dishes: Dish[]
  promotions: Promotion[]
  orders: (Pick<Order, 'id' | 'number' | 'status' | 'createdAt'> & {
    items: Pick<OrderItem, 'id' | 'name' | 'qty' | 'unitCents' | 'notes' | 'status' | 'prepMinutes'>[]
  })[]
  totalCents: number
  paidCents: number
}
