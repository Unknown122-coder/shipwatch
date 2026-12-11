import jwt from 'jsonwebtoken';
import { env } from '../config/env.js';
import { ApiError } from '../utils/ApiError.js';
import { User } from '../models/User.js';

/**
 * Signs a short-lived access token for a user.
 *
 * @param {{ id: string, email: string }} user
 * @returns {string}
 */
export function signAccessToken(user) {
  return jwt.sign({ sub: String(user.id), email: user.email }, env.JWT_SECRET, {
    expiresIn: env.JWT_EXPIRES_IN,
  });
}

/**
 * Requires a valid `Authorization: Bearer <token>` header.
 *
 * The user is re-read from MongoDB on every request instead of being trusted
 * from the token payload, so a deleted account stops working immediately
 * rather than when its token happens to expire.
 */
export async function requireAuth(req, _res, next) {
  const header = req.headers.authorization ?? '';
  const [scheme, token] = header.split(' ');

  if (scheme !== 'Bearer' || !token) {
    return next(ApiError.unauthorized('Missing bearer token'));
  }

  let payload;
  try {
    payload = jwt.verify(token, env.JWT_SECRET);
  } catch (error) {
    const message =
      error.name === 'TokenExpiredError'
        ? 'Session expired, please sign in again'
        : 'Invalid token';
    return next(ApiError.unauthorized(message));
  }

  const user = await User.findById(payload.sub);
  if (!user) {
    return next(ApiError.unauthorized('Account no longer exists'));
  }

  req.user = user;
  return next();
}
