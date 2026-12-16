const fs = require('fs');
const path = require('path');

const DEFAULT_ROOMS = [
  { id: 'general', name: 'General 綜合聊天室', description: '文字、圖片、檔案自由交流' },
  { id: 'english-practice', name: 'English Practice 英文練習', description: '每句英文即時校正與直白表達建議' },
  { id: 'work-share', name: 'Files & Docs 檔案分享區', description: '團隊協作與文件圖片傳送' },
];

const MAX_MESSAGES_PER_ROOM = 300;

class ChatStorage {
  constructor(dataDir) {
    this.dataDir = dataDir;
    this.dbFile = path.join(dataDir, 'chat-history.json');
    this.rooms = new Map();
    this.messages = new Map();
    this._ensureInit();
  }

  _ensureInit() {
    fs.mkdirSync(this.dataDir, { recursive: true });
    for (const room of DEFAULT_ROOMS) {
      this.rooms.set(room.id, { ...room });
      this.messages.set(room.id, []);
    }

    if (fs.existsSync(this.dbFile)) {
      try {
        const raw = fs.readFileSync(this.dbFile, 'utf8');
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed.rooms)) {
          for (const room of parsed.rooms) {
            if (room && typeof room.id === 'string' && room.id.trim()) {
              this.rooms.set(room.id, {
                id: room.id,
                name: String(room.name || room.id).slice(0, 50),
                description: String(room.description || '').slice(0, 120),
              });
              if (!this.messages.has(room.id)) {
                this.messages.set(room.id, []);
              }
            }
          }
        }
        if (parsed.messages && typeof parsed.messages === 'object') {
          for (const [roomId, list] of Object.entries(parsed.messages)) {
            if (Array.isArray(list)) {
              if (!this.rooms.has(roomId)) {
                this.rooms.set(roomId, { id: roomId, name: roomId, description: '' });
              }
              this.messages.set(roomId, list.slice(-MAX_MESSAGES_PER_ROOM));
            }
          }
        }
      } catch (err) {
        // Fallback cleanly if history file is corrupted
        console.warn('[storage] Failed to load chat history, starting fresh:', err.message);
      }
    }
  }

  _persist() {
    const payload = {
      rooms: Array.from(this.rooms.values()),
      messages: Object.fromEntries(this.messages.entries()),
    };
    const tempFile = `${this.dbFile}.tmp`;
    fs.writeFileSync(tempFile, JSON.stringify(payload, null, 2), 'utf8');
    fs.renameSync(tempFile, this.dbFile);
  }

  getRooms() {
    return Array.from(this.rooms.values());
  }

  ensureRoom(roomId, name, description = '') {
    const normalized = String(roomId || '')
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9_-]/g, '-')
      .replace(/-+/g, '-')
      .replace(/^-|-$/g, '')
      .slice(0, 40);

    if (!normalized) {
      return null;
    }

    if (!this.rooms.has(normalized)) {
      this.rooms.set(normalized, {
        id: normalized,
        name: String(name || normalized).trim().slice(0, 50),
        description: String(description || '').trim().slice(0, 120),
      });
      this.messages.set(normalized, []);
      this._persist();
    }
    return this.rooms.get(normalized);
  }

  getMessages(roomId) {
    return (this.messages.get(roomId) || []).slice();
  }

  addMessage(roomId, message) {
    if (!this.messages.has(roomId)) {
      this.ensureRoom(roomId, roomId);
    }
    const list = this.messages.get(roomId);
    list.push(message);
    if (list.length > MAX_MESSAGES_PER_ROOM) {
      list.splice(0, list.length - MAX_MESSAGES_PER_ROOM);
    }
    this._persist();
    return message;
  }

  updateMessageCoach(roomId, messageId, coachResult) {
    const list = this.messages.get(roomId);
    if (!list) return null;
    const target = list.find((m) => m.id === messageId);
    if (!target) return null;
    target.coach = coachResult;
    this._persist();
    return target;
  }
}

module.exports = { ChatStorage, DEFAULT_ROOMS };
