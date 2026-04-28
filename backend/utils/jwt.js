/**
 * JWT Utility
 * Signs and verifies JWT tokens for device sessions
 */
const jwt = require('jsonwebtoken');

/**
 * Sign a JWT for a device
 * @param {string} device_id
 * @returns {string} token
 */
const signToken = (device_id) => {
  return jwt.sign({ device_id }, process.env.JWT_SECRET, {
    expiresIn: process.env.JWT_EXPIRES_IN || '7d',
  });
};

/**
 * Verify a JWT token
 * @param {string} token
 * @returns {{ device_id: string } | null}
 */
const verifyToken = (token) => {
  try {
    return jwt.verify(token, process.env.JWT_SECRET);
  } catch {
    return null;
  }
};

module.exports = { signToken, verifyToken };
