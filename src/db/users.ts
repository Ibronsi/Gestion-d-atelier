import crypto from 'node:crypto';
import { eq, sql } from 'drizzle-orm';
import { db } from './index.ts';
import { users, workshops, type UserRecord, type WorkshopRecord } from './schema.ts';

export interface ActiveMembership {
  user: UserRecord;
  workshop: WorkshopRecord;
}

function buildWorkshopSlug(name: string): string {
  const base = name
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 40);
  const suffix = crypto.randomBytes(3).toString('hex');
  return `${base || 'atelier'}-${suffix}`;
}

/**
 * Looks up an active user by Firebase UID, or atomically claims a pending
 * pre-invitation matching the verified e-mail address. Never auto-joins an
 * existing workshop without an explicit invitation.
 */
export async function findOrClaimUserWithWorkshop(
  uid: string,
  email: string,
): Promise<ActiveMembership | null> {
  try {
    const normalizedEmail = email.trim().toLowerCase();

    const [existing] = await db
      .select({ user: users, workshop: workshops })
      .from(users)
      .innerJoin(workshops, eq(users.workshopId, workshops.id))
      .where(eq(users.uid, uid));

    if (existing) {
      if (normalizedEmail && existing.user.email !== normalizedEmail) {
        const [updated] = await db
          .update(users)
          .set({ email: normalizedEmail })
          .where(eq(users.id, existing.user.id))
          .returning();
        return { user: updated, workshop: existing.workshop };
      }
      return existing;
    }

    if (!normalizedEmail) {
      return null;
    }

    const [invited] = await db
      .select({ user: users, workshop: workshops })
      .from(users)
      .innerJoin(workshops, eq(users.workshopId, workshops.id))
      .where(
        sql`lower(${users.email}) = ${normalizedEmail} AND ${users.uid} LIKE 'invited:%'`,
      );

    if (!invited) {
      return null;
    }

    const [claimed] = await db
      .update(users)
      .set({ uid, email: normalizedEmail })
      .where(sql`${users.id} = ${invited.user.id} AND ${users.uid} LIKE 'invited:%'`)
      .returning();

    if (!claimed) {
      return null;
    }

    return { user: claimed, workshop: invited.workshop };
  } catch (error) {
    console.error('Database membership lookup failed:', error);
    throw new Error('Database query failed. Please try again later.', {
      cause: error,
    });
  }
}

export async function createWorkshopWithOwner(params: {
  uid: string;
  email: string;
  ownerName: string;
  workshopName: string;
  phone?: string | null;
  address?: string | null;
  currency: string;
}): Promise<ActiveMembership> {
  const normalizedEmail = params.email.trim().toLowerCase();
  const safeOwnerName =
    params.ownerName.trim() ||
    (normalizedEmail.includes('@') ? normalizedEmail.split('@')[0] : 'Responsable');

  return db.transaction(async (tx) => {
    const [workshop] = await tx
      .insert(workshops)
      .values({
        name: params.workshopName.trim(),
        slug: buildWorkshopSlug(params.workshopName),
        phone: params.phone?.trim() ? params.phone.trim() : null,
        address: params.address?.trim() ? params.address.trim() : null,
        currency: params.currency,
        plan: 'essai',
      })
      .returning();

    const [user] = await tx
      .insert(users)
      .values({
        workshopId: workshop.id,
        uid: params.uid,
        email: normalizedEmail || `${params.uid}@atelier.local`,
        name: safeOwnerName,
        role: 'admin',
      })
      .returning();

    return { user, workshop };
  });
}
