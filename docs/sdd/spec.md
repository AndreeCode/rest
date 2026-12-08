# Especificación: Comanda

Sistema de gestión para un restaurante. Este documento dice **qué** debe hacer. El cómo está en [design.md](design.md).

## Cambio de alcance

El pedido inicial era un prototipo solo de frontend. Después se pidió completo, con backend y SQLite en el plan gratuito de Cloudflare. Se conservan `data.ts` como fuente única de datos de demostración y los pagos simulados.

Más adelante se agregó el ingreso con contraseña y se decidió que el cliente solo consulte la carta. Los pedidos por QR quedaron como opción, desactivada por defecto.

## Requisitos funcionales

| ID | Requisito | Verificación |
|---|---|---|
| RF-01 | Ingresar con usuario y contraseña, y ver solo las funciones de su rol | e2e, api |
| RF-02 | El mozo ve sus mesas, inicia atenciones y registra pedidos con cantidades y observaciones | e2e |
| RF-03 | El cliente ve la carta con el QR de su mesa, sin ingresar ni pedir. El administrador puede activar los pedidos por QR | e2e |
| RF-04 | Registrar pedidos para llevar con nombre y teléfono opcional | dominio, e2e |
| RF-05 | Cancelar pedidos o productos, o marcarlos no entregados, siempre con motivo y sin borrarlos | dominio, e2e |
| RF-06 | Cocina ve los pedidos por estado y marca productos listos uno por uno | e2e |
| RF-07 | El pedido pasa solo a listo cuando todos sus productos están listos o cancelados | dominio, e2e |
| RF-08 | Caja registra pagos totales, parciales y devoluciones con cuatro medios de pago | dominio, e2e |
| RF-09 | Cerrar la cuenta libera la mesa; exige saldo cero y ningún producto sin resolver | dominio, e2e |
| RF-10 | Administrar categorías, platos, fotos, promociones y agotados | dominio, e2e parcial |
| RF-11 | Administrar mesas, QR, usuarios, jornadas y horarios | dominio, e2e |
| RF-12 | Activar o desactivar la restricción de mesas por mozo y reasignar en cualquier momento | dominio, e2e |
| RF-13 | Guardar quién registró, quién es responsable, quién entregó, canceló y cobró | dominio |
| RF-14 | Mostrar tiempo transcurrido, estimado e indicador normal, próximo a demorarse o demorado | dominio |
| RF-15 | Reflejar cada cambio en las demás pantallas sin recargar | e2e |

## Reglas de negocio

1. Lo cancelado y lo no entregado no se cobra.
2. El precio se fija al pedir. Cambiar la carta o una promoción no altera pedidos anteriores.
3. Si varias promociones incluyen un plato, se aplica solo la de mayor descuento.
4. No se puede cobrar más que el saldo. Si se cancela algo ya pagado, caja registra la devolución antes de cerrar.
5. Una mesa tiene como máximo una atención abierta.
6. Con la restricción activa, un mozo solo opera sus mesas. Sin ella, responde quien abre la mesa.
7. Reasignar una mesa traslada los pedidos en curso, no los terminados.
8. El estimado de un pedido es el del producto más lento. Avisa al 75 % y marca demora al 100 %.
9. Estar fuera de turno se muestra, pero no impide asignar mesas.
10. Si los pedidos por QR están activados, uno hecho en una mesa libre abre la atención.
11. Cinco contraseñas incorrectas seguidas bloquean el ingreso de ese usuario desde esa conexión por un minuto.
12. Cambiar la contraseña o el rol de alguien, o desactivarlo, cierra su sesión.

## Requisitos no funcionales

- Funcionar en el plan gratuito de Cloudflare.
- Dos operaciones simultáneas no pueden cobrar dos veces ni repetir un número de pedido.
- Reenviar una operación por mala conexión no la duplica.
- Usable en celular desde 360 px, con controles táctiles de 44 px.

## Fuera de alcance

- Recuperar la contraseña por correo. La cambia el administrador.
- Pagos reales, comprobantes electrónicos, planillas y control de asistencia.
- Reportes de más de 24 horas. Los datos se conservan en D1, pero las pantallas muestran lo abierto y lo cerrado el último día.
