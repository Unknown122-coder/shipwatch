import mongoose from 'mongoose';
import { apiJsonPlugin } from './plugins.js';
import bcrypt from 'bcryptjs';
import { env } from '../config/env.js';

const userSchema = new mongoose.Schema(
  {
    name: {
      type: String,
      required: [true, 'Name is required'],
      trim: true,
      minlength: [2, 'Name must be at least 2 characters'],
      maxlength: [80, 'Name must be at most 80 characters'],
    },
    email: {
      type: String,
      required: [true, 'Email is required'],
      unique: true,
      lowercase: true,
      trim: true,
      index: true,
    },
    /** bcrypt hash. `select: false` keeps it out of every query by default. */
    passwordHash: {
      type: String,
      required: true,
      select: false,
    },
  },
  { timestamps: true },
);

/**
 * Hashes a plaintext password. Kept on the model so the cost factor lives in
 * exactly one place and controllers never touch bcrypt directly.
 *
 * @param {string} plaintext
 * @returns {Promise<string>}
 */
userSchema.statics.hashPassword = function hashPassword(plaintext) {
  return bcrypt.hash(plaintext, env.BCRYPT_ROUNDS);
};

/**
 * @param {string} candidate Plaintext password supplied at login.
 * @returns {Promise<boolean>}
 */
userSchema.methods.verifyPassword = function verifyPassword(candidate) {
  if (!this.passwordHash) {
    throw new Error('verifyPassword called on a user loaded without passwordHash');
  }
  return bcrypt.compare(candidate, this.passwordHash);
};

userSchema.plugin(apiJsonPlugin);

export const User = mongoose.model('User', userSchema);
