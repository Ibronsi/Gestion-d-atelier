import crypto from 'node:crypto';
import { Router, type Request, type Response, type IRouter } from 'express';
import { and, desc, eq, ilike, or, sql, type SQL } from 'drizzle-orm';
import { z } from 'zod';
import { db } from '../db/index.ts';
import {
  clients,
  measurements,
  orderStatusHistory,
  orders,
  payments,
  portfolio,
  users,
  workshops,
  type OrderRecord,
  type WorkshopRecord,
} from '../db/schema.ts';
import { createWorkshopWithOwner, findOrClaimUserWithWorkshop } from '../db/users.ts';
import {
  requireAdmin,
  requireAuth,
  requireFirebaseAuth,
  type AuthRequest,
} from '../middleware/auth.ts';

const router: IRouter = Router();

const orderStatuses = [
  'mesure_prise',
  'tissu_achete',
  'en_couture',
  'essayage',
  'pret',
  'livre',
] as const;

const categories = ['homme', 'femme'] as const;
const paymentMethods = ['especes', 'mobile_money', 'carte', 'virement', 'autre'] as const;
const roles = ['admin', 'employe'] as const;
const supportedCurrencies = ['FCFA', 'XOF', 'XAF', 'EUR', 'USD', 'MAD', 'GNF'] as const;

const safeImageUrlSchema = z
  .string()
  .trim()
  .min(1, 'Image requise')
  .max(2_500_000, 'Image trop volumineuse (max ~1,5 Mo)')
  .refine((val) => {
    if (/^data:image\/(png|jpeg|jpg|webp|gif);base64,[A-Za-z0-9+/=]+$/.test(val)) {
      return true;
    }
    try {
      const parsed = new URL(val);
      return parsed.protocol === 'https:' || parsed.protocol === 'http:';
    } catch {
      return false;
    }
  }, 'URL d’image invalide (utilisez https:// ou importez une image PNG/JPG/WebP).');

const idParamSchema = z.coerce.number().int().positive();

const onboardingSchema = z.object({
  workshopName: z.string().trim().min(2, 'Nom de l’atelier requis (min. 2 caractères)').max(120),
  ownerName: z.string().trim().min(1, 'Votre nom est requis').max(120).optional(),
  phone: z.string().trim().max(60).optional().nullable(),
  address: z.string().trim().max(240).optional().nullable(),
  currency: z.enum(supportedCurrencies).default('FCFA'),
});

const updateWorkshopSchema = z
  .object({
    name: z.string().trim().min(2, 'Nom de l’atelier requis').max(120).optional(),
    phone: z.string().trim().max(60).optional().nullable(),
    address: z.string().trim().max(240).optional().nullable(),
    currency: z.enum(supportedCurrencies).optional(),
  })
  .refine((v) => Object.keys(v).length > 0, 'Aucune modification fournie');

const createClientSchema = z.object({
  name: z.string().trim().min(1, 'Nom requis').max(160),
  phone: z.string().trim().min(1, 'Téléphone requis').max(60),
  notes: z.string().trim().max(2000).optional().nullable(),
});

const updateClientSchema = createClientSchema.partial().refine(
  (v) => Object.keys(v).length > 0,
  'Aucune modification fournie',
);

const createMeasurementSchema = z.object({
  values: z
    .record(z.string().trim().min(1).max(60), z.string().trim().min(1).max(60))
    .refine((v) => Object.keys(v).length > 0, 'Saisissez au moins une mesure'),
});

const createOrderSchema = z.object({
  clientId: z.coerce.number().int().positive(),
  category: z.enum(categories),
  description: z.string().trim().min(1, 'Description requise').max(300),
  fabric: z.string().trim().max(200).optional().nullable(),
  totalPrice: z.coerce.number().int().min(0).max(100_000_000),
  deposit: z.coerce.number().int().min(0).max(100_000_000).default(0),
  paymentMethod: z.enum(paymentMethods).optional().default('especes'),
  deliveryDate: z
    .string()
    .trim()
    .optional()
    .nullable()
    .transform((v) => (v && v.length > 0 ? v : null))
    .refine(
      (v) => v === null || /^\d{4}-\d{2}-\d{2}$/.test(v),
      'Date de livraison invalide',
    ),
});

const updateOrderSchema = z
  .object({
    category: z.enum(categories).optional(),
    description: z.string().trim().min(1).max(300).optional(),
    fabric: z.string().trim().max(200).optional().nullable(),
    totalPrice: z.coerce.number().int().min(0).max(100_000_000).optional(),
    deliveryDate: z
      .string()
      .trim()
      .optional()
      .nullable()
      .transform((v) => (v === undefined ? undefined : v && v.length > 0 ? v : null))
      .refine(
        (v) => v === undefined || v === null || /^\d{4}-\d{2}-\d{2}$/.test(v),
        'Date de livraison invalide',
      ),
  })
  .refine((v) => Object.keys(v).length > 0, 'Aucune modification fournie');

const updateStatusSchema = z.object({
  status: z.enum(orderStatuses),
});

const createPaymentSchema = z.object({
  amount: z.coerce.number().int().positive('Le montant doit être supérieur à 0').max(100_000_000),
  method: z.enum(paymentMethods).default('especes'),
  note: z.string().trim().max(300).optional().nullable(),
});

const createPortfolioSchema = z.object({
  title: z.string().trim().min(1, 'Titre requis').max(160),
  category: z.enum(categories),
  imageUrl: safeImageUrlSchema,
});

const createUserSchema = z.object({
  name: z.string().trim().min(1, 'Nom requis').max(120),
  email: z.string().trim().email('E-mail invalide').max(200),
  role: z.enum(roles).default('employe'),
});

const updateUserSchema = z
  .object({
    name: z.string().trim().min(1).max(120).optional(),
    role: z.enum(roles).optional(),
  })
  .refine((v) => Object.keys(v).length > 0, 'Aucune modification fournie');

function parseId(raw: unknown): number | null {
  const result = idParamSchema.safeParse(raw);
  return result.success ? result.data : null;
}

function orderView(row: OrderRecord, clientName: string) {
  return {
    ...row,
    clientName,
    remaining: Math.max(0, row.totalPrice - row.deposit),
  };
}

function serializeUser(row: typeof users.$inferSelect) {
  return {
    id: row.id,
    workshopId: row.workshopId,
    name: row.name,
    email: row.email,
    role: row.role,
    createdAt: row.createdAt,
    pending: row.uid.startsWith('invited:'),
  };
}

function serializeWorkshop(row: WorkshopRecord) {
  return {
    id: row.id,
    name: row.name,
    slug: row.slug,
    phone: row.phone,
    address: row.address,
    currency: row.currency,
    plan: row.plan,
    createdAt: row.createdAt,
  };
}

function handleDbError(res: Response, label: string, err: unknown): void {
  console.error(`${label}:`, err);
  res.status(500).json({ error: 'Une erreur serveur est survenue. Veuillez réessayer.' });
}

async function fetchOrderViews(workshopId: number, extraWhere?: SQL) {
  const baseWhere = and(eq(orders.workshopId, workshopId), eq(clients.workshopId, workshopId));
  const rows = await db
    .select({ order: orders, clientName: clients.name })
    .from(orders)
    .innerJoin(clients, eq(orders.clientId, clients.id))
    .where(extraWhere ? and(baseWhere, extraWhere) : baseWhere)
    .orderBy(desc(orders.createdAt));
  return rows.map(({ order, clientName }) => orderView(order, clientName));
}

const trackingTokenRegex = /^[A-Za-z0-9_-]{20,64}$/;

function generateTrackingToken(): string {
  return crypto.randomBytes(18).toString('base64url');
}

// Public health check
router.get('/healthz', (_req: Request, res: Response) => {
  res.json({ status: 'ok' });
});

// Public client-facing order tracking endpoint (no login required, strictly minimal fields)
router.get('/public/tracking/:token', async (req: Request, res: Response): Promise<void> => {
  const token = typeof req.params.token === 'string' ? req.params.token.trim() : '';
  if (!trackingTokenRegex.test(token)) {
    res.status(404).json({ error: 'Lien de suivi introuvable ou expiré.' });
    return;
  }
  try {
    const [row] = await db
      .select({
        order: {
          id: orders.id,
          workshopId: orders.workshopId,
          category: orders.category,
          description: orders.description,
          fabric: orders.fabric,
          totalPrice: orders.totalPrice,
          deposit: orders.deposit,
          deliveryDate: orders.deliveryDate,
          status: orders.status,
          createdAt: orders.createdAt,
        },
        clientName: clients.name,
        workshop: {
          name: workshops.name,
          phone: workshops.phone,
          address: workshops.address,
          currency: workshops.currency,
        },
      })
      .from(orders)
      .innerJoin(clients, and(eq(orders.clientId, clients.id), eq(clients.workshopId, orders.workshopId)))
      .innerJoin(workshops, eq(orders.workshopId, workshops.id))
      .where(eq(orders.trackingToken, token));

    if (!row) {
      res.status(404).json({ error: 'Lien de suivi introuvable ou expiré.' });
      return;
    }

    const history = await db
      .select({
        status: orderStatusHistory.status,
        changedAt: orderStatusHistory.changedAt,
      })
      .from(orderStatusHistory)
      .where(
        and(
          eq(orderStatusHistory.orderId, row.order.id),
          eq(orderStatusHistory.workshopId, row.order.workshopId),
        ),
      )
      .orderBy(desc(orderStatusHistory.changedAt));

    res.json({
      workshop: row.workshop,
      order: {
        id: row.order.id,
        clientName: row.clientName,
        category: row.order.category,
        description: row.order.description,
        fabric: row.order.fabric,
        status: row.order.status,
        deliveryDate: row.order.deliveryDate,
        totalPrice: row.order.totalPrice,
        deposit: row.order.deposit,
        remaining: Math.max(0, row.order.totalPrice - row.order.deposit),
        createdAt: row.order.createdAt,
      },
      statusHistory: history,
    });
  } catch (err) {
    handleDbError(res, 'Public tracking lookup failed', err);
  }
});

// Session inspection & SaaS workshop onboarding (Firebase token only)
router.get('/auth/me', requireFirebaseAuth, async (req: AuthRequest, res: Response): Promise<void> => {
  try {
    const decoded = req.user!;
    const membership = await findOrClaimUserWithWorkshop(decoded.uid, decoded.email ?? '');
    if (!membership) {
      res.json({
        status: 'onboarding',
        email: decoded.email ?? '',
        name: typeof decoded.name === 'string' ? decoded.name : '',
      });
      return;
    }
    res.json({
      status: 'active',
      user: serializeUser(membership.user),
      workshop: serializeWorkshop(membership.workshop),
    });
  } catch (err) {
    handleDbError(res, 'Auth session lookup failed', err);
  }
});

router.post(
  '/auth/onboarding',
  requireFirebaseAuth,
  async (req: AuthRequest, res: Response): Promise<void> => {
    const parsed = onboardingSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Informations invalides.' });
      return;
    }
    const decoded = req.user!;
    try {
      const existing = await findOrClaimUserWithWorkshop(decoded.uid, decoded.email ?? '');
      if (existing) {
        res.status(409).json({
          error: 'Votre compte est déjà rattaché à un atelier.',
        });
        return;
      }

      const fallbackOwner =
        parsed.data.ownerName ||
        (typeof decoded.name === 'string' ? decoded.name : '') ||
        'Responsable';

      const created = await createWorkshopWithOwner({
        uid: decoded.uid,
        email: decoded.email ?? '',
        ownerName: fallbackOwner,
        workshopName: parsed.data.workshopName,
        phone: parsed.data.phone ?? null,
        address: parsed.data.address ?? null,
        currency: parsed.data.currency,
      });

      res.status(201).json({
        status: 'active',
        user: serializeUser(created.user),
        workshop: serializeWorkshop(created.workshop),
      });
    } catch (err) {
      handleDbError(res, 'Workshop onboarding failed', err);
    }
  },
);

// Protect all tenant routes with verified Firebase Auth + active workshop membership
router.use(requireAuth);

// --- WORKSHOP SETTINGS ---
router.get('/workshop', async (req: AuthRequest, res: Response): Promise<void> => {
  const workshopId = req.workshopId!;
  try {
    const [workshop] = await db.select().from(workshops).where(eq(workshops.id, workshopId));
    if (!workshop) {
      res.status(404).json({ error: 'Atelier introuvable.' });
      return;
    }
    const [{ clientsCount }] = await db
      .select({ clientsCount: sql<number>`count(*)::int` })
      .from(clients)
      .where(eq(clients.workshopId, workshopId));
    const [{ ordersCount }] = await db
      .select({ ordersCount: sql<number>`count(*)::int` })
      .from(orders)
      .where(eq(orders.workshopId, workshopId));
    const [{ teamCount }] = await db
      .select({ teamCount: sql<number>`count(*)::int` })
      .from(users)
      .where(eq(users.workshopId, workshopId));

    res.json({
      workshop: serializeWorkshop(workshop),
      stats: { clientsCount, ordersCount, teamCount },
    });
  } catch (err) {
    handleDbError(res, 'Get workshop failed', err);
  }
});

router.patch(
  '/workshop',
  requireAdmin,
  async (req: AuthRequest, res: Response): Promise<void> => {
    const parsed = updateWorkshopSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Données invalides.' });
      return;
    }
    const workshopId = req.workshopId!;
    try {
      const [updated] = await db
        .update(workshops)
        .set({
          ...(parsed.data.name !== undefined ? { name: parsed.data.name } : {}),
          ...(parsed.data.phone !== undefined
            ? { phone: parsed.data.phone ? parsed.data.phone : null }
            : {}),
          ...(parsed.data.address !== undefined
            ? { address: parsed.data.address ? parsed.data.address : null }
            : {}),
          ...(parsed.data.currency !== undefined ? { currency: parsed.data.currency } : {}),
        })
        .where(eq(workshops.id, workshopId))
        .returning();
      if (!updated) {
        res.status(404).json({ error: 'Atelier introuvable.' });
        return;
      }
      res.json(serializeWorkshop(updated));
    } catch (err) {
      handleDbError(res, 'Update workshop failed', err);
    }
  },
);

// --- DASHBOARD ---
router.get('/dashboard', async (req: AuthRequest, res: Response): Promise<void> => {
  try {
    const allOrders = await fetchOrderViews(req.workshopId!);
    const today = new Date();
    const startOfToday = new Date(today.getFullYear(), today.getMonth(), today.getDate());
    const nextWeek = new Date(startOfToday);
    nextWeek.setDate(startOfToday.getDate() + 7);

    const counts = Object.fromEntries(
      orderStatuses.map((status) => [
        status,
        allOrders.filter((order) => order.status === status).length,
      ]),
    );
    const upcoming = allOrders.filter((order) => {
      if (!order.deliveryDate || order.status === 'livre') return false;
      const date = new Date(`${order.deliveryDate}T00:00:00`);
      return date >= startOfToday && date <= nextWeek;
    });

    res.json({
      counts,
      upcoming,
      totalRevenue: allOrders.reduce((sum, order) => sum + order.deposit, 0),
      totalOutstanding: allOrders.reduce((sum, order) => sum + order.remaining, 0),
    });
  } catch (err) {
    handleDbError(res, 'Dashboard query failed', err);
  }
});

// --- CLIENTS ---
router.get('/clients', async (req: AuthRequest, res: Response): Promise<void> => {
  const workshopId = req.workshopId!;
  try {
    const search = typeof req.query.search === 'string' ? req.query.search.trim() : '';
    const rows = await db
      .select({
        client: clients,
        orderCount: sql<number>`count(${orders.id})::int`,
      })
      .from(clients)
      .leftJoin(
        orders,
        and(eq(orders.clientId, clients.id), eq(orders.workshopId, workshopId)),
      )
      .where(
        search
          ? and(
              eq(clients.workshopId, workshopId),
              or(
                ilike(clients.name, `%${search}%`),
                ilike(clients.phone, `%${search}%`),
              ),
            )
          : eq(clients.workshopId, workshopId),
      )
      .groupBy(clients.id)
      .orderBy(desc(clients.createdAt));

    res.json(rows.map(({ client, orderCount }) => ({ ...client, orderCount })));
  } catch (err) {
    handleDbError(res, 'List clients failed', err);
  }
});

router.post('/clients', async (req: AuthRequest, res: Response): Promise<void> => {
  const parsed = createClientSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Données client invalides' });
    return;
  }
  try {
    const [client] = await db
      .insert(clients)
      .values({
        workshopId: req.workshopId!,
        name: parsed.data.name,
        phone: parsed.data.phone,
        notes: parsed.data.notes ? parsed.data.notes : null,
      })
      .returning();
    res.status(201).json({ ...client, orderCount: 0 });
  } catch (err) {
    handleDbError(res, 'Create client failed', err);
  }
});

router.get('/clients/:clientId', async (req: AuthRequest, res: Response): Promise<void> => {
  const clientId = parseId(req.params.clientId);
  if (!clientId) {
    res.status(400).json({ error: 'Identifiant client invalide' });
    return;
  }
  const workshopId = req.workshopId!;
  try {
    const [client] = await db
      .select()
      .from(clients)
      .where(and(eq(clients.id, clientId), eq(clients.workshopId, workshopId)));
    if (!client) {
      res.status(404).json({ error: 'Client introuvable' });
      return;
    }
    const clientOrders = await fetchOrderViews(workshopId, eq(orders.clientId, client.id));
    const clientMeasurements = await db
      .select()
      .from(measurements)
      .where(
        and(eq(measurements.clientId, client.id), eq(measurements.workshopId, workshopId)),
      )
      .orderBy(desc(measurements.takenAt));

    res.json({
      ...client,
      orderCount: clientOrders.length,
      orders: clientOrders,
      measurements: clientMeasurements,
    });
  } catch (err) {
    handleDbError(res, 'Get client failed', err);
  }
});

router.patch('/clients/:clientId', async (req: AuthRequest, res: Response): Promise<void> => {
  const clientId = parseId(req.params.clientId);
  const parsed = updateClientSchema.safeParse(req.body);
  if (!clientId || !parsed.success) {
    res.status(400).json({
      error: parsed.success
        ? 'Identifiant client invalide'
        : parsed.error.issues[0]?.message ?? 'Données invalides',
    });
    return;
  }
  try {
    const [updated] = await db
      .update(clients)
      .set({
        ...(parsed.data.name !== undefined ? { name: parsed.data.name } : {}),
        ...(parsed.data.phone !== undefined ? { phone: parsed.data.phone } : {}),
        ...(parsed.data.notes !== undefined
          ? { notes: parsed.data.notes ? parsed.data.notes : null }
          : {}),
      })
      .where(and(eq(clients.id, clientId), eq(clients.workshopId, req.workshopId!)))
      .returning();
    if (!updated) {
      res.status(404).json({ error: 'Client introuvable' });
      return;
    }
    res.json(updated);
  } catch (err) {
    handleDbError(res, 'Update client failed', err);
  }
});

router.delete(
  '/clients/:clientId',
  requireAdmin,
  async (req: AuthRequest, res: Response): Promise<void> => {
    const clientId = parseId(req.params.clientId);
    if (!clientId) {
      res.status(400).json({ error: 'Identifiant client invalide' });
      return;
    }
    try {
      const [deleted] = await db
        .delete(clients)
        .where(and(eq(clients.id, clientId), eq(clients.workshopId, req.workshopId!)))
        .returning({ id: clients.id });
      if (!deleted) {
        res.status(404).json({ error: 'Client introuvable' });
        return;
      }
      res.json({ deleted: true, id: deleted.id });
    } catch (err) {
      handleDbError(res, 'Delete client failed', err);
    }
  },
);

// --- MEASUREMENTS ---
router.post(
  '/clients/:clientId/measurements',
  async (req: AuthRequest, res: Response): Promise<void> => {
    const clientId = parseId(req.params.clientId);
    const parsed = createMeasurementSchema.safeParse(req.body);
    if (!clientId || !parsed.success) {
      res.status(400).json({
        error: parsed.success
          ? 'Identifiant client invalide'
          : parsed.error.issues[0]?.message ?? 'Mensurations invalides',
      });
      return;
    }
    const workshopId = req.workshopId!;
    try {
      const [client] = await db
        .select({ id: clients.id })
        .from(clients)
        .where(and(eq(clients.id, clientId), eq(clients.workshopId, workshopId)));
      if (!client) {
        res.status(404).json({ error: 'Client introuvable' });
        return;
      }
      const [measurement] = await db
        .insert(measurements)
        .values({ workshopId, clientId, values: parsed.data.values })
        .returning();
      res.status(201).json(measurement);
    } catch (err) {
      handleDbError(res, 'Create measurement failed', err);
    }
  },
);

router.delete(
  '/clients/:clientId/measurements/:measurementId',
  requireAdmin,
  async (req: AuthRequest, res: Response): Promise<void> => {
    const clientId = parseId(req.params.clientId);
    const measurementId = parseId(req.params.measurementId);
    if (!clientId || !measurementId) {
      res.status(400).json({ error: 'Identifiant invalide' });
      return;
    }
    try {
      const [deleted] = await db
        .delete(measurements)
        .where(
          and(
            eq(measurements.id, measurementId),
            eq(measurements.clientId, clientId),
            eq(measurements.workshopId, req.workshopId!),
          ),
        )
        .returning({ id: measurements.id });
      if (!deleted) {
        res.status(404).json({ error: 'Prise de mesures introuvable' });
        return;
      }
      res.json({ deleted: true, id: deleted.id });
    } catch (err) {
      handleDbError(res, 'Delete measurement failed', err);
    }
  },
);

// --- ORDERS ---
router.get('/orders', async (req: AuthRequest, res: Response): Promise<void> => {
  try {
    const statusParam =
      typeof req.query.status === 'string' && req.query.status ? req.query.status : undefined;
    const categoryParam =
      typeof req.query.category === 'string' && req.query.category
        ? req.query.category
        : undefined;
    const search = typeof req.query.search === 'string' ? req.query.search.trim() : '';

    if (statusParam && !orderStatuses.includes(statusParam as (typeof orderStatuses)[number])) {
      res.status(400).json({ error: 'Statut invalide' });
      return;
    }
    if (categoryParam && !categories.includes(categoryParam as (typeof categories)[number])) {
      res.status(400).json({ error: 'Catégorie invalide' });
      return;
    }

    const filters: SQL[] = [];
    if (statusParam) {
      filters.push(eq(orders.status, statusParam as (typeof orderStatuses)[number]));
    }
    if (categoryParam) {
      filters.push(eq(orders.category, categoryParam as (typeof categories)[number]));
    }
    if (search) {
      filters.push(
        or(
          ilike(clients.name, `%${search}%`),
          ilike(orders.description, `%${search}%`),
          ilike(orders.fabric, `%${search}%`),
        )!,
      );
    }

    const rows = await fetchOrderViews(
      req.workshopId!,
      filters.length ? and(...filters) : undefined,
    );
    res.json(rows);
  } catch (err) {
    handleDbError(res, 'List orders failed', err);
  }
});

router.post('/orders', async (req: AuthRequest, res: Response): Promise<void> => {
  const parsed = createOrderSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Commande invalide' });
    return;
  }
  if (parsed.data.deposit > parsed.data.totalPrice) {
    res.status(400).json({ error: 'L’acompte ne peut pas dépasser le prix total.' });
    return;
  }
  const workshopId = req.workshopId!;
  try {
    const [client] = await db
      .select({ id: clients.id, name: clients.name })
      .from(clients)
      .where(and(eq(clients.id, parsed.data.clientId), eq(clients.workshopId, workshopId)));
    if (!client) {
      res.status(404).json({ error: 'Client introuvable' });
      return;
    }

    const created = await db.transaction(async (tx) => {
      const [order] = await tx
        .insert(orders)
        .values({
          workshopId,
          clientId: parsed.data.clientId,
          category: parsed.data.category,
          description: parsed.data.description,
          fabric: parsed.data.fabric ? parsed.data.fabric : null,
          totalPrice: parsed.data.totalPrice,
          deposit: parsed.data.deposit,
          deliveryDate: parsed.data.deliveryDate,
          trackingToken: generateTrackingToken(),
        })
        .returning();

      await tx.insert(orderStatusHistory).values({
        workshopId,
        orderId: order.id,
        status: order.status,
      });

      if (parsed.data.deposit > 0) {
        await tx.insert(payments).values({
          workshopId,
          orderId: order.id,
          amount: parsed.data.deposit,
          method: parsed.data.paymentMethod,
          note: 'Acompte initial',
        });
      }

      return order;
    });

    res.status(201).json(orderView(created, client.name));
  } catch (err) {
    handleDbError(res, 'Create order failed', err);
  }
});

router.get('/orders/:orderId', async (req: AuthRequest, res: Response): Promise<void> => {
  const orderId = parseId(req.params.orderId);
  if (!orderId) {
    res.status(400).json({ error: 'Identifiant commande invalide' });
    return;
  }
  const workshopId = req.workshopId!;
  try {
    const [row] = await db
      .select({
        order: orders,
        clientName: clients.name,
        clientPhone: clients.phone,
        clientNotes: clients.notes,
      })
      .from(orders)
      .innerJoin(clients, eq(orders.clientId, clients.id))
      .where(
        and(
          eq(orders.id, orderId),
          eq(orders.workshopId, workshopId),
          eq(clients.workshopId, workshopId),
        ),
      );

    if (!row) {
      res.status(404).json({ error: 'Commande introuvable' });
      return;
    }

    let activeToken = row.order.trackingToken;
    if (!activeToken) {
      activeToken = generateTrackingToken();
      await db
        .update(orders)
        .set({ trackingToken: activeToken })
        .where(and(eq(orders.id, row.order.id), eq(orders.workshopId, workshopId)));
    }

    const statusHistory = await db
      .select()
      .from(orderStatusHistory)
      .where(
        and(
          eq(orderStatusHistory.orderId, row.order.id),
          eq(orderStatusHistory.workshopId, workshopId),
        ),
      )
      .orderBy(desc(orderStatusHistory.changedAt));

    const clientMeasurements = await db
      .select()
      .from(measurements)
      .where(
        and(
          eq(measurements.clientId, row.order.clientId),
          eq(measurements.workshopId, workshopId),
        ),
      )
      .orderBy(desc(measurements.takenAt));

    const orderPayments = await db
      .select()
      .from(payments)
      .where(and(eq(payments.orderId, row.order.id), eq(payments.workshopId, workshopId)))
      .orderBy(desc(payments.paidAt));

    res.json({
      ...orderView({ ...row.order, trackingToken: activeToken }, row.clientName),
      clientPhone: row.clientPhone,
      clientNotes: row.clientNotes,
      statusHistory,
      measurements: clientMeasurements,
      payments: orderPayments,
    });
  } catch (err) {
    handleDbError(res, 'Get order failed', err);
  }
});

router.patch('/orders/:orderId', async (req: AuthRequest, res: Response): Promise<void> => {
  const orderId = parseId(req.params.orderId);
  const parsed = updateOrderSchema.safeParse(req.body);
  if (!orderId || !parsed.success) {
    res.status(400).json({
      error: parsed.success
        ? 'Identifiant commande invalide'
        : parsed.error.issues[0]?.message ?? 'Données invalides',
    });
    return;
  }
  const workshopId = req.workshopId!;
  try {
    const [existing] = await db
      .select()
      .from(orders)
      .where(and(eq(orders.id, orderId), eq(orders.workshopId, workshopId)));
    if (!existing) {
      res.status(404).json({ error: 'Commande introuvable' });
      return;
    }
    if (parsed.data.totalPrice !== undefined && parsed.data.totalPrice < existing.deposit) {
      res.status(400).json({
        error: 'Le prix total ne peut pas être inférieur au montant déjà encaissé.',
      });
      return;
    }

    await db
      .update(orders)
      .set({
        ...(parsed.data.category !== undefined ? { category: parsed.data.category } : {}),
        ...(parsed.data.description !== undefined ? { description: parsed.data.description } : {}),
        ...(parsed.data.fabric !== undefined
          ? { fabric: parsed.data.fabric ? parsed.data.fabric : null }
          : {}),
        ...(parsed.data.totalPrice !== undefined ? { totalPrice: parsed.data.totalPrice } : {}),
        ...(parsed.data.deliveryDate !== undefined
          ? { deliveryDate: parsed.data.deliveryDate }
          : {}),
      })
      .where(and(eq(orders.id, orderId), eq(orders.workshopId, workshopId)));

    const [updated] = await fetchOrderViews(workshopId, eq(orders.id, orderId));
    res.json(updated);
  } catch (err) {
    handleDbError(res, 'Update order failed', err);
  }
});

router.patch(
  '/orders/:orderId/status',
  async (req: AuthRequest, res: Response): Promise<void> => {
    const orderId = parseId(req.params.orderId);
    const parsed = updateStatusSchema.safeParse(req.body);
    if (!orderId || !parsed.success) {
      res.status(400).json({ error: 'Statut invalide' });
      return;
    }
    const workshopId = req.workshopId!;
    try {
      const [existing] = await db
        .select()
        .from(orders)
        .where(and(eq(orders.id, orderId), eq(orders.workshopId, workshopId)));
      if (!existing) {
        res.status(404).json({ error: 'Commande introuvable' });
        return;
      }

      await db.transaction(async (tx) => {
        await tx
          .update(orders)
          .set({ status: parsed.data.status })
          .where(and(eq(orders.id, orderId), eq(orders.workshopId, workshopId)));
        await tx.insert(orderStatusHistory).values({
          workshopId,
          orderId,
          status: parsed.data.status,
        });
      });

      const [updated] = await fetchOrderViews(workshopId, eq(orders.id, orderId));
      res.json(updated);
    } catch (err) {
      handleDbError(res, 'Update order status failed', err);
    }
  },
);

router.post(
  '/orders/:orderId/tracking-token',
  requireAdmin,
  async (req: AuthRequest, res: Response): Promise<void> => {
    const orderId = parseId(req.params.orderId);
    if (!orderId) {
      res.status(400).json({ error: 'Identifiant commande invalide' });
      return;
    }
    try {
      const trackingToken = generateTrackingToken();
      const [updated] = await db
        .update(orders)
        .set({ trackingToken })
        .where(and(eq(orders.id, orderId), eq(orders.workshopId, req.workshopId!)))
        .returning({ id: orders.id, trackingToken: orders.trackingToken });
      if (!updated) {
        res.status(404).json({ error: 'Commande introuvable' });
        return;
      }
      res.json(updated);
    } catch (err) {
      handleDbError(res, 'Regenerate tracking token failed', err);
    }
  },
);

router.delete(
  '/orders/:orderId',
  requireAdmin,
  async (req: AuthRequest, res: Response): Promise<void> => {
    const orderId = parseId(req.params.orderId);
    if (!orderId) {
      res.status(400).json({ error: 'Identifiant commande invalide' });
      return;
    }
    try {
      const [deleted] = await db
        .delete(orders)
        .where(and(eq(orders.id, orderId), eq(orders.workshopId, req.workshopId!)))
        .returning({ id: orders.id });
      if (!deleted) {
        res.status(404).json({ error: 'Commande introuvable' });
        return;
      }
      res.json({ deleted: true, id: deleted.id });
    } catch (err) {
      handleDbError(res, 'Delete order failed', err);
    }
  },
);

// --- PAYMENTS ---
router.post(
  '/orders/:orderId/payments',
  async (req: AuthRequest, res: Response): Promise<void> => {
    const orderId = parseId(req.params.orderId);
    const parsed = createPaymentSchema.safeParse(req.body);
    if (!orderId || !parsed.success) {
      res.status(400).json({
        error: parsed.success
          ? 'Identifiant commande invalide'
          : parsed.error.issues[0]?.message ?? 'Paiement invalide',
      });
      return;
    }
    const workshopId = req.workshopId!;
    const currency = req.workshop?.currency || 'FCFA';
    try {
      const result = await db.transaction(async (tx) => {
        const [order] = await tx
          .select()
          .from(orders)
          .where(and(eq(orders.id, orderId), eq(orders.workshopId, workshopId)));
        if (!order) {
          return { error: 'Commande introuvable', status: 404 as const };
        }
        const remaining = Math.max(0, order.totalPrice - order.deposit);
        if (parsed.data.amount > remaining) {
          return {
            error: `Le montant dépasse le reste à payer (${remaining} ${currency}).`,
            status: 400 as const,
          };
        }

        const [payment] = await tx
          .insert(payments)
          .values({
            workshopId,
            orderId,
            amount: parsed.data.amount,
            method: parsed.data.method,
            note: parsed.data.note ? parsed.data.note : null,
          })
          .returning();

        const [{ totalPaid }] = await tx
          .select({ totalPaid: sql<number>`coalesce(sum(${payments.amount}), 0)::int` })
          .from(payments)
          .where(and(eq(payments.orderId, orderId), eq(payments.workshopId, workshopId)));

        await tx
          .update(orders)
          .set({ deposit: totalPaid })
          .where(and(eq(orders.id, orderId), eq(orders.workshopId, workshopId)));

        return { payment, totalPaid };
      });

      if ('error' in result && result.error !== undefined && result.status !== undefined) {
        res.status(result.status).json({ error: result.error });
        return;
      }

      res.status(201).json(result);
    } catch (err) {
      handleDbError(res, 'Create payment failed', err);
    }
  },
);

router.delete(
  '/orders/:orderId/payments/:paymentId',
  requireAdmin,
  async (req: AuthRequest, res: Response): Promise<void> => {
    const orderId = parseId(req.params.orderId);
    const paymentId = parseId(req.params.paymentId);
    if (!orderId || !paymentId) {
      res.status(400).json({ error: 'Identifiant invalide' });
      return;
    }
    const workshopId = req.workshopId!;
    try {
      const result = await db.transaction(async (tx) => {
        const [deleted] = await tx
          .delete(payments)
          .where(
            and(
              eq(payments.id, paymentId),
              eq(payments.orderId, orderId),
              eq(payments.workshopId, workshopId),
            ),
          )
          .returning({ id: payments.id });
        if (!deleted) {
          return { error: 'Paiement introuvable', status: 404 as const };
        }
        const [{ totalPaid }] = await tx
          .select({ totalPaid: sql<number>`coalesce(sum(${payments.amount}), 0)::int` })
          .from(payments)
          .where(and(eq(payments.orderId, orderId), eq(payments.workshopId, workshopId)));

        await tx
          .update(orders)
          .set({ deposit: totalPaid })
          .where(and(eq(orders.id, orderId), eq(orders.workshopId, workshopId)));
        return { deleted: true, id: deleted.id, totalPaid };
      });

      if ('error' in result && result.error !== undefined && result.status !== undefined) {
        res.status(result.status).json({ error: result.error });
        return;
      }
      res.json(result);
    } catch (err) {
      handleDbError(res, 'Delete payment failed', err);
    }
  },
);

// --- PORTFOLIO ---
router.get('/portfolio', async (req: AuthRequest, res: Response): Promise<void> => {
  const workshopId = req.workshopId!;
  try {
    const categoryParam =
      typeof req.query.category === 'string' && req.query.category
        ? req.query.category
        : undefined;
    if (categoryParam && !categories.includes(categoryParam as (typeof categories)[number])) {
      res.status(400).json({ error: 'Catégorie invalide' });
      return;
    }
    const rows = await db
      .select()
      .from(portfolio)
      .where(
        categoryParam
          ? and(
              eq(portfolio.workshopId, workshopId),
              eq(portfolio.category, categoryParam as (typeof categories)[number]),
            )
          : eq(portfolio.workshopId, workshopId),
      )
      .orderBy(desc(portfolio.createdAt));
    res.json(rows);
  } catch (err) {
    handleDbError(res, 'List portfolio failed', err);
  }
});

router.post('/portfolio', async (req: AuthRequest, res: Response): Promise<void> => {
  const parsed = createPortfolioSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Modèle invalide' });
    return;
  }
  try {
    const [item] = await db
      .insert(portfolio)
      .values({ ...parsed.data, workshopId: req.workshopId! })
      .returning();
    res.status(201).json(item);
  } catch (err) {
    handleDbError(res, 'Create portfolio failed', err);
  }
});

router.delete(
  '/portfolio/:itemId',
  requireAdmin,
  async (req: AuthRequest, res: Response): Promise<void> => {
    const itemId = parseId(req.params.itemId);
    if (!itemId) {
      res.status(400).json({ error: 'Identifiant invalide' });
      return;
    }
    try {
      const [deleted] = await db
        .delete(portfolio)
        .where(and(eq(portfolio.id, itemId), eq(portfolio.workshopId, req.workshopId!)))
        .returning({ id: portfolio.id });
      if (!deleted) {
        res.status(404).json({ error: 'Modèle introuvable' });
        return;
      }
      res.json({ deleted: true, id: deleted.id });
    } catch (err) {
      handleDbError(res, 'Delete portfolio failed', err);
    }
  },
);

// --- TEAM (strictly scoped to caller's workshop) ---
router.get('/users', async (req: AuthRequest, res: Response): Promise<void> => {
  try {
    const rows = await db
      .select()
      .from(users)
      .where(eq(users.workshopId, req.workshopId!))
      .orderBy(users.name);
    res.json(rows.map(serializeUser));
  } catch (err) {
    handleDbError(res, 'List users failed', err);
  }
});

router.post('/users', requireAdmin, async (req: AuthRequest, res: Response): Promise<void> => {
  const parsed = createUserSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Membre invalide' });
    return;
  }
  const workshopId = req.workshopId!;
  try {
    const normalizedEmail = parsed.data.email.toLowerCase();
    const [existing] = await db
      .select({ id: users.id })
      .from(users)
      .where(sql`lower(${users.email}) = ${normalizedEmail}`);
    if (existing) {
      res.status(409).json({
        error: 'Cet e-mail est déjà associé à un compte ou à une invitation.',
      });
      return;
    }
    const [created] = await db
      .insert(users)
      .values({
        workshopId,
        uid: `invited:${crypto.randomUUID()}`,
        name: parsed.data.name,
        email: normalizedEmail,
        role: parsed.data.role,
      })
      .returning();
    res.status(201).json(serializeUser(created));
  } catch (err) {
    handleDbError(res, 'Create user failed', err);
  }
});

router.patch(
  '/users/:userId',
  requireAdmin,
  async (req: AuthRequest, res: Response): Promise<void> => {
    const userId = parseId(req.params.userId);
    const parsed = updateUserSchema.safeParse(req.body);
    if (!userId || !parsed.success) {
      res.status(400).json({
        error: parsed.success
          ? 'Identifiant invalide'
          : parsed.error.issues[0]?.message ?? 'Données invalides',
      });
      return;
    }
    const workshopId = req.workshopId!;
    try {
      const [target] = await db
        .select()
        .from(users)
        .where(and(eq(users.id, userId), eq(users.workshopId, workshopId)));
      if (!target) {
        res.status(404).json({ error: 'Membre introuvable' });
        return;
      }
      if (parsed.data.role === 'employe' && target.role === 'admin') {
        const [{ adminCount }] = await db
          .select({ adminCount: sql<number>`count(*)::int` })
          .from(users)
          .where(and(eq(users.workshopId, workshopId), eq(users.role, 'admin')));
        if (adminCount <= 1) {
          res.status(400).json({ error: 'Impossible de retirer le dernier administrateur.' });
          return;
        }
      }
      const [updated] = await db
        .update(users)
        .set({
          ...(parsed.data.name !== undefined ? { name: parsed.data.name } : {}),
          ...(parsed.data.role !== undefined ? { role: parsed.data.role } : {}),
        })
        .where(and(eq(users.id, userId), eq(users.workshopId, workshopId)))
        .returning();
      res.json(serializeUser(updated));
    } catch (err) {
      handleDbError(res, 'Update user failed', err);
    }
  },
);

router.delete(
  '/users/:userId',
  requireAdmin,
  async (req: AuthRequest, res: Response): Promise<void> => {
    const userId = parseId(req.params.userId);
    if (!userId) {
      res.status(400).json({ error: 'Identifiant invalide' });
      return;
    }
    if (req.appUser?.id === userId) {
      res.status(400).json({ error: 'Vous ne pouvez pas supprimer votre propre compte.' });
      return;
    }
    const workshopId = req.workshopId!;
    try {
      const [target] = await db
        .select()
        .from(users)
        .where(and(eq(users.id, userId), eq(users.workshopId, workshopId)));
      if (!target) {
        res.status(404).json({ error: 'Membre introuvable' });
        return;
      }
      if (target.role === 'admin') {
        const [{ adminCount }] = await db
          .select({ adminCount: sql<number>`count(*)::int` })
          .from(users)
          .where(and(eq(users.workshopId, workshopId), eq(users.role, 'admin')));
        if (adminCount <= 1) {
          res.status(400).json({ error: 'Impossible de supprimer le dernier administrateur.' });
          return;
        }
      }
      await db.delete(users).where(and(eq(users.id, userId), eq(users.workshopId, workshopId)));
      res.json({ deleted: true, id: userId });
    } catch (err) {
      handleDbError(res, 'Delete user failed', err);
    }
  },
);

export default router;
