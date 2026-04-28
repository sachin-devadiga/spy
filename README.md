# ⚡ SPY Remote Desktop

A production-quality TeamViewer/AnyDesk-style remote desktop app with a **Trusted Device System**.

Built with: **Electron + Node.js + WebRTC + Socket.io + MongoDB**

---

## 📁 Folder Structure

```
spy/
├── backend/                    # Node.js + Express server
│   ├── models/
│   │   ├── Device.js           # Device schema + trusted device methods
│   │   ├── Session.js          # Session tracking
│   │   └── ActivityLog.js      # Immutable audit log
│   ├── routes/
│   │   ├── auth.js             # Register, OTP, Verify, Logout
│   │   ├── device.js           # Device info, trusted device CRUD
│   │   ├── session.js          # Active sessions, history, force-end
│   │   └── files.js            # File upload/download
│   ├── middleware/
│   │   └── auth.js             # JWT middleware
│   ├── socket/
│   │   └── signaling.js        # WebRTC signaling + trusted device logic
│   ├── utils/
│   │   ├── otp.js              # OTP generate/verify
│   │   └── jwt.js              # JWT sign/verify
│   ├── uploads/                # Temporary file storage
│   ├── server.js               # Main entry point
│   └── .env                    # Environment config
│
└── client/                     # Electron desktop app
    ├── main.js                 # Electron main process
    ├── preload.js              # Context bridge (security)
    ├── renderer/
    │   ├── index.html          # App HTML
    │   ├── style.css           # Dark glassmorphism UI
    │   ├── app.js              # Auth, Socket, Connection UI
    │   └── app2.js             # WebRTC, Remote Control, Files
    └── package.json
```

---

## ⚙️ Prerequisites

- [Node.js](https://nodejs.org/) v18+
- [MongoDB](https://www.mongodb.com/try/download/community) running locally (or use MongoDB Atlas)
- Git

---

## 🚀 Setup & Run Locally

### 1. Clone & Install

```bash
git clone https://github.com/sachin-devadiga/spy.git
cd spy
```

### 2. Start MongoDB

```bash
# Windows (if installed as a service)
net start MongoDB

# Or start manually
mongod --dbpath C:\data\db
```

### 3. Setup Backend

```bash
cd backend
npm install
```

Edit `backend/.env`:
```
PORT=5000
MONGO_URI=mongodb://localhost:27017/spyremote
JWT_SECRET=change_this_to_a_random_secret
JWT_EXPIRES_IN=7d
OTP_EXPIRES_MINUTES=5
MAX_FILE_SIZE_MB=100
```

Start backend:
```bash
npm run dev       # with nodemon (install: npm i -g nodemon)
# or
npm start
```

Backend runs at: `http://localhost:5000`

### 4. Setup Electron Client

```bash
cd ../client
npm install
npm start
```

---

## 🔌 API Endpoints

| Method | Endpoint | Description |
|--------|----------|-------------|
| POST | `/api/auth/register` | Register new device |
| POST | `/api/auth/otp` | Generate OTP |
| POST | `/api/auth/verify` | Verify OTP → JWT |
| POST | `/api/auth/logout` | Logout |
| GET | `/api/device/me` | My device info + trusted list |
| GET | `/api/device/:id` | Check if device exists |
| POST | `/api/device/trust` | Add trusted device |
| DELETE | `/api/device/trust/:id` | Remove trusted device |
| GET | `/api/device/logs/mine` | Activity logs |
| GET | `/api/session/active` | Active sessions |
| GET | `/api/session/history` | Session history |
| POST | `/api/session/:id/end` | Force-end session |
| POST | `/api/files/upload` | Upload file |
| GET | `/api/files/:filename` | Download file |
| GET | `/api/files/` | List my files |

---

## 🔄 Connection Flow

### First Time
```
User A                  Server                  User B
  |--request-connection--->|                       |
  |                        |--connection-request-->|
  |                        |<--accept-connection---|
  |<--connection-accepted--|                       |
  |----[WebRTC offer]----->|------>[relay]-------->|
  |<---[WebRTC answer]-----|<-----[relay]----------|
  |====== SCREEN STREAM ===========================|
```

### Trusted Device (Auto-Connect)
```
User A                  Server                  User B
  |--request-connection--->|                       |
  |                        | (checks trusted list) |
  |                        |--trusted-connected--->| (notification shown)
  |<--connection-accepted--|                       |
  |====== SCREEN STREAM ===========================|
```

---

## 🔐 Security Features

- ✅ JWT authentication on all HTTP + Socket.io routes
- ✅ OTP one-time use (cleared after verify)
- ✅ Trusted device explicit consent required
- ✅ Visible session indicator always shown on host
- ✅ Instant disconnect button always accessible
- ✅ Activity logs for all events
- ✅ Session auto-ended on disconnect
- ✅ WebRTC encryption (DTLS-SRTP by default)

---

## 🚢 Deploy to Production

### Backend (e.g. Railway / Render / VPS)

```bash
# Set environment variables in your hosting platform
# Change MONGO_URI to MongoDB Atlas connection string
# Change JWT_SECRET to a strong random value
# Deploy backend/ folder
```

### Electron App Distribution

```bash
cd client
npm install --save-dev electron-builder

# Add to package.json scripts:
# "build": "electron-builder --win --mac --linux"

npm run build
```

Distributes as `.exe` (Windows), `.dmg` (Mac), `.AppImage` (Linux).

---

## 🎯 Usage

1. **Launch** the app → click **Register Device** → get your Device ID
2. **Get OTP** → verify → you're now authenticated
3. **Share your Device ID** with someone who needs to connect
4. They **enter your ID** → click Connect
5. You see a **popup**: Allow Once / Allow Always (trusted)
6. If accepted → **live screen sharing starts**
7. Client can **enable Remote Control** to send mouse/keyboard events
8. Both see the **session bar** with instant Disconnect button
9. Manage trusted devices in the **Trusted** tab

---

## ⚠️ Legal & Ethical

This software is 100% consent-based:
- Remote device always sees a popup before any access
- Trusted connections show a visible notification
- Session indicator is always visible
- User can disconnect instantly at any time
- No background/hidden monitoring
