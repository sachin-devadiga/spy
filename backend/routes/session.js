/**
 * Session Routes
 * GET  /api/session/active     - Get active sessions for this device
 * GET  /api/session/history    - Get session history
 * POST /api/session/:id/end    - Force-end a session
 */
const express = require('express');
const router = express.Router();
const Session = require('../models/Session');
const ActivityLog = require('../models/ActivityLog');
const authMiddleware = require('../middleware/auth');

// ── Active sessions ───────────────────────────────────────────────────────────
router.get('/active', authMiddleware, async (req, res) => {
  try {
    const sessions = await Session.find({
      $or: [
        { host_device_id: req.device.device_id },
        { client_device_id: req.device.device_id },
      ],
      status: 'active',
    }).sort({ started_at: -1 });

    res.json({ sessions });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// ── Session history ───────────────────────────────────────────────────────────
router.get('/history', authMiddleware, async (req, res) => {
  try {
    const sessions = await Session.find({
      $or: [
        { host_device_id: req.device.device_id },
        { client_device_id: req.device.device_id },
      ],
    })
      .sort({ createdAt: -1 })
      .limit(50);

    res.json({ sessions });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// ── Force-end a session ───────────────────────────────────────────────────────
router.post('/:id/end', authMiddleware, async (req, res) => {
  try {
    const session = await Session.findById(req.params.id);
    if (!session) return res.status(404).json({ error: 'Session not found' });

    // Only host or client can end
    if (
      session.host_device_id !== req.device.device_id &&
      session.client_device_id !== req.device.device_id
    ) {
      return res.status(403).json({ error: 'Forbidden' });
    }

    session.endSession();
    await session.save();

    await ActivityLog.log(req.device.device_id, 'session_ended', {
      session_id: session._id,
      target_device_id:
        session.host_device_id === req.device.device_id
          ? session.client_device_id
          : session.host_device_id,
    });

    res.json({ success: true, session });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

module.exports = router;
