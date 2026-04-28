/**
 * File Transfer Routes
 * POST /api/files/upload     - Upload a file (stored server-side temporarily)
 * GET  /api/files/:filename  - Download a file
 * GET  /api/files/list       - List available files for this session
 */
const express = require('express');
const router = express.Router();
const multer = require('multer');
const path = require('path');
const fs = require('fs');
const ActivityLog = require('../models/ActivityLog');
const authMiddleware = require('../middleware/auth');

const MAX_MB = parseInt(process.env.MAX_FILE_SIZE_MB || '100');

// ── Multer storage config ─────────────────────────────────────────────────────
const storage = multer.diskStorage({
  destination: (req, file, cb) => {
    const dir = path.join(__dirname, '..', 'uploads');
    if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
    cb(null, dir);
  },
  filename: (req, file, cb) => {
    const unique = `${req.device.device_id}_${Date.now()}_${file.originalname}`;
    cb(null, unique);
  },
});

const upload = multer({
  storage,
  limits: { fileSize: MAX_MB * 1024 * 1024 },
});

// ── Upload ────────────────────────────────────────────────────────────────────
router.post('/upload', authMiddleware, upload.single('file'), async (req, res) => {
  try {
    if (!req.file) return res.status(400).json({ error: 'No file provided' });

    await ActivityLog.log(req.device.device_id, 'file_uploaded', {
      meta: { filename: req.file.originalname, size: req.file.size },
    });

    res.json({
      success: true,
      filename: req.file.filename,
      originalname: req.file.originalname,
      size: req.file.size,
      download_url: `/api/files/${req.file.filename}`,
    });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// ── Download ──────────────────────────────────────────────────────────────────
router.get('/:filename', authMiddleware, async (req, res) => {
  try {
    const filePath = path.join(__dirname, '..', 'uploads', req.params.filename);
    if (!fs.existsSync(filePath)) return res.status(404).json({ error: 'File not found' });

    await ActivityLog.log(req.device.device_id, 'file_downloaded', {
      meta: { filename: req.params.filename },
    });

    res.download(filePath);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// ── List uploaded files for this device ───────────────────────────────────────
router.get('/', authMiddleware, async (req, res) => {
  try {
    const dir = path.join(__dirname, '..', 'uploads');
    const prefix = req.device.device_id;
    const files = fs.existsSync(dir)
      ? fs.readdirSync(dir).filter((f) => f.startsWith(prefix)).map((f) => ({
          filename: f,
          download_url: `/api/files/${f}`,
          size: fs.statSync(path.join(dir, f)).size,
        }))
      : [];
    res.json({ files });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

module.exports = router;
