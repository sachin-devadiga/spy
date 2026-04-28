/**
 * WebRTC Signaling Server (Socket.io)
 *
 * Handles all real-time events:
 * - Device registration (online presence)
 * - Connection requests & trusted device auto-connect
 * - WebRTC offer/answer/ICE candidate relay
 * - Remote control event relay (mouse/keyboard)
 * - Chat messages
 * - Session lifecycle management
 */
const Device = require('../models/Device');
const Session = require('../models/Session');
const ActivityLog = require('../models/ActivityLog');
const { verifyToken } = require('../utils/jwt');

// In-memory map: device_id → socket_id
const onlineDevices = new Map();

const initSignaling = (io) => {
  io.use(async (socket, next) => {
    // Authenticate socket connection via JWT in handshake
    const token = socket.handshake.auth?.token;
    if (!token) return next(new Error('Authentication required'));

    const decoded = verifyToken(token);
    if (!decoded) return next(new Error('Invalid token'));

    socket.device_id = decoded.device_id;
    next();
  });

  io.on('connection', async (socket) => {
    const deviceId = socket.device_id;
    console.log(`🔌 Device connected: ${deviceId} [${socket.id}]`);

    // Mark device online
    onlineDevices.set(deviceId, socket.id);
    await Device.findOneAndUpdate(
      { device_id: deviceId },
      { is_online: true, socket_id: socket.id, last_seen: new Date() }
    );

    // ── REQUEST CONNECTION ─────────────────────────────────────────────────────
    // Client A wants to connect to Client B
    socket.on('request-connection', async ({ target_id, permissions }) => {
      try {
        const targetDevice = await Device.findOne({ device_id: target_id });
        if (!targetDevice) {
          return socket.emit('error', { message: 'Target device not found' });
        }

        const isTrusted = targetDevice.isTrusted(deviceId);
        const targetSocketId = onlineDevices.get(target_id);

        if (!targetSocketId) {
          return socket.emit('error', { message: 'Target device is offline' });
        }

        await ActivityLog.log(deviceId, 'session_requested', { target_device_id: target_id });

        if (isTrusted) {
          // ── TRUSTED DEVICE: Auto-connect, just notify host ─────────────────
          const trustedEntry = targetDevice.trusted_devices.find((td) => td.device_id === deviceId);

          // Create session record
          const session = await Session.create({
            host_device_id: target_id,
            client_device_id: deviceId,
            status: 'active',
            trusted: true,
            permissions: trustedEntry?.permissions || ['screen', 'control'],
            started_at: new Date(),
          });

          await targetDevice.updateOne({ $inc: { session_count: 1 } });

          // Notify HOST (target) — must show visible notification
          io.to(targetSocketId).emit('trusted-device-connected', {
            session_id: session._id,
            client_id: deviceId,
            permissions: session.permissions,
            message: `Trusted device ${deviceId} connected to your device`,
          });

          // Notify CLIENT — start WebRTC
          socket.emit('connection-accepted', {
            session_id: session._id,
            target_id,
            trusted: true,
            permissions: session.permissions,
          });

          await ActivityLog.log(target_id, 'auto_connected_trusted', {
            target_device_id: deviceId,
            session_id: session._id,
          });
        } else {
          // ── FIRST TIME: Show permission popup on host ──────────────────────
          io.to(targetSocketId).emit('connection-request', {
            from_id: deviceId,
            permissions: permissions || ['screen'],
            message: `Device ${deviceId} wants to connect to your computer`,
          });

          // Let client know request was sent
          socket.emit('request-sent', { target_id, message: 'Waiting for approval...' });
        }
      } catch (err) {
        console.error('request-connection error:', err);
        socket.emit('error', { message: 'Server error' });
      }
    });

    // ── HOST ACCEPTS CONNECTION ────────────────────────────────────────────────
    socket.on('accept-connection', async ({ from_id, trust, permissions }) => {
      try {
        const clientSocketId = onlineDevices.get(from_id);
        if (!clientSocketId) return;

        const session = await Session.create({
          host_device_id: deviceId,
          client_device_id: from_id,
          status: 'active',
          trusted: !!trust,
          permissions: permissions || ['screen'],
          started_at: new Date(),
        });

        // If "Allow Always" → save trust
        if (trust) {
          const hostDevice = await Device.findOne({ device_id: deviceId });
          hostDevice.addTrustedDevice(from_id, permissions || ['screen', 'control']);
          await hostDevice.save();

          await ActivityLog.log(deviceId, 'trusted_device_added', {
            target_device_id: from_id,
            session_id: session._id,
          });
        }

        await ActivityLog.log(deviceId, 'session_accepted', {
          target_device_id: from_id,
          session_id: session._id,
        });

        // Notify client to start WebRTC
        io.to(clientSocketId).emit('connection-accepted', {
          session_id: session._id,
          target_id: deviceId,
          trusted: !!trust,
          permissions: session.permissions,
        });

        // Acknowledge to host
        socket.emit('session-started', {
          session_id: session._id,
          client_id: from_id,
          permissions: session.permissions,
        });
      } catch (err) {
        console.error('accept-connection error:', err);
      }
    });

    // ── HOST REJECTS CONNECTION ────────────────────────────────────────────────
    socket.on('reject-connection', async ({ from_id, reason }) => {
      const clientSocketId = onlineDevices.get(from_id);
      if (clientSocketId) {
        io.to(clientSocketId).emit('connection-rejected', {
          target_id: deviceId,
          reason: reason || 'Host rejected the connection',
        });
      }
      await ActivityLog.log(deviceId, 'session_rejected', { target_device_id: from_id });
    });

    // ── WebRTC SIGNALING RELAY ─────────────────────────────────────────────────
    // Relay WebRTC offer from client to host
    socket.on('webrtc-offer', ({ target_id, offer, session_id }) => {
      const targetSocket = onlineDevices.get(target_id);
      if (targetSocket) {
        io.to(targetSocket).emit('webrtc-offer', { from_id: deviceId, offer, session_id });
      }
    });

    // Relay WebRTC answer from host to client
    socket.on('webrtc-answer', ({ target_id, answer, session_id }) => {
      const targetSocket = onlineDevices.get(target_id);
      if (targetSocket) {
        io.to(targetSocket).emit('webrtc-answer', { from_id: deviceId, answer, session_id });
      }
    });

    // Relay ICE candidates
    socket.on('ice-candidate', ({ target_id, candidate }) => {
      const targetSocket = onlineDevices.get(target_id);
      if (targetSocket) {
        io.to(targetSocket).emit('ice-candidate', { from_id: deviceId, candidate });
      }
    });

    // ── REMOTE CONTROL RELAY ──────────────────────────────────────────────────
    // Client sends mouse/keyboard events → relayed to host to execute
    socket.on('remote-control', ({ target_id, event }) => {
      const targetSocket = onlineDevices.get(target_id);
      if (targetSocket) {
        io.to(targetSocket).emit('remote-control', { from_id: deviceId, event });
      }
    });

    // ── CHAT ──────────────────────────────────────────────────────────────────
    socket.on('chat-message', ({ target_id, message, session_id }) => {
      const targetSocket = onlineDevices.get(target_id);
      if (targetSocket) {
        io.to(targetSocket).emit('chat-message', {
          from_id: deviceId,
          message,
          session_id,
          timestamp: new Date().toISOString(),
        });
      }
    });

    // ── DISCONNECT SESSION ────────────────────────────────────────────────────
    socket.on('end-session', async ({ session_id, target_id }) => {
      try {
        const session = await Session.findById(session_id);
        if (session && session.status === 'active') {
          session.endSession();
          await session.save();
        }

        const targetSocket = onlineDevices.get(target_id);
        if (targetSocket) {
          io.to(targetSocket).emit('session-ended', {
            session_id,
            by: deviceId,
            message: 'The other party ended the session',
          });
        }

        await ActivityLog.log(deviceId, 'session_ended', {
          target_device_id: target_id,
          session_id,
        });
      } catch (err) {
        console.error('end-session error:', err);
      }
    });

    // ── SOCKET DISCONNECT ─────────────────────────────────────────────────────
    socket.on('disconnect', async () => {
      console.log(`❌ Device disconnected: ${deviceId}`);
      onlineDevices.delete(deviceId);

      await Device.findOneAndUpdate(
        { device_id: deviceId },
        { is_online: false, socket_id: null, last_seen: new Date() }
      );

      // End any active sessions for this device
      const activeSessions = await Session.find({
        $or: [{ host_device_id: deviceId }, { client_device_id: deviceId }],
        status: 'active',
      });

      for (const session of activeSessions) {
        session.endSession();
        await session.save();

        // Notify the other party
        const otherId =
          session.host_device_id === deviceId
            ? session.client_device_id
            : session.host_device_id;
        const otherSocket = onlineDevices.get(otherId);
        if (otherSocket) {
          io.to(otherSocket).emit('session-ended', {
            session_id: session._id,
            by: deviceId,
            message: 'Device disconnected',
          });
        }
      }
    });
  });

  console.log('✅ WebRTC Signaling initialized');
};

module.exports = { initSignaling, onlineDevices };
