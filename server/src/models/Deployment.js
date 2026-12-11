import mongoose from 'mongoose';
import { apiJsonPlugin } from './plugins.js';

export const ENVIRONMENTS = ['production', 'staging', 'development'];
export const DEPLOYMENT_STATUSES = ['success', 'failed', 'rolled_back'];

const deploymentSchema = new mongoose.Schema(
  {
    service: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Service',
      required: [true, 'Deployment must belong to a service'],
      index: true,
    },
    /** Release identifier - a tag, semver or build number. */
    version: {
      type: String,
      required: [true, 'Version is required'],
      trim: true,
      maxlength: [60, 'Version must be at most 60 characters'],
    },
    environment: {
      type: String,
      enum: {
        values: ENVIRONMENTS,
        message: 'Environment must be one of: production, staging, development',
      },
      default: 'production',
    },
    status: {
      type: String,
      enum: {
        values: DEPLOYMENT_STATUSES,
        message: 'Status must be one of: success, failed, rolled_back',
      },
      default: 'success',
    },
    commitSha: {
      type: String,
      trim: true,
      lowercase: true,
      default: '',
      match: [/^([0-9a-f]{7,40})?$/, 'Commit SHA must be 7-40 hexadecimal characters'],
    },
    /**
     * When the OLDEST commit included in this release was authored.
     *
     * This is what makes DORA lead time measurable: lead time for changes is
     * `deployedAt - firstCommitAt`, i.e. how long code waited between being
     * written and reaching users. Without it the metric cannot be computed,
     * which is why it is required rather than optional.
     */
    firstCommitAt: {
      type: Date,
      required: [true, 'firstCommitAt is required to compute lead time for changes'],
    },
    deployedAt: {
      type: Date,
      required: true,
      default: Date.now,
      index: true,
    },
    /** True when this deployment exists to undo an earlier one. */
    isRollback: {
      type: Boolean,
      default: false,
    },
    rollbackOf: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Deployment',
      default: null,
    },
    notes: {
      type: String,
      trim: true,
      maxlength: [500, 'Notes must be at most 500 characters'],
      default: '',
    },
    createdBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      index: true,
    },
  },
  { timestamps: true },
);

// The dashboard always asks "this account's production deploys in a window",
// so the compound index matches the query shape rather than one field each.
deploymentSchema.index({ createdBy: 1, deployedAt: -1 });
deploymentSchema.index({ service: 1, deployedAt: -1 });

/** Time between writing the earliest commit and shipping it, in milliseconds. */
deploymentSchema.virtual('leadTimeMs').get(function leadTimeMs() {
  if (!this.deployedAt || !this.firstCommitAt) return null;
  return this.deployedAt.getTime() - this.firstCommitAt.getTime();
});

deploymentSchema.pre('validate', function checkChronology(next) {
  if (this.firstCommitAt && this.deployedAt && this.firstCommitAt > this.deployedAt) {
    this.invalidate(
      'firstCommitAt',
      'firstCommitAt must be on or before deployedAt - code cannot ship before it is written',
    );
  }
  if (this.isRollback && !this.rollbackOf) {
    this.invalidate('rollbackOf', 'A rollback must reference the deployment it reverts');
  }
  if (this.rollbackOf) {
    this.isRollback = true;
  }
  next();
});

deploymentSchema.plugin(apiJsonPlugin);

export const Deployment = mongoose.model('Deployment', deploymentSchema);
