/**
 * ActivityLog Model
 * Immutable audit trail of all important events.
 * Used for security, debugging, and compliance.
 */
const mongoose = require('mongoose');

const ActivityLogSchema = new mongoose.Schema(
  {
    device_id: { type: String, required: true, index: true },
    action: {
      type: String,
      required: true,
      enum: [
        'otp_generated',
        'otp_verified',
        'otp_failed',
        'session_requested',
        'session_accepted',
        'session_rejected',
        'session_ended',
        'trusted_device_added',
        'trusted_device_removed',
        'file_uploaded',
        'file_downloaded',
        'connection_attempt',
        'auto_connected_trusted',
      ],
    },
    target_device_id: { type: String, default: null }, // The other party in the event
    session_id: { type: mongoose.Schema.Types.ObjectId, ref: 'Session', default: null },
    meta: { type: mongoose.Schema.Types.Mixed, default: {} }, // Extra details (e.g. filename)
    ip_address: { type: String, default: null },
  },
  { timestamps: true }
);

// Static helper to quickly log an event
ActivityLogSchema.statics.log = async function (deviceId, action, extras = {}) {
  try {
    await this.create({ device_id: deviceId, action, ...extras });
  } catch (err) {
    console.error('ActivityLog error:', err.message);
  }
};

module.exports = mongoose.model('ActivityLog', ActivityLogSchema);
