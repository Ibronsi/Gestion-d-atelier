import { relations } from 'drizzle-orm';
import {
  date,
  integer,
  jsonb,
  pgEnum,
  pgTable,
  serial,
  text,
  timestamp,
} from 'drizzle-orm/pg-core';

export const workshopPlanEnum = pgEnum('workshop_plan', ['essai', 'pro', 'studio']);
export const categoryEnum = pgEnum('category', ['homme', 'femme']);
export const orderStatusEnum = pgEnum('order_status', [
  'mesure_prise',
  'tissu_achete',
  'en_couture',
  'essayage',
  'pret',
  'livre',
]);
export const userRoleEnum = pgEnum('user_role', ['admin', 'employe']);
export const paymentMethodEnum = pgEnum('payment_method', [
  'especes',
  'mobile_money',
  'carte',
  'virement',
  'autre',
]);

export const workshops = pgTable('workshops', {
  id: serial('id').primaryKey(),
  name: text('name').notNull(),
  slug: text('slug').notNull().unique(),
  phone: text('phone'),
  address: text('address'),
  currency: text('currency').notNull().default('FCFA'),
  plan: workshopPlanEnum('plan').notNull().default('essai'),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
});

export const users = pgTable('users', {
  id: serial('id').primaryKey(),
  workshopId: integer('workshop_id')
    .notNull()
    .references(() => workshops.id, { onDelete: 'cascade' }),
  uid: text('uid').notNull().unique(),
  email: text('email').notNull(),
  name: text('name').notNull(),
  role: userRoleEnum('role').notNull().default('employe'),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
});

export const clients = pgTable('clients', {
  id: serial('id').primaryKey(),
  workshopId: integer('workshop_id')
    .notNull()
    .references(() => workshops.id, { onDelete: 'cascade' }),
  name: text('name').notNull(),
  phone: text('phone').notNull(),
  notes: text('notes'),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
});

export const measurements = pgTable('measurements', {
  id: serial('id').primaryKey(),
  workshopId: integer('workshop_id')
    .notNull()
    .references(() => workshops.id, { onDelete: 'cascade' }),
  clientId: integer('client_id')
    .notNull()
    .references(() => clients.id, { onDelete: 'cascade' }),
  values: jsonb('values').$type<Record<string, string>>().notNull(),
  takenAt: timestamp('taken_at', { withTimezone: true }).notNull().defaultNow(),
});

export const orders = pgTable('orders', {
  id: serial('id').primaryKey(),
  workshopId: integer('workshop_id')
    .notNull()
    .references(() => workshops.id, { onDelete: 'cascade' }),
  clientId: integer('client_id')
    .notNull()
    .references(() => clients.id, { onDelete: 'cascade' }),
  category: categoryEnum('category').notNull(),
  description: text('description').notNull(),
  fabric: text('fabric'),
  totalPrice: integer('total_price').notNull(),
  deposit: integer('deposit').notNull().default(0),
  deliveryDate: date('delivery_date', { mode: 'string' }),
  status: orderStatusEnum('status').notNull().default('mesure_prise'),
  trackingToken: text('tracking_token'),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
});

export const payments = pgTable('payments', {
  id: serial('id').primaryKey(),
  workshopId: integer('workshop_id')
    .notNull()
    .references(() => workshops.id, { onDelete: 'cascade' }),
  orderId: integer('order_id')
    .notNull()
    .references(() => orders.id, { onDelete: 'cascade' }),
  amount: integer('amount').notNull(),
  method: paymentMethodEnum('method').notNull().default('especes'),
  note: text('note'),
  paidAt: timestamp('paid_at', { withTimezone: true }).notNull().defaultNow(),
});

export const orderStatusHistory = pgTable('order_status_history', {
  id: serial('id').primaryKey(),
  workshopId: integer('workshop_id')
    .notNull()
    .references(() => workshops.id, { onDelete: 'cascade' }),
  orderId: integer('order_id')
    .notNull()
    .references(() => orders.id, { onDelete: 'cascade' }),
  status: orderStatusEnum('status').notNull(),
  changedAt: timestamp('changed_at', { withTimezone: true }).notNull().defaultNow(),
});

export const portfolio = pgTable('portfolio', {
  id: serial('id').primaryKey(),
  workshopId: integer('workshop_id')
    .notNull()
    .references(() => workshops.id, { onDelete: 'cascade' }),
  title: text('title').notNull(),
  category: categoryEnum('category').notNull(),
  imageUrl: text('image_url').notNull(),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
});

export const workshopsRelations = relations(workshops, ({ many }) => ({
  users: many(users),
  clients: many(clients),
  orders: many(orders),
  portfolio: many(portfolio),
}));

export const usersRelations = relations(users, ({ one }) => ({
  workshop: one(workshops, {
    fields: [users.workshopId],
    references: [workshops.id],
  }),
}));

export const clientsRelations = relations(clients, ({ one, many }) => ({
  workshop: one(workshops, {
    fields: [clients.workshopId],
    references: [workshops.id],
  }),
  measurements: many(measurements),
  orders: many(orders),
}));

export const measurementsRelations = relations(measurements, ({ one }) => ({
  workshop: one(workshops, {
    fields: [measurements.workshopId],
    references: [workshops.id],
  }),
  client: one(clients, {
    fields: [measurements.clientId],
    references: [clients.id],
  }),
}));

export const ordersRelations = relations(orders, ({ one, many }) => ({
  workshop: one(workshops, {
    fields: [orders.workshopId],
    references: [workshops.id],
  }),
  client: one(clients, {
    fields: [orders.clientId],
    references: [clients.id],
  }),
  payments: many(payments),
  statusHistory: many(orderStatusHistory),
}));

export const paymentsRelations = relations(payments, ({ one }) => ({
  workshop: one(workshops, {
    fields: [payments.workshopId],
    references: [workshops.id],
  }),
  order: one(orders, {
    fields: [payments.orderId],
    references: [orders.id],
  }),
}));

export const orderStatusHistoryRelations = relations(orderStatusHistory, ({ one }) => ({
  workshop: one(workshops, {
    fields: [orderStatusHistory.workshopId],
    references: [workshops.id],
  }),
  order: one(orders, {
    fields: [orderStatusHistory.orderId],
    references: [orders.id],
  }),
}));

export const portfolioRelations = relations(portfolio, ({ one }) => ({
  workshop: one(workshops, {
    fields: [portfolio.workshopId],
    references: [workshops.id],
  }),
}));

export type WorkshopRecord = typeof workshops.$inferSelect;
export type UserRecord = typeof users.$inferSelect;
export type ClientRecord = typeof clients.$inferSelect;
export type MeasurementRecord = typeof measurements.$inferSelect;
export type OrderRecord = typeof orders.$inferSelect;
export type PaymentRecord = typeof payments.$inferSelect;
export type OrderStatusHistoryRecord = typeof orderStatusHistory.$inferSelect;
export type PortfolioRecord = typeof portfolio.$inferSelect;
