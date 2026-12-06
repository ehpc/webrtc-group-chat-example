'use strict';

const { spawn } = require('child_process');
const puppeteer = require('puppeteer-core');
const server = spawn(process.execPath, ['signaling-server.js'], { cwd: __dirname });
let browser;

async function run() {
  await new Promise((resolve, reject) => {
    server.stdout.once('data', resolve);
    server.once('error', reject);
    server.once('exit', (code) => reject(new Error(`server exited: ${code}`)));
  });
  browser = await puppeteer.launch({
    executablePath: '/usr/bin/google-chrome',
    args: ['--no-sandbox', '--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream', '--autoplay-policy=no-user-gesture-required']
  });
  const first = await browser.newPage();
  const second = await browser.newPage();
  [first, second].forEach((page) => {
    page.on('console', (message) => console.log('browser:', message.text()));
    page.on('pageerror', (error) => console.error('browser error:', error));
    page.on('requestfailed', (request) => console.error('request failed:', request.url(), request.failure()));
  });
  await Promise.all([first.goto('http://127.0.0.1:8080/'), second.goto('http://127.0.0.1:8080/')]);
  await Promise.all([first, second].map((page) => page.waitForFunction(async () => {
    const ids = Object.keys(peers);
    if (ids.length !== 1 || !signaling_socket.connected || !peer_media_elements[ids[0]]) return false;
    const peer = peers[ids[0]];
    if (peer.connectionState !== 'connected' || !peer.localDescription || !peer.remoteDescription) return false;
    const stats = await peer.getStats();
    let successfulPair = false;
    let receivedMedia = false;
    stats.forEach((stat) => {
      if (stat.type === 'candidate-pair' && stat.state === 'succeeded' && stats.has(stat.localCandidateId) && stats.has(stat.remoteCandidateId)) successfulPair = true;
      if (stat.type === 'inbound-rtp' && stat.packetsReceived > 0) receivedMedia = true;
    });
    return successfulPair && receivedMedia;
  }, { timeout: 15000, polling: 100 })));
}

run().then(async () => {
  if (browser) await browser.close();
  server.kill();
}, async (err) => {
  console.error(err);
  if (browser) await browser.close();
  server.kill();
  process.exitCode = 1;
});
