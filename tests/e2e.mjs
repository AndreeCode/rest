// Recorrido completo en navegador. Uso: node --env-file=.dev.vars tests/e2e.mjs [url] [carpeta de capturas]
// Reinicia los datos de demostración. No lo ejecutes contra datos que quieras conservar.
// Necesita Playwright: npm i --no-save playwright && npx playwright install chromium
import assert from 'node:assert/strict'
import { chromium, devices } from 'playwright'

const base = process.argv[2] ?? 'http://localhost:4173'
const out = process.argv[3]
const browser = await chromium.launch()
const errors = []
const open = async (options = {}) => {
  const page = await (await browser.newContext({ viewport: { width: 1366, height: 820 }, locale: 'es-PE', ...options })).newPage()
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('console', (m) => m.type() === 'error' && errors.push(m.text()))
  page.setDefaultTimeout(8000)
  return page
}
const enter = async (page, user, password = user === 'rosa' ? process.env.ADMIN_PASSWORD : process.env.STAFF_PASSWORD) => {
  await page.goto(base); await page.getByLabel('Usuario').fill(user); await page.getByLabel('Contraseña').fill(password)
  await page.getByRole('button', { name: 'Ingresar' }).click(); await page.getByRole('button', { name: 'Ingresar' }).waitFor({ state: 'detached' })
  await page.getByRole('heading', { level: 1 }).waitFor()
}
const shot = async (page, name) => {
  if (!out) return
  while (await page.getByRole('button', { name: 'Cerrar aviso' }).count()) await page.getByRole('button', { name: 'Cerrar aviso' }).first().click().catch(() => {})
  await page.evaluate(() => scrollTo(0, 0)); await page.waitForLoadState('networkidle'); await page.waitForTimeout(250)
  await page.screenshot({ path: `${out}/${name}.png` })
}
const step = (text) => console.log('✓', text)
const phone = { ...devices['Pixel 7'], locale: 'es-PE' }

const admin = await open(), mozo = await open(phone), cocina = await open(), caja = await open(), cliente = await open(phone)
await enter(admin, 'rosa')
await admin.getByRole('button', { name: 'Reiniciar demo' }).click()
await admin.getByRole('button', { name: 'Borrar y reiniciar' }).click()
await admin.getByRole('button', { name: 'Ingresar' }).waitFor()
await admin.getByRole('heading', { name: 'Sazón de Barrio' }).waitFor()
await shot(admin, '01-acceso')
await enter(admin, 'rosa'); await enter(mozo, 'luis'); await enter(cocina, 'marco'); await enter(caja, 'elena')
await shot(admin, '02-panel'); await shot(mozo, '03-mozo-mesas'); await shot(cocina, '04-cocina')

// 1-4. Configuración
await admin.goto(`${base}/admin/mesas`)
await admin.getByRole('button', { name: 'Crear mesa' }).click()
await admin.getByRole('button', { name: 'Guardar' }).click()
await admin.getByRole('heading', { name: 'Mesa 10' }).waitFor()
await shot(admin, '05-admin-mesas')
await admin.getByRole('button', { name: 'Ver QR' }).first().click(); await admin.getByAltText('Código QR de Mesa 1').waitFor(); await shot(admin, '06-qr')
await admin.goto(`${base}/admin/usuarios`)
await admin.getByRole('button', { name: 'Crear usuario' }).click()
await admin.getByLabel('Nombre', { exact: true }).fill('Sofía Vega'); await admin.getByLabel('Usuario para ingresar').fill('sofia'); await admin.getByLabel('Contraseña').fill('clave-de-sofia'); await admin.getByLabel('Salida').fill('18:00')
await admin.getByRole('button', { name: 'Guardar' }).click()
await admin.getByRole('cell', { name: 'Sofía Vega', exact: true }).waitFor(); await shot(admin, '07-usuarios')
await admin.goto(`${base}/admin/asignacion`)
await admin.getByLabel('Mozo de Mesa 10').selectOption({ label: await admin.getByLabel('Mozo de Mesa 10').locator('option', { hasText: 'Luis Quispe' }).first().textContent() })
await mozo.getByRole('heading', { name: 'Mesa 10' }).waitFor(); await shot(admin, '08-asignacion')
step('mesa y usuario creados; la asignación llega al mozo sin recargar')
await admin.goto(`${base}/admin/carta`)
await admin.getByRole('button', { name: 'Crear plato' }).click()
await admin.getByLabel('Nombre', { exact: true }).fill('Arroz con leche'); await admin.getByLabel('Precio (S/)').fill('12.50')
await admin.getByLabel('Categoría').last().selectOption({ label: 'Postres' })
await admin.getByLabel('Fotografía').setInputFiles('public/platos/suspiro.webp')
await admin.locator('dialog img[src^="/api/images/"]').waitFor()
await admin.getByRole('button', { name: 'Guardar' }).click()
await admin.getByRole('cell', { name: /^Arroz con leche/ }).waitFor()
assert.ok(await admin.locator('td img[src^="/api/images/"]').evaluate((i) => i.decode().then(() => i.naturalWidth > 0)))
await shot(admin, '09-carta'); step('plato creado con fotografía guardada en D1')

// 5-7. El cliente mira la carta y el mozo registra el pedido
await admin.goto(`${base}/admin/mesas`); await admin.getByRole('button', { name: 'Ver QR' }).nth(9).click()
const qrUrl = await admin.getByRole('link', { name: 'Abrir carta' }).getAttribute('href')
await admin.getByRole('button', { name: 'Cerrar', exact: true }).click()
await cliente.goto(qrUrl); await cliente.getByText('haz tu pedido al mozo').waitFor()
assert.equal(await cliente.getByRole('button', { name: /Lomo saltado/ }).count(), 0)
await shot(cliente, '10-cliente-carta')
await cliente.getByRole('button', { name: 'Promociones' }).click(); await cliente.getByText('Almuerzo criollo').waitFor(); await shot(cliente, '11-cliente-promociones')
step('el cliente ve la carta con el QR, sin poder pedir')
await mozo.getByRole('link', { name: /Mesa 10/ }).click()
await mozo.getByRole('button', { name: 'Iniciar atención' }).click()
await mozo.getByRole('button', { name: /Lomo saltado/ }).click(); await mozo.getByRole('button', { name: /Chicha morada/ }).click()
assert.ok(await mozo.getByRole('button', { name: /Picarones/ }).isDisabled())
await mozo.getByRole('button', { name: /Ver pedido/ }).click()
await mozo.getByRole('textbox', { name: 'Observaciones de Lomo saltado' }).fill('Término medio'); await shot(mozo, '19-mozo-pedido')
await mozo.getByRole('button', { name: 'Enviar a cocina' }).last().click()
const ticket = cocina.getByRole('article').filter({ hasText: 'Mesa 10' })
await ticket.getByText('Término medio').waitFor(); step('el pedido del mozo aparece en cocina al instante')

// 8-12. Cocina y entrega
await ticket.getByRole('button', { name: 'Empezar' }).click()
await ticket.getByRole('button', { name: 'Marcar Chicha morada como listo' }).click()
await mozo.getByText("En preparación").first().waitFor()
await ticket.getByRole('button', { name: 'Marcar Lomo saltado como listo' }).click()
await mozo.getByText(/listo · Mesa 10/).waitFor(); step('el último producto deja el pedido en listo y avisa al mozo')
await mozo.goto(`${base}/mozo/pedidos`); await shot(mozo, '12-mozo-entregas')
await mozo.getByRole('article').filter({ hasText: 'Mesa 10' }).getByRole('button', { name: 'Entregar todo' }).click()
await cocina.getByRole('button', { name: /Entregados\s*3/ }).waitFor(); step('entrega registrada y visible en cocina')

// 13. Pedido adicional del mozo, con un producto no entregado y otro cancelado
await mozo.getByRole('link', { name: 'Mesas' }).last().click(); await mozo.getByRole('link', { name: /Mesa 10/ }).click()
for (const d of [/Arroz con leche/, /Limonada/, /Causa limeña/]) await mozo.getByRole('button', { name: d }).click()
await shot(mozo, '13-mozo-carta')
await mozo.getByRole('button', { name: /Ver pedido/ }).click(); await mozo.getByRole('button', { name: 'Enviar a cocina' }).last().click()
const extra = mozo.getByRole('article').filter({ hasText: 'Arroz con leche' })
await extra.getByRole('button', { name: 'Cancelar', exact: true }).nth(2).click()
await mozo.getByRole('button', { name: 'El cliente cambió de opinión' }).click(); await shot(mozo, '14-cancelar')
await mozo.getByRole('button', { name: 'Confirmar cancelación' }).click()
await extra.getByText('Motivo: El cliente cambió de opinión').waitFor()
await ticket.getByRole('button', { name: 'Empezar' }).click(); await ticket.getByRole('button', { name: 'Todo listo' }).click()
await extra.getByRole('button', { name: 'No entregado' }).nth(1).click()
await mozo.getByRole('button', { name: 'Producto equivocado' }).click(); await mozo.getByRole('button', { name: 'Marcar no entregado' }).click()
await extra.getByRole('button', { name: /Entregar lo listo/ }).click()
await extra.getByText('Entregado', { exact: true }).first().waitFor(); step('pedido adicional con cancelado y no entregado')

// 14-18. Caja: 36 + 9 + 12.50 = 57.50
await caja.getByRole('link', { name: /Mesa 10/ }).click()
await caja.getByText('S/ 57.50').first().waitFor()
await caja.getByLabel('Monto (S/)').fill('20'); await caja.getByRole('button', { name: 'Cobrar S/ 20.00' }).click()
await caja.getByText('S/ 37.50').first().waitFor(); await shot(caja, '15-caja')
await caja.getByRole('button', { name: 'Tarjeta' }).click(); await caja.getByRole('button', { name: 'Cobrar S/ 37.50' }).click()
await caja.getByText('Pagada', { exact: true }).waitFor(); await caja.getByRole('button', { name: 'Cerrar cuenta' }).click()
await caja.getByRole('heading', { name: 'Cuentas' }).waitFor(); await shot(caja, '16-cuentas')
await mozo.getByRole('button', { name: 'Iniciar atención' }).waitFor(); step('pago parcial, pago total, cierre y mesa libre')

// Para llevar
await caja.getByRole('link', { name: 'Para llevar' }).first().click()
await caja.getByLabel('Nombre del cliente').fill('Jorge Díaz'); await caja.getByRole('button', { name: /Arroz chaufa/ }).click(); await shot(caja, '17-para-llevar')
await caja.getByRole('button', { name: 'Enviar a cocina' }).click()
await cocina.getByRole('heading', { name: /Jorge Díaz/ }).waitFor(); step('pedido para llevar en cocina')

// El administrador puede activar los pedidos por QR
await admin.goto(`${base}/admin/mesas`); await admin.getByRole('switch').click()
await cliente.getByRole('button', { name: 'Todo' }).click()
await cliente.getByRole('button', { name: /Ceviche/ }).click(); await cliente.getByRole('button', { name: /Ver pedido/ }).click()
await cliente.getByRole('button', { name: 'Confirmar pedido' }).click(); await cliente.getByText('Total de la mesa').waitFor()
await ticket.getByText('Ceviche').waitFor(); await admin.getByRole('switch').click()
await cliente.getByText('haz tu pedido al mozo').waitFor(); step('activar y desactivar pedidos por QR cambia la carta en vivo')

// Restricción de mesas
await mozo.goto(`${base}/mozo`); await mozo.getByRole('button', { name: /Todas/ }).click()
assert.equal(await mozo.getByRole('link', { name: /Mesa 4/ }).count(), 0)
await admin.goto(`${base}/admin/asignacion`); await admin.getByRole('switch').click()
await mozo.getByRole('link', { name: /Mesa 4/ }).waitFor(); await admin.getByRole('switch').click()
await mozo.getByRole('link', { name: /Mesa 4/ }).waitFor({ state: 'detached' }); step('activar y desactivar la restricción cambia las mesas del mozo')

// Cambiar el rol de alguien conectado lo saca de su pantalla
const sofia = await open(); await enter(sofia, 'sofia', 'clave-de-sofia')
await admin.goto(`${base}/admin/usuarios`); await admin.getByRole('button', { name: 'Editar Sofía Vega' }).click()
await admin.getByLabel('Rol').last().selectOption('caja'); await admin.getByRole('button', { name: 'Guardar' }).click()
await sofia.getByText('Tu sesión se cerró').waitFor(); step('cambiar el rol cierra la sesión anterior')

await admin.goto(`${base}/admin/pedidos`)
await admin.getByRole('row', { name: /Mesa 10/ }).first().getByRole('button').click(); await shot(admin, '18-trazabilidad')

// Ninguna vista debe desbordar a lo ancho en celular
const small = await open({ viewport: { width: 360, height: 740 } }); await enter(small, 'rosa')
for (const path of ['/admin', '/admin/carta', '/admin/mesas', '/admin/asignacion', '/admin/usuarios', '/admin/pedidos']) {
  await small.goto(base + path); await small.getByRole('heading', { level: 1 }).waitFor()
  assert.ok(await small.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `${path} desborda`)
}
step('sin desborde horizontal a 360 px')
assert.deepEqual(errors, []); step('sin errores de consola')
await browser.close()
