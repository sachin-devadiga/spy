/**
 * JWT Auth Middleware
 * Verifies token and attaches device info to req.device
 */
const jwt = require('jsonwebtoken');
const Device = require('../models/Device');

const authMiddleware = async (req, res, next) => {
  try {
    const authHeader = req.headers.authorization;
    if (!authHeader || !authHeader.startsWith('Bearer ')) {
      return res.status(401).json({ error: 'No token provided' });
    }

    const token = authHeader.split(' ')[1];
    const decoded = jwt.verify(token, process.env.JWT_SECRET);

    const device = await Device.findOne({ device_id: decoded.device_id });
    if (!device) return res.status(401).json({ error: 'Device not found' });

    req.device = device;
    next();
  } catch (err) {
    return res.status(401).json({ error: 'Invalid or expired token' });
  }
};

module.exports = authMiddleware;
