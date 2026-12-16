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
  profile: 'chatchat_profile_v1',
  aiSettings: 'chatchat_ai_settings_v1',
  currentRoom: 'chatchat_room_v1',
};

const state = {
  socket: null,
  profile: loadJson(STORAGE_KEYS.profile, null),
  ai: loadJson(STORAGE_KEYS.aiSettings, {
    provider: 'gemini',
    apiKey: '',
    baseUrl: 'https://api.openai.com/v1',
    model: '',
    autoCoach: true,
  }),
  serverCapabilities: {
    hasServerGeminiKey: false,
    hasServerOpenAiKey: false,
    maxFileSizeMb: 20,
  },
  rooms: [],
  currentRoomId: localStorage.getItem(STORAGE_KEYS.currentRoom) || 'general',
  messages: [],
  pendingAttachment: null,
  typingUsers: new Map(),
  typingTimer: null,
  inFlightCoachIds: new Set(),
  coachQueue: [],
  activeCoachWorkers: 0,
  highlightedMessageId: null,
};

// DOM references
const el = {
  sidebar: document.getElementById('sidebar'),
  sidebarBackdrop: document.getElementById('sidebarBackdrop'),
  mobileMenuBtn: document.getElementById('mobileMenuBtn'),
  myAvatar: document.getElementById('myAvatar'),
  myNicknameDisplay: document.getElementById('myNicknameDisplay'),
  editProfileBtn: document.getElementById('editProfileBtn'),
  roomList: document.getElementById('roomList'),
  newRoomBtn: document.getElementById('newRoomBtn'),
  userList: document.getElementById('userList'),
  onlineCount: document.getElementById('onlineCount'),
  openAiSettingsBtn: document.getElementById('openAiSettingsBtn'),
  headerAiBtn: document.getElementById('headerAiBtn'),
  aiKeyBadge: document.getElementById('aiKeyBadge'),
  autoCoachToggle: document.getElementById('autoCoachToggle'),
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
  aiModal: document.getElementById('aiModal'),
  aiForm: document.getElementById('aiForm'),
  aiProviderSelect: document.getElementById('aiProviderSelect'),
  aiApiKeyInput: document.getElementById('aiApiKeyInput'),
  aiBaseUrlField: document.getElementById('aiBaseUrlField'),
  aiBaseUrlInput: document.getElementById('aiBaseUrlInput'),
  aiModelInput: document.getElementById('aiModelInput'),
  aiAutoCheckInput: document.getElementById('aiAutoCheckInput'),
  serverKeyNotice: document.getElementById('serverKeyNotice'),
  lightboxModal: document.getElementById('lightboxModal'),
  lightboxImg: document.getElementById('lightboxImg'),
  closeLightboxBtn: document.getElementById('closeLightboxBtn'),
  toast: document.getElementById('toast'),
};

function loadJson(key, fallback) {
  try {
    const raw = localStorage.getItem(key);
    return raw ? JSON.parse(raw) : fallback;
  } catch {
    return fallback;
  }
}

function showToast(msg, duration = 2600) {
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

function hasEffectiveAiKey() {
  if (state.ai.apiKey && state.ai.apiKey.trim()) return true;
  if (state.ai.provider === 'openai') return state.serverCapabilities.hasServerOpenAiKey;
  return state.serverCapabilities.hasServerGeminiKey;
}

function containsEnglishClient(text) {
  if (!text) return false;
  const cleaned = text.replace(/https?:\/\/\S+/gi, ' ').trim();
  return /[A-Za-z]{2,}/.test(cleaned) || /(?:^|\s)[IaA](?:\s|[,.!?]|$)/.test(cleaned);
}

function hasCoachableTextClient(text) {
  if (!text) return false;
  const cleaned = text.replace(/https?:\/\/\S+/gi, ' ').trim();
  return containsEnglishClient(cleaned) || /[\u4e00-\u9fff]/.test(cleaned);
}

function isCoachableMessage(msg) {
  return Boolean(msg && (msg.hasCoachableText || hasCoachableTextClient(msg.text)));
}

function updateAiStatusBadge() {
  el.autoCoachToggle.checked = Boolean(state.ai.autoCoach);
  if (hasEffectiveAiKey()) {
    el.aiKeyBadge.textContent = state.ai.apiKey ? '個人 Key 就緒' : '伺服器 Key 就緒';
    el.aiKeyBadge.className = 'badge badge-ok';
  } else {
    el.aiKeyBadge.textContent = '未設定 Key';
    el.aiKeyBadge.className = 'badge badge-warn';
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

function openAiModal() {
  el.aiProviderSelect.value = state.ai.provider || 'gemini';
  el.aiApiKeyInput.value = state.ai.apiKey || '';
  el.aiBaseUrlInput.value = state.ai.baseUrl || 'https://api.openai.com/v1';
  el.aiModelInput.value = state.ai.model || '';
  el.aiAutoCheckInput.checked = Boolean(state.ai.autoCoach);
  toggleBaseUrlField();

  if (state.serverCapabilities.hasServerGeminiKey || state.serverCapabilities.hasServerOpenAiKey) {
    el.serverKeyNotice.textContent = '伺服器已配置預設 API Key，您可直接使用，或自行填入個人 API Key 覆蓋。';
    el.serverKeyNotice.classList.remove('hidden');
  } else {
    el.serverKeyNotice.classList.add('hidden');
  }

  el.aiModal.classList.remove('hidden');
}

function toggleBaseUrlField() {
  if (el.aiProviderSelect.value === 'openai') {
    el.aiBaseUrlField.classList.remove('hidden');
  } else {
    el.aiBaseUrlField.classList.add('hidden');
  }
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

function populateCoachBody(container, coach) {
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
  const isZhMode = msg.coach?.mode === 'zh-to-en' || (!msg.coach && msg.inputMode === 'zh-to-en');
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
  dot.style.background = msg.sender?.avatarColor || '#6366f1';

  const name = document.createElement('span');
  name.textContent = msg.sender?.nickname || 'Guest';

  const time = document.createElement('span');
  time.className = 'coach-entry-time';
  time.textContent = formatTime(msg.createdAt);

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
    populateCoachBody(card, msg.coach);
  } else {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'coach-trigger-btn';
    const loading = state.inFlightCoachIds.has(msg.id);
    btn.textContent = loading
      ? '⏳ AI 正在生成直白英文...'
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

function buildMessageElement(msg) {
  const isMine = state.profile && msg.sender?.nickname === state.profile.nickname;
  const coachable = isCoachableMessage(msg);
  const row = document.createElement('div');
  row.className = `msg-row ${isMine ? 'mine' : ''} ${coachable ? 'linked-hover' : ''}`;
  row.dataset.messageId = msg.id;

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
  avatar.style.background = msg.sender?.avatarColor || '#6366f1';
  avatar.textContent = (msg.sender?.nickname || '?').slice(0, 1);

  const wrap = document.createElement('div');
  wrap.className = 'msg-content-wrap';

  const meta = document.createElement('div');
  meta.className = 'msg-meta';
  const senderSpan = document.createElement('span');
  senderSpan.className = 'msg-sender';
  senderSpan.textContent = msg.sender?.nickname || 'Guest';
  const timeSpan = document.createElement('span');
  timeSpan.textContent = formatTime(msg.createdAt);
  meta.appendChild(senderSpan);
  meta.appendChild(timeSpan);
  wrap.appendChild(meta);

  const bubble = document.createElement('div');
  bubble.className = 'msg-bubble';

  if (msg.text) {
    const textDiv = document.createElement('div');
    textDiv.textContent = msg.text;
    bubble.appendChild(textDiv);
  }

  if (msg.attachment && typeof msg.attachment.url === 'string' && msg.attachment.url.startsWith('/api/uploads/')) {
    if (msg.attachment.kind === 'image') {
      const img = document.createElement('img');
      img.className = 'msg-image';
      img.src = msg.attachment.url;
      img.alt = msg.attachment.originalName || 'image';
      img.addEventListener('click', () => {
        el.lightboxImg.src = msg.attachment.url;
        el.lightboxModal.classList.remove('hidden');
      });
      bubble.appendChild(img);

      const dl = document.createElement('a');
      dl.href = `${msg.attachment.url}?download=1&name=${encodeURIComponent(msg.attachment.originalName || 'image')}`;
      dl.className = 'file-size';
      dl.style.display = 'inline-block';
      dl.style.marginTop = '4px';
      dl.style.color = '#93c5fd';
      dl.textContent = `⬇ 下載原圖 (${formatBytes(msg.attachment.size)})`;
      bubble.appendChild(dl);
    } else {
      const fileLink = document.createElement('a');
      fileLink.className = 'file-card';
      fileLink.href = `${msg.attachment.url}?download=1&name=${encodeURIComponent(msg.attachment.originalName || 'file')}`;

      const icon = document.createElement('span');
      icon.className = 'file-icon';
      icon.textContent = '📄';

      const fileMeta = document.createElement('div');
      fileMeta.className = 'file-meta';

      const fileName = document.createElement('span');
      fileName.className = 'file-name';
      fileName.textContent = msg.attachment.originalName || '下載檔案';

      const fileSize = document.createElement('span');
      fileSize.className = 'file-size';
      fileSize.textContent = `${formatBytes(msg.attachment.size)} · 點擊下載`;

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

async function requestCoachApi({ text, roomId, messageId }) {
  const res = await fetch('/api/english-coach', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      text,
      roomId,
      messageId,
      provider: state.ai.provider,
      apiKey: state.ai.apiKey,
      baseUrl: state.ai.baseUrl,
      model: state.ai.model,
    }),
  });
  const data = await res.json();
  if (!res.ok || !data.ok) {
    throw new Error(data.error || 'AI 處理失敗');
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
  if (!hasEffectiveAiKey()) {
    if (interactive) {
      showToast('請先設定 API Key 才能使用即時翻譯與英文校正');
      openAiModal();
    }
    return;
  }

  state.inFlightCoachIds.add(msg.id);
  refreshMessageEverywhere(msg.id);

  try {
    const coach = await requestCoachApi({
      text: msg.text,
      roomId: msg.roomId,
      messageId: msg.id,
    });
    msg.coach = coach;
  } catch (err) {
    if (interactive) {
      showToast(err.message, 3500);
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
  if (!hasEffectiveAiKey()) {
    showToast('請先設定 Gemini 或 OpenAI API Key');
    openAiModal();
    return;
  }

  el.checkDraftBtn.disabled = true;
  el.checkDraftBtn.textContent = '⏳ 分析中...';
  try {
    const coach = await requestCoachApi({ text });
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
    showToast(err.message, 3500);
  } finally {
    el.checkDraftBtn.disabled = false;
    el.checkDraftBtn.textContent = '✨ 檢查 / 翻譯';
  }
}

async function uploadFile(file) {
  if (!file) return;
  const maxBytes = (state.serverCapabilities.maxFileSizeMb || 20) * 1024 * 1024;
  if (file.size > maxBytes) {
    showToast(`檔案超過上限 (${state.serverCapabilities.maxFileSizeMb} MB)`);
    return;
  }

  const formData = new FormData();
  formData.append('file', file);
  showToast('正在上傳檔案...');

  try {
    const res = await fetch('/api/upload', {
      method: 'POST',
      body: formData,
    });
    const data = await res.json();
    if (!res.ok) {
      throw new Error(data.error || '上傳失敗');
    }
    state.pendingAttachment = data;
    renderPendingAttachment();
    showToast('檔案已準備就緒，按傳送即可發送');
  } catch (err) {
    showToast(err.message, 3500);
  }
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

function sendMessage() {
  if (!state.socket || !state.profile) return;
  const text = el.messageInput.value.trim();
  const attachment = state.pendingAttachment;
  if (!text && !attachment) return;

  state.socket.emit('chat:typing', { isTyping: false });
  state.socket.emit('chat:message', { text, attachment }, (ack) => {
    if (!ack?.ok) {
      showToast(ack?.error || '傳送失敗');
      return;
    }
    el.messageInput.value = '';
    state.pendingAttachment = null;
    renderPendingAttachment();
    el.draftCoachPanel.classList.add('hidden');
    autoResizeTextarea();
  });
}

function joinRoom(roomId) {
  if (!state.socket || !state.profile) return;
  state.currentRoomId = roomId;
  state.coachQueue = [];
  state.highlightedMessageId = null;
  localStorage.setItem(STORAGE_KEYS.currentRoom, roomId);
  renderRooms();

  state.socket.emit(
    'room:join',
    {
      roomId,
      nickname: state.profile.nickname,
      avatarColor: state.profile.avatarColor,
    },
    (ack) => {
      if (ack?.ok && ack.room) {
        el.currentRoomName.textContent = ack.room.name;
        el.currentRoomDesc.textContent = ack.room.description || '即時聊天與檔案分享';
      }
    }
  );
}

function connectSocket() {
  if (state.socket) {
    joinRoom(state.currentRoomId);
    return;
  }

  const socket = io();
  state.socket = socket;

  socket.on('connect', () => {
    joinRoom(state.currentRoomId);
  });

  socket.on('rooms:list', (rooms) => {
    state.rooms = rooms || [];
    renderRooms();
  });

  socket.on('room:history', ({ room, messages }) => {
    if (room) {
      el.currentRoomName.textContent = room.name;
      el.currentRoomDesc.textContent = room.description || '即時聊天與檔案分享';
    }
    state.messages = Array.isArray(messages) ? messages : [];
    state.typingUsers.clear();
    renderTypingIndicator();
    renderAllPanes();
  });

  socket.on('room:users', (users) => {
    renderUsers(users || []);
  });

  socket.on('chat:message', (msg) => {
    state.messages.push(msg);
    el.emptyState.classList.add('hidden');
    el.messagesList.appendChild(buildMessageElement(msg));

    const coachable = isCoachableMessage(msg);
    if (coachable) {
      el.coachEmptyState.classList.add('hidden');
      el.coachList.appendChild(buildCoachEntryElement(msg));
    }

    scrollBothToBottom();

    if (state.ai.autoCoach && hasEffectiveAiKey() && !msg.coach && coachable) {
      const sentByThisTab = msg.sender?.socketId && state.socket?.id && msg.sender.socketId === state.socket.id;
      if (sentByThisTab) {
        enqueueAutoCoach(msg);
      } else {
        setTimeout(() => {
          if (!msg.coach && !state.inFlightCoachIds.has(msg.id)) {
            enqueueAutoCoach(msg);
          }
        }, 1200);
      }
    }
  });

  socket.on('message:coach', ({ roomId, messageId, coach }) => {
    if (roomId !== state.currentRoomId) return;
    const target = state.messages.find((m) => m.id === messageId);
    if (target) {
      target.coach = coach;
      refreshMessageEverywhere(messageId);
    }
  });

  socket.on('chat:typing', ({ socketId, nickname, isTyping }) => {
    if (isTyping) {
      state.typingUsers.set(socketId, nickname);
    } else {
      state.typingUsers.delete(socketId);
    }
    renderTypingIndicator();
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
  el.openAiSettingsBtn.addEventListener('click', openAiModal);
  el.headerAiBtn.addEventListener('click', openAiModal);
  el.aiProviderSelect.addEventListener('change', toggleBaseUrlField);

  el.autoCoachToggle.addEventListener('change', () => {
    state.ai.autoCoach = el.autoCoachToggle.checked;
    localStorage.setItem(STORAGE_KEYS.aiSettings, JSON.stringify(state.ai));
    if (state.ai.autoCoach && !hasEffectiveAiKey()) {
      showToast('已開啟自動英文對照，請設定 API Key 以啟用');
      openAiModal();
    }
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
    connectSocket();
  });

  el.newRoomBtn.addEventListener('click', () => {
    el.newRoomNameInput.value = '';
    el.newRoomDescInput.value = '';
    el.createRoomModal.classList.remove('hidden');
    el.newRoomNameInput.focus();
  });

  el.createRoomForm.addEventListener('submit', (e) => {
    e.preventDefault();
    const name = el.newRoomNameInput.value.trim();
    const description = el.newRoomDescInput.value.trim();
    if (!name || !state.socket) return;

    state.socket.emit('room:create', { name, description }, (ack) => {
      if (!ack?.ok) {
        showToast(ack?.error || '建立聊天室失敗');
        return;
      }
      el.createRoomModal.classList.add('hidden');
      joinRoom(ack.room.id);
    });
  });

  el.aiForm.addEventListener('submit', (e) => {
    e.preventDefault();
    state.ai = {
      provider: el.aiProviderSelect.value,
      apiKey: el.aiApiKeyInput.value.trim(),
      baseUrl: el.aiBaseUrlInput.value.trim() || 'https://api.openai.com/v1',
      model: el.aiModelInput.value.trim(),
      autoCoach: el.aiAutoCheckInput.checked,
    };
    localStorage.setItem(STORAGE_KEYS.aiSettings, JSON.stringify(state.ai));
    updateAiStatusBadge();
    el.aiModal.classList.add('hidden');
    showToast('AI 設定已儲存');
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
    if (state.socket && state.profile) {
      state.socket.emit('chat:typing', { isTyping: true });
      clearTimeout(state.typingTimer);
      state.typingTimer = setTimeout(() => {
        state.socket.emit('chat:typing', { isTyping: false });
      }, 1500);
    }
  });

  el.messageInput.addEventListener('keydown', (e) => {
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

  try {
    const res = await fetch('/api/health');
    if (res.ok) {
      const data = await res.json();
      state.serverCapabilities = data;
      state.rooms = data.rooms || [];
      renderRooms();
    }
  } catch {
    // Socket connection will sync rooms once online
  }

  updateAiStatusBadge();

  if (state.profile && state.profile.nickname) {
    updateProfileCard();
    connectSocket();
  } else {
    openProfileModal();
  }
}

init();
