/**
 * OTP Utility
 * Generates, hashes and verifies one-time passwords
 */
const bcrypt = require('bcryptjs');

/**
 * Generate a 6-digit numeric OTP (plain + hashed pair)
 * @returns {{ plain: string, hashed: string, expires: Date }}
 */
const generateOTP = async () => {
  const plain = Math.floor(100000 + Math.random() * 900000).toString();
  const hashed = await bcrypt.hash(plain, 10);
  const expires = new Date(Date.now() + (process.env.OTP_EXPIRES_MINUTES || 5) * 60 * 1000);
  return { plain, hashed, expires };
};

/**
 * Verify plain OTP against stored hash
 * @param {string} plain - User-entered OTP
 * @param {string} hashed - Stored hash from DB
 * @param {Date} expires - Expiry timestamp
 * @returns {boolean}
 */
const verifyOTP = async (plain, hashed, expires) => {
  if (!plain || !hashed || !expires) return false;
  if (new Date() > new Date(expires)) return false;
  return await bcrypt.compare(plain, hashed);
};

module.exports = { generateOTP, verifyOTP };
