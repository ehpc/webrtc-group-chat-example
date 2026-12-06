'use strict';

const assert = require('assert');
const { spawn } = require('child_process');
const io = require('socket.io-client');
const server = spawn(process.execPath, ['signaling-server.js'], { cwd: __dirname });
const clients = [];
const timer = setTimeout(() => {
  console.error('signaling test timed out');
  clients.forEach((client) => client.close());
  server.kill();
  process.exit(1);
}, 15000);

function event(socket, name) {
  return new Promise((resolve) => socket.once(name, resolve));
}

async function connect() {
  const socket = io('http://127.0.0.1:8080', { forceNew: true, reconnection: false, transports: ['websocket'] });
  clients.push(socket);
  await new Promise((resolve, reject) => {
    socket.once('connect', resolve);
    socket.once('connect_error', reject);
  });
  return socket;
}

async function run() {
  await new Promise((resolve, reject) => {
    server.stdout.once('data', resolve);
    server.once('error', reject);
    server.once('exit', (code) => reject(new Error(`server exited: ${code}`)));
  });
  const first = await connect();
  const second = await connect();
  first.emit('join', { channel: 'test-room' });
  const joined = event(first, 'sessionDescription');
  first.emit('relaySessionDescription', { peer_id: first.id, session_description: null });
  await joined;
  const firstPeer = event(first, 'addPeer');
  const secondPeer = event(second, 'addPeer');
  second.emit('join', { channel: 'test-room' });
  const a = await firstPeer;
  const b = await secondPeer;
  assert.strictEqual(a.peer_id, second.id);
  assert.strictEqual(a.should_create_offer, false);
  assert.strictEqual(b.peer_id, first.id);
  assert.strictEqual(b.should_create_offer, true);
  const candidate = { candidate: 'candidate-test', sdpMLineIndex: 0 };
  const candidateEvent = event(first, 'iceCandidate');
  second.emit('relayICECandidate', { peer_id: first.id, ice_candidate: candidate });
  assert.deepStrictEqual(await candidateEvent, { peer_id: second.id, ice_candidate: candidate });
  const description = { type: 'offer', sdp: 'example' };
  const descriptionEvent = event(second, 'sessionDescription');
  first.emit('relaySessionDescription', { peer_id: second.id, session_description: description });
  assert.deepStrictEqual(await descriptionEvent, { peer_id: first.id, session_description: description });
  const removed = event(first, 'removePeer');
  second.emit('part', 'test-room');
  assert.deepStrictEqual(await removed, { peer_id: second.id });
}

run().then(() => {
  clearTimeout(timer);
  clients.forEach((client) => client.close());
  server.kill();
}, (err) => {
  clearTimeout(timer);
  console.error(err);
  clients.forEach((client) => client.close());
  server.kill();
  process.exitCode = 1;
});
