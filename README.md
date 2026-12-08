# Comanda

Sistema de gestión para restaurante: pedidos, cocina, caja y administración en tiempo real. Funciona en el plan gratuito de Cloudflare.

![Tablero de cocina](docs/capturas/04-cocina.png)

**Demo:** https://comanda.andree-tienda.workers.dev

**Stack:** React, TypeScript, Vite y Tailwind en el frontend. Cloudflare Workers con Hono, Durable Objects y D1 (SQLite) en el backend.

## Ejecutar en tu computadora

Necesitas Node.js 22 o superior. No hace falta cuenta de Cloudflare.

```bash
npm install
cp .dev.vars.example .dev.vars
npm run dev
```

Abre la dirección que aparece en la terminal. Las claves iniciales están en `.dev.vars`. Entra con un usuario distinto en cada pestaña para ver los cambios en vivo.

| Usuario | Rol | Clave inicial |
|---|---|---|
| `rosa` | Administrador | `ADMIN_PASSWORD` |
| `luis`, `carla`, `diego` | Mozo | `STAFF_PASSWORD` |
| `marco` | Cocina | `STAFF_PASSWORD` |
| `elena` | Caja | `STAFF_PASSWORD` |

El cliente no ingresa: ve la carta con el QR de su mesa (Administrador > Mesas > Ver QR).

## Publicar en Cloudflare

```bash
npx wrangler login
npx wrangler d1 create comanda-db
```

En `wrangler.jsonc`, reemplaza `database_id` por el que muestra el comando. Luego define las dos claves iniciales, distintas a las locales, y publica:

```bash
npx wrangler secret put ADMIN_PASSWORD
npx wrangler secret put STAFF_PASSWORD
npm run deploy
```

> Sin esas claves nadie puede ingresar. La clave inicial del personal es compartida: asigna una propia a cada usuario desde Administrador > Usuarios.

## Pruebas

```bash
npm test                       # reglas de negocio
npm run preview                # deja el servidor en http://localhost:4173
node --env-file=.dev.vars tests/api.mjs   # permisos y operaciones simultáneas
npm i --no-save playwright && npx playwright install chromium
node --env-file=.dev.vars tests/e2e.mjs   # recorrido completo en navegador
```

Las dos últimas reinician los datos de demostración.

## Documentación

- SDD: [especificación](docs/sdd/spec.md), [diseño](docs/sdd/design.md) y [tareas](docs/sdd/tasks.md)
- [Créditos de las fotografías](public/platos/CREDITOS.md)
# rest
