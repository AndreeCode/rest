import { createInitialData } from '../shared/data'
import type { Entity, Patch, State } from '../shared/types'

/** Columnas de cada entidad, en orden de claves foráneas. */
const COLUMNS: { [K in Entity]: (keyof State[K][number] & string)[] } = {
  settings: ['id', 'restaurantName', 'restrictTables', 'qrOrders', 'lastOrderNumber'],
  users: ['id', 'username', 'name', 'role', 'active', 'shiftType', 'shiftStart', 'shiftEnd', 'available'],
  tables: ['id', 'name', 'zone', 'capacity', 'active', 'waiterId', 'qrToken'],
  categories: ['id', 'name', 'sort', 'active'],
  dishes: ['id', 'categoryId', 'name', 'description', 'priceCents', 'prepMinutes', 'image', 'active', 'soldOut'],
  promotions: ['id', 'name', 'description', 'discountPct', 'dishIds', 'active'],
  attentions: ['id', 'kind', 'tableId', 'waiterId', 'customerName', 'customerPhone', 'openedBy', 'openedAt', 'closedBy', 'closedAt'],
  orders: ['id', 'number', 'attentionId', 'origin', 'status', 'createdBy', 'waiterId', 'createdAt', 'startedAt', 'readyAt', 'deliveredAt', 'deliveredBy', 'cancelledBy'],
  orderItems: ['id', 'orderId', 'dishId', 'name', 'unitCents', 'qty', 'notes', 'prepMinutes', 'status', 'reason', 'deliveredBy', 'cancelledBy'],
  payments: ['id', 'attentionId', 'amountCents', 'method', 'registeredBy', 'createdAt'],
  history: ['id', 'orderId', 'itemId', 'fromStatus', 'toStatus', 'actor', 'reason', 'at'],
}
const ENTITIES = Object.keys(COLUMNS) as Entity[]
const BOOLEANS = new Set(['active', 'available', 'restrictTables', 'qrOrders', 'soldOut'])
const snake = (s: string) => s.replace(/[A-Z]/g, (c) => `_${c.toLowerCase()}`)

function fromRow(entity: Entity, row: Record<string, unknown>) {
  return Object.fromEntries(COLUMNS[entity].map((key) => {
    const value = row[snake(key)]
    return [key, BOOLEANS.has(key) ? value === 1 : key === 'dishIds' ? JSON.parse(value as string) : value]
  }))
}

/**
 * Una sentencia por entidad, con las filas como un único parámetro JSON. Así un
 * pedido grande no choca con los límites de consultas por invocación del plan gratuito.
 */
function writes(db: D1Database, patch: Patch, existing: State | null) {
  const statements: D1PreparedStatement[] = []
  for (const entity of ENTITIES) {
    const rows = patch[entity] as { id: string }[] | undefined
    if (!rows?.length) continue
    const keys = COLUMNS[entity] as string[]
    const known = new Set(existing?.[entity].map((r) => r.id))
    const insert = `INSERT INTO ${snake(entity)} (${keys.map(snake).join(', ')})
      SELECT ${keys.map((k) => `json_extract(value, '$.${k}')`).join(', ')} FROM json_each(?1) WHERE true`
    const upsert = `${insert} ON CONFLICT(id) DO UPDATE SET ${keys.slice(1).map((k) => `${snake(k)} = excluded.${snake(k)}`).join(', ')}`
    const fresh = rows.filter((r) => !known.has(r.id))
    const changed = rows.filter((r) => known.has(r.id))
    // Lo nuevo usa INSERT simple: un id repetido falla en vez de pisar historia.
    if (fresh.length) statements.push(db.prepare(insert).bind(JSON.stringify(fresh)))
    if (changed.length) statements.push(db.prepare(upsert).bind(JSON.stringify(changed)))
  }
  return statements
}

/** `batch` es una transacción: se guarda todo el parche o nada. */
export const savePatch = (db: D1Database, patch: Patch, existing: State, extra: D1PreparedStatement[] = []) =>
  db.batch([...writes(db, patch, existing), ...extra])

/** Configuración completa, más las atenciones abiertas o cerradas en las últimas 24 horas. */
export async function loadState(db: D1Database, now: number): Promise<State | null> {
  const recent = 'SELECT id FROM attentions WHERE closed_at IS NULL OR closed_at > ?1'
  const recentOrders = `SELECT id FROM orders WHERE attention_id IN (${recent})`
  const filters: Partial<Record<Entity, string>> = {
    attentions: 'closed_at IS NULL OR closed_at > ?1',
    orders: `attention_id IN (${recent})`,
    payments: `attention_id IN (${recent})`,
    orderItems: `order_id IN (${recentOrders})`,
    history: `order_id IN (${recentOrders})`,
  }
  const results = await db.batch<Record<string, unknown>>(ENTITIES.map((entity) => {
    const filter = filters[entity]
    const query = `SELECT * FROM ${snake(entity)}${filter ? ` WHERE ${filter}` : ''} ORDER BY rowid`
    return filter ? db.prepare(query).bind(now - 86_400_000) : db.prepare(query)
  }))
  const state = Object.fromEntries(ENTITIES.map((entity, i) => [entity, results[i].results.map((r) => fromRow(entity, r))])) as unknown as State
  return state.settings.length ? state : null
}

export async function resetToDemo(db: D1Database, now: number): Promise<State> {
  const state = createInitialData(now)
  await db.batch([
    ...['sessions', 'images', ...[...ENTITIES].reverse().map(snake)].map((table) => db.prepare(`DELETE FROM ${table}`)),
    ...writes(db, state, null),
    // Las contraseñas cambiadas sobreviven al reinicio; las de usuarios borrados no.
    db.prepare('DELETE FROM credentials WHERE user_id NOT IN (SELECT id FROM users)'),
  ])
  return state
}
