// 用本机 Edge headless + Canvas 把图片转成 WebP（无需 npm 依赖）
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';

const ROOT = process.argv[2];
const IMG = path.join(ROOT, 'images');
const PORT = 8123;
const DEBUG_PORT = 9333;
const EDGE = 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe';

const rule = name => {
  if (name.startsWith('hero-')) return { cap: 1600, q: 0.8 };
  if (name.startsWith('a-')) return { cap: 960, q: 0.78 };
  return { cap: 720, q: 0.76 };
};

const files = fs.readdirSync(IMG).filter(f => f.endsWith('.jpg'));
const items = files.map(f => ({ src: f, out: f.replace(/\.jpg$/, '.webp'), ...rule(f) }));

const server = http.createServer((req, res) => {
  const u = new URL(req.url, 'http://localhost');
  if (req.method === 'POST' && u.pathname === '/save') {
    const name = u.searchParams.get('name');
    const chunks = [];
    req.on('data', c => chunks.push(c));
    req.on('end', () => {
      fs.writeFileSync(path.join(IMG, name), Buffer.concat(chunks));
      res.end('ok');
    });
    return;
  }
  if (u.pathname === '/') {
    res.setHeader('content-type', 'text/html; charset=utf-8');
    res.end('<!doctype html><meta charset="utf-8"><title>conv</title>');
    return;
  }
  fs.readFile(path.join(ROOT, decodeURIComponent(u.pathname)), (e, b) => {
    if (e) { res.statusCode = 404; res.end('nf'); return; }
    res.end(b);
  });
});

const sleep = ms => new Promise(r => setTimeout(r, ms));

async function main() {
  await new Promise(r => server.listen(PORT, '127.0.0.1', r));
  const tmp = path.join(process.env.TEMP || '.', 'edge-conv-profile');
  const edge = spawn(EDGE, [
    '--headless=new', '--disable-gpu', '--no-first-run', '--no-default-browser-check',
    '--disable-extensions', '--hide-scrollbars',
    `--remote-debugging-port=${DEBUG_PORT}`, `--user-data-dir=${tmp}`, 'about:blank'
  ], { stdio: 'ignore' });

  let ws = null;
  for (let i = 0; i < 40 && !ws; i++) {
    await sleep(400);
    try {
      const list = await (await fetch(`http://127.0.0.1:${DEBUG_PORT}/json/list`)).json();
      const page = list.find(t => t.type === 'page');
      if (page && page.webSocketDebuggerUrl) ws = page.webSocketDebuggerUrl;
    } catch { /* 等待浏览器启动 */ }
  }
  if (!ws) throw new Error('CDP 连接失败');

  const sock = new WebSocket(ws);
  let id = 0;
  const pending = new Map();
  sock.addEventListener('message', ev => {
    const msg = JSON.parse(ev.data);
    if (msg.id && pending.has(msg.id)) { pending.get(msg.id)(msg); pending.delete(msg.id); }
  });
  await new Promise((res, rej) => { sock.addEventListener('open', res); sock.addEventListener('error', rej); });
  const send = (method, params = {}) => new Promise(res => {
    const mid = ++id;
    pending.set(mid, res);
    sock.send(JSON.stringify({ id: mid, method, params }));
  });

  await send('Page.enable');
  await send('Page.navigate', { url: `http://127.0.0.1:${PORT}/` });
  await sleep(800);

  const expr = `(async()=>{
    const items = ${JSON.stringify(items)};
    const out = [];
    const ctx = new OffscreenCanvas(1,1).getContext('2d');
    for (const it of items) {
      try {
        const r = await fetch('/images/' + it.src);
        const bmp = await createImageBitmap(await r.blob());
        const w = Math.min(it.cap, bmp.width);
        const h = Math.round(bmp.height * w / bmp.width);
        const oc = new OffscreenCanvas(w, h);
        const c = oc.getContext('2d');
        c.imageSmoothingEnabled = true; c.imageSmoothingQuality = 'high';
        c.drawImage(bmp, 0, 0, w, h);
        const blob = await oc.convertToBlob({ type: 'image/webp', quality: it.q });
        await fetch('/save?name=' + encodeURIComponent(it.out), { method: 'POST', body: blob });
        out.push(it.out + ' ' + w + 'x' + h + ' ' + Math.round(blob.size/1024) + 'KB');
      } catch (e) { out.push(it.src + ' FAIL ' + e.message); }
    }
    return out;
  })()`;

  const res = await send('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true, timeout: 300000 });
  const list = res.result?.result?.value || [];
  console.log(list.join('\n'));
  if (res.result?.exceptionDetails) console.log('ERR', JSON.stringify(res.result.exceptionDetails).slice(0, 400));

  sock.close();
  try { process.kill(edge.pid); } catch { }
  server.close();
  process.exit(0);
}

main().catch(e => { console.error(e); process.exit(1); });
