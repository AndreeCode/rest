import { z } from 'zod'

const id = z.string().min(1).max(64)
const name = z.string().trim().min(1, 'Escribe un nombre').max(60)
const username = z.string().trim().toLowerCase().regex(/^[a-z0-9._-]{3,30}$/, 'El usuario debe tener de 3 a 30 letras sin tildes, números, punto o guion')
const password = z.string().min(8, 'La contraseña debe tener al menos 8 caracteres').max(100)
const text = z.string().trim().max(200)
const time = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'Hora no válida')
const method = z.enum(['efectivo', 'tarjeta', 'transferencia', 'billetera'])
const cents = z.number().int().positive('El monto debe ser mayor que cero').max(10_000_000)

/** Identificador creado por el cliente: repetir el envío no duplica la operación. */
const requestId = z.uuid()
export const lines = z
  .array(z.object({ dishId: id, qty: z.number().int().min(1).max(50), notes: text.default('') }))
  .min(1, 'Agrega al menos un producto')
  .max(30, 'Máximo 30 productos por pedido')

export const commandSchema = z.discriminatedUnion('type', [
  z.object({ type: z.literal('attention.open'), tableId: id }),
  z.object({ type: z.literal('attention.close'), attentionId: id }),
  z.object({ type: z.literal('order.create'), id: requestId, tableId: id, items: lines }),
  z.object({
    type: z.literal('takeaway.create'), id: requestId, customerName: name,
    customerPhone: z.string().trim().max(20).default(''), items: lines,
  }),
  z.object({
    type: z.literal('items.status'), orderId: id, itemIds: z.array(id).min(1).max(30),
    to: z.enum(['en_preparacion', 'listo', 'entregado', 'cancelado', 'no_entregado']), reason: text.default(''),
  }),
  z.object({ type: z.literal('payment.add'), id: requestId, attentionId: id, amountCents: cents, method }),
  z.object({ type: z.literal('payment.refund'), id: requestId, attentionId: id, amountCents: cents, method }),
  z.object({ type: z.literal('dish.soldOut'), dishId: id, soldOut: z.boolean() }),
  z.object({ type: z.literal('table.assign'), tableId: id, waiterId: id.nullable() }),
  z.object({ type: z.literal('settings.save'), restrictTables: z.boolean().optional(), qrOrders: z.boolean().optional() }),
  z.object({
    type: z.literal('category.save'),
    data: z.object({ id: id.optional(), name, sort: z.number().int().min(0).max(999), active: z.boolean() }),
  }),
  z.object({
    type: z.literal('dish.save'),
    data: z.object({
      id: id.optional(), categoryId: id, name, description: text, priceCents: cents,
      prepMinutes: z.number().int().min(1, 'El tiempo mínimo es 1 minuto').max(240),
      image: z.string().regex(/^\/(platos|api\/images)\/[\w.-]+$/, 'Imagen no válida').nullable(),
      active: z.boolean(), soldOut: z.boolean(),
    }),
  }),
  z.object({
    type: z.literal('promotion.save'),
    data: z.object({
      id: id.optional(), name, description: text, discountPct: z.number().int().min(1).max(90),
      dishIds: z.array(id).min(1, 'Elige al menos un plato').max(100), active: z.boolean(),
    }),
  }),
  z.object({
    type: z.literal('table.save'),
    data: z.object({
      id: id.optional(), name, zone: name, capacity: z.number().int().min(1).max(50), active: z.boolean(),
    }),
  }),
  z.object({
    type: z.literal('user.save'),
    // Va fuera de `data` para que nunca llegue al estado compartido.
    password: password.optional(),
    data: z.object({
      id: id.optional(), username, name, role: z.enum(['admin', 'mozo', 'caja', 'cocina']), active: z.boolean(),
      shiftType: z.enum(['completo', 'medio']).nullable(), shiftStart: time.nullable(), shiftEnd: time.nullable(),
      available: z.boolean(),
    }),
  }),
])
export type Command = z.infer<typeof commandSchema>
export type CommandInput = z.input<typeof commandSchema>
