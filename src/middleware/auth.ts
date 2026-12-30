import type { Request, Response, NextFunction } from 'express';
import type { DecodedIdToken } from 'firebase-admin/auth';
import { adminAuth } from '../lib/firebase-admin.ts';
import { findOrClaimUserWithWorkshop } from '../db/users.ts';
import type { UserRecord, WorkshopRecord } from '../db/schema.ts';

export interface AuthRequest extends Request {
  user?: DecodedIdToken;
  appUser?: UserRecord;
  workshop?: WorkshopRecord;
  workshopId?: number;
}

async function verifyBearerToken(
  req: AuthRequest,
  res: Response,
): Promise<DecodedIdToken | null> {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    res.status(401).json({ error: 'Authentification requise.' });
    return null;
  }

  const token = authHeader.slice('Bearer '.length).trim();
  if (!token) {
    res.status(401).json({ error: 'Jeton d’authentification manquant.' });
    return null;
  }

  try {
    return await adminAuth.verifyIdToken(token);
  } catch (error) {
    console.error('Error verifying Firebase ID token:', error);
    res.status(401).json({ error: 'Session invalide ou expirée. Veuillez vous reconnecter.' });
    return null;
  }
}

/**
 * Verifies the Firebase ID token only (used for /api/auth/me and /api/auth/onboarding).
 */
export const requireFirebaseAuth = async (
  req: AuthRequest,
  res: Response,
  next: NextFunction,
): Promise<void> => {
  const decoded = await verifyBearerToken(req, res);
  if (!decoded) return;
  req.user = decoded;
  next();
};

/**
 * Verifies the Firebase ID token AND ensures the caller belongs to an active
 * workshop (either as an existing member/owner or by claiming an explicit invitation).
 */
export const requireAuth = async (
  req: AuthRequest,
  res: Response,
  next: NextFunction,
): Promise<void> => {
  const decoded = await verifyBearerToken(req, res);
  if (!decoded) return;

  req.user = decoded;
  try {
    const membership = await findOrClaimUserWithWorkshop(
      decoded.uid,
      decoded.email ?? '',
    );
    if (!membership) {
      res.status(403).json({
        code: 'ONBOARDING_REQUIRED',
        error: 'Créez votre espace d’atelier ou faites-vous inviter par un responsable.',
      });
      return;
    }
    req.appUser = membership.user;
    req.workshop = membership.workshop;
    req.workshopId = membership.workshop.id;
    next();
  } catch (error) {
    console.error('Error loading authenticated membership in database:', error);
    res.status(500).json({ error: 'Impossible de charger votre profil dans la base de données.' });
  }
};

export const requireAdmin = (
  req: AuthRequest,
  res: Response,
  next: NextFunction,
): void => {
  if (!req.appUser || req.appUser.role !== 'admin') {
    res.status(403).json({
      error: 'Action réservée au responsable d’atelier (administrateur).',
    });
    return;
  }
  next();
};
