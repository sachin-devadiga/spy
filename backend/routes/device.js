/**
 * Device Routes
 * GET  /api/device/me               - Get own device info + trusted list
 * GET  /api/device/:id              - Check if device exists & is online
 * POST /api/device/trust            - Add a trusted device
 * DELETE /api/device/trust/:id      - Remove a trusted device
 * GET  /api/device/logs             - Get activity logs for own device
 */
const express = require('express');
const router = express.Router();
const Device = require('../models/Device');
const ActivityLog = require('../models/ActivityLog');
const authMiddleware = require('../middleware/auth');

// ── Get own device info ───────────────────────────────────────────────────────
router.get('/me', authMiddleware, async (req, res) => {
  const d = req.device;
  res.json({
    device_id: d.device_id,
    is_online: d.is_online,
    trusted_devices: d.trusted_devices,
    session_count: d.session_count,
    last_seen: d.last_seen,
  });
});

// ── Check if a device exists (used before connecting) ────────────────────────
router.get('/:id', authMiddleware, async (req, res) => {
  try {
    const device = await Device.findOne({ device_id: req.params.id }).select(
      'device_id is_online last_seen'
    );
    if (!device) return res.status(404).json({ error: 'Device not found' });
    res.json({ device_id: device.device_id, is_online: device.is_online, last_seen: device.last_seen });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// ── Add trusted device ────────────────────────────────────────────────────────
// Body: { trusted_device_id, permissions }
router.post('/trust', authMiddleware, async (req, res) => {
  try {
    const { trusted_device_id, permissions } = req.body;
    if (!trusted_device_id) return res.status(400).json({ error: 'trusted_device_id required' });

    const trustedDevice = await Device.findOne({ device_id: trusted_device_id });
    if (!trustedDevice) return res.status(404).json({ error: 'Target device not found' });

    req.device.addTrustedDevice(trusted_device_id, permissions || ['screen', 'control']);
    await req.device.save();

    await ActivityLog.log(req.device.device_id, 'trusted_device_added', {
      target_device_id: trusted_device_id,
    });

    res.json({ success: true, trusted_devices: req.device.trusted_devices });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// ── Remove trusted device ─────────────────────────────────────────────────────
router.delete('/trust/:id', authMiddleware, async (req, res) => {
  try {
    req.device.removeTrustedDevice(req.params.id);
    await req.device.save();

    await ActivityLog.log(req.device.device_id, 'trusted_device_removed', {
      target_device_id: req.params.id,
    });

    res.json({ success: true, trusted_devices: req.device.trusted_devices });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// ── Activity logs ─────────────────────────────────────────────────────────────
router.get('/logs/mine', authMiddleware, async (req, res) => {
  try {
    const logs = await ActivityLog.find({ device_id: req.device.device_id })
      .sort({ createdAt: -1 })
      .limit(100);
    res.json({ logs });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

module.exports = router;
