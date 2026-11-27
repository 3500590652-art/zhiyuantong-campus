// 交互自检：加载页面 → 收集控制台错误 → 打开小智面板 → 模拟拖拽 → 截图
import http from 'node:http';
import { spawn } from 'node:child_process';
import fs from 'node:fs';

const FILE = process.argv[2];
const OUT = process.argv[3] || 'test';
const PORT = 8124;
const DEBUG_PORT = 9334;
const EDGE = 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe';

const MIME = { '.html': 'text/html', '.webp': 'image/webp', '.js': 'text/javascript', '.css': 'text/css' };
const server = http.createServer((req, res) => {
  const p = FILE + decodeURIComponent(new URL(req.url, 'http://x').pathname);
  fs.readFile(p, (e, b) => {
    if (e) { res.statusCode = 404; res.end('nf'); return; }
    res.setHeader('content-type', MIME[p.slice(p.lastIndexOf('.'))] || 'application/octet-stream');
    res.end(b);
  });
});
const sleep = ms => new Promise(r => setTimeout(r, ms));

async function main() {
  await new Promise(r => server.listen(PORT, '127.0.0.1', r));
  const tmp = (process.env.TEMP || '.') + '/edge-test-profile';
  const edge = spawn(EDGE, ['--headless=new', '--disable-gpu', '--no-first-run', '--hide-scrollbars',
    `--remote-debugging-port=${DEBUG_PORT}`, `--user-data-dir=${tmp}`, '--window-size=1440,900', 'about:blank'], { stdio: 'ignore' });

  let ws;
  for (let i = 0; i < 40 && !ws; i++) {
    await sleep(400);
    try {
      const list = await (await fetch(`http://127.0.0.1:${DEBUG_PORT}/json/list`)).json();
      const page = list.find(t => t.type === 'page');
      if (page) ws = page.webSocketDebuggerUrl;
    } catch { }
  }
  const sock = new WebSocket(ws);
  let id = 0; const pending = new Map(); const errors = [];
  sock.addEventListener('message', ev => {
    const m = JSON.parse(ev.data);
    if (m.id && pending.has(m.id)) { pending.get(m.id)(m); pending.delete(m.id); return; }
    if (m.method === 'Runtime.exceptionThrown') errors.push(JSON.stringify(m.params.exceptionDetails).slice(0, 300));
    if (m.method === 'Runtime.consoleAPICalled' && m.params.type === 'error') errors.push(m.params.args.map(a => a.value || a.description).join(' ').slice(0, 300));
  });
  await new Promise((res, rej) => { sock.addEventListener('open', res); sock.addEventListener('error', rej); });
  const send = (method, params = {}) => new Promise(res => { const i = ++id; pending.set(i, res); sock.send(JSON.stringify({ id: i, method, params })); });
  const evl = async expr => (await send('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true })).result?.result?.value;
  const shot = async name => {
    const r = await send('Page.captureScreenshot', { format: 'png' });
    fs.writeFileSync(`${OUT}-${name}.png`, Buffer.from(r.result.data, 'base64'));
  };

  await send('Page.enable');
  await send('Page.navigate', { url: `http://127.0.0.1:${PORT}/index.html` });
  await sleep(2500);

  console.log('console errors:', errors.length ? errors.join('\n') : '(none)');

  // 1. 打开面板
  console.log('fab rect before:', await evl(`JSON.stringify(document.getElementById('aiFab').getBoundingClientRect())`));
  await evl(`document.getElementById('aiFab').click()`);
  await sleep(600);
  console.log('panel open?', await evl(`document.getElementById('aiPanel').classList.contains('open')`));
  console.log('panel rect:', await evl(`JSON.stringify(document.getElementById('aiPanel').getBoundingClientRect())`));
  await shot('panel');

  // 2. 拖拽到左上角
  const r0 = JSON.parse(await evl(`JSON.stringify(document.getElementById('aiFab').getBoundingClientRect())`));
  const sx = r0.x + r0.width / 2, sy = r0.y + r0.height / 2;
  const tx = 80, ty = 200;
  const steps = 12;
  await send('Input.dispatchMouseEvent', { type: 'mousePressed', x: sx, y: sy, button: 'left', buttons: 1, clickCount: 1, pointerType: 'mouse' });
  for (let i = 1; i <= steps; i++) {
    await send('Input.dispatchMouseEvent', {
      type: 'mouseMoved', button: 'left', buttons: 1,
      x: sx + (tx - sx) * i / steps, y: sy + (ty - sy) * i / steps, pointerType: 'mouse'
    });
    await sleep(30);
  }
  await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: tx, y: ty, button: 'left', buttons: 0, clickCount: 1, pointerType: 'mouse' });
  await sleep(500);
  console.log('fab rect after drag:', await evl(`JSON.stringify(document.getElementById('aiFab').getBoundingClientRect())`));
  console.log('pos saved:', await evl(`localStorage.getItem('zy.ai.pos.v2')`));
  console.log('panel still open?', await evl(`document.getElementById('aiPanel').classList.contains('open')`));
  await shot('dragged');

  sock.close(); try { process.kill(edge.pid); } catch { } server.close(); process.exit(0);
}
main().catch(e => { console.error(e); process.exit(1); });
