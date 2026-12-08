// Prueba de concurrencia y permisos contra el servidor en marcha.
// Uso: node tests/api.mjs [url]. Reinicia los datos de demostración.
import assert from 'node:assert/strict'
const base = `${process.argv[2] ?? 'http://localhost:4173'}/api`
const call = async (path, body, token, method) => {
  const r = await fetch(base + path, { method: method ?? (body ? 'POST' : 'GET'), headers: { 'Content-Type': 'application/json', ...(token && { Authorization: `Bearer ${token}` }) }, body: body && JSON.stringify(body) })
  return { status: r.status, data: await r.json() }
}
const login = async (userId) => (await call('/session', { userId })).data.token
const uuid = () => crypto.randomUUID()

await call('/demo/reset', undefined, await login('u-admin'), 'POST')
const [caja, mozo, cocina] = await Promise.all(['u-caja', 'u-mozo1', 'u-cocina'].map(login))

const pays = await Promise.all(Array.from({ length: 8 }, () => call('/commands', { type: 'payment.add', id: uuid(), attentionId: 'a-2', amountCents: 7000, method: 'efectivo' }, caja)))
assert.deepEqual(pays.map((p) => p.status).sort(), [200, ...Array(7).fill(409)])
console.log('✓ 8 cobros simultáneos del mismo saldo: 1 aceptado, 7 rechazados')

const orders = await Promise.all(Array.from({ length: 10 }, () => call('/commands', { type: 'order.create', id: uuid(), tableId: 't-3', items: [{ dishId: 'd-causa', qty: 1 }] }, mozo)))
assert.ok(orders.every((o) => o.status === 200))
const { state } = (await call('/state', undefined, caja)).data
assert.equal(new Set(state.orders.map((o) => o.number)).size, state.orders.length)
assert.equal(state.attentions.filter((a) => a.tableId === 't-3').length, 1)
console.log('✓ 10 pedidos simultáneos: números únicos y una sola atención')

assert.equal((await call('/commands', { type: 'settings.save', restaurantName: 'X', restrictTables: false }, cocina)).status, 403)
assert.equal((await call('/demo/reset', undefined, caja, 'POST')).status, 403)
assert.equal((await call('/state')).status, 401)
assert.equal((await call('/commands', { type: 'order.create', id: uuid(), tableId: 't-3', items: [{ dishId: 'd-causa', qty: -1 }] }, mozo)).status, 400)
assert.equal((await call('/qr/no-existe')).status, 404)
assert.ok(!JSON.stringify((await call('/qr/demo-mesa-1')).data).includes('Luis'))
console.log('✓ permisos, validación y vista pública sin datos del personal')
