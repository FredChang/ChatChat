const crypto = require('crypto');
const fs = require('fs');
const http = require('http');
const path = require('path');
const express = require('express');
const multer = require('multer');
const { Server } = require('socket.io');

const { getConfig } = require('./config');
const { ChatStorage } = require('./storage');
const { analyzeEnglishMessage, containsEnglish, hasCoachableText, detectInputType } = require('./aiCoach');

const SAFE_INLINE_IMAGE_MIMES = new Set([
  'image/png',
  'image/jpeg',
  'image/jpg',
  'image/gif',
  'image/webp',
]);

function sanitizeDisplayFilename(name) {
  const base = path.basename(String(name || 'file'));
  return base.replace(/[\r\n<>:"/\\|?*\x00-\x1f]/g, '_').slice(0, 120) || 'file';
}

function createChatServer(overrides = {}) {
  const config = getConfig(overrides);
  const fetchImpl = overrides.fetchImpl || fetch;

  fs.mkdirSync(config.uploadDir, { recursive: true });
  fs.mkdirSync(config.dataDir, { recursive: true });

  const storage = new ChatStorage(config.dataDir);
  const app = express();
  const server = http.createServer(app);
  const io = new Server(server, {
    maxHttpBufferSize: 1e6,
  });

  // Track online users per room: roomId -> Map<socketId, userObj>
  const roomUsers = new Map();

  function getRoomUserList(roomId) {
    const map = roomUsers.get(roomId);
    return map ? Array.from(map.values()) : [];
  }

  function removeSocketFromCurrentRoom(socket) {
    const prevRoom = socket.data.roomId;
    if (!prevRoom) return;
    socket.leave(prevRoom);
    const map = roomUsers.get(prevRoom);
    if (map) {
      map.delete(socket.id);
      io.to(prevRoom).emit('room:users', getRoomUserList(prevRoom));
    }
    socket.data.roomId = null;
  }

  app.use(express.json({ limit: '1mb' }));
  app.use(express.static(config.publicDir));

  // Multer upload configuration
  const uploadStorage = multer.diskStorage({
    destination: (_req, _file, cb) => cb(null, config.uploadDir),
    filename: (_req, file, cb) => {
      const rawExt = path.extname(file.originalname || '').toLowerCase();
      const safeExt = /^\.[a-z0-9]{1,10}$/.test(rawExt) ? rawExt : '';
      cb(null, `${crypto.randomUUID()}${safeExt}`);
    },
  });

  const upload = multer({
    storage: uploadStorage,
    limits: {
      fileSize: config.maxFileSizeBytes,
      files: 1,
    },
  });

  // Health & capabilities endpoint (never exposes actual API keys)
  app.get('/api/health', (_req, res) => {
    res.json({
      ok: true,
      maxFileSizeMb: config.maxFileSizeMb,
      defaultProvider: config.ai.provider,
      hasServerGeminiKey: Boolean(config.ai.geminiApiKey),
      hasServerOpenAiKey: Boolean(config.ai.openaiApiKey),
      rooms: storage.getRooms(),
    });
  });

  // File & Image upload endpoint
  app.post('/api/upload', (req, res) => {
    upload.single('file')(req, res, (err) => {
      if (err) {
        if (err instanceof multer.MulterError && err.code === 'LIMIT_FILE_SIZE') {
          return res.status(413).json({
            error: `檔案過大，上限為 ${config.maxFileSizeMb} MB`,
          });
        }
        return res.status(400).json({ error: err.message || '檔案上傳失敗' });
      }

      if (!req.file) {
        return res.status(400).json({ error: '請選擇要上傳的檔案或圖片' });
      }

      const originalName = sanitizeDisplayFilename(req.file.originalname);
      const mimeType = String(req.file.mimetype || 'application/octet-stream').toLowerCase();
      const isInlineImage = SAFE_INLINE_IMAGE_MIMES.has(mimeType);

      return res.json({
        storedName: req.file.filename,
        originalName,
        mimeType,
        size: req.file.size,
        kind: isInlineImage ? 'image' : 'file',
        url: `/api/uploads/${encodeURIComponent(req.file.filename)}`,
      });
    });
  });

  // Safe file serving & download endpoint
  app.get('/api/uploads/:storedName', (req, res) => {
    const storedName = String(req.params.storedName || '');
    if (!/^[a-zA-Z0-9_-]+(\.[a-zA-Z0-9]{1,10})?$/.test(storedName)) {
      return res.status(400).json({ error: '無效的檔案名稱' });
    }

    const uploadRoot = path.resolve(config.uploadDir);
    const resolvedPath = path.resolve(uploadRoot, storedName);
    if (!resolvedPath.startsWith(uploadRoot + path.sep)) {
      return res.status(403).json({ error: '禁止存取此路徑' });
    }

    if (!fs.existsSync(resolvedPath)) {
      return res.status(404).json({ error: '找不到檔案' });
    }

    res.setHeader('X-Content-Type-Options', 'nosniff');

    const ext = path.extname(storedName).toLowerCase();
    const isSafeImageExt = ['.png', '.jpg', '.jpeg', '.gif', '.webp'].includes(ext);
    const forceDownload = req.query.download === '1' || !isSafeImageExt;

    if (forceDownload) {
      const displayName = sanitizeDisplayFilename(req.query.name || storedName);
      res.setHeader(
        'Content-Disposition',
        `attachment; filename="${displayName.replace(/"/g, '')}"; filename*=UTF-8''${encodeURIComponent(displayName)}`
      );
    }

    return res.sendFile(resolvedPath);
  });

  // Real-time English correction & plain-language coach endpoint
  app.post('/api/english-coach', async (req, res) => {
    try {
      const { text, provider, apiKey, model, baseUrl, roomId, messageId } = req.body || {};
      const result = await analyzeEnglishMessage(
        { text, provider, apiKey, model, baseUrl },
        config.ai,
        fetchImpl
      );

      if (roomId && messageId) {
        const updated = storage.updateMessageCoach(String(roomId), String(messageId), result);
        if (updated) {
          io.to(String(roomId)).emit('message:coach', {
            roomId: String(roomId),
            messageId: String(messageId),
            coach: result,
          });
        }
      }

      return res.json({ ok: true, coach: result });
    } catch (err) {
      return res.status(400).json({ ok: false, error: err.message || '英文校正失敗' });
    }
  });

  // Socket.IO multi-user chatroom events
  io.on('connection', (socket) => {
    socket.emit('rooms:list', storage.getRooms());

    socket.on('room:create', (payload = {}, ack) => {
      const name = String(payload.name || '').trim();
      if (!name) {
        if (typeof ack === 'function') ack({ ok: false, error: '請輸入聊天室名稱' });
        return;
      }
      const description = String(payload.description || '').trim();
      let rawId = payload.id || name;
      let created = storage.ensureRoom(rawId, name, description);
      if (!created) {
        rawId = `room-${crypto.randomUUID().slice(0, 8)}`;
        created = storage.ensureRoom(rawId, name, description);
      }
      io.emit('rooms:list', storage.getRooms());
      if (typeof ack === 'function') ack({ ok: true, room: created });
    });

    socket.on('room:join', (payload = {}, ack) => {
      const roomId = String(payload.roomId || 'general').trim() || 'general';
      const nickname = String(payload.nickname || 'Guest').trim().slice(0, 24) || 'Guest';
      const avatarColor = /^#[0-9a-fA-F]{6}$/.test(String(payload.avatarColor || ''))
        ? payload.avatarColor
        : '#6366f1';

      const room = storage.ensureRoom(roomId, roomId);
      if (!room) {
        if (typeof ack === 'function') ack({ ok: false, error: '無效的聊天室 ID' });
        return;
      }

      removeSocketFromCurrentRoom(socket);

      socket.join(room.id);
      socket.data.roomId = room.id;
      socket.data.user = {
        id: socket.id,
        nickname,
        avatarColor,
        joinedAt: new Date().toISOString(),
      };

      if (!roomUsers.has(room.id)) {
        roomUsers.set(room.id, new Map());
      }
      roomUsers.get(room.id).set(socket.id, socket.data.user);

      const history = storage.getMessages(room.id);
      socket.emit('room:history', {
        room,
        messages: history,
      });

      io.to(room.id).emit('room:users', getRoomUserList(room.id));
      if (typeof ack === 'function') ack({ ok: true, room });
    });

    socket.on('chat:message', (payload = {}, ack) => {
      const roomId = socket.data.roomId;
      const user = socket.data.user;
      if (!roomId || !user) {
        if (typeof ack === 'function') ack({ ok: false, error: '尚未加入聊天室' });
        return;
      }

      const text = String(payload.text || '').trim().slice(0, 4000);
      let attachment = null;
      if (payload.attachment && typeof payload.attachment === 'object') {
        const storedName = sanitizeDisplayFilename(payload.attachment.storedName);
        attachment = {
          storedName,
          originalName: sanitizeDisplayFilename(payload.attachment.originalName),
          mimeType: String(payload.attachment.mimeType || 'application/octet-stream').slice(0, 120),
          size: Number(payload.attachment.size) || 0,
          kind: payload.attachment.kind === 'image' ? 'image' : 'file',
          url: `/api/uploads/${encodeURIComponent(storedName)}`,
        };
      }

      if (!text && !attachment) {
        if (typeof ack === 'function') ack({ ok: false, error: '訊息內容不可為空' });
        return;
      }

      const coach = payload.coach && typeof payload.coach === 'object' ? payload.coach : null;

      const message = {
        id: crypto.randomUUID(),
        roomId,
        sender: {
          socketId: socket.id,
          nickname: user.nickname,
          avatarColor: user.avatarColor,
        },
        text,
        hasEnglish: containsEnglish(text),
        hasCoachableText: hasCoachableText(text),
        inputMode: hasCoachableText(text) ? detectInputType(text) : null,
        attachment,
        coach,
        createdAt: new Date().toISOString(),
      };

      storage.addMessage(roomId, message);
      io.to(roomId).emit('chat:message', message);

      if (typeof ack === 'function') ack({ ok: true, message });
    });

    socket.on('chat:typing', (payload = {}) => {
      const roomId = socket.data.roomId;
      const user = socket.data.user;
      if (!roomId || !user) return;
      socket.to(roomId).emit('chat:typing', {
        socketId: socket.id,
        nickname: user.nickname,
        isTyping: Boolean(payload.isTyping),
      });
    });

    socket.on('disconnect', () => {
      removeSocketFromCurrentRoom(socket);
    });
  });

  return { app, server, io, storage, config };
}

if (require.main === module) {
  const { server, config } = createChatServer();
  server.listen(config.port, () => {
    console.log(`ChatChat server running at http://localhost:${config.port}`);
  });
}

module.exports = { createChatServer, sanitizeDisplayFilename };
