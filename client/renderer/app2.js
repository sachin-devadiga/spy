/**
 * SPY Remote Desktop — Renderer App (Part 2: WebRTC, Remote Control, Files, Data)
 */

// ═══════════════════════════════════════════════════════════════
// WebRTC — HOST (shares screen, receives control)
// ═══════════════════════════════════════════════════════════════
async function startHostScreenShare(clientId) {
  try {
    const sources = await window.electronAPI.getScreenSources();
    if (!sources.length) return console.error('No screen sources');

    // Use first screen source
    const stream = await navigator.mediaDevices.getUserMedia({
      audio: false,
      video: {
        mandatory: {
          chromeMediaSource: 'desktop',
          chromeMediaSourceId: sources[0].id,
          maxWidth: 1920,
          maxHeight: 1080,
          maxFrameRate: 30,
        },
      },
    });

    peerConnection = new RTCPeerConnection(ICE_CONFIG);

    // Add screen stream tracks to peer connection
    stream.getTracks().forEach((track) => peerConnection.addTrack(track, stream));

    // ICE candidates
    peerConnection.onicecandidate = ({ candidate }) => {
      if (candidate) {
        socket.emit('ice-candidate', { target_id: clientId, candidate });
      }
    };

    // Create and send offer
    const offer = await peerConnection.createOffer();
    await peerConnection.setLocalDescription(offer);
    socket.emit('webrtc-offer', {
      target_id: clientId,
      offer,
      session_id: currentSession?.session_id,
    });
  } catch (err) {
    console.error('Screen share error:', err);
  }
}

// HOST handles answer from client
async function handleAnswer(answer) {
  if (!peerConnection) return;
  try {
    await peerConnection.setRemoteDescription(new RTCSessionDescription(answer));
  } catch (e) {
    console.error('handleAnswer error:', e);
  }
}

// ═══════════════════════════════════════════════════════════════
// WebRTC — CLIENT (receives screen, sends control)
// ═══════════════════════════════════════════════════════════════
async function initWebRTCClient(hostId, sessionId) {
  peerConnection = new RTCPeerConnection(ICE_CONFIG);

  // When remote track arrives, show in video element
  peerConnection.ontrack = ({ streams }) => {
    if (streams[0]) {
      els.remoteVideo.srcObject = streams[0];
      els.remoteViewer.classList.remove('hidden');
      els.viewerPeerId.textContent = hostId;
    }
  };

  // ICE candidates
  peerConnection.onicecandidate = ({ candidate }) => {
    if (candidate) {
      socket.emit('ice-candidate', { target_id: hostId, candidate });
    }
  };
}

// CLIENT handles offer from host and sends answer
async function handleOffer(hostId, offer) {
  if (!peerConnection) initWebRTCClient(hostId, currentSession?.session_id);
  try {
    await peerConnection.setRemoteDescription(new RTCSessionDescription(offer));
    const answer = await peerConnection.createAnswer();
    await peerConnection.setLocalDescription(answer);
    socket.emit('webrtc-answer', { target_id: hostId, answer });
  } catch (e) {
    console.error('handleOffer error:', e);
  }
}

// Both sides handle incoming ICE candidates
async function handleIceCandidate(candidate) {
  if (!peerConnection || !candidate) return;
  try {
    await peerConnection.addIceCandidate(new RTCIceCandidate(candidate));
  } catch (e) {
    console.error('ICE candidate error:', e);
  }
}

// ═══════════════════════════════════════════════════════════════
// REMOTE CONTROL
// ═══════════════════════════════════════════════════════════════
function toggleControl() {
  controlEnabled = !controlEnabled;
  els.btnToggleControl.textContent = controlEnabled ? '🖱️ Disable Control' : '🖱️ Enable Control';
  els.btnToggleControl.className = controlEnabled
    ? 'btn btn-sm btn-danger'
    : 'btn btn-sm btn-secondary';

  if (controlEnabled) {
    els.remoteVideo.addEventListener('mousemove', onMouseMove);
    els.remoteVideo.addEventListener('click', onMouseClick);
    els.remoteVideo.addEventListener('contextmenu', onRightClick);
    document.addEventListener('keydown', onKeyDown);
  } else {
    els.remoteVideo.removeEventListener('mousemove', onMouseMove);
    els.remoteVideo.removeEventListener('click', onMouseClick);
    els.remoteVideo.removeEventListener('contextmenu', onRightClick);
    document.removeEventListener('keydown', onKeyDown);
  }
}

function sendControl(event) {
  if (!socket || !currentSession) return;
  socket.emit('remote-control', { target_id: currentSession.peer_id, event });
}

function onMouseMove(e) {
  const rect = els.remoteVideo.getBoundingClientRect();
  sendControl({
    type: 'mousemove',
    x: (e.clientX - rect.left) / rect.width,
    y: (e.clientY - rect.top) / rect.height,
  });
}

function onMouseClick(e) {
  const rect = els.remoteVideo.getBoundingClientRect();
  sendControl({
    type: 'mouseclick',
    button: 'left',
    x: (e.clientX - rect.left) / rect.width,
    y: (e.clientY - rect.top) / rect.height,
  });
}

function onRightClick(e) {
  e.preventDefault();
  const rect = els.remoteVideo.getBoundingClientRect();
  sendControl({
    type: 'mouseclick',
    button: 'right',
    x: (e.clientX - rect.left) / rect.width,
    y: (e.clientY - rect.top) / rect.height,
  });
}

function onKeyDown(e) {
  sendControl({ type: 'keydown', key: e.key, code: e.code });
}

// HOST executes remote control events
// (In production, use robotjs via IPC. Here we just log safely.)
function executeRemoteControl(event) {
  // The main process should handle actual mouse/keyboard via IPC
  // Renderer sends to main via ipcRenderer, main uses robotjs
  console.log('[Remote Control Received]', event);
  // window.electronAPI.executeControl(event); // hook to main process
}

// ═══════════════════════════════════════════════════════════════
// CHAT
// ═══════════════════════════════════════════════════════════════
function setupChatHandlers() {
  els.btnOpenChat.addEventListener('click', () => {
    els.chatPanel.classList.toggle('hidden');
  });

  els.btnSendChat.addEventListener('click', sendChatMessage);
  els.chatInput.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') sendChatMessage();
  });
}

function sendChatMessage() {
  const msg = els.chatInput.value.trim();
  if (!msg || !currentSession) return;
  socket.emit('chat-message', {
    target_id: currentSession.peer_id,
    message: msg,
    session_id: currentSession.session_id,
  });
  appendChatMessage(msg, 'You', new Date().toISOString(), true);
  els.chatInput.value = '';
}

function appendChatMessage(text, sender, timestamp, isMe) {
  const div = document.createElement('div');
  div.className = `chat-msg ${isMe ? 'me' : 'them'}`;
  div.innerHTML = `<strong>${sender}</strong>: ${text}`;
  els.chatMessages.appendChild(div);
  els.chatMessages.scrollTop = els.chatMessages.scrollHeight;
  els.chatPanel.classList.remove('hidden');
}

// ═══════════════════════════════════════════════════════════════
// DATA LOADERS
// ═══════════════════════════════════════════════════════════════
async function loadSessions() {
  try {
    const { sessions } = await api('/api/session/active');
    renderList(els.sessionsList, sessions, renderSessionItem);
    const { sessions: history } = await api('/api/session/history');
    renderList(els.historyList, history, renderSessionItem);
  } catch (e) {}
}

async function loadTrustedDevices() {
  try {
    const { trusted_devices } = await api('/api/device/me');
    renderList(els.trustedList, trusted_devices, renderTrustedItem);
  } catch (e) {}
}

async function loadLogs() {
  try {
    const { logs } = await api('/api/device/logs/mine');
    renderList(els.logsList, logs, renderLogItem);
  } catch (e) {}
}

async function loadFiles() {
  try {
    const { files } = await api('/api/files/');
    renderList(els.filesList, files, renderFileItem);
  } catch (e) {}
}

// ═══════════════════════════════════════════════════════════════
// RENDERERS
// ═══════════════════════════════════════════════════════════════
function renderList(container, items, renderFn) {
  container.innerHTML = '';
  if (!items || !items.length) {
    container.innerHTML = '<p class="empty-state">Nothing here yet</p>';
    return;
  }
  items.forEach((item) => container.appendChild(renderFn(item)));
}

function renderSessionItem(s) {
  const el = document.createElement('div');
  el.className = 'list-item';
  const status = s.status === 'active' ? 'badge-green' : s.status === 'ended' ? 'badge-red' : 'badge-yellow';
  el.innerHTML = `
    <div class="list-item-info">
      <span class="list-item-id">${s.host_device_id} ↔ ${s.client_device_id}</span>
      <span class="list-item-meta">
        ${s.trusted ? '🛡️ Trusted · ' : ''}
        ${s.duration_seconds ? s.duration_seconds + 's · ' : ''}
        ${new Date(s.createdAt || s.started_at).toLocaleString()}
      </span>
    </div>
    <div class="list-item-actions">
      <span class="badge ${status}">${s.status}</span>
      ${s.status === 'active' ? `<button class="btn btn-sm btn-danger" onclick="forceEndSession('${s._id}')">End</button>` : ''}
    </div>`;
  return el;
}

function renderTrustedItem(td) {
  const el = document.createElement('div');
  el.className = 'list-item';
  el.innerHTML = `
    <div class="list-item-info">
      <span class="list-item-id">${td.device_id}</span>
      <span class="list-item-meta">Permissions: ${td.permissions.join(', ')} · Added ${new Date(td.trusted_at).toLocaleDateString()}</span>
    </div>
    <div class="list-item-actions">
      <button class="btn btn-sm btn-danger" onclick="removeTrust('${td.device_id}')">🗑 Remove</button>
    </div>`;
  return el;
}

function renderLogItem(log) {
  const el = document.createElement('div');
  el.className = 'log-entry';
  el.innerHTML = `
    <span class="log-time">${new Date(log.createdAt).toLocaleString()}</span>
    <span class="log-action">${log.action}</span>
    <span class="log-device">${log.target_device_id || '—'}</span>`;
  return el;
}

function renderFileItem(f) {
  const el = document.createElement('div');
  el.className = 'list-item';
  el.innerHTML = `
    <div class="list-item-info">
      <span class="list-item-id">${f.filename.split('_').slice(2).join('_')}</span>
      <span class="list-item-meta">${(f.size / 1024).toFixed(1)} KB</span>
    </div>
    <div class="list-item-actions">
      <a href="${SERVER_URL}${f.download_url}" class="btn btn-sm btn-secondary" download>⬇ Download</a>
    </div>`;
  return el;
}

// ═══════════════════════════════════════════════════════════════
// TRUST & SESSION ACTIONS
// ═══════════════════════════════════════════════════════════════
async function removeTrust(device_id) {
  try {
    await api(`/api/device/trust/${device_id}`, 'DELETE');
    loadTrustedDevices();
  } catch (e) {}
}

async function forceEndSession(session_id) {
  try {
    await api(`/api/session/${session_id}/end`, 'POST');
    loadSessions();
  } catch (e) {}
}

// ═══════════════════════════════════════════════════════════════
// FILE TRANSFER
// ═══════════════════════════════════════════════════════════════
function setupFileHandlers() {
  // Drag & drop
  els.dropZone.addEventListener('dragover', (e) => {
    e.preventDefault();
    els.dropZone.classList.add('drag-over');
  });
  els.dropZone.addEventListener('dragleave', () => els.dropZone.classList.remove('drag-over'));
  els.dropZone.addEventListener('drop', (e) => {
    e.preventDefault();
    els.dropZone.classList.remove('drag-over');
    uploadFiles(Array.from(e.dataTransfer.files));
  });

  // File picker
  els.btnPickFiles.addEventListener('click', async () => {
    const paths = await window.electronAPI.openFileDialog();
    if (paths.length) {
      // Convert paths to File objects using fetch (Electron allows file:// in renderer)
      const fileObjs = await Promise.all(
        paths.map(async (p) => {
          const res = await fetch(`file://${p}`);
          const blob = await res.blob();
          const name = p.split(/[\\/]/).pop();
          return new File([blob], name);
        })
      );
      uploadFiles(fileObjs);
    }
  });
}

async function uploadFiles(files) {
  if (!files.length) return;
  els.uploadProgress.classList.remove('hidden');

  for (const file of files) {
    const formData = new FormData();
    formData.append('file', file);

    const xhr = new XMLHttpRequest();
    xhr.open('POST', `${SERVER_URL}/api/files/upload`);
    xhr.setRequestHeader('Authorization', `Bearer ${config.token}`);

    xhr.upload.onprogress = (e) => {
      if (e.lengthComputable) {
        const pct = Math.round((e.loaded / e.total) * 100);
        els.progressBar.style.width = `${pct}%`;
        els.progressLabel.textContent = `${pct}% — ${file.name}`;
      }
    };

    xhr.onload = () => {
      if (xhr.status === 200) {
        els.progressLabel.textContent = `✓ ${file.name} uploaded`;
        loadFiles();
      }
    };

    await new Promise((resolve) => {
      xhr.onloadend = resolve;
      xhr.send(formData);
    });
  }

  setTimeout(() => els.uploadProgress.classList.add('hidden'), 3000);
}
