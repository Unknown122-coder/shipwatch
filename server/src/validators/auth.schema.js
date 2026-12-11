import { z } from 'zod';

const email = z.string().trim().toLowerCase().pipe(z.email('Must be a valid email address'));

export const registerSchema = z.object({
  name: z.string().trim().min(2, 'Name must be at least 2 characters').max(80),
  email,
  // Long enough to be meaningful, capped because bcrypt only reads the first
  // 72 bytes - silently ignoring the rest of a longer password would be worse.
  password: z
    .string()
    .min(8, 'Password must be at least 8 characters')
    .max(72, 'Password must be at most 72 characters'),
});

export const loginSchema = z.object({
  email,
  password: z.string().min(1, 'Password is required'),
});
