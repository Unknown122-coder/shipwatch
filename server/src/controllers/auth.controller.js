import { User } from '../models/User.js';
import { signAccessToken } from '../middleware/auth.js';
import { ApiError } from '../utils/ApiError.js';
import { sendData } from '../utils/respond.js';

/** POST /api/auth/register */
export async function register(req, res) {
  const { name, email, password } = req.validated.body;

  const existing = await User.findOne({ email });
  if (existing) {
    throw ApiError.conflict('An account with this email already exists', [
      { field: 'email', message: 'Already registered' },
    ]);
  }

  const user = await User.create({
    name,
    email,
    passwordHash: await User.hashPassword(password),
  });

  return sendData(res, { token: signAccessToken(user), user }, { status: 201 });
}

/** POST /api/auth/login */
export async function login(req, res) {
  const { email, password } = req.validated.body;

  // passwordHash is `select: false`, so it has to be asked for explicitly.
  const user = await User.findOne({ email }).select('+passwordHash');

  // One message for "no such account" and "wrong password" alike: telling
  // the caller which one it was would let anyone test whether an email is
  // registered here.
  if (!user || !(await user.verifyPassword(password))) {
    throw ApiError.unauthorized('Invalid email or password');
  }

  return sendData(res, { token: signAccessToken(user), user });
}

/** GET /api/auth/me */
export async function me(req, res) {
  return sendData(res, { user: req.user });
}
