import type { Request, Response, NextFunction } from 'express';
import type { DecodedIdToken } from 'firebase-admin/auth';
import { eq } from 'drizzle-orm';
import { adminAuth } from '../lib/firebase-admin.ts';
import { db } from '../db/index.ts';
import { users } from '../db/schema.ts';

export type AppRole = 'admin' | 'faculty' | 'student';

export interface AppUserRecord {
  id: number;
  uid: string;
  email: string;
  fullName: string;
  role: AppRole;
  departmentId: number | null;
  isActive: boolean;
}

export interface AuthRequest extends Request {
  firebaseUser?: DecodedIdToken;
  appUser?: AppUserRecord;
}

const INITIAL_ADMIN_EMAILS = new Set<string>([
  'ab6903385@gmail.com',
]);

export async function getOrCreateAppUser(decoded: DecodedIdToken): Promise<AppUserRecord> {
  const email = (decoded.email ?? '').toLowerCase();
  const displayName = decoded.name || (email ? email.split('@')[0] : 'University User');
  const defaultRole: AppRole = INITIAL_ADMIN_EMAILS.has(email) ? 'admin' : 'student';

  try {
    const existing = await db
      .select()
      .from(users)
      .where(eq(users.uid, decoded.uid))
      .limit(1);

    if (existing.length > 0) {
      const row = existing[0];
      // Ensure workspace owner always retains admin role
      if (INITIAL_ADMIN_EMAILS.has(email) && row.role !== 'admin') {
        const [updated] = await db
          .update(users)
          .set({ role: 'admin', email: decoded.email ?? row.email })
          .where(eq(users.id, row.id))
          .returning();
        return {
          id: updated.id,
          uid: updated.uid,
          email: updated.email,
          fullName: updated.fullName,
          role: updated.role as AppRole,
          departmentId: updated.departmentId,
          isActive: updated.isActive,
        };
      }
      return {
        id: row.id,
        uid: row.uid,
        email: row.email,
        fullName: row.fullName,
        role: (row.role === 'admin' || row.role === 'faculty' || row.role === 'student'
          ? row.role
          : 'student') as AppRole,
        departmentId: row.departmentId,
        isActive: row.isActive,
      };
    }

    const [inserted] = await db
      .insert(users)
      .values({
        uid: decoded.uid,
        email: decoded.email ?? '',
        fullName: displayName,
        role: defaultRole,
        isActive: true,
      })
      .onConflictDoUpdate({
        target: users.uid,
        set: { email: decoded.email ?? '' },
      })
      .returning();

    return {
      id: inserted.id,
      uid: inserted.uid,
      email: inserted.email,
      fullName: inserted.fullName,
      role: (inserted.role as AppRole) || 'student',
      departmentId: inserted.departmentId,
      isActive: inserted.isActive,
    };
  } catch (error) {
    console.error('Database user sync failed:', error);
    throw new Error('Authentication service temporarily unavailable.', { cause: error });
  }
}

export const requireAuth = async (
  req: AuthRequest,
  res: Response,
  next: NextFunction
): Promise<void> => {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    res.status(401).json({ error: 'Unauthorized: Missing token' });
    return;
  }

  const token = authHeader.slice('Bearer '.length).trim();
  if (!token) {
    res.status(401).json({ error: 'Unauthorized: Empty token' });
    return;
  }

  try {
    const decoded = await adminAuth.verifyIdToken(token);
    req.firebaseUser = decoded;
    req.appUser = await getOrCreateAppUser(decoded);
    if (!req.appUser.isActive) {
      res.status(403).json({ error: 'Account is deactivated. Contact university admin.' });
      return;
    }
    next();
  } catch (error) {
    console.error('Error verifying Firebase ID token:', error);
    res.status(401).json({ error: 'Unauthorized: Invalid token' });
  }
};

export const requireRole = (...roles: AppRole[]) => {
  return (req: AuthRequest, res: Response, next: NextFunction): void => {
    if (!req.appUser) {
      res.status(401).json({ error: 'Unauthorized' });
      return;
    }
    if (!roles.includes(req.appUser.role)) {
      res.status(403).json({ error: 'Forbidden: Insufficient permissions' });
      return;
    }
    next();
  };
};
