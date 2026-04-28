/**
 * SPY Remote Desktop - Main Server
 * Entry point: initializes Express, Socket.io, MongoDB
 */
require('dotenv').config();
const express = require('express');
const http = require('http');
const { Server } = require('socket.io');
const mongoose = require('mongoose');
const cors = require('cors');
const path = require('path');

// Route imports
const authRoutes = require('./routes/auth');
const deviceRoutes = require('./routes/device');
const sessionRoutes = require('./routes/session');
const fileRoutes = require('./routes/files');

// Socket signaling handler
const { initSignaling } = require('./socket/signaling');

const app = express();
const httpServer = http.createServer(app);

// ─── Socket.io Setup ───────────────────────────────────────────────────────────
const io = new Server(httpServer, {
  cors: {
    origin: '*', // Restrict in production
    methods: ['GET', 'POST'],
  },
  maxHttpBufferSize: 100 * 1024 * 1024, // 100MB for file transfers
});

// ─── Middleware ────────────────────────────────────────────────────────────────
app.use(cors());
app.use(express.json());
app.use(express.urlencoded({ extended: true }));
app.use('/uploads', express.static(path.join(__dirname, 'uploads')));

// ─── Routes ───────────────────────────────────────────────────────────────────
app.use('/api/auth', authRoutes);
app.use('/api/device', deviceRoutes);
app.use('/api/session', sessionRoutes);
app.use('/api/files', fileRoutes);

// Health check
app.get('/health', (req, res) => {
  res.json({ status: 'ok', timestamp: new Date().toISOString() });
});

// ─── MongoDB Connection ────────────────────────────────────────────────────────
mongoose
  .connect(process.env.MONGO_URI)
  .then(() => {
    console.log('✅ MongoDB connected');
    // Initialize WebRTC signaling on socket.io
    initSignaling(io);
    // Start server
    httpServer.listen(process.env.PORT || 5000, () => {
      console.log(`🚀 Server running on port ${process.env.PORT || 5000}`);
    });
  })
  .catch((err) => {
    console.error('❌ MongoDB connection error:', err.message);
    process.exit(1);
  });

module.exports = { app, io };
