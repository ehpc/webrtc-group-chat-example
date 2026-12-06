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
  await Promise.all([first, second].map((page) => page.waitForFunction(() => {
    const ids = Object.keys(peers);
    return ids.length === 1 && signaling_socket.connected && peers[ids[0]].connectionState === 'connected' && peers[ids[0]].localDescription && peers[ids[0]].remoteDescription && peer_media_elements[ids[0]];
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
