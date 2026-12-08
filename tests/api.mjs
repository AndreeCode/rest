// Prueba de concurrencia y permisos contra el servidor en marcha.
// Uso: node --env-file=.dev.vars tests/api.mjs [url]. Reinicia los datos de demostración.
import assert from 'node:assert/strict'
const base = `${process.argv[2] ?? 'http://localhost:4173'}/api`
const call = async (path, body, token, method) => {
  const r = await fetch(base + path, { method: method ?? (body ? 'POST' : 'GET'), headers: { 'Content-Type': 'application/json', ...(token && { Authorization: `Bearer ${token}` }) }, body: body && JSON.stringify(body) })
  return { status: r.status, data: await r.json() }
}
const login = async (username) => (await call('/session', { username, password: username === 'rosa' ? process.env.ADMIN_PASSWORD : process.env.STAFF_PASSWORD })).data.token
const uuid = () => crypto.randomUUID()

await call('/demo/reset', undefined, await login('rosa'), 'POST')
const [caja, mozo, cocina] = await Promise.all(['elena', 'luis', 'marco'].map(login))

const pays = await Promise.all(Array.from({ length: 8 }, () => call('/commands', { type: 'payment.add', id: uuid(), attentionId: 'a-2', amountCents: 7000, method: 'efectivo' }, caja)))
assert.deepEqual(pays.map((p) => p.status).sort(), [200, ...Array(7).fill(409)])
console.log('✓ 8 cobros simultáneos del mismo saldo: 1 aceptado, 7 rechazados')

const orders = await Promise.all(Array.from({ length: 10 }, () => call('/commands', { type: 'order.create', id: uuid(), tableId: 't-3', items: [{ dishId: 'd-causa', qty: 1 }] }, mozo)))
assert.ok(orders.every((o) => o.status === 200))
const { state } = (await call('/state', undefined, caja)).data
assert.equal(new Set(state.orders.map((o) => o.number)).size, state.orders.length)
assert.equal(state.attentions.filter((a) => a.tableId === 't-3').length, 1)
console.log('✓ 10 pedidos simultáneos: números únicos y una sola atención')

assert.equal((await call('/commands', { type: 'settings.save', restrictTables: false }, cocina)).status, 403)
assert.equal((await call('/demo/reset', undefined, caja, 'POST')).status, 403)
assert.equal((await call('/state')).status, 401)
assert.equal((await call('/commands', { type: 'order.create', id: uuid(), tableId: 't-3', items: [{ dishId: 'd-causa', qty: -1 }] }, mozo)).status, 400)
assert.equal((await call('/qr/no-existe')).status, 404)
const menu = (await call('/qr/demo-mesa-1')).data
assert.ok(menu.dishes.length && !menu.orders.length && !JSON.stringify(menu).includes('Luis'))
assert.equal((await call('/qr/demo-mesa-1/orders', { id: uuid(), items: [{ dishId: 'd-causa', qty: 1 }] })).status, 403)
console.log('✓ permisos, validación y vista pública sin datos del personal')

// Acceso
assert.equal((await call('/session', { userId: 'u-admin' })).status, 400)
assert.equal((await call('/session', { username: 'rosa', password: process.env.STAFF_PASSWORD })).status, 401)
const admin = await login('rosa')
const data = { username: `prueba-${Date.now()}`, name: 'Prueba', role: 'caja', active: true, shiftType: null, shiftStart: null, shiftEnd: null, available: true }
const created = await call('/commands', { type: 'user.save', data, password: 'primera-clave' }, admin)
assert.ok(!JSON.stringify(created.data).includes('primera-clave'))
const id = created.data.patch.users[0].id
const enter = (password) => call('/session', { username: data.username, password })
const old = (await enter('primera-clave')).data.token
await call('/commands', { type: 'user.save', data: { ...data, id }, password: 'segunda-clave' }, admin)
assert.equal((await call('/state', undefined, old)).status, 401)
assert.equal((await enter('primera-clave')).status, 401)
assert.equal((await enter('segunda-clave')).status, 200)
const tries = await Promise.all(Array.from({ length: 8 }, () => enter('incorrecta')))
assert.equal(tries.filter((t) => t.status === 401).length, 5)
assert.equal((await enter('segunda-clave')).status, 429)
await call('/demo/reset', undefined, admin, 'POST')
console.log('✓ contraseñas: cambio cierra sesiones y 5 fallos bloquean un minuto')
