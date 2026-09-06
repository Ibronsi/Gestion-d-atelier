import { Router, type IRouter } from "express";
import { and, desc, eq, ilike, or, sql, type SQL } from "drizzle-orm";
import { db } from "@workspace/db";
import {
  clientsTable,
  measurementsTable,
  orderStatusHistoryTable,
  ordersTable,
  portfolioTable,
  usersTable,
} from "@workspace/db";
import {
  CreateClientBody,
  CreateClientResponse,
  CreateMeasurementBody,
  CreateMeasurementParams,
  CreateMeasurementResponse,
  CreateOrderBody,
  CreateOrderResponse,
  CreatePortfolioItemBody,
  CreatePortfolioItemResponse,
  GetClientParams,
  GetClientResponse,
  GetDashboardResponse,
  GetOrderParams,
  GetOrderResponse,
  ListClientsQueryParams,
  ListClientsResponse,
  ListOrdersQueryParams,
  ListOrdersResponse,
  ListPortfolioQueryParams,
  ListPortfolioResponse,
  ListUsersResponse,
  UpdateOrderStatusBody,
  UpdateOrderStatusParams,
  UpdateOrderStatusResponse,
} from "@workspace/api-zod";

const router: IRouter = Router();

const orderStatuses = [
  "mesure_prise",
  "tissu_achete",
  "en_couture",
  "essayage",
  "pret",
  "livre",
] as const;

function orderView(
  row: typeof ordersTable.$inferSelect,
  clientName: string,
) {
  return {
    ...row,
    clientName,
    remaining: Math.max(0, row.totalPrice - row.deposit),
  };
}

async function orderViews(where?: SQL) {
  const rows = await db
    .select({ order: ordersTable, clientName: clientsTable.name })
    .from(ordersTable)
    .innerJoin(clientsTable, eq(ordersTable.clientId, clientsTable.id))
    .where(where)
    .orderBy(desc(ordersTable.createdAt));
  return rows.map(({ order, clientName }) => orderView(order, clientName));
}

router.get("/dashboard", async (_req, res): Promise<void> => {
  const orders = await orderViews();
  const today = new Date();
  const nextWeek = new Date(today);
  nextWeek.setDate(today.getDate() + 7);
  const counts = Object.fromEntries(
    orderStatuses.map((status) => [status, orders.filter((order) => order.status === status).length]),
  );
  const upcoming = orders.filter((order) => {
    if (!order.deliveryDate) return false;
    const date = new Date(`${order.deliveryDate}T00:00:00`);
    return date >= new Date(today.toDateString()) && date <= nextWeek;
  });
  const result = {
    counts,
    upcoming,
    totalRevenue: orders.reduce((sum, order) => sum + order.deposit, 0),
    totalOutstanding: orders.reduce((sum, order) => sum + order.remaining, 0),
  };
  res.json(GetDashboardResponse.parse(result));
});

router.get("/clients", async (req, res): Promise<void> => {
  const parsed = ListClientsQueryParams.safeParse(req.query);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.message });
    return;
  }
  const search = parsed.data.search?.trim();
  const rows = await db
    .select({
      client: clientsTable,
      orderCount: sql<number>`count(${ordersTable.id})::int`,
    })
    .from(clientsTable)
    .leftJoin(ordersTable, eq(ordersTable.clientId, clientsTable.id))
    .where(
      search
        ? or(
            ilike(clientsTable.name, `%${search}%`),
            ilike(clientsTable.phone, `%${search}%`),
          )
        : undefined,
    )
    .groupBy(clientsTable.id)
    .orderBy(desc(clientsTable.createdAt));
  res.json(ListClientsResponse.parse(rows.map(({ client, orderCount }) => ({ ...client, orderCount }))));
});

router.post("/clients", async (req, res): Promise<void> => {
  const parsed = CreateClientBody.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.message });
    return;
  }
  const [client] = await db.insert(clientsTable).values(parsed.data).returning();
  res.status(201).json(CreateClientResponse.parse({ ...client, orderCount: 0 }));
});

router.get("/clients/:clientId", async (req, res): Promise<void> => {
  const params = GetClientParams.safeParse(req.params);
  if (!params.success) {
    res.status(400).json({ error: params.error.message });
    return;
  }
  const [client] = await db.select().from(clientsTable).where(eq(clientsTable.id, params.data.clientId));
  if (!client) {
    res.status(404).json({ error: "Client introuvable" });
    return;
  }
  const orders = await orderViews(eq(ordersTable.clientId, client.id));
  const measurements = await db
    .select()
    .from(measurementsTable)
    .where(eq(measurementsTable.clientId, client.id))
    .orderBy(desc(measurementsTable.takenAt));
  res.json(GetClientResponse.parse({ ...client, orderCount: orders.length, orders, measurements }));
});

router.post("/clients/:clientId/measurements", async (req, res): Promise<void> => {
  const params = CreateMeasurementParams.safeParse(req.params);
  const body = CreateMeasurementBody.safeParse(req.body);
  if (!params.success || !body.success) {
    res.status(400).json({ error: "Mensurations invalides" });
    return;
  }
  const [client] = await db.select({ id: clientsTable.id }).from(clientsTable).where(eq(clientsTable.id, params.data.clientId));
  if (!client) {
    res.status(404).json({ error: "Client introuvable" });
    return;
  }
  const [measurement] = await db
    .insert(measurementsTable)
    .values({ clientId: params.data.clientId, values: body.data.values })
    .returning();
  res.status(201).json(CreateMeasurementResponse.parse(measurement));
});

router.get("/orders", async (req, res): Promise<void> => {
  const parsed = ListOrdersQueryParams.safeParse(req.query);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.message });
    return;
  }
  const filters = [
    parsed.data.status ? eq(ordersTable.status, parsed.data.status) : undefined,
    parsed.data.category ? eq(ordersTable.category, parsed.data.category) : undefined,
  ].filter(Boolean) as Parameters<typeof and>;
  const rows = await orderViews(filters.length ? and(...filters) : undefined);
  res.json(ListOrdersResponse.parse(rows));
});

router.post("/orders", async (req, res): Promise<void> => {
  const parsed = CreateOrderBody.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.message });
    return;
  }
  if (parsed.data.deposit > parsed.data.totalPrice) {
    res.status(400).json({ error: "L'acompte ne peut pas dépasser le prix total." });
    return;
  }
  const [client] = await db.select({ id: clientsTable.id }).from(clientsTable).where(eq(clientsTable.id, parsed.data.clientId));
  if (!client) {
    res.status(404).json({ error: "Client introuvable" });
    return;
  }
  const [order] = await db
    .insert(ordersTable)
    .values({
      ...parsed.data,
      deliveryDate: parsed.data.deliveryDate ? parsed.data.deliveryDate.toISOString().slice(0, 10) : null,
    })
    .returning();
  await db.insert(orderStatusHistoryTable).values({ orderId: order.id, status: order.status });
  const [created] = await orderViews(eq(ordersTable.id, order.id));
  res.status(201).json(CreateOrderResponse.parse(created));
});

router.get("/orders/:orderId", async (req, res): Promise<void> => {
  const params = GetOrderParams.safeParse(req.params);
  if (!params.success) {
    res.status(400).json({ error: params.error.message });
    return;
  }
  const [row] = await db
    .select({ order: ordersTable, clientName: clientsTable.name, clientPhone: clientsTable.phone, clientNotes: clientsTable.notes })
    .from(ordersTable)
    .innerJoin(clientsTable, eq(ordersTable.clientId, clientsTable.id))
    .where(eq(ordersTable.id, params.data.orderId));
  if (!row) {
    res.status(404).json({ error: "Commande introuvable" });
    return;
  }
  const statusHistory = await db
    .select()
    .from(orderStatusHistoryTable)
    .where(eq(orderStatusHistoryTable.orderId, row.order.id))
    .orderBy(desc(orderStatusHistoryTable.changedAt));
  const measurements = await db
    .select()
    .from(measurementsTable)
    .where(eq(measurementsTable.clientId, row.order.clientId))
    .orderBy(desc(measurementsTable.takenAt));
  res.json(GetOrderResponse.parse({
    ...orderView(row.order, row.clientName),
    clientPhone: row.clientPhone,
    clientNotes: row.clientNotes,
    statusHistory,
    measurements,
  }));
});

router.patch("/orders/:orderId/status", async (req, res): Promise<void> => {
  const params = UpdateOrderStatusParams.safeParse(req.params);
  const body = UpdateOrderStatusBody.safeParse(req.body);
  if (!params.success || !body.success) {
    res.status(400).json({ error: "Statut invalide" });
    return;
  }
  const [order] = await db
    .update(ordersTable)
    .set({ status: body.data.status })
    .where(eq(ordersTable.id, params.data.orderId))
    .returning();
  if (!order) {
    res.status(404).json({ error: "Commande introuvable" });
    return;
  }
  await db.insert(orderStatusHistoryTable).values({ orderId: order.id, status: order.status });
  const [updated] = await orderViews(eq(ordersTable.id, order.id));
  res.json(UpdateOrderStatusResponse.parse(updated));
});

router.get("/portfolio", async (req, res): Promise<void> => {
  const parsed = ListPortfolioQueryParams.safeParse(req.query);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.message });
    return;
  }
  const rows = await db.select().from(portfolioTable)
    .where(parsed.data.category ? eq(portfolioTable.category, parsed.data.category) : undefined)
    .orderBy(desc(portfolioTable.createdAt));
  res.json(ListPortfolioResponse.parse(rows));
});

router.post("/portfolio", async (req, res): Promise<void> => {
  const parsed = CreatePortfolioItemBody.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.message });
    return;
  }
  const [item] = await db.insert(portfolioTable).values(parsed.data).returning();
  res.status(201).json(CreatePortfolioItemResponse.parse(item));
});

router.get("/users", async (_req, res): Promise<void> => {
  const users = await db.select().from(usersTable).orderBy(usersTable.name);
  res.json(ListUsersResponse.parse(users));
});

export default router;