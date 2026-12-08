# Diseño: Comanda

![Arquitectura](../diagramas/arquitectura.png)

## Componentes

| Componente | Responsabilidad | Código |
|---|---|---|
| Static Assets | Sirve el frontend React | `src/client` |
| Worker (Hono) | Valida sesión, datos y rutas | `src/worker/index.ts` |
| Durable Object | Único escritor: ejecuta reglas en orden, guarda y avisa | `src/worker/room.ts` |
| D1 (SQLite) | Datos permanentes | `migrations`, `src/worker/store.ts` |
| Dominio | Reglas puras, sin red ni base de datos | `src/shared/domain.ts` |

## Recorrido de una operación

1. La pantalla envía un comando a `POST /api/commands`.
2. El Worker comprueba la sesión y valida el formato con Zod.
3. El Durable Object lo pone en cola y ejecuta `execute(estado, comando, usuario, hora)`.
4. El resultado es un parche con las filas que cambian. Se guarda en D1 en una sola transacción.
5. El parche se envía por WebSocket a las pantallas del personal. Al celular del cliente solo le llega un aviso para volver a consultar su mesa.

## Decisiones

| Decisión | Motivo | Costo |
|---|---|---|
| Un solo Durable Object por restaurante | Elimina los cobros dobles sin bloqueos en SQL | Para varios locales hará falta uno por local |
| Estado reciente en memoria | Consultar no gasta lecturas de D1 | Editar D1 a mano no se refleja hasta que el objeto se recarga |
| Escribir con un parámetro JSON por tabla | Un pedido grande no choca con el límite de consultas por invocación | SQL algo menos directo |
| Cuenta calculada (vista `accounts`) | No puede quedar desactualizada | Se suma en cada consulta |
| Dinero en céntimos enteros | Evita errores de redondeo | Convertir al mostrar |
| Fotos en D1, reducidas en el navegador | No requiere activar R2 | No conviene para miles de fotos |
| Contraseñas con PBKDF2 (100 000 iteraciones) en una tabla aparte | El hash nunca viaja a las pantallas | El ingreso tarda un poco más |
| Claves iniciales como secretos de Cloudflare | No quedan en el código público | Hay que definirlas antes de publicar |
| Sesión en `sessionStorage` | Permite un rol por pestaña en la demostración | Se cierra con la pestaña |

## Estados

`pendiente → en preparación → listo → entregado`

Desde un estado abierto se puede pasar a `cancelado`. Desde `en preparación` o `listo`, a `no entregado`. El estado del pedido siempre se deduce de sus productos.

## Modelo de datos

![Modelo de datos](../diagramas/modelo-datos.png)

## API

| Método y ruta | Uso |
|---|---|
| `GET /api/info` | Nombre del restaurante para la pantalla de ingreso |
| `POST` y `DELETE /api/session` | Entrar y salir |
| `GET /api/state` | Estado completo para el personal |
| `POST /api/commands` | Todas las operaciones del personal |
| `POST /api/images`, `GET /api/images/:id` | Fotos de platos |
| `GET /api/qr/:token`, `POST /api/qr/:token/orders` | Carta del cliente y pedidos, si están activados |
| `GET /api/ws` | Tiempo real |
| `POST /api/demo/reset` | Restaurar los datos de demostración |
