import { Router } from 'express';
import { rateLimit } from 'express-rate-limit';
import { login, me, register } from '../controllers/auth.controller.js';
import { loginSchema, registerSchema } from '../validators/auth.schema.js';
import { validate } from '../middleware/validate.js';
import { requireAuth } from '../middleware/auth.js';
import { env } from '../config/env.js';

/**
 * Credential endpoints are the one place where an unauthenticated caller can
 * do unbounded work (a bcrypt comparison each time), so they get their own
 * limiter. Disabled under test so the suite is not throttled by its own speed.
 */
const authLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 20,
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  skip: () => env.isTest,
  message: {
    success: false,
    error: { message: 'Too many attempts, please try again later', code: 'RATE_LIMITED' },
  },
});

export const authRouter = Router();

authRouter.post('/register', authLimiter, validate({ body: registerSchema }), register);
authRouter.post('/login', authLimiter, validate({ body: loginSchema }), login);
authRouter.get('/me', requireAuth, me);
