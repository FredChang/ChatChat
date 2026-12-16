const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { io: Client } = require('socket.io-client');
const { createChatServer } = require('../src/server');

function waitForEvent(socket, eventName) {
  return new Promise((resolve) => {
    socket.once(eventName, resolve);
  });
}

test('Dual-pane multi-user chatroom: Chinese->English, English coach, file/image upload & security', async (t) => {
  const tempRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'chatchat-int-'));
  const uploadDir = path.join(tempRoot, 'uploads');
  const dataDir = path.join(tempRoot, 'data');

  const mockFetch = async (_url, options) => {
    const body = JSON.parse(options.body);
    const promptText = body.contents[0].parts[0].text;
    const isChinese = promptText.includes('等一下');

    return {
      ok: true,
      status: 200,
      async json() {
        return {
          candidates: [
            {
              content: {
                parts: [
                  {
                    text: JSON.stringify(
                      isChinese
                        ? {
                            mode: 'zh-to-en',
                            isNatural: true,
                            corrected: 'I will send you the file shortly.',
                            simpler: "I'll send you the file soon.",
                            explanation: '用 soon 或 in a bit 都很口語自然。',
                            tip: "I'll send you ... soon.",
                          }
                        : {
                            mode: 'en-coach',
                            isNatural: false,
                            corrected: 'I am looking forward to meeting you.',
                            simpler: "I'm excited to meet you.",
                            explanation: 'look forward to 後面需接動名詞 V-ing；想說得更直白可用 excited to meet you。',
                            tip: "I'm excited to + V",
                          }
                    ),
                  },
                ],
              },
            },
          ],
        };
      },
    };
  };

  const { server } = createChatServer({
    port: 0,
    uploadDir,
    dataDir,
    maxFileSizeMb: 1,
    fetchImpl: mockFetch,
  });

  await new Promise((resolve) => server.listen(0, resolve));
  const { port } = server.address();
  const baseUrl = `http://127.0.0.1:${port}`;

  let clientA;
  let clientB;

  t.after(async () => {
    clientA?.disconnect();
    clientB?.disconnect();
    await new Promise((resolve) => server.close(resolve));
    fs.rmSync(tempRoot, { recursive: true, force: true });
  });

  // 1. Health check
  const healthRes = await fetch(`${baseUrl}/api/health`);
  assert.equal(healthRes.status, 200);
  const health = await healthRes.json();
  assert.equal(health.ok, true);
  assert.ok(Array.isArray(health.rooms));

  // 2. Connect 2 users to the same room
  clientA = Client(baseUrl, { transports: ['websocket'] });
  clientB = Client(baseUrl, { transports: ['websocket'] });

  await Promise.all([waitForEvent(clientA, 'connect'), waitForEvent(clientB, 'connect')]);

  const joinA = new Promise((resolve) => {
    clientA.emit('room:join', { roomId: 'general', nickname: 'Alice', avatarColor: '#6366f1' }, resolve);
  });
  const joinB = new Promise((resolve) => {
    clientB.emit('room:join', { roomId: 'general', nickname: 'Bob', avatarColor: '#10b981' }, resolve);
  });

  const usersPromise = new Promise((resolve) => {
    clientA.on('room:users', (users) => {
      if (users.length === 2) resolve(users);
    });
  });

  const [ackA, ackB, roomUsers] = await Promise.all([joinA, joinB, usersPromise]);
  assert.equal(ackA.ok, true);
  assert.equal(ackB.ok, true);
  assert.equal(roomUsers.length, 2);

  // 3. Chinese message -> tagged zh-to-en and translated in right pane
  const zhMsgOnB = waitForEvent(clientB, 'chat:message');
  const zhAck = await new Promise((resolve) => {
    clientA.emit('chat:message', { text: '我等一下傳檔案給你' }, resolve);
  });
  assert.equal(zhAck.ok, true);
  assert.equal(zhAck.message.hasEnglish, false);
  assert.equal(zhAck.message.hasCoachableText, true);
  assert.equal(zhAck.message.inputMode, 'zh-to-en');

  const receivedZh = await zhMsgOnB;
  const zhCoachBroadcastOnB = waitForEvent(clientB, 'message:coach');
  const zhCoachRes = await fetch(`${baseUrl}/api/english-coach`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      text: receivedZh.text,
      provider: 'gemini',
      apiKey: 'dummy-key-for-test',
      roomId: 'general',
      messageId: receivedZh.id,
    }),
  });
  assert.equal(zhCoachRes.status, 200);
  const zhCoachJson = await zhCoachRes.json();
  assert.equal(zhCoachJson.coach.mode, 'zh-to-en');
  assert.equal(zhCoachJson.coach.simpler, "I'll send you the file soon.");
  const zhBroadcast = await zhCoachBroadcastOnB;
  assert.equal(zhBroadcast.messageId, receivedZh.id);

  // 4. English message -> tagged en-coach, corrected & simplified
  const msgOnB = waitForEvent(clientB, 'chat:message');
  const sendAck = await new Promise((resolve) => {
    clientA.emit('chat:message', { text: 'I am looking forward to meet you.' }, resolve);
  });
  assert.equal(sendAck.ok, true);
  assert.equal(sendAck.message.hasEnglish, true);
  assert.equal(sendAck.message.inputMode, 'en-coach');

  const receivedByB = await msgOnB;
  const coachBroadcastOnB = waitForEvent(clientB, 'message:coach');
  const coachRes = await fetch(`${baseUrl}/api/english-coach`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      text: receivedByB.text,
      provider: 'gemini',
      apiKey: 'dummy-key-for-test',
      roomId: 'general',
      messageId: receivedByB.id,
    }),
  });
  assert.equal(coachRes.status, 200);
  const coachJson = await coachRes.json();
  assert.equal(coachJson.ok, true);
  assert.equal(coachJson.coach.mode, 'en-coach');
  assert.equal(coachJson.coach.simpler, "I'm excited to meet you.");

  const broadcastCoach = await coachBroadcastOnB;
  assert.equal(broadcastCoach.messageId, receivedByB.id);
  assert.equal(broadcastCoach.coach.corrected, 'I am looking forward to meeting you.');

  // 5. Upload an image and a generic file, verify download headers and broadcast
  const pngForm = new FormData();
  pngForm.append('file', new Blob([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10])], { type: 'image/png' }), 'demo.png');
  const pngUploadRes = await fetch(`${baseUrl}/api/upload`, { method: 'POST', body: pngForm });
  assert.equal(pngUploadRes.status, 200);
  const pngMeta = await pngUploadRes.json();
  assert.equal(pngMeta.kind, 'image');

  const svgForm = new FormData();
  svgForm.append('file', new Blob(['<svg><script>alert(1)</script></svg>'], { type: 'image/svg+xml' }), 'vector.svg');
  const svgUploadRes = await fetch(`${baseUrl}/api/upload`, { method: 'POST', body: svgForm });
  assert.equal(svgUploadRes.status, 200);
  const svgMeta = await svgUploadRes.json();
  assert.equal(svgMeta.kind, 'file');

  const dlSvgRes = await fetch(`${baseUrl}${svgMeta.url}`);
  assert.equal(dlSvgRes.status, 200);
  assert.equal(dlSvgRes.headers.get('x-content-type-options'), 'nosniff');
  assert.match(dlSvgRes.headers.get('content-disposition') || '', /^attachment;/);

  const fileMsgOnA = waitForEvent(clientA, 'chat:message');
  clientB.emit('chat:message', { text: 'Here is the screenshot', attachment: pngMeta });
  const receivedFileMsg = await fileMsgOnA;
  assert.equal(receivedFileMsg.attachment.kind, 'image');
  assert.equal(receivedFileMsg.attachment.originalName, 'demo.png');

  // 6. Path traversal rejection on file route
  const traversalRes = await fetch(`${baseUrl}/api/uploads/..%2Fpackage.json`);
  assert.equal(traversalRes.status, 400);
});
