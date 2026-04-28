/**
 * Auth Routes
 * POST /api/auth/register  - Create a new device & get device_id
 * POST /api/auth/otp       - Generate OTP for a device
 * POST /api/auth/verify    - Verify OTP and receive JWT
 * POST /api/auth/logout    - Invalidate session
 */
const express = require('express');
const router = express.Router();
const Device = require('../models/Device');
const ActivityLog = require('../models/ActivityLog');
const { generateOTP, verifyOTP } = require('../utils/otp');
const { signToken } = require('../utils/jwt');
const authMiddleware = require('../middleware/auth');

// ── Register: Create a new device and return its ID ──────────────────────────
router.post('/register', async (req, res) => {
  try {
    const device = await Device.create({});
    res.status(201).json({
      success: true,
      device_id: device.device_id,
      message: 'Device registered. Use /otp to get your password.',
    });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// ── Generate OTP for an existing device ──────────────────────────────────────
// Body: { device_id }
router.post('/otp', async (req, res) => {
  try {
    const { device_id } = req.body;
    if (!device_id) return res.status(400).json({ error: 'device_id required' });

    const device = await Device.findOne({ device_id });
    if (!device) return res.status(404).json({ error: 'Device not found' });

    const { plain, hashed, expires } = await generateOTP();
    device.otp = hashed;
    device.otp_expires = expires;
    await device.save();

    await ActivityLog.log(device_id, 'otp_generated', {
      ip_address: req.ip,
    });

    // In production: send OTP via email/SMS. Here we return it for MVP testing.
    res.json({
      success: true,
      otp: plain, // ⚠️ Remove this in production — deliver via email/SMS instead
      expires_at: expires,
      message: 'OTP generated. Valid for 5 minutes.',
    });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// ── Verify OTP → Issue JWT ────────────────────────────────────────────────────
// Body: { device_id, otp }
router.post('/verify', async (req, res) => {
  try {
    const { device_id, otp } = req.body;
    if (!device_id || !otp) return res.status(400).json({ error: 'device_id and otp required' });

    const device = await Device.findOne({ device_id });
    if (!device) return res.status(404).json({ error: 'Device not found' });

    const valid = await verifyOTP(otp, device.otp, device.otp_expires);
    if (!valid) {
      await ActivityLog.log(device_id, 'otp_failed', { ip_address: req.ip });
      return res.status(401).json({ error: 'Invalid or expired OTP' });
    }

    // Clear OTP after successful use (one-time)
    device.otp = null;
    device.otp_expires = null;
    const token = signToken(device_id);
    device.jwt_token = token;
    await device.save();

    await ActivityLog.log(device_id, 'otp_verified', { ip_address: req.ip });

    res.json({
      success: true,
      token,
      device_id,
      message: 'Authenticated successfully',
    });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// ── Logout ────────────────────────────────────────────────────────────────────
router.post('/logout', authMiddleware, async (req, res) => {
  try {
    req.device.jwt_token = null;
    req.device.is_online = false;
    await req.device.save();
    res.json({ success: true, message: 'Logged out' });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

module.exports = router;
