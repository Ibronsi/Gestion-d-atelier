import { Router, type IRouter } from "express";
import { and, desc, eq, ilike, or, sql, type SQL } from "drizzle-orm";
import { db, isDatabaseConfigured } from "@workspace/db";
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

type OrderStatus = (typeof orderStatuses)[number];
type Category = "homme" | "femme";
type UserRole = "admin" | "employe";

// MOCKED — in-memory fallback active only when DATABASE_URL is unset; data is lost on container restart
const memStore = {
  nextClientId: 1,
  nextMeasurementId: 1,
  nextOrderId: 1,
  nextHistoryId: 1,
  nextPortfolioId: 1,
  clients: [] as Array<{
    id: number;
    name: string;
    phone: string;
    notes: string | null;
    createdAt: Date;
  }>,
  measurements: [] as Array<{
    id: number;
    clientId: number;
    values: Record<string, string>;
    takenAt: Date;
  }>,
  orders: [] as Array<{
    id: number;
    clientId: number;
    category: Category;
    description: string;
    fabric: string | null;
    totalPrice: number;
    deposit: number;
    deliveryDate: string | null;
    status: OrderStatus;
    createdAt: Date;
  }>,
  statusHistory: [] as Array<{
    id: number;
    orderId: number;
    status: OrderStatus;
    changedAt: Date;
  }>,
  portfolio: [] as Array<{
    id: number;
    title: string;
    category: Category;
    imageUrl: string;
    createdAt: Date;
  }>,
  users: [] as Array<{
    id: number;
    name: string;
    role: UserRole;
  }>,
};

function memOrderViews(filter?: {
  status?: OrderStatus;
  category?: Category;
  clientId?: number;
  orderId?: number;
}) {
  return memStore.orders
    .filter((o) => {
      if (filter?.status && o.status !== filter.status) return false;
      if (filter?.category && o.category !== filter.category) return false;
      if (filter?.clientId != null && o.clientId !== filter.clientId) return false;
      if (filter?.orderId != null && o.id !== filter.orderId) return false;
      return true;
    })
    .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime())
    .map((order) => {
      const client = memStore.clients.find((c) => c.id === order.clientId);
      return orderView(order, client?.name ?? "Client");
    });
}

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
  const orders = isDatabaseConfigured ? await orderViews() : memOrderViews();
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
  if (!isDatabaseConfigured) {
    const q = search?.toLowerCase();
    const rows = memStore.clients
      .filter((c) => !q || c.name.toLowerCase().includes(q) || c.phone.toLowerCase().includes(q))
      .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime())
      .map((client) => ({
        ...client,
        orderCount: memStore.orders.filter((o) => o.clientId === client.id).length,
      }));
    res.json(ListClientsResponse.parse(rows));
    return;
  }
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
  if (!isDatabaseConfigured) {
    const client = {
      id: memStore.nextClientId++,
      name: parsed.data.name,
      phone: parsed.data.phone,
      notes: parsed.data.notes?.trim() ? parsed.data.notes : null,
      createdAt: new Date(),
    };
    memStore.clients.push(client);
    res.status(201).json(CreateClientResponse.parse({ ...client, orderCount: 0 }));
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
  if (!isDatabaseConfigured) {
    const client = memStore.clients.find((c) => c.id === params.data.clientId);
    if (!client) {
      res.status(404).json({ error: "Client introuvable" });
      return;
    }
    const orders = memOrderViews({ clientId: client.id });
    const measurements = memStore.measurements
      .filter((m) => m.clientId === client.id)
      .sort((a, b) => b.takenAt.getTime() - a.takenAt.getTime());
    res.json(GetClientResponse.parse({ ...client, orderCount: orders.length, orders, measurements }));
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
  if (!isDatabaseConfigured) {
    const client = memStore.clients.find((c) => c.id === params.data.clientId);
    if (!client) {
      res.status(404).json({ error: "Client introuvable" });
      return;
    }
    const measurement = {
      id: memStore.nextMeasurementId++,
      clientId: params.data.clientId,
      values: body.data.values,
      takenAt: new Date(),
    };
    memStore.measurements.push(measurement);
    res.status(201).json(CreateMeasurementResponse.parse(measurement));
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
  if (!isDatabaseConfigured) {
    const rows = memOrderViews({
      status: parsed.data.status,
      category: parsed.data.category,
    });
    res.json(ListOrdersResponse.parse(rows));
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
  if (!isDatabaseConfigured) {
    const client = memStore.clients.find((c) => c.id === parsed.data.clientId);
    if (!client) {
      res.status(404).json({ error: "Client introuvable" });
      return;
    }
    const order = {
      id: memStore.nextOrderId++,
      clientId: parsed.data.clientId,
      category: parsed.data.category,
      description: parsed.data.description,
      fabric: parsed.data.fabric?.trim() ? parsed.data.fabric : null,
      totalPrice: parsed.data.totalPrice,
      deposit: parsed.data.deposit,
      deliveryDate: parsed.data.deliveryDate ? parsed.data.deliveryDate.toISOString().slice(0, 10) : null,
      status: "mesure_prise" as const,
      createdAt: new Date(),
    };
    memStore.orders.push(order);
    memStore.statusHistory.push({
      id: memStore.nextHistoryId++,
      orderId: order.id,
      status: order.status,
      changedAt: new Date(),
    });
    res.status(201).json(CreateOrderResponse.parse(orderView(order, client.name)));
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
  if (!isDatabaseConfigured) {
    const order = memStore.orders.find((o) => o.id === params.data.orderId);
    if (!order) {
      res.status(404).json({ error: "Commande introuvable" });
      return;
    }
    const client = memStore.clients.find((c) => c.id === order.clientId);
    const statusHistory = memStore.statusHistory
      .filter((h) => h.orderId === order.id)
      .sort((a, b) => b.changedAt.getTime() - a.changedAt.getTime());
    const measurements = memStore.measurements
      .filter((m) => m.clientId === order.clientId)
      .sort((a, b) => b.takenAt.getTime() - a.takenAt.getTime());
    res.json(GetOrderResponse.parse({
      ...orderView(order, client?.name ?? "Client"),
      clientPhone: client?.phone ?? "",
      clientNotes: client?.notes ?? null,
      statusHistory,
      measurements,
    }));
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
  if (!isDatabaseConfigured) {
    const order = memStore.orders.find((o) => o.id === params.data.orderId);
    if (!order) {
      res.status(404).json({ error: "Commande introuvable" });
      return;
    }
    order.status = body.data.status;
    memStore.statusHistory.push({
      id: memStore.nextHistoryId++,
      orderId: order.id,
      status: order.status,
      changedAt: new Date(),
    });
    const client = memStore.clients.find((c) => c.id === order.clientId);
    res.json(UpdateOrderStatusResponse.parse(orderView(order, client?.name ?? "Client")));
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
  if (!isDatabaseConfigured) {
    const rows = memStore.portfolio
      .filter((item) => !parsed.data.category || item.category === parsed.data.category)
      .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime());
    res.json(ListPortfolioResponse.parse(rows));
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
  if (!isDatabaseConfigured) {
    const item = {
      id: memStore.nextPortfolioId++,
      title: parsed.data.title,
      category: parsed.data.category,
      imageUrl: parsed.data.imageUrl,
      createdAt: new Date(),
    };
    memStore.portfolio.push(item);
    res.status(201).json(CreatePortfolioItemResponse.parse(item));
    return;
  }
  const [item] = await db.insert(portfolioTable).values(parsed.data).returning();
  res.status(201).json(CreatePortfolioItemResponse.parse(item));
});

router.get("/users", async (_req, res): Promise<void> => {
  if (!isDatabaseConfigured) {
    const users = [...memStore.users].sort((a, b) => a.name.localeCompare(b.name));
    res.json(ListUsersResponse.parse(users));
    return;
  }
  const users = await db.select().from(usersTable).orderBy(usersTable.name);
  res.json(ListUsersResponse.parse(users));
});

export default router;