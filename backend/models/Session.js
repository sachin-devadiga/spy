/**
 * Session Model
 * Tracks active and historical remote desktop sessions.
 */
const mongoose = require('mongoose');

const SessionSchema = new mongoose.Schema(
  {
    host_device_id: { type: String, required: true, index: true },   // Device being accessed
    client_device_id: { type: String, required: true, index: true }, // Device requesting access
    status: {
      type: String,
      enum: ['pending', 'active', 'rejected', 'ended'],
      default: 'pending',
    },
    trusted: { type: Boolean, default: false },       // Was this a trusted auto-connect?
    permissions: {
      type: [String],
      default: ['screen'],
      enum: ['screen', 'control', 'files'],
    },
    started_at: { type: Date, default: null },
    ended_at: { type: Date, default: null },
    duration_seconds: { type: Number, default: 0 },  // Calculated on end
    bytes_transferred: { type: Number, default: 0 }, // For file transfers
    reject_reason: { type: String, default: null },
  },
  { timestamps: true }
);

// Automatically compute duration on end
SessionSchema.methods.endSession = function () {
  this.status = 'ended';
  this.ended_at = new Date();
  if (this.started_at) {
    this.duration_seconds = Math.floor((this.ended_at - this.started_at) / 1000);
  }
};

module.exports = mongoose.model('Session', SessionSchema);
