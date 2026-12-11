import { describe, expect, it } from 'vitest';
import { app, createUser, request } from './helpers.js';
import { User } from '../src/models/User.js';

describe('GET /api/health', () => {
  it('reports a connected database', async () => {
    const response = await request(app).get('/api/health').expect(200);
    expect(response.body.data).toMatchObject({ status: 'ok', database: 'connected' });
  });
});

describe('POST /api/auth/register', () => {
  it('creates an account and returns a token', async () => {
    const response = await request(app)
      .post('/api/auth/register')
      .send({ name: 'Akmal Khan', email: 'Akmal@Example.com', password: 'a-good-password' })
      .expect(201);

    expect(response.body.success).toBe(true);
    expect(response.body.data.token).toEqual(expect.any(String));
    // Emails are normalised so "Akmal@Example.com" and "akmal@example.com"
    // cannot become two accounts.
    expect(response.body.data.user.email).toBe('akmal@example.com');
  });

  it('never returns the password hash', async () => {
    const response = await request(app)
      .post('/api/auth/register')
      .send({ name: 'Hash Check', email: 'hash@example.com', password: 'a-good-password' })
      .expect(201);

    expect(response.body.data.user).not.toHaveProperty('passwordHash');
    expect(JSON.stringify(response.body)).not.toContain('$2');
  });

  it('stores a bcrypt hash rather than the password', async () => {
    await createUser({ email: 'stored@example.com', password: 'a-good-password' });

    const stored = await User.findOne({ email: 'stored@example.com' }).select('+passwordHash');
    expect(stored.passwordHash).not.toBe('a-good-password');
    expect(stored.passwordHash).toMatch(/^\$2[aby]\$/);
    await expect(stored.verifyPassword('a-good-password')).resolves.toBe(true);
    await expect(stored.verifyPassword('wrong')).resolves.toBe(false);
  });

  it('rejects a short password with a field-level message', async () => {
    const response = await request(app)
      .post('/api/auth/register')
      .send({ name: 'Short', email: 'short@example.com', password: 'abc' })
      .expect(400);

    expect(response.body.error.code).toBe('BAD_REQUEST');
    expect(response.body.error.details).toEqual([
      { field: 'body.password', message: 'Password must be at least 8 characters' },
    ]);
  });

  it('rejects a malformed email', async () => {
    const response = await request(app)
      .post('/api/auth/register')
      .send({ name: 'Bad Email', email: 'not-an-email', password: 'a-good-password' })
      .expect(400);

    expect(response.body.error.details[0].field).toBe('body.email');
  });

  it('rejects a duplicate email with 409', async () => {
    await createUser({ email: 'dupe@example.com' });

    const response = await request(app)
      .post('/api/auth/register')
      .send({ name: 'Copy', email: 'dupe@example.com', password: 'a-good-password' })
      .expect(409);

    expect(response.body.error.message).toMatch(/already exists/i);
  });

  it('returns 400 for a malformed JSON body', async () => {
    const response = await request(app)
      .post('/api/auth/register')
      .set('Content-Type', 'application/json')
      .send('{"name": "broken"')
      .expect(400);

    expect(response.body.error.code).toBe('MALFORMED_JSON');
  });
});

describe('POST /api/auth/login', () => {
  it('returns a token for valid credentials', async () => {
    const { credentials } = await createUser({ email: 'login@example.com' });

    const response = await request(app)
      .post('/api/auth/login')
      .send({ email: credentials.email, password: credentials.password })
      .expect(200);

    expect(response.body.data.token).toEqual(expect.any(String));
  });

  it('gives the same answer for a wrong password and an unknown account', async () => {
    const { credentials } = await createUser({ email: 'enum@example.com' });

    const wrongPassword = await request(app)
      .post('/api/auth/login')
      .send({ email: credentials.email, password: 'definitely-wrong' })
      .expect(401);

    const noSuchUser = await request(app)
      .post('/api/auth/login')
      .send({ email: 'ghost@example.com', password: 'definitely-wrong' })
      .expect(401);

    expect(wrongPassword.body.error.message).toBe(noSuchUser.body.error.message);
  });
});

describe('GET /api/auth/me', () => {
  it('returns the signed-in account', async () => {
    const client = await createUser({ email: 'me@example.com' });
    const response = await client.get('/api/auth/me').expect(200);
    expect(response.body.data.user.email).toBe('me@example.com');
  });

  it('rejects a missing token', async () => {
    const response = await request(app).get('/api/auth/me').expect(401);
    expect(response.body.error.message).toMatch(/bearer token/i);
  });

  it('rejects a tampered token', async () => {
    const client = await createUser();
    const response = await request(app)
      .get('/api/auth/me')
      .set('Authorization', `Bearer ${client.token.slice(0, -2)}xx`)
      .expect(401);

    expect(response.body.error.code).toBe('UNAUTHORIZED');
  });

  it('rejects a valid token whose account has been deleted', async () => {
    const client = await createUser({ email: 'gone@example.com' });
    await User.deleteOne({ email: 'gone@example.com' });

    const response = await client.get('/api/auth/me').expect(401);
    expect(response.body.error.message).toMatch(/no longer exists/i);
  });
});

describe('unknown routes', () => {
  it('answers with JSON, not an HTML error page', async () => {
    const response = await request(app).get('/api/nope').expect(404);
    expect(response.headers['content-type']).toMatch(/json/);
    expect(response.body.error.code).toBe('NOT_FOUND');
  });
});
