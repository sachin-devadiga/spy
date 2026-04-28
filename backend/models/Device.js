/**
 * Device Model
 * Represents a registered device in the system.
 * Each device has a unique ID, OTP for authentication,
 * and a list of trusted devices it has granted access to.
 */
const mongoose = require('mongoose');
const { v4: uuidv4 } = require('uuid');

const TrustedDeviceSchema = new mongoose.Schema({
  device_id: { type: String, required: true },    // ID of the trusted requesting device
  label: { type: String, default: '' },            // Optional human label e.g. "John's Laptop"
  permissions: {
    type: [String],
    default: ['screen', 'control'],                // Allowed: 'screen', 'control', 'files'
    enum: ['screen', 'control', 'files'],
  },
  trusted_at: { type: Date, default: Date.now },
  last_accessed: { type: Date, default: null },
});

const DeviceSchema = new mongoose.Schema(
  {
    device_id: {
      type: String,
      default: () => uuidv4().replace(/-/g, '').slice(0, 9).toUpperCase(), // e.g. "A1B2C3D4E"
      unique: true,
      index: true,
    },
    otp: { type: String, default: null },           // Hashed OTP
    otp_expires: { type: Date, default: null },     // OTP expiry timestamp
    jwt_token: { type: String, default: null },     // Current active JWT
    trusted_devices: { type: [TrustedDeviceSchema], default: [] },
    is_online: { type: Boolean, default: false },
    socket_id: { type: String, default: null },     // Current socket.io connection ID
    last_seen: { type: Date, default: Date.now },
    session_count: { type: Number, default: 0 },
  },
  { timestamps: true }
);

// Instance method: check if a given device ID is trusted
DeviceSchema.methods.isTrusted = function (requestingDeviceId) {
  return this.trusted_devices.some((td) => td.device_id === requestingDeviceId);
};

// Instance method: add a trusted device
DeviceSchema.methods.addTrustedDevice = function (deviceId, permissions = ['screen', 'control']) {
  const exists = this.trusted_devices.find((td) => td.device_id === deviceId);
  if (!exists) {
    this.trusted_devices.push({ device_id: deviceId, permissions });
  } else {
    exists.permissions = permissions;
    exists.trusted_at = new Date();
  }
};

// Instance method: remove a trusted device
DeviceSchema.methods.removeTrustedDevice = function (deviceId) {
  this.trusted_devices = this.trusted_devices.filter((td) => td.device_id !== deviceId);
};

module.exports = mongoose.model('Device', DeviceSchema);
