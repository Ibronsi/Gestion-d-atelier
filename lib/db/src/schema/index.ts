import { createInsertSchema } from "drizzle-zod";
import { z } from "zod/v4";
import {
  date,
  integer,
  jsonb,
  pgEnum,
  pgTable,
  serial,
  text,
  timestamp,
} from "drizzle-orm/pg-core";

export const categoryEnum = pgEnum("category", ["homme", "femme"]);
export const orderStatusEnum = pgEnum("order_status", [
  "mesure_prise",
  "tissu_achete",
  "en_couture",
  "essayage",
  "pret",
  "livre",
]);
export const userRoleEnum = pgEnum("user_role", ["admin", "employe"]);

export const clientsTable = pgTable("clients", {
  id: serial("id").primaryKey(),
  name: text("name").notNull(),
  phone: text("phone").notNull(),
  notes: text("notes"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export const measurementsTable = pgTable("measurements", {
  id: serial("id").primaryKey(),
  clientId: integer("client_id").notNull().references(() => clientsTable.id, { onDelete: "cascade" }),
  values: jsonb("values").$type<Record<string, string>>().notNull(),
  takenAt: timestamp("taken_at", { withTimezone: true }).notNull().defaultNow(),
});

export const ordersTable = pgTable("orders", {
  id: serial("id").primaryKey(),
  clientId: integer("client_id").notNull().references(() => clientsTable.id),
  category: categoryEnum("category").notNull(),
  description: text("description").notNull(),
  fabric: text("fabric"),
  totalPrice: integer("total_price").notNull(),
  deposit: integer("deposit").notNull().default(0),
  deliveryDate: date("delivery_date", { mode: "string" }),
  status: orderStatusEnum("status").notNull().default("mesure_prise"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export const orderStatusHistoryTable = pgTable("order_status_history", {
  id: serial("id").primaryKey(),
  orderId: integer("order_id").notNull().references(() => ordersTable.id, { onDelete: "cascade" }),
  status: orderStatusEnum("status").notNull(),
  changedAt: timestamp("changed_at", { withTimezone: true }).notNull().defaultNow(),
});

export const portfolioTable = pgTable("portfolio", {
  id: serial("id").primaryKey(),
  title: text("title").notNull(),
  category: categoryEnum("category").notNull(),
  imageUrl: text("image_url").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export const usersTable = pgTable("users", {
  id: serial("id").primaryKey(),
  name: text("name").notNull(),
  role: userRoleEnum("role").notNull().default("employe"),
});

export const insertClientSchema = createInsertSchema(clientsTable).omit({ id: true, createdAt: true });
export const insertMeasurementSchema = createInsertSchema(measurementsTable).omit({ id: true, takenAt: true });
export const insertOrderSchema = createInsertSchema(ordersTable).omit({ id: true, createdAt: true });
export const insertPortfolioSchema = createInsertSchema(portfolioTable).omit({ id: true, createdAt: true });
export const insertUserSchema = createInsertSchema(usersTable).omit({ id: true });
export type Client = typeof clientsTable.$inferSelect;
export type Measurement = typeof measurementsTable.$inferSelect;
export type Order = typeof ordersTable.$inferSelect;
export type PortfolioItem = typeof portfolioTable.$inferSelect;
export type User = typeof usersTable.$inferSelect;
export type OrderStatus = z.infer<typeof orderStatusEnum>;