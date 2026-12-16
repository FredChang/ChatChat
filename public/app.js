import { createClient } from 'https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2/+esm';
import {
  hasCoachableText,
  detectInputType,
  containsEnglish,
  sanitizeFilename,
  isSafeInlineImage,
  normalizeRoomId,
  isValidSupabaseUrl,
} from './coachUtils.js';
import {
  STICKER_PACKS,
  getSticker,
  stickerUrl,
  splitMentions,
  findMentions,
  stripMentions,
  trimEdgeMentions,
  getMentionQuery,
  getMentions,
  getReply,
  createReplySnapshot,
  composeAttachment,
  getAddressedKind,
} from './messageExtras.js';

const AVATAR_COLORS = [
  '#6366f1',
  '#06b6d4',
  '#10b981',
  '#f59e0b',
  '#ec4899',
  '#8b5cf6',
  '#ef4444',
  '#14b8a6',
];

const STORAGE_KEYS = {
  profile: 'chatchat_profile_v2',
  supabase: 'chatchat_supabase_v2',
  prefs: 'chatchat_prefs_v2',
  currentRoom: 'chatchat_room_v2',
  clientId: 'chatchat_client_id_v2',
};

const STORAGE_BUCKET = 'chat-uploads';

function getOrCreateClientId() {
  let id = localStorage.getItem(STORAGE_KEYS.clientId);
  if (!id) {
    id = crypto.randomUUID();
    localStorage.setItem(STORAGE_KEYS.clientId, id);
  }
  return id;
}

function loadJson(key, fallback) {
  try {
    const raw = localStorage.getItem(key);
    return raw ? JSON.parse(raw) : fallback;
  } catch {
    return fallback;
  }
}

function resolveInitialSupabaseConfig() {
  const params = new URLSearchParams(window.location.search);
  const urlParam = params.get('sb_url');
  const keyParam = params.get('sb_key');

  if (urlParam && keyParam && isValidSupabaseUrl(urlParam)) {
    const cfg = { url: urlParam.trim().replace(/\/+$/, ''), anonKey: keyParam.trim() };
    localStorage.setItem(STORAGE_KEYS.supabase, JSON.stringify(cfg));
    // Clean sensitive-looking query params from address bar after saving
    const cleanUrl = `${window.location.origin}${window.location.pathname}`;
    window.history.replaceState({}, '', cleanUrl);
    return cfg;
  }

  const saved = loadJson(STORAGE_KEYS.supabase, null);
  if (saved?.url && saved?.anonKey) {
    return saved;
  }

  const globalCfg = window.CHATCHAT_CONFIG || {};
  if (globalCfg.SUPABASE_URL && globalCfg.SUPABASE_ANON_KEY) {
    return {
      url: String(globalCfg.SUPABASE_URL).trim().replace(/\/+$/, ''),
      anonKey: String(globalCfg.SUPABASE_ANON_KEY).trim(),
    };
  }

  return { url: '', anonKey: '' };
}

const state = {
  clientId: getOrCreateClientId(),
  supabaseConfig: resolveInitialSupabaseConfig(),
  supabase: null,
  roomChannel: null,
  roomsChannel: null,
  profile: loadJson(STORAGE_KEYS.profile, null),
  prefs: {
    autoCoach: true,
    compactCoach: true,
    ...loadJson(STORAGE_KEYS.prefs, {}),
  },
  maxFileSizeMb: Number(window.CHATCHAT_CONFIG?.MAX_FILE_SIZE_MB || 20),
  rooms: [],
  currentRoomId: localStorage.getItem(STORAGE_KEYS.currentRoom) || 'general',
  messages: [],
  pendingAttachment: null,
  typingUsers: new Map(),
  typingTimer: null,
  inFlightCoachIds: new Set(),
  coachErrors: new Map(),
  coachQueue: [],
  activeCoachWorkers: 0,
  highlightedMessageId: null,
  onlineUsers: [],
  replyTo: null,
  mentionMenu: { items: [], index: 0, start: 0 },
  unreadAlerts: 0,
};

const BASE_TITLE = document.title;

const el = {
  sidebar: document.getElementById('sidebar'),
  sidebarBackdrop: document.getElementById('sidebarBackdrop'),
  mobileMenuBtn: document.getElementById('mobileMenuBtn'),
  myAvatar: document.getElementById('myAvatar'),
  myNicknameDisplay: document.getElementById('myNicknameDisplay'),
  connectionStatus: document.getElementById('connectionStatus'),
  editProfileBtn: document.getElementById('editProfileBtn'),
  roomList: document.getElementById('roomList'),
  newRoomBtn: document.getElementById('newRoomBtn'),
  userList: document.getElementById('userList'),
  onlineCount: document.getElementById('onlineCount'),
  openSettingsBtn: document.getElementById('openSettingsBtn'),
  headerSettingsBtn: document.getElementById('headerSettingsBtn'),
  copyInviteBtn: document.getElementById('copyInviteBtn'),
  connBadge: document.getElementById('connBadge'),
  autoCoachToggle: document.getElementById('autoCoachToggle'),
  compactCoachToggle: document.getElementById('compactCoachToggle'),
  currentRoomName: document.getElementById('currentRoomName'),
  currentRoomDesc: document.getElementById('currentRoomDesc'),
  mobilePaneTabs: document.getElementById('mobilePaneTabs'),
  splitWorkspace: document.getElementById('splitWorkspace'),
  messagesContainer: document.getElementById('messagesContainer'),
  emptyState: document.getElementById('emptyState'),
  messagesList: document.getElementById('messagesList'),
  coachContainer: document.getElementById('coachContainer'),
  coachEmptyState: document.getElementById('coachEmptyState'),
  coachList: document.getElementById('coachList'),
  typingIndicator: document.getElementById('typingIndicator'),
  draftCoachPanel: document.getElementById('draftCoachPanel'),
  draftCoachBody: document.getElementById('draftCoachBody'),
  closeDraftCoachBtn: document.getElementById('closeDraftCoachBtn'),
  pendingAttachment: document.getElementById('pendingAttachment'),
  mentionMenu: document.getElementById('mentionMenu'),
  stickerPanel: document.getElementById('stickerPanel'),
  stickerBtn: document.getElementById('stickerBtn'),
  replyPreview: document.getElementById('replyPreview'),
  fileInput: document.getElementById('fileInput'),
  attachBtn: document.getElementById('attachBtn'),
  messageInput: document.getElementById('messageInput'),
  checkDraftBtn: document.getElementById('checkDraftBtn'),
  sendBtn: document.getElementById('sendBtn'),
  chatDropZone: document.getElementById('chatDropZone'),
  dropOverlay: document.getElementById('dropOverlay'),
  profileModal: document.getElementById('profileModal'),
  profileForm: document.getElementById('profileForm'),
  nicknameInput: document.getElementById('nicknameInput'),
  colorPicker: document.getElementById('colorPicker'),
  createRoomModal: document.getElementById('createRoomModal'),
  createRoomForm: document.getElementById('createRoomForm'),
  newRoomNameInput: document.getElementById('newRoomNameInput'),
  newRoomDescInput: document.getElementById('newRoomDescInput'),
  settingsModal: document.getElementById('settingsModal'),
  settingsForm: document.getElementById('settingsForm'),
  sbUrlInput: document.getElementById('sbUrlInput'),
  sbAnonKeyInput: document.getElementById('sbAnonKeyInput'),
  autoCoachModalInput: document.getElementById('autoCoachModalInput'),
  lightboxModal: document.getElementById('lightboxModal'),
  lightboxImg: document.getElementById('lightboxImg'),
  closeLightboxBtn: document.getElementById('closeLightboxBtn'),
  toast: document.getElementById('toast'),
};

function showToast(msg, duration = 2800) {
  el.toast.textContent = msg;
  el.toast.classList.remove('hidden');
  clearTimeout(showToast._timer);
  showToast._timer = setTimeout(() => {
    el.toast.classList.add('hidden');
  }, duration);
}

function formatBytes(bytes) {
  if (!bytes || bytes < 1024) return `${bytes || 0} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

function formatTime(iso) {
  try {
    const d = new Date(iso);
    return d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  } catch {
    return '';
  }
}

function updateConnectionStatus(connected, label) {
  el.autoCoachToggle.checked = Boolean(state.prefs.autoCoach);
  el.compactCoachToggle.checked = Boolean(state.prefs.compactCoach);
  el.connectionStatus.innerHTML = '';
  const dot = document.createElement('span');
  dot.className = `dot ${connected ? 'online' : 'offline'}`;
  const text = document.createTextNode(label || (connected ? 'Supabase 已連線' : '尚未連線'));
  el.connectionStatus.appendChild(dot);
  el.connectionStatus.appendChild(text);

  if (connected) {
    el.connBadge.textContent = '已連線';
    el.connBadge.className = 'badge badge-ok';
  } else {
    el.connBadge.textContent = state.supabaseConfig.url ? '未連線' : '未設定';
    el.connBadge.className = 'badge badge-warn';
  }
}

function updateProfileCard() {
  if (!state.profile) return;
  el.myNicknameDisplay.textContent = state.profile.nickname;
  el.myAvatar.textContent = state.profile.nickname.slice(0, 1);
  el.myAvatar.style.background = state.profile.avatarColor;
}

function renderColorPicker(selectedColor) {
  el.colorPicker.innerHTML = '';
  AVATAR_COLORS.forEach((color) => {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = `color-swatch ${color === selectedColor ? 'selected' : ''}`;
    btn.style.background = color;
    btn.dataset.color = color;
    btn.addEventListener('click', () => {
      el.colorPicker.querySelectorAll('.color-swatch').forEach((s) => s.classList.remove('selected'));
      btn.classList.add('selected');
    });
    el.colorPicker.appendChild(btn);
  });
}

function openProfileModal() {
  const current = state.profile || { nickname: '', avatarColor: AVATAR_COLORS[0] };
  el.nicknameInput.value = current.nickname || '';
  renderColorPicker(current.avatarColor || AVATAR_COLORS[0]);
  el.profileModal.classList.remove('hidden');
  el.nicknameInput.focus();
}

function openSettingsModal() {
  el.sbUrlInput.value = state.supabaseConfig.url || '';
  el.sbAnonKeyInput.value = state.supabaseConfig.anonKey || '';
  el.autoCoachModalInput.checked = Boolean(state.prefs.autoCoach);
  el.settingsModal.classList.remove('hidden');
}

function switchMobilePane(pane) {
  el.splitWorkspace.classList.remove('view-chat', 'view-coach');
  el.splitWorkspace.classList.add(pane === 'coach' ? 'view-coach' : 'view-chat');
  el.mobilePaneTabs.querySelectorAll('.pane-tab').forEach((tab) => {
    tab.classList.toggle('active', tab.dataset.pane === pane);
  });
}

function renderRooms() {
  el.roomList.innerHTML = '';
  state.rooms.forEach((room) => {
    const li = document.createElement('li');
    li.className = `room-item ${room.id === state.currentRoomId ? 'active' : ''}`;
    li.textContent = `# ${room.name}`;
    li.title = room.description || room.name;
    li.addEventListener('click', () => {
      joinRoom(room.id);
      closeMobileSidebar();
    });
    el.roomList.appendChild(li);
  });
}

function renderUsers(users) {
  el.onlineCount.textContent = String(users.length);
  el.userList.innerHTML = '';
  users.forEach((u) => {
    const li = document.createElement('li');
    li.className = 'user-item';

    const avatar = document.createElement('div');
    avatar.className = 'avatar small';
    avatar.style.background = u.avatarColor || '#6366f1';
    avatar.textContent = (u.nickname || '?').slice(0, 1);

    const name = document.createElement('span');
    name.textContent = u.nickname;

    li.appendChild(avatar);
    li.appendChild(name);
    el.userList.appendChild(li);
  });
}

function isCoachableMessage(msg) {
  return Boolean(msg && hasCoachableText(stripMentions(msg.text, getMentions(msg))));
}

/** People who can be mentioned: online members first, then anyone who has spoken in this room. */
function getMentionCandidates() {
  const people = new Map();
  const add = (clientId, nickname, color, online) => {
    if (!nickname || clientId === state.clientId || nickname === state.profile?.nickname) return;
    if (!people.has(nickname)) people.set(nickname, { clientId, nickname, color, online });
  };
  state.onlineUsers.forEach((u) => add(u.clientId, u.nickname, u.avatarColor, true));
  for (let i = state.messages.length - 1; i >= 0; i -= 1) {
    const m = state.messages[i];
    add(m.sender_client_id, m.sender_nickname, m.sender_color, false);
  }
  return Array.from(people.values());
}

function closeMentionMenu() {
  state.mentionMenu.items = [];
  el.mentionMenu.classList.add('hidden');
}

function updateMentionMenu() {
  const input = el.messageInput;
  const found =
    input.selectionStart === input.selectionEnd
      ? getMentionQuery(input.value.slice(0, input.selectionStart))
      : null;
  if (!found) {
    closeMentionMenu();
    return;
  }
  const query = found.query.toLowerCase();
  const items = getMentionCandidates()
    .filter((p) => p.nickname.toLowerCase().includes(query))
    .slice(0, 8);
  if (items.length === 0) {
    closeMentionMenu();
    return;
  }
  state.mentionMenu = { items, index: 0, start: found.start };
  closeStickerPanel();
  renderMentionMenu();
}

function renderMentionMenu() {
  const { items, index } = state.mentionMenu;
  el.mentionMenu.innerHTML = '';
  items.forEach((person, i) => {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = `mention-option ${i === index ? 'active' : ''}`;
    btn.setAttribute('role', 'option');
    btn.setAttribute('aria-selected', String(i === index));

    const avatar = document.createElement('span');
    avatar.className = 'avatar small';
    avatar.style.background = person.color || '#6366f1';
    avatar.textContent = person.nickname.slice(0, 1);
    const name = document.createElement('span');
    name.className = 'mention-option-name';
    name.textContent = person.nickname;
    const status = document.createElement('span');
    status.className = 'mention-option-status';
    status.textContent = person.online ? '線上' : '離線';

    btn.append(avatar, name, status);
    // Keep focus (and the caret position) in the textarea
    btn.addEventListener('mousedown', (e) => e.preventDefault());
    btn.addEventListener('click', () => insertMention(person));
    el.mentionMenu.appendChild(btn);
  });
  el.mentionMenu.classList.remove('hidden');
  el.mentionMenu.querySelector('.active')?.scrollIntoView({ block: 'nearest' });
}

function insertMention(person) {
  const input = el.messageInput;
  const inserted = `@${person.nickname} `;
  input.setRangeText(inserted, state.mentionMenu.start, input.selectionStart, 'end');
  closeMentionMenu();
  input.focus();
  autoResizeTextarea();
}

/** Returns true when the key was consumed by the mention menu. */
function handleMentionKey(e) {
  const menu = state.mentionMenu;
  if (menu.items.length === 0) return false;
  if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
    const step = e.key === 'ArrowDown' ? 1 : -1;
    menu.index = (menu.index + step + menu.items.length) % menu.items.length;
    renderMentionMenu();
  } else if ((e.key === 'Enter' && !e.shiftKey) || e.key === 'Tab') {
    insertMention(menu.items[menu.index]);
  } else if (e.key === 'Escape') {
    closeMentionMenu();
  } else {
    return false;
  }
  e.preventDefault();
  return true;
}

function setReplyTarget(msg) {
  state.replyTo = msg ? createReplySnapshot(msg) : null;
  el.replyPreview.innerHTML = '';
  el.replyPreview.classList.toggle('hidden', !msg);
  if (!msg) return;

  const body = document.createElement('div');
  body.className = 'reply-preview-body';
  const name = document.createElement('strong');
  name.textContent = `↩ 回覆 ${state.replyTo.nickname}`;
  const preview = document.createElement('span');
  preview.textContent = state.replyTo.preview;
  body.append(name, preview);

  const cancel = document.createElement('button');
  cancel.type = 'button';
  cancel.className = 'icon-btn';
  cancel.title = '取消回覆 (Esc)';
  cancel.setAttribute('aria-label', '取消回覆');
  cancel.textContent = '✕';
  cancel.addEventListener('click', () => setReplyTarget(null));

  el.replyPreview.append(body, cancel);
  el.messageInput.focus();
}

function buildReplyQuote(reply) {
  const quote = document.createElement('button');
  quote.type = 'button';
  quote.className = 'reply-quote';
  quote.title = '跳到原訊息';
  const name = document.createElement('strong');
  name.textContent = `↩ ${reply.nickname || 'Guest'}`;
  const preview = document.createElement('span');
  preview.textContent = reply.preview || '訊息';
  quote.append(name, preview);
  quote.addEventListener('click', () => {
    if (state.messages.some((m) => m.id === reply.id)) {
      syncHighlightMessage(reply.id, 'left');
    } else {
      showToast('原訊息不在目前載入的聊天記錄中');
    }
  });
  return quote;
}

function closeStickerPanel() {
  el.stickerPanel.classList.add('hidden');
  el.stickerBtn.setAttribute('aria-expanded', 'false');
}

function toggleStickerPanel() {
  const opening = el.stickerPanel.classList.contains('hidden');
  if (!opening) {
    closeStickerPanel();
    return;
  }
  closeMentionMenu();
  renderStickerPack(state.prefs.stickerPack);
  el.stickerPanel.classList.remove('hidden');
  el.stickerBtn.setAttribute('aria-expanded', 'true');
}

function renderStickerPack(packId) {
  const pack = STICKER_PACKS.find((p) => p.id === packId) || STICKER_PACKS[0];
  el.stickerPanel.innerHTML = '';

  const tabs = document.createElement('div');
  tabs.className = 'sticker-tabs';
  STICKER_PACKS.forEach((p) => {
    const tab = document.createElement('button');
    tab.type = 'button';
    tab.className = `sticker-tab ${p === pack ? 'active' : ''}`;
    tab.setAttribute('aria-pressed', String(p === pack));
    tab.textContent = p.name;
    tab.addEventListener('click', (e) => {
      // Re-rendering detaches this tab, which would look like a click outside the panel
      e.stopPropagation();
      state.prefs.stickerPack = p.id;
      localStorage.setItem(STORAGE_KEYS.prefs, JSON.stringify(state.prefs));
      renderStickerPack(p.id);
    });
    tabs.appendChild(tab);
  });

  const grid = document.createElement('div');
  grid.className = 'sticker-grid';
  pack.stickers.forEach((sticker) => {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'sticker-option';
    btn.title = sticker.label;
    const img = document.createElement('img');
    img.src = stickerUrl(sticker.id);
    img.alt = sticker.label;
    btn.appendChild(img);
    btn.addEventListener('click', () => sendSticker(sticker.id));
    grid.appendChild(btn);
  });
  el.stickerPanel.append(tabs, grid);
}

/** Toast (and tab-title counter when the tab is hidden) when someone mentions or replies to me. */
function alertIfAddressed(msg) {
  if (msg.sender_client_id === state.clientId) return;
  const kind = getAddressedKind(msg, {
    clientId: state.clientId,
    nickname: state.profile?.nickname,
  });
  if (!kind) return;
  const sender = msg.sender_nickname || 'Guest';
  showToast(kind === 'mention' ? `🔔 ${sender} 提到了你` : `↩ ${sender} 回覆了你`, 4000);
  if (document.hidden) {
    state.unreadAlerts += 1;
    document.title = `(${state.unreadAlerts}) ${BASE_TITLE}`;
  }
}

function syncHighlightMessage(messageId, scrollTarget = 'both') {
  state.highlightedMessageId = messageId;
  document.querySelectorAll('.synced-highlight').forEach((node) => {
    node.classList.remove('synced-highlight');
  });

  const leftNode = el.messagesList.querySelector(`[data-message-id="${CSS.escape(messageId)}"]`);
  const rightNode = el.coachList.querySelector(`[data-coach-message-id="${CSS.escape(messageId)}"]`);

  if (leftNode) {
    leftNode.classList.add('synced-highlight');
    if (scrollTarget === 'left' || scrollTarget === 'both') {
      leftNode.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }
  }
  if (rightNode) {
    rightNode.classList.add('synced-highlight');
    if (scrollTarget === 'right' || scrollTarget === 'both') {
      rightNode.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }
  }
}

function createCoachRow(labelText, valueText, isSimpler) {
  const row = document.createElement('div');
  row.className = 'coach-row';

  const label = document.createElement('span');
  label.className = 'coach-label';
  label.textContent = labelText;

  const wrap = document.createElement('div');
  wrap.className = 'coach-value-wrap';

  const val = document.createElement('span');
  val.className = isSimpler ? 'coach-value simpler' : 'coach-value';
  val.textContent = valueText;

  const copyBtn = document.createElement('button');
  copyBtn.type = 'button';
  copyBtn.className = 'copy-mini-btn';
  copyBtn.textContent = '複製';
  copyBtn.addEventListener('click', (e) => {
    e.stopPropagation();
    navigator.clipboard?.writeText(valueText);
    showToast('已複製到剪貼簿');
  });

  wrap.appendChild(val);
  wrap.appendChild(copyBtn);
  row.appendChild(label);
  row.appendChild(wrap);
  return row;
}

function populateCoachBody(container, coach, options = {}) {
  const compact = Boolean(options.compact);
  const plainText = coach.simpler || coach.corrected;

  if (compact) {
    if (plainText) {
      container.appendChild(createCoachRow('直白簡單英文 (Plain & Simple)', plainText, true));
    }
    return;
  }

  if (coach.simpler) {
    container.appendChild(createCoachRow('直白簡單英文 (Plain & Simple)', coach.simpler, true));
  }
  if (coach.corrected && coach.corrected !== coach.simpler) {
    const label = coach.mode === 'zh-to-en' ? '標準完整說法 (Standard)' : '文法校正版 (Corrected)';
    container.appendChild(createCoachRow(label, coach.corrected, false));
  }
  if (coach.explanation) {
    const exp = document.createElement('div');
    exp.className = 'coach-explanation';
    exp.textContent = `📝 ${coach.explanation}`;
    container.appendChild(exp);
  }
  if (coach.tip) {
    const tip = document.createElement('div');
    tip.className = 'coach-tip';
    tip.textContent = `💡 重點句型：${coach.tip}`;
    container.appendChild(tip);
  }
}

function buildCoachEntryElement(msg) {
  const card = document.createElement('article');
  const isZhMode = msg.coach?.mode === 'zh-to-en' || (!msg.coach && msg.input_mode === 'zh-to-en');
  card.className = `coach-entry-card ${isZhMode ? 'mode-zh' : ''}`;
  card.dataset.coachMessageId = msg.id;

  if (state.highlightedMessageId === msg.id) {
    card.classList.add('synced-highlight');
  }

  card.addEventListener('click', () => {
    syncHighlightMessage(msg.id, 'left');
  });

  const top = document.createElement('div');
  top.className = 'coach-entry-top';

  const senderWrap = document.createElement('div');
  senderWrap.className = 'coach-entry-sender';

  const dot = document.createElement('span');
  dot.className = 'dot';
  dot.style.background = msg.sender_color || '#6366f1';

  const name = document.createElement('span');
  name.textContent = msg.sender_nickname || 'Guest';

  const time = document.createElement('span');
  time.className = 'coach-entry-time';
  time.textContent = formatTime(msg.created_at);

  senderWrap.appendChild(dot);
  senderWrap.appendChild(name);
  senderWrap.appendChild(time);

  const pill = document.createElement('span');
  if (msg.coach) {
    if (msg.coach.mode === 'zh-to-en') {
      pill.className = 'mode-pill zh';
      pill.textContent = '🌐 中譯直白英文';
    } else if (msg.coach.isNatural) {
      pill.className = 'mode-pill natural';
      pill.textContent = '✅ 英文自然清楚';
    } else {
      pill.className = 'mode-pill improve';
      pill.textContent = '✨ 英文校正優化';
    }
  } else {
    pill.className = isZhMode ? 'mode-pill zh' : 'mode-pill improve';
    pill.textContent = isZhMode ? '🌐 待轉直白英文' : '✨ 待英文校正';
  }

  top.appendChild(senderWrap);
  top.appendChild(pill);
  card.appendChild(top);

  const quote = document.createElement('div');
  quote.className = 'coach-source-quote';
  quote.textContent = msg.text;
  quote.title = msg.text;
  card.appendChild(quote);

  if (msg.coach) {
    populateCoachBody(card, msg.coach, { compact: state.prefs.compactCoach });
  } else {
    const errText = state.coachErrors.get(msg.id);
    if (errText) {
      const errDiv = document.createElement('div');
      errDiv.className = 'coach-explanation';
      errDiv.style.color = '#fca5a5';
      errDiv.textContent = `⚠️ ${errText}`;
      card.appendChild(errDiv);
    }

    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'coach-trigger-btn';
    const loading = state.inFlightCoachIds.has(msg.id);
    btn.textContent = loading
      ? '⏳ AI 正在生成直白英文...'
      : errText
        ? '🔄 重新產生直白英文'
        : isZhMode
          ? '🌐 翻譯成直白英文'
          : '✨ 校正英文 & 看直白說法';
    btn.disabled = loading;
    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      requestMessageCoach(msg, true);
    });
    card.appendChild(btn);
  }

  return card;
}

function isTrustedAttachmentUrl(url) {
  return typeof url === 'string' && /^https?:\/\//i.test(url);
}

function buildMessageElement(msg) {
  const isMine =
    msg.sender_client_id === state.clientId ||
    (state.profile && msg.sender_nickname === state.profile.nickname);
  const coachable = isCoachableMessage(msg);
  const row = document.createElement('div');
  row.className = `msg-row ${isMine ? 'mine' : ''} ${coachable ? 'linked-hover' : ''}`;
  row.dataset.messageId = msg.id;

  const addressedToMe =
    msg.sender_client_id !== state.clientId &&
    getAddressedKind(msg, { clientId: state.clientId, nickname: state.profile?.nickname });
  if (addressedToMe) row.classList.add('addressed-me');

  if (state.highlightedMessageId === msg.id) {
    row.classList.add('synced-highlight');
  }

  if (coachable) {
    row.addEventListener('click', (e) => {
      if (e.target.closest('a, img, button')) return;
      syncHighlightMessage(msg.id, 'right');
    });
  }

  const avatar = document.createElement('div');
  avatar.className = 'avatar';
  avatar.style.background = msg.sender_color || '#6366f1';
  avatar.textContent = (msg.sender_nickname || '?').slice(0, 1);

  const wrap = document.createElement('div');
  wrap.className = 'msg-content-wrap';

  const meta = document.createElement('div');
  meta.className = 'msg-meta';
  const senderSpan = document.createElement('span');
  senderSpan.className = 'msg-sender';
  senderSpan.textContent = msg.sender_nickname || 'Guest';
  const timeSpan = document.createElement('span');
  timeSpan.textContent = formatTime(msg.created_at);
  meta.appendChild(senderSpan);
  meta.appendChild(timeSpan);

  const replyBtn = document.createElement('button');
  replyBtn.type = 'button';
  replyBtn.className = 'msg-reply-btn';
  replyBtn.textContent = '↩ 回覆';
  replyBtn.addEventListener('click', () => setReplyTarget(msg));
  meta.appendChild(replyBtn);
  wrap.appendChild(meta);

  const bubble = document.createElement('div');
  bubble.className = 'msg-bubble';

  const reply = getReply(msg);
  if (reply) bubble.appendChild(buildReplyQuote(reply));

  if (msg.attachment?.kind === 'sticker') {
    const sticker = getSticker(msg.attachment.stickerId);
    if (sticker) {
      bubble.classList.add('sticker-bubble');
      const img = document.createElement('img');
      img.className = 'msg-sticker';
      img.src = stickerUrl(sticker.id);
      img.alt = `貼圖：${sticker.label}`;
      bubble.appendChild(img);
    } else {
      bubble.append('[貼圖]');
    }
  }

  if (msg.text) {
    const textDiv = document.createElement('div');
    splitMentions(msg.text, getMentions(msg)).forEach((segment) => {
      if (segment.person) {
        const tag = document.createElement('span');
        tag.className = 'mention-tag';
        tag.textContent = segment.text;
        textDiv.appendChild(tag);
      } else {
        textDiv.append(segment.text);
      }
    });
    bubble.appendChild(textDiv);
  }

  if (msg.attachment && isTrustedAttachmentUrl(msg.attachment.url)) {
    const att = msg.attachment;
    const downloadUrl = `${att.url}?download=${encodeURIComponent(att.originalName || 'file')}`;
    if (att.kind === 'image' && isSafeInlineImage(att.mimeType, att.originalName)) {
      const img = document.createElement('img');
      img.className = 'msg-image';
      img.src = att.url;
      img.alt = att.originalName || 'image';
      img.addEventListener('click', () => {
        el.lightboxImg.src = att.url;
        el.lightboxModal.classList.remove('hidden');
      });
      bubble.appendChild(img);

      const dl = document.createElement('a');
      dl.href = downloadUrl;
      dl.download = att.originalName || 'image';
      dl.target = '_blank';
      dl.rel = 'noopener noreferrer';
      dl.className = 'file-size';
      dl.style.display = 'inline-block';
      dl.style.marginTop = '4px';
      dl.style.color = '#93c5fd';
      dl.textContent = `⬇ 下載原圖 (${formatBytes(att.size)})`;
      bubble.appendChild(dl);
    } else {
      const fileLink = document.createElement('a');
      fileLink.className = 'file-card';
      fileLink.href = downloadUrl;
      fileLink.download = att.originalName || 'file';
      fileLink.target = '_blank';
      fileLink.rel = 'noopener noreferrer';

      const icon = document.createElement('span');
      icon.className = 'file-icon';
      icon.textContent = '📄';

      const fileMeta = document.createElement('div');
      fileMeta.className = 'file-meta';

      const fileName = document.createElement('span');
      fileName.className = 'file-name';
      fileName.textContent = att.originalName || '下載檔案';

      const fileSize = document.createElement('span');
      fileSize.className = 'file-size';
      fileSize.textContent = `${formatBytes(att.size)} · 點擊下載`;

      fileMeta.appendChild(fileName);
      fileMeta.appendChild(fileSize);
      fileLink.appendChild(icon);
      fileLink.appendChild(fileMeta);
      bubble.appendChild(fileLink);
    }
  }

  wrap.appendChild(bubble);

  if (coachable) {
    const linkHint = document.createElement('span');
    linkHint.className = 'msg-coach-link';
    linkHint.textContent = msg.coach ? '✨ 點擊對照右側英文' : '✨ 查看右側英文翻譯/校正';
    linkHint.addEventListener('click', (e) => {
      e.stopPropagation();
      if (window.innerWidth <= 960) {
        switchMobilePane('coach');
      }
      syncHighlightMessage(msg.id, 'right');
    });
    wrap.appendChild(linkHint);
  }

  row.appendChild(avatar);
  row.appendChild(wrap);
  return row;
}

function renderCoachPaneOnly() {
  const prevScroll = el.coachContainer.scrollTop;
  el.coachList.innerHTML = '';
  let coachCount = 0;
  state.messages.forEach((msg) => {
    if (isCoachableMessage(msg)) {
      el.coachList.appendChild(buildCoachEntryElement(msg));
      coachCount += 1;
    }
  });
  if (coachCount === 0) {
    el.coachEmptyState.classList.remove('hidden');
  } else {
    el.coachEmptyState.classList.add('hidden');
  }
  el.coachContainer.scrollTop = prevScroll;
}

function renderAllPanes() {
  el.messagesList.innerHTML = '';
  el.coachList.innerHTML = '';

  if (state.messages.length === 0) {
    el.emptyState.classList.remove('hidden');
  } else {
    el.emptyState.classList.add('hidden');
  }

  let coachCount = 0;
  state.messages.forEach((msg) => {
    el.messagesList.appendChild(buildMessageElement(msg));
    if (isCoachableMessage(msg)) {
      el.coachList.appendChild(buildCoachEntryElement(msg));
      coachCount += 1;
    }
  });

  if (coachCount === 0) {
    el.coachEmptyState.classList.remove('hidden');
  } else {
    el.coachEmptyState.classList.add('hidden');
  }

  scrollBothToBottom();
}

function refreshMessageEverywhere(messageId) {
  const msg = state.messages.find((m) => m.id === messageId);
  if (!msg) return;

  const leftRow = el.messagesList.querySelector(`[data-message-id="${CSS.escape(messageId)}"]`);
  if (leftRow) {
    leftRow.replaceWith(buildMessageElement(msg));
  }

  const rightCard = el.coachList.querySelector(`[data-coach-message-id="${CSS.escape(messageId)}"]`);
  if (rightCard) {
    rightCard.replaceWith(buildCoachEntryElement(msg));
  } else if (isCoachableMessage(msg)) {
    el.coachEmptyState.classList.add('hidden');
    el.coachList.appendChild(buildCoachEntryElement(msg));
  }
}

function scrollBothToBottom() {
  el.messagesContainer.scrollTop = el.messagesContainer.scrollHeight;
  el.coachContainer.scrollTop = el.coachContainer.scrollHeight;
}

async function invokeCoachEdgeFunction({ text, messageId }) {
  if (!state.supabase) {
    throw new Error('請先完成 Supabase 連線設定');
  }
  const { data, error } = await state.supabase.functions.invoke('english-coach', {
    body: { text, messageId },
  });

  if (error) {
    let detail = error.message || '呼叫 AI 服務失敗';
    if (error.context && typeof error.context.json === 'function') {
      try {
        const errBody = await error.context.json();
        if (errBody?.error) detail = errBody.error;
      } catch {
        // ignore parse failure
      }
    }
    throw new Error(detail);
  }

  if (!data?.ok || !data?.coach) {
    throw new Error(data?.error || 'AI 回應異常');
  }
  return data.coach;
}

function enqueueAutoCoach(msg) {
  if (!msg || msg.coach || state.inFlightCoachIds.has(msg.id)) return;
  if (state.coachQueue.some((item) => item.id === msg.id)) return;
  state.coachQueue.push(msg);
  drainCoachQueue();
}

function drainCoachQueue() {
  const MAX_CONCURRENT = 2;
  while (state.activeCoachWorkers < MAX_CONCURRENT && state.coachQueue.length > 0) {
    const nextMsg = state.coachQueue.shift();
    if (!nextMsg || nextMsg.coach || state.inFlightCoachIds.has(nextMsg.id)) continue;
    state.activeCoachWorkers += 1;
    requestMessageCoach(nextMsg, false).finally(() => {
      state.activeCoachWorkers -= 1;
      drainCoachQueue();
    });
  }
}

async function requestMessageCoach(msg, interactive = false) {
  if (!msg || !msg.text || state.inFlightCoachIds.has(msg.id)) return;
  if (!state.supabase) {
    if (interactive) {
      showToast('請先設定 Supabase 連線');
      openSettingsModal();
    }
    return;
  }

  state.coachErrors.delete(msg.id);
  state.inFlightCoachIds.add(msg.id);
  refreshMessageEverywhere(msg.id);

  try {
    const coach = await invokeCoachEdgeFunction({
      text: trimEdgeMentions(msg.text, getMentions(msg)),
      messageId: msg.id,
    });
    msg.coach = coach;
  } catch (err) {
    state.coachErrors.set(msg.id, err.message || 'AI 處理失敗');
    if (interactive) {
      showToast(err.message, 3800);
    }
  } finally {
    state.inFlightCoachIds.delete(msg.id);
    refreshMessageEverywhere(msg.id);
  }
}

async function checkDraftEnglish() {
  const text = el.messageInput.value.trim();
  if (!text) {
    showToast('請先輸入中文或英文內容');
    return;
  }
  if (!state.supabase) {
    showToast('請先完成 Supabase 連線設定');
    openSettingsModal();
    return;
  }

  el.checkDraftBtn.disabled = true;
  el.checkDraftBtn.textContent = '⏳ 分析中...';
  try {
    const coach = await invokeCoachEdgeFunction({ text });
    el.draftCoachBody.innerHTML = '';

    const card = document.createElement('div');
    card.className = `coach-entry-card ${coach.mode === 'zh-to-en' ? 'mode-zh' : ''}`;
    card.style.cursor = 'default';
    populateCoachBody(card, coach);
    el.draftCoachBody.appendChild(card);

    const actions = document.createElement('div');
    actions.className = 'draft-actions';

    if (coach.simpler) {
      const applySimpler = document.createElement('button');
      applySimpler.type = 'button';
      applySimpler.className = 'primary-btn';
      applySimpler.textContent = '套用直白英文版';
      applySimpler.addEventListener('click', () => {
        el.messageInput.value = coach.simpler;
        el.draftCoachPanel.classList.add('hidden');
        autoResizeTextarea();
      });
      actions.appendChild(applySimpler);
    }

    if (coach.corrected && coach.corrected !== coach.simpler) {
      const applyCorrected = document.createElement('button');
      applyCorrected.type = 'button';
      applyCorrected.className = 'outline-btn';
      applyCorrected.textContent = coach.mode === 'zh-to-en' ? '套用標準英文版' : '套用文法校正版';
      applyCorrected.addEventListener('click', () => {
        el.messageInput.value = coach.corrected;
        el.draftCoachPanel.classList.add('hidden');
        autoResizeTextarea();
      });
      actions.appendChild(applyCorrected);
    }

    el.draftCoachBody.appendChild(actions);
    el.draftCoachPanel.classList.remove('hidden');
  } catch (err) {
    showToast(err.message, 3800);
  } finally {
    el.checkDraftBtn.disabled = false;
    el.checkDraftBtn.textContent = '✨ 檢查 / 翻譯';
  }
}

async function uploadFile(file) {
  if (!file) return;
  if (!state.supabase) {
    showToast('請先完成 Supabase 連線設定');
    openSettingsModal();
    return;
  }

  const maxBytes = state.maxFileSizeMb * 1024 * 1024;
  if (file.size > maxBytes) {
    showToast(`檔案超過上限 (${state.maxFileSizeMb} MB)`);
    return;
  }

  const originalName = sanitizeFilename(file.name);
  const dotIdx = originalName.lastIndexOf('.');
  const rawExt = dotIdx !== -1 ? originalName.slice(dotIdx).toLowerCase() : '';
  const safeExt = /^\.[a-z0-9]{1,10}$/.test(rawExt) ? rawExt : '';
  const objectPath = `${state.currentRoomId}/${crypto.randomUUID()}${safeExt}`;

  showToast('正在上傳至 Supabase Storage...');

  const { error } = await state.supabase.storage
    .from(STORAGE_BUCKET)
    .upload(objectPath, file, {
      contentType: file.type || 'application/octet-stream',
      upsert: false,
    });

  if (error) {
    showToast(`上傳失敗: ${error.message}`, 3500);
    return;
  }

  const { data: pubData } = state.supabase.storage.from(STORAGE_BUCKET).getPublicUrl(objectPath);
  const mimeType = String(file.type || 'application/octet-stream').toLowerCase();

  state.pendingAttachment = {
    storedPath: objectPath,
    originalName,
    mimeType,
    size: file.size,
    kind: isSafeInlineImage(mimeType, originalName) ? 'image' : 'file',
    url: pubData.publicUrl,
  };
  renderPendingAttachment();
  showToast('檔案已上傳就緒，按傳送即可發送');
}

function renderPendingAttachment() {
  const att = state.pendingAttachment;
  if (!att) {
    el.pendingAttachment.classList.add('hidden');
    el.pendingAttachment.innerHTML = '';
    return;
  }

  el.pendingAttachment.innerHTML = '';
  if (att.kind === 'image') {
    const img = document.createElement('img');
    img.src = att.url;
    img.alt = att.originalName;
    el.pendingAttachment.appendChild(img);
  } else {
    const icon = document.createElement('span');
    icon.textContent = '📄';
    el.pendingAttachment.appendChild(icon);
  }

  const name = document.createElement('span');
  name.textContent = `${att.originalName} (${formatBytes(att.size)})`;
  el.pendingAttachment.appendChild(name);

  const removeBtn = document.createElement('button');
  removeBtn.type = 'button';
  removeBtn.className = 'icon-btn';
  removeBtn.textContent = '✕';
  removeBtn.addEventListener('click', () => {
    state.pendingAttachment = null;
    renderPendingAttachment();
  });
  el.pendingAttachment.appendChild(removeBtn);

  el.pendingAttachment.classList.remove('hidden');
}

function upsertIncomingMessage(msg) {
  const existingIdx = state.messages.findIndex((m) => m.id === msg.id);
  if (existingIdx !== -1) {
    state.messages[existingIdx] = msg;
    refreshMessageEverywhere(msg.id);
    return;
  }

  state.messages.push(msg);
  el.emptyState.classList.add('hidden');
  el.messagesList.appendChild(buildMessageElement(msg));

  if (isCoachableMessage(msg)) {
    el.coachEmptyState.classList.add('hidden');
    el.coachList.appendChild(buildCoachEntryElement(msg));
  }
  scrollBothToBottom();
}

/** Insert a message and show it locally. Returns the saved row, or null on failure. */
async function insertMessage({ text = '', file = null, stickerId = null }) {
  if (!state.supabase || !state.profile) {
    showToast('尚未連線至 Supabase');
    return null;
  }

  const replyTo = state.replyTo;
  const mentions = findMentions(text, getMentionCandidates());
  const coachText = stripMentions(text, mentions);
  const coachable = hasCoachableText(coachText);
  const payload = {
    room_id: state.currentRoomId,
    sender_nickname: state.profile.nickname,
    sender_color: state.profile.avatarColor,
    sender_client_id: state.clientId,
    text,
    has_english: containsEnglish(coachText),
    has_coachable_text: coachable,
    input_mode: coachable ? detectInputType(coachText) : null,
    attachment: composeAttachment({ file, stickerId, replyTo, mentions }),
  };

  const { data, error } = await state.supabase
    .from('messages')
    .insert(payload)
    .select()
    .single();

  if (error) {
    showToast(`傳送失敗: ${error.message}`, 3500);
    return null;
  }

  if (state.replyTo === replyTo) setReplyTarget(null);
  upsertIncomingMessage(data);

  if (state.prefs.autoCoach && coachable && !data.coach) {
    enqueueAutoCoach(data);
  }
  return data;
}

async function sendMessage() {
  const text = el.messageInput.value.trim();
  const file = state.pendingAttachment;
  if (!text && !file) return;

  closeMentionMenu();
  broadcastTyping(false);
  const sent = await insertMessage({ text, file });
  if (!sent) return;

  el.messageInput.value = '';
  state.pendingAttachment = null;
  renderPendingAttachment();
  el.draftCoachPanel.classList.add('hidden');
  autoResizeTextarea();
}

/** Stickers are sent at once and leave any unsent draft untouched. */
async function sendSticker(stickerId) {
  closeStickerPanel();
  await insertMessage({ stickerId });
}

function broadcastTyping(isTyping) {
  if (!state.roomChannel || !state.profile) return;
  state.roomChannel.send({
    type: 'broadcast',
    event: 'typing',
    payload: {
      clientId: state.clientId,
      nickname: state.profile.nickname,
      isTyping: Boolean(isTyping),
    },
  });
}

function renderTypingIndicator() {
  const names = Array.from(state.typingUsers.values());
  if (names.length === 0) {
    el.typingIndicator.classList.add('hidden');
    el.typingIndicator.textContent = '';
    return;
  }
  el.typingIndicator.textContent = `${names.join('、')} 正在輸入...`;
  el.typingIndicator.classList.remove('hidden');
}

async function joinRoom(roomId) {
  if (!state.supabase || !state.profile) return;

  state.currentRoomId = roomId;
  state.coachQueue = [];
  state.coachErrors.clear();
  state.highlightedMessageId = null;
  state.typingUsers.clear();
  state.onlineUsers = [];
  setReplyTarget(null);
  closeMentionMenu();
  closeStickerPanel();
  renderTypingIndicator();
  localStorage.setItem(STORAGE_KEYS.currentRoom, roomId);
  renderRooms();

  const roomObj = state.rooms.find((r) => r.id === roomId);
  if (roomObj) {
    el.currentRoomName.textContent = roomObj.name;
    el.currentRoomDesc.textContent = roomObj.description || '即時聊天與檔案分享';
  }

  if (state.roomChannel) {
    await state.supabase.removeChannel(state.roomChannel);
    state.roomChannel = null;
  }

  // Load the newest messages (fetched newest-first, then shown oldest-first)
  const { data: history, error } = await state.supabase
    .from('messages')
    .select('*')
    .eq('room_id', roomId)
    .order('created_at', { ascending: false })
    .limit(200);

  if (error) {
    showToast(`讀取聊天記錄失敗: ${error.message}`, 3500);
    state.messages = [];
  } else {
    state.messages = (history || []).reverse();
  }
  renderAllPanes();

  // Subscribe to Realtime Postgres changes + Presence + Typing broadcast
  const channel = state.supabase.channel(`room:${roomId}`, {
    config: {
      presence: { key: state.clientId },
    },
  });

  channel
    .on(
      'postgres_changes',
      { event: 'INSERT', schema: 'public', table: 'messages', filter: `room_id=eq.${roomId}` },
      (payload) => {
        const msg = payload.new;
        upsertIncomingMessage(msg);
        alertIfAddressed(msg);
        if (
          state.prefs.autoCoach &&
          isCoachableMessage(msg) &&
          !msg.coach &&
          msg.sender_client_id !== state.clientId
        ) {
          // Wait briefly so sender triggers first if online; fallback ensures result arrives
          setTimeout(() => {
            const latest = state.messages.find((m) => m.id === msg.id);
            if (latest && !latest.coach && !state.inFlightCoachIds.has(msg.id)) {
              enqueueAutoCoach(latest);
            }
          }, 1500);
        }
      }
    )
    .on(
      'postgres_changes',
      { event: 'UPDATE', schema: 'public', table: 'messages', filter: `room_id=eq.${roomId}` },
      (payload) => {
        const updated = payload.new;
        const idx = state.messages.findIndex((m) => m.id === updated.id);
        if (idx !== -1) {
          state.messages[idx] = updated;
          refreshMessageEverywhere(updated.id);
        }
      }
    )
    .on('presence', { event: 'sync' }, () => {
      const presenceState = channel.presenceState();
      const online = [];
      Object.values(presenceState).forEach((entries) => {
        if (Array.isArray(entries) && entries[0]) {
          online.push(entries[0]);
        }
      });
      state.onlineUsers = online;
      renderUsers(online);
    })
    .on('broadcast', { event: 'typing' }, ({ payload }) => {
      if (!payload || payload.clientId === state.clientId) return;
      if (payload.isTyping) {
        state.typingUsers.set(payload.clientId, payload.nickname);
      } else {
        state.typingUsers.delete(payload.clientId);
      }
      renderTypingIndicator();
    })
    .subscribe(async (status) => {
      if (status === 'SUBSCRIBED') {
        updateConnectionStatus(true, 'Supabase 已連線');
        await channel.track({
          clientId: state.clientId,
          nickname: state.profile.nickname,
          avatarColor: state.profile.avatarColor,
          joinedAt: new Date().toISOString(),
        });
      } else if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT') {
        updateConnectionStatus(false, '連線中斷');
      }
    });

  state.roomChannel = channel;
}

async function connectSupabase() {
  const { url, anonKey } = state.supabaseConfig;
  if (!isValidSupabaseUrl(url) || !anonKey) {
    updateConnectionStatus(false, '未設定 Supabase');
    openSettingsModal();
    return;
  }

  if (state.roomChannel && state.supabase) {
    await state.supabase.removeChannel(state.roomChannel);
    state.roomChannel = null;
  }
  if (state.roomsChannel && state.supabase) {
    await state.supabase.removeChannel(state.roomsChannel);
    state.roomsChannel = null;
  }

  state.supabase = createClient(url, anonKey);
  updateConnectionStatus(false, '連線中...');

  const { data: rooms, error } = await state.supabase
    .from('rooms')
    .select('*')
    .order('created_at', { ascending: true });

  if (error) {
    updateConnectionStatus(false, '連線失敗');
    showToast(`無法讀取 Supabase 資料表 (${error.message})，請確認已執行 schema.sql`, 4500);
    return;
  }

  state.rooms = rooms || [];
  if (!state.rooms.some((r) => r.id === state.currentRoomId) && state.rooms[0]) {
    state.currentRoomId = state.rooms[0].id;
  }
  renderRooms();

  state.roomsChannel = state.supabase
    .channel('rooms-list-sync')
    .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'rooms' }, (payload) => {
      if (!state.rooms.some((r) => r.id === payload.new.id)) {
        state.rooms.push(payload.new);
        renderRooms();
      }
    })
    .subscribe();

  await joinRoom(state.currentRoomId);
}

function autoResizeTextarea() {
  el.messageInput.style.height = 'auto';
  el.messageInput.style.height = `${Math.min(el.messageInput.scrollHeight, 140)}px`;
}

function closeMobileSidebar() {
  el.sidebar.classList.remove('open');
  el.sidebarBackdrop.classList.add('hidden');
}

function bindEvents() {
  el.mobileMenuBtn.addEventListener('click', () => {
    el.sidebar.classList.add('open');
    el.sidebarBackdrop.classList.remove('hidden');
  });
  el.sidebarBackdrop.addEventListener('click', closeMobileSidebar);

  el.mobilePaneTabs.querySelectorAll('.pane-tab').forEach((tab) => {
    tab.addEventListener('click', () => switchMobilePane(tab.dataset.pane));
  });

  el.editProfileBtn.addEventListener('click', openProfileModal);
  el.openSettingsBtn.addEventListener('click', openSettingsModal);
  el.headerSettingsBtn.addEventListener('click', openSettingsModal);

  el.copyInviteBtn.addEventListener('click', () => {
    const { url, anonKey } = state.supabaseConfig;
    if (!url || !anonKey) {
      showToast('請先設定 Supabase 連線資訊');
      openSettingsModal();
      return;
    }
    const base = `${window.location.origin}${window.location.pathname}`;
    const inviteUrl = `${base}?sb_url=${encodeURIComponent(url)}&sb_key=${encodeURIComponent(anonKey)}`;
    navigator.clipboard?.writeText(inviteUrl);
    showToast('已複製好友邀請網址！對方打開即可直接連線聊天');
  });

  el.autoCoachToggle.addEventListener('change', () => {
    state.prefs.autoCoach = el.autoCoachToggle.checked;
    localStorage.setItem(STORAGE_KEYS.prefs, JSON.stringify(state.prefs));
  });

  el.compactCoachToggle.addEventListener('change', () => {
    state.prefs.compactCoach = el.compactCoachToggle.checked;
    localStorage.setItem(STORAGE_KEYS.prefs, JSON.stringify(state.prefs));
    renderCoachPaneOnly();
  });

  el.profileForm.addEventListener('submit', (e) => {
    e.preventDefault();
    const nickname = el.nicknameInput.value.trim().slice(0, 24);
    if (!nickname) return;
    const selectedSwatch = el.colorPicker.querySelector('.color-swatch.selected');
    const avatarColor = selectedSwatch ? selectedSwatch.dataset.color : AVATAR_COLORS[0];

    state.profile = { nickname, avatarColor };
    localStorage.setItem(STORAGE_KEYS.profile, JSON.stringify(state.profile));
    updateProfileCard();
    el.profileModal.classList.add('hidden');
    connectSupabase();
  });

  el.newRoomBtn.addEventListener('click', () => {
    el.newRoomNameInput.value = '';
    el.newRoomDescInput.value = '';
    el.createRoomModal.classList.remove('hidden');
    el.newRoomNameInput.focus();
  });

  el.createRoomForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    if (!state.supabase) return;
    const name = el.newRoomNameInput.value.trim().slice(0, 50);
    const description = el.newRoomDescInput.value.trim().slice(0, 120);
    if (!name) return;

    const id = normalizeRoomId(name);
    const { data, error } = await state.supabase
      .from('rooms')
      .insert({ id, name, description })
      .select()
      .single();

    if (error) {
      showToast(`建立聊天室失敗: ${error.message}`, 3500);
      return;
    }

    if (!state.rooms.some((r) => r.id === data.id)) {
      state.rooms.push(data);
      renderRooms();
    }
    el.createRoomModal.classList.add('hidden');
    await joinRoom(data.id);
  });

  el.settingsForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    const url = el.sbUrlInput.value.trim().replace(/\/+$/, '');
    const anonKey = el.sbAnonKeyInput.value.trim();

    if (!isValidSupabaseUrl(url) || !anonKey) {
      showToast('請輸入有效的 Supabase URL 與 Anon Key');
      return;
    }

    state.supabaseConfig = { url, anonKey };
    localStorage.setItem(STORAGE_KEYS.supabase, JSON.stringify(state.supabaseConfig));

    state.prefs.autoCoach = el.autoCoachModalInput.checked;
    localStorage.setItem(STORAGE_KEYS.prefs, JSON.stringify(state.prefs));
    el.autoCoachToggle.checked = Boolean(state.prefs.autoCoach);

    el.settingsModal.classList.add('hidden');
    if (state.profile?.nickname) {
      await connectSupabase();
    } else {
      openProfileModal();
    }
  });

  document.querySelectorAll('[data-close-modal]').forEach((btn) => {
    btn.addEventListener('click', () => {
      document.getElementById(btn.dataset.closeModal)?.classList.add('hidden');
    });
  });

  el.closeLightboxBtn.addEventListener('click', () => el.lightboxModal.classList.add('hidden'));
  el.lightboxModal.addEventListener('click', (e) => {
    if (e.target === el.lightboxModal) el.lightboxModal.classList.add('hidden');
  });

  el.closeDraftCoachBtn.addEventListener('click', () => el.draftCoachPanel.classList.add('hidden'));
  el.checkDraftBtn.addEventListener('click', checkDraftEnglish);
  el.sendBtn.addEventListener('click', sendMessage);

  el.messageInput.addEventListener('input', () => {
    autoResizeTextarea();
    updateMentionMenu();
    broadcastTyping(true);
    clearTimeout(state.typingTimer);
    state.typingTimer = setTimeout(() => broadcastTyping(false), 1500);
  });

  el.messageInput.addEventListener('click', updateMentionMenu);
  el.messageInput.addEventListener('blur', closeMentionMenu);

  el.stickerBtn.addEventListener('click', toggleStickerPanel);
  document.addEventListener('click', (e) => {
    if (!e.target.closest('#stickerPanel, #stickerBtn')) closeStickerPanel();
  });
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) return;
    state.unreadAlerts = 0;
    document.title = BASE_TITLE;
  });

  el.messageInput.addEventListener('keydown', (e) => {
    // Enter that confirms a Chinese IME candidate must not send or pick a mention
    if (e.isComposing) return;
    if (handleMentionKey(e)) return;
    if (e.key === 'Escape') {
      setReplyTarget(null);
      closeStickerPanel();
      return;
    }
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      sendMessage();
    }
  });

  el.messageInput.addEventListener('paste', (e) => {
    const items = e.clipboardData?.items;
    if (!items) return;
    for (const item of items) {
      if (item.kind === 'file') {
        const file = item.getAsFile();
        if (file) {
          e.preventDefault();
          uploadFile(file);
          return;
        }
      }
    }
  });

  el.attachBtn.addEventListener('click', () => el.fileInput.click());
  el.fileInput.addEventListener('change', () => {
    const file = el.fileInput.files?.[0];
    if (file) uploadFile(file);
    el.fileInput.value = '';
  });

  let dragDepth = 0;
  el.chatDropZone.addEventListener('dragenter', (e) => {
    e.preventDefault();
    dragDepth += 1;
    el.dropOverlay.classList.remove('hidden');
  });
  el.chatDropZone.addEventListener('dragover', (e) => {
    e.preventDefault();
  });
  el.chatDropZone.addEventListener('dragleave', () => {
    dragDepth -= 1;
    if (dragDepth <= 0) {
      dragDepth = 0;
      el.dropOverlay.classList.add('hidden');
    }
  });
  el.chatDropZone.addEventListener('drop', (e) => {
    e.preventDefault();
    dragDepth = 0;
    el.dropOverlay.classList.add('hidden');
    const file = e.dataTransfer?.files?.[0];
    if (file) uploadFile(file);
  });
}

async function init() {
  bindEvents();
  updateConnectionStatus(false, '未連線');

  if (state.profile && state.profile.nickname) {
    updateProfileCard();
    await connectSupabase();
  } else {
    openProfileModal();
  }
}

init();
