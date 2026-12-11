import mongoose from 'mongoose';
import { apiJsonPlugin } from './plugins.js';

export const SERVICE_TIERS = ['critical', 'high', 'standard'];

/**
 * Turns "Payments API" into "payments-api" so each service has a short,
 * URL-safe handle that reads well in deployment lists and chart legends.
 *
 * @param {string} value
 * @returns {string}
 */
export function slugify(value) {
  return String(value)
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 40);
}

const serviceSchema = new mongoose.Schema(
  {
    name: {
      type: String,
      required: [true, 'Service name is required'],
      trim: true,
      minlength: [2, 'Service name must be at least 2 characters'],
      maxlength: [80, 'Service name must be at most 80 characters'],
    },
    /** Short handle, unique per account. Derived from the name when omitted. */
    key: {
      type: String,
      trim: true,
      lowercase: true,
      maxlength: [40, 'Service key must be at most 40 characters'],
      match: [
        /^[a-z0-9-]+$/,
        'Service key may only contain lowercase letters, numbers and hyphens',
      ],
    },
    description: {
      type: String,
      trim: true,
      maxlength: [500, 'Description must be at most 500 characters'],
      default: '',
    },
    repoUrl: {
      type: String,
      trim: true,
      default: '',
    },
    team: {
      type: String,
      trim: true,
      maxlength: [60, 'Team must be at most 60 characters'],
      default: '',
    },
    tier: {
      type: String,
      enum: { values: SERVICE_TIERS, message: 'Tier must be one of: critical, high, standard' },
      default: 'standard',
    },
    /** Owning account. Every query is scoped by this (see middleware/scope.js). */
    createdBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      index: true,
    },
  },
  { timestamps: true },
);

// Two accounts may both own a "payments-api"; one account may not own two.
serviceSchema.index({ createdBy: 1, key: 1 }, { unique: true });

serviceSchema.pre('validate', function deriveKey(next) {
  if (!this.key && this.name) {
    this.key = slugify(this.name);
  }
  next();
});

serviceSchema.plugin(apiJsonPlugin);

export const Service = mongoose.model('Service', serviceSchema);
