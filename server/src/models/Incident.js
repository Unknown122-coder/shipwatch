import mongoose from 'mongoose';
import { apiJsonPlugin } from './plugins.js';

export const SEVERITIES = ['sev1', 'sev2', 'sev3', 'sev4'];
export const INCIDENT_STATUSES = ['open', 'mitigated', 'resolved'];

const incidentSchema = new mongoose.Schema(
  {
    service: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Service',
      required: [true, 'Incident must belong to a service'],
      index: true,
    },
    title: {
      type: String,
      required: [true, 'Title is required'],
      trim: true,
      minlength: [3, 'Title must be at least 3 characters'],
      maxlength: [140, 'Title must be at most 140 characters'],
    },
    description: {
      type: String,
      trim: true,
      maxlength: [2000, 'Description must be at most 2000 characters'],
      default: '',
    },
    severity: {
      type: String,
      enum: { values: SEVERITIES, message: 'Severity must be one of: sev1, sev2, sev3, sev4' },
      default: 'sev3',
    },
    status: {
      type: String,
      enum: {
        values: INCIDENT_STATUSES,
        message: 'Status must be one of: open, mitigated, resolved',
      },
      default: 'open',
      index: true,
    },
    detectedAt: {
      type: Date,
      required: true,
      default: Date.now,
      index: true,
    },
    /** Set only once the incident is resolved; drives time to restore. */
    resolvedAt: {
      type: Date,
      default: null,
    },
    /**
     * The deployment blamed for this incident, if any. This link is what turns
     * a deployment into a "failed change" for the change failure rate metric,
     * even when the deploy itself reported success.
     */
    causedByDeployment: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Deployment',
      default: null,
      index: true,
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

incidentSchema.index({ createdBy: 1, detectedAt: -1 });

/** How long the incident lasted, in milliseconds (null while unresolved). */
incidentSchema.virtual('timeToRestoreMs').get(function timeToRestoreMs() {
  if (!this.resolvedAt || !this.detectedAt) return null;
  return this.resolvedAt.getTime() - this.detectedAt.getTime();
});

incidentSchema.pre('validate', function checkLifecycle(next) {
  // Resolution is modelled as one fact in two fields, so keep them consistent:
  // a resolved incident always has a timestamp, an unresolved one never does.
  if (this.status === 'resolved' && !this.resolvedAt) {
    this.resolvedAt = new Date();
  }
  if (this.status !== 'resolved' && this.resolvedAt) {
    this.status = 'resolved';
  }
  if (this.resolvedAt && this.detectedAt && this.resolvedAt < this.detectedAt) {
    this.invalidate('resolvedAt', 'resolvedAt must be on or after detectedAt');
  }
  next();
});

incidentSchema.plugin(apiJsonPlugin);

export const Incident = mongoose.model('Incident', incidentSchema);
