import jwt from 'jsonwebtoken';

const DEFAULT_SECRET = 'gradepulse-dev-jwt-secret-change-in-production';

/**
 * The built-in secret is only for local development and tests. In production a real
 * JWT_SECRET is required, otherwise anyone who reads this file could forge logins.
 */
export function getJwtSecret() {
  const secret = process.env.JWT_SECRET?.trim();
  if (secret) return secret;
  if (process.env.NODE_ENV === 'production') {
    throw new Error('JWT_SECRET must be set when NODE_ENV=production.');
  }
  return DEFAULT_SECRET;
}

export function getJwtExpiresIn() {
  return process.env.JWT_EXPIRES_IN || '2h';
}

/**
 * Issues a signed JWT containing user identity, role, and expiration timestamp.
 */
export function signAuthToken(user) {
  const payload = {
    user_id: Number(user.user_id),
    name: user.name,
    email: user.email,
    role: user.role,
    id_number: user.id_number || null
  };

  const token = jwt.sign(payload, getJwtSecret(), {
    expiresIn: getJwtExpiresIn()
  });

  const decoded = jwt.decode(token);
  return {
    token,
    expiresAt: decoded?.exp ? decoded.exp * 1000 : Date.now() + 2 * 60 * 60 * 1000
  };
}

/**
 * Express middleware: verifies Bearer JWT token and attaches req.user.
 */
export function requireAuth(req, res, next) {
  const header = req.headers.authorization || '';
  if (!header.startsWith('Bearer ')) {
    return res.status(401).json({
      error: 'Authentication required. Please sign in to continue.'
    });
  }

  const token = header.slice(7).trim();
  try {
    const decoded = jwt.verify(token, getJwtSecret());
    req.user = decoded;
    return next();
  } catch (err) {
    const message =
      err.name === 'TokenExpiredError'
        ? 'Your session has expired. Please sign in again.'
        : 'Invalid authentication token. Please sign in again.';
    return res.status(401).json({ error: message, code: err.name });
  }
}

/**
 * Express middleware factory: enforces role-based access control ('student', 'instructor', 'admin').
 */
export function requireRole(...allowedRoles) {
  return (req, res, next) => {
    if (!req.user) {
      return res.status(401).json({ error: 'Authentication required.' });
    }
    if (!allowedRoles.includes(req.user.role)) {
      return res.status(403).json({
        error: `Access denied. This action requires ${allowedRoles.join(' or ')} permissions.`
      });
    }
    return next();
  };
}
