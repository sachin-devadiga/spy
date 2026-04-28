/**
 * SPY Remote Desktop — Renderer App (Part 1: API, Auth, Socket)
 * Handles: registration, OTP auth, socket.io connection, trusted device flow
 */

// ── Config ────────────────────────────────────────────────────────────────────
let SERVER_URL = 'http://localhost:5000';
let config = { device_id: null, token: null };
let socket = null;
let currentSession = null;
let controlEnabled = false;
let peerConnection = null;

// WebRTC ICE config
const ICE_CONFIG = {
  iceServers: [
    { urls: 'stun:stun.l.google.com:19302' },
    { urls: 'stun:stun1.l.google.com:19302' },
  ],
};

// ── DOM Refs ──────────────────────────────────────────────────────────────────
const $ = (id) => document.getElementById(id);

const els = {
  // Auth
  authSection: $('auth-section'),
  mainPanel: $('main-panel'),
  inputDeviceId: $('input-device-id'),
  inputOtp: $('input-otp'),
  btnRegister: $('btn-register'),
  btnGetOtp: $('btn-get-otp'),
  btnVerifyOtp: $('btn-verify-otp'),
  authMessage: $('auth-message'),
  // Home
  displayDeviceId: $('display-device-id'),
  displayOtp: $('display-otp'),
  btnCopyId: $('btn-copy-id'),
  btnRefreshOtp: $('btn-refresh-otp'),
  inputPartnerId: $('input-partner-id'),
  btnConnect: $('btn-connect'),
  connectMessage: $('connect-message'),
  // Remote viewer
  remoteViewer: $('remote-viewer'),
  remoteVideo: $('remote-video'),
  viewerPeerId: $('viewer-peer-id'),
  btnToggleControl: $('btn-toggle-control'),
  btnEndSession: $('btn-end-session'),
  btnOpenChat: $('btn-open-chat'),
  // Session bar
  sessionBar: $('session-bar'),
  sessionBarLabel: $('session-bar-label'),
  sessionBarPeer: $('session-bar-peer'),
  btnDisconnectBar: $('btn-disconnect-bar'),
  // Popup
  connectionPopup: $('connection-popup'),
  popupRequesterId: $('popup-requester-id'),
  popupPermissions: $('popup-permissions'),
  popupTrustCheck: $('popup-trust-check'),
  btnAccept: $('btn-accept'),
  btnReject: $('btn-reject'),
  // Status
  sidebarStatus: $('sidebar-status'),
  statusLabel: $('status-label'),
  // Chat
  chatPanel: $('chat-panel'),
  chatMessages: $('chat-messages'),
  chatInput: $('chat-input'),
  btnSendChat: $('btn-send-chat'),
  // Lists
  sessionsList: $('sessions-list'),
  historyList: $('history-list'),
  trustedList: $('trusted-list'),
  logsList: $('logs-list'),
  filesList: $('files-list'),
  // Files
  dropZone: $('drop-zone'),
  btnPickFiles: $('btn-pick-files'),
  uploadProgress: $('upload-progress'),
  progressBar: $('progress-bar'),
  progressLabel: $('progress-label'),
};

// ═══════════════════════════════════════════════════════════════
// INIT
// ═══════════════════════════════════════════════════════════════
async function init() {
  SERVER_URL = await window.electronAPI.getServerUrl();
  config = await window.electronAPI.getConfig();

  if (config.device_id && config.token) {
    // Already registered & authenticated
    showMainPanel();
    connectSocket();
  }
  setupNavigation();
  setupAuthHandlers();
  setupConnectionHandlers();
  setupFileHandlers();
  setupChatHandlers();
}

// ═══════════════════════════════════════════════════════════════
// NAVIGATION
// ═══════════════════════════════════════════════════════════════
function setupNavigation() {
  document.querySelectorAll('.nav-item').forEach((btn) => {
    btn.addEventListener('click', () => {
      const view = btn.dataset.view;
      document.querySelectorAll('.nav-item').forEach((b) => b.classList.remove('active'));
      btn.classList.add('active');
      document.querySelectorAll('.view').forEach((v) => v.classList.remove('active'));
      $(`view-${view}`).classList.add('active');

      // Refresh data when navigating
      if (view === 'sessions') loadSessions();
      if (view === 'trusted') loadTrustedDevices();
      if (view === 'logs') loadLogs();
      if (view === 'files') loadFiles();
    });
  });
}

// ═══════════════════════════════════════════════════════════════
// AUTH HANDLERS
// ═══════════════════════════════════════════════════════════════
function setupAuthHandlers() {
  // Register new device
  els.btnRegister.addEventListener('click', async () => {
    try {
      const res = await api('/api/auth/register', 'POST', {});
      config.device_id = res.device_id;
      els.inputDeviceId.value = res.device_id;
      await window.electronAPI.saveConfig({ device_id: res.device_id });
      showMessage(els.authMessage, `Device registered: ${res.device_id}`, 'success');
    } catch (e) {
      showMessage(els.authMessage, e.message, 'error');
    }
  });

  // Get OTP
  els.btnGetOtp.addEventListener('click', async () => {
    const device_id = config.device_id || els.inputDeviceId.value.trim();
    if (!device_id) return showMessage(els.authMessage, 'Register first', 'error');
    try {
      const res = await api('/api/auth/otp', 'POST', { device_id });
      showMessage(els.authMessage, `OTP: ${res.otp} (expires in 5 min)`, 'info');
      els.inputOtp.value = res.otp; // MVP auto-fill; remove in production
    } catch (e) {
      showMessage(els.authMessage, e.message, 'error');
    }
  });

  // Verify OTP
  els.btnVerifyOtp.addEventListener('click', async () => {
    const device_id = config.device_id || els.inputDeviceId.value.trim();
    const otp = els.inputOtp.value.trim();
    if (!device_id || !otp) return showMessage(els.authMessage, 'Device ID and OTP required', 'error');
    try {
      const res = await api('/api/auth/verify', 'POST', { device_id, otp });
      config = { device_id, token: res.token };
      await window.electronAPI.saveConfig(config);
      showMainPanel();
      connectSocket();
    } catch (e) {
      showMessage(els.authMessage, e.message, 'error');
    }
  });
}

// ═══════════════════════════════════════════════════════════════
// SHOW MAIN PANEL
// ═══════════════════════════════════════════════════════════════
function showMainPanel() {
  els.authSection.classList.add('hidden');
  els.mainPanel.classList.remove('hidden');
  els.displayDeviceId.textContent = config.device_id;
  refreshOtp();
}

async function refreshOtp() {
  try {
    const res = await api('/api/auth/otp', 'POST', { device_id: config.device_id });
    els.displayOtp.textContent = res.otp;
  } catch (e) {}
}

els.btnRefreshOtp && els.btnRefreshOtp.addEventListener('click', refreshOtp);
els.btnCopyId && els.btnCopyId.addEventListener('click', () => {
  navigator.clipboard.writeText(config.device_id);
});

// ═══════════════════════════════════════════════════════════════
// SOCKET CONNECTION
// ═══════════════════════════════════════════════════════════════
function connectSocket() {
  // Dynamically load socket.io from node_modules
  const { io } = require('socket.io-client');

  socket = io(SERVER_URL, {
    auth: { token: config.token },
    reconnection: true,
    reconnectionDelay: 2000,
  });

  socket.on('connect', () => {
    setOnlineStatus(true);
    console.log('Socket connected:', socket.id);
  });

  socket.on('disconnect', () => setOnlineStatus(false));

  // ── Incoming connection request (we are the HOST) ────────────
  socket.on('connection-request', ({ from_id, permissions, message }) => {
    showConnectionPopup(from_id, permissions, message);
  });

  // ── Trusted device auto-connected (we are the HOST) ──────────
  socket.on('trusted-device-connected', ({ session_id, client_id, permissions }) => {
    currentSession = { session_id, peer_id: client_id, role: 'host' };
    showSessionBar(client_id);
    window.electronAPI.showNotification(
      'SPY Remote Desktop',
      `Trusted device ${client_id} connected to your computer`
    );
    // Start screen share as host
    startHostScreenShare(client_id);
  });

  // ── Our connection was accepted (we are the CLIENT) ──────────
  socket.on('connection-accepted', ({ session_id, target_id, trusted, permissions }) => {
    currentSession = { session_id, peer_id: target_id, role: 'client' };
    showMessage(els.connectMessage, 'Connected! Starting screen share...', 'success');
    showSessionBar(target_id);
    initWebRTCClient(target_id, session_id);
  });

  // ── Connection rejected ───────────────────────────────────────
  socket.on('connection-rejected', ({ reason }) => {
    showMessage(els.connectMessage, `Rejected: ${reason}`, 'error');
  });

  // ── Request sent (waiting for approval) ──────────────────────
  socket.on('request-sent', ({ message }) => {
    showMessage(els.connectMessage, message, 'info');
  });

  // ── Host session started ──────────────────────────────────────
  socket.on('session-started', ({ session_id, client_id, permissions }) => {
    currentSession = { session_id, peer_id: client_id, role: 'host' };
    showSessionBar(client_id);
    startHostScreenShare(client_id);
  });

  // ── Session ended by other party ─────────────────────────────
  socket.on('session-ended', ({ message }) => {
    endSessionLocally(message);
  });

  // ── WebRTC signaling ──────────────────────────────────────────
  socket.on('webrtc-offer', ({ from_id, offer, session_id }) => handleOffer(from_id, offer));
  socket.on('webrtc-answer', ({ answer }) => handleAnswer(answer));
  socket.on('ice-candidate', ({ candidate }) => handleIceCandidate(candidate));

  // ── Remote control events (HOST executes) ────────────────────
  socket.on('remote-control', ({ event }) => executeRemoteControl(event));

  // ── Chat ──────────────────────────────────────────────────────
  socket.on('chat-message', ({ from_id, message, timestamp }) => {
    appendChatMessage(message, from_id, timestamp, false);
  });

  socket.on('error', ({ message }) => {
    showMessage(els.connectMessage, message, 'error');
  });
}

function setOnlineStatus(online) {
  const dot = els.sidebarStatus.querySelector('.status-dot');
  dot.className = `status-dot ${online ? 'online' : 'offline'}`;
  els.statusLabel.textContent = online ? 'Online' : 'Offline';
}

// ═══════════════════════════════════════════════════════════════
// CONNECTION HANDLERS (UI)
// ═══════════════════════════════════════════════════════════════
function setupConnectionHandlers() {
  // Connect button
  els.btnConnect.addEventListener('click', () => {
    const target_id = els.inputPartnerId.value.trim().toUpperCase();
    if (!target_id) return showMessage(els.connectMessage, 'Enter a Partner ID', 'error');
    if (!socket) return showMessage(els.connectMessage, 'Not connected to server', 'error');
    socket.emit('request-connection', { target_id, permissions: ['screen', 'control'] });
    showMessage(els.connectMessage, 'Sending connection request...', 'info');
  });

  // Accept
  els.btnAccept.addEventListener('click', () => {
    const from_id = els.popupRequesterId.textContent;
    const trust = els.popupTrustCheck.checked;
    socket.emit('accept-connection', { from_id, trust, permissions: ['screen', 'control'] });
    hidePopup();
  });

  // Reject
  els.btnReject.addEventListener('click', () => {
    const from_id = els.popupRequesterId.textContent;
    socket.emit('reject-connection', { from_id, reason: 'Host declined' });
    hidePopup();
  });

  // End session
  els.btnEndSession.addEventListener('click', endSession);
  els.btnDisconnectBar.addEventListener('click', endSession);

  // Toggle remote control
  els.btnToggleControl.addEventListener('click', toggleControl);
}

function showConnectionPopup(from_id, permissions, message) {
  els.popupRequesterId.textContent = from_id;
  els.popupPermissions.innerHTML = (permissions || [])
    .map((p) => `<span class="permission-badge">${p}</span>`)
    .join('');
  els.popupTrustCheck.checked = false;
  els.connectionPopup.classList.remove('hidden');
}

function hidePopup() {
  els.connectionPopup.classList.add('hidden');
}

function showSessionBar(peer_id) {
  els.sessionBar.classList.remove('hidden');
  els.sessionBarPeer.textContent = peer_id;
}

function hideSessionBar() {
  els.sessionBar.classList.add('hidden');
}

function endSession() {
  if (!currentSession) return;
  socket.emit('end-session', {
    session_id: currentSession.session_id,
    target_id: currentSession.peer_id,
  });
  endSessionLocally('You ended the session');
}

function endSessionLocally(message) {
  if (peerConnection) { peerConnection.close(); peerConnection = null; }
  els.remoteViewer.classList.add('hidden');
  hideSessionBar();
  currentSession = null;
  controlEnabled = false;
  els.remoteVideo.srcObject = null;
  showMessage(els.connectMessage, message || 'Session ended', 'info');
}

// ═══════════════════════════════════════════════════════════════
// API HELPER
// ═══════════════════════════════════════════════════════════════
async function api(path, method = 'GET', body = null) {
  const headers = { 'Content-Type': 'application/json' };
  if (config.token) headers['Authorization'] = `Bearer ${config.token}`;
  const opts = { method, headers };
  if (body) opts.body = JSON.stringify(body);
  const res = await fetch(`${SERVER_URL}${path}`, opts);
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || 'Request failed');
  return data;
}

// ═══════════════════════════════════════════════════════════════
// UI HELPERS
// ═══════════════════════════════════════════════════════════════
function showMessage(el, text, type) {
  el.textContent = text;
  el.className = `message ${type}`;
  el.classList.remove('hidden');
  setTimeout(() => el.classList.add('hidden'), 6000);
}

document.addEventListener('DOMContentLoaded', init);
