import { Router } from 'express';
import bcrypt from 'bcryptjs';
import { query } from '../db/index.js';
import { rateLimit, ipKeyGenerator } from 'express-rate-limit';
import { requireAuth, signAuthToken } from '../middleware/auth.js';

const router = Router();

/**
 * Slows down password guessing: after LOGIN_MAX_ATTEMPTS failed sign-ins (default 10) for the
 * same email from the same network address, further attempts are refused for 15 minutes.
 * Successful sign-ins are not counted. Keyed on address + email so one person's typos on a
 * shared campus Wi-Fi do not lock out everyone else.
 */
const loginLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: Number(process.env.LOGIN_MAX_ATTEMPTS) || 10,
  skipSuccessfulRequests: true,
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  keyGenerator: (req) =>
    `${ipKeyGenerator(req.ip || '')}|${String(req.body?.email || '').trim().toLowerCase()}`,
  message: {
    error: 'Too many failed sign-in attempts. Please wait 15 minutes and try again.'
  }
});

/**
 * POST /api/auth/login
 * Authenticates a student, instructor/adviser, or administrator via email + bcrypt password hash.
 */
router.post('/login', loginLimiter, async (req, res, next) => {
  try {
    const email = String(req.body?.email || '').trim().toLowerCase();
    const password = String(req.body?.password || '');

    if (!email || !password) {
      return res.status(400).json({
        error: 'Please enter both your university email address and password.'
      });
    }

    const userRes = await query(
      `SELECT user_id, name, email, password_hash, role, id_number
         FROM users
        WHERE LOWER(email) = $1`,
      [email]
    );

    if (userRes.rows.length === 0) {
      return res.status(401).json({
        error: 'Invalid email or password. Please check your credentials and try again.'
      });
    }

    const user = userRes.rows[0];
    const valid = await bcrypt.compare(password, user.password_hash);
    if (!valid) {
      return res.status(401).json({
        error: 'Invalid email or password. Please check your credentials and try again.'
      });
    }

    const { token, expiresAt } = signAuthToken(user);
    return res.json({
      token,
      expiresAt,
      user: {
        user_id: Number(user.user_id),
        name: user.name,
        email: user.email,
        role: user.role,
        id_number: user.id_number
      }
    });
  } catch (err) {
    return next(err);
  }
});

/**
 * POST /api/auth/register
 * Allows new students to register a student account and optionally auto-enroll in default term subjects.
 */
router.post('/register', async (req, res, next) => {
  try {
    const name = String(req.body?.name || '').trim();
    const email = String(req.body?.email || '').trim().toLowerCase();
    const password = String(req.body?.password || '');
    const idNumber = String(req.body?.id_number || '').trim() || null;

    if (!name || !email || !password) {
      return res.status(400).json({
        error: 'Please fill in your full name, email address, and password.'
      });
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      return res.status(400).json({
        error: 'Please enter a valid email address.'
      });
    }
    if (password.length < 6) {
      return res.status(400).json({
        error: 'Password must be at least 6 characters long.'
      });
    }

    const existing = await query(`SELECT user_id FROM users WHERE LOWER(email) = $1`, [email]);
    if (existing.rows.length > 0) {
      return res.status(409).json({
        error: 'An account with this email address already exists. Try signing in instead.'
      });
    }

    const passwordHash = await bcrypt.hash(password, 10);
    const created = await query(
      `INSERT INTO users (name, email, password_hash, role, id_number)
       VALUES ($1, $2, $3, 'student', $4)
       RETURNING user_id, name, email, role, id_number`,
      [name, email, passwordHash, idNumber]
    );

    const user = created.rows[0];
    const { token, expiresAt } = signAuthToken(user);
    return res.status(201).json({
      token,
      expiresAt,
      user: {
        user_id: Number(user.user_id),
        name: user.name,
        email: user.email,
        role: user.role,
        id_number: user.id_number
      }
    });
  } catch (err) {
    return next(err);
  }
});

/**
 * GET /api/auth/me
 * Returns the authenticated user's current profile.
 */
router.get('/me', requireAuth, async (req, res, next) => {
  try {
    const userRes = await query(
      `SELECT user_id, name, email, role, id_number, created_at
         FROM users
        WHERE user_id = $1`,
      [req.user.user_id]
    );
    if (userRes.rows.length === 0) {
      return res.status(401).json({ error: 'Account not found. Please sign in again.' });
    }
    const user = userRes.rows[0];
    return res.json({
      user: {
        user_id: Number(user.user_id),
        name: user.name,
        email: user.email,
        role: user.role,
        id_number: user.id_number
      }
    });
  } catch (err) {
    return next(err);
  }
});

/**
 * POST /api/auth/refresh
 * Extends an active user session before token expiration so entered scores are not lost.
 */
router.post('/refresh', requireAuth, async (req, res, next) => {
  try {
    const userRes = await query(
      `SELECT user_id, name, email, role, id_number
         FROM users
        WHERE user_id = $1`,
      [req.user.user_id]
    );
    if (userRes.rows.length === 0) {
      return res.status(401).json({ error: 'Account not found.' });
    }
    const user = userRes.rows[0];
    const { token, expiresAt } = signAuthToken(user);
    return res.json({
      token,
      expiresAt,
      user: {
        user_id: Number(user.user_id),
        name: user.name,
        email: user.email,
        role: user.role,
        id_number: user.id_number
      }
    });
  } catch (err) {
    return next(err);
  }
});

export default router;
