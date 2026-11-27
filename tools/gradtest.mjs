// 毕业沙盘自检：控制台错误 / 推演耗时 / 交互 / 截图
import http from 'node:http';
import { spawn } from 'node:child_process';
import fs from 'node:fs';

const ROOT = process.argv[2];
const OUT = process.argv[3] || 'gradtest';
const PORT = 8131;
const DP = 9341;
const EDGE = 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe';

const MIME = { '.html': 'text/html', '.webp': 'image/webp', '.js': 'text/javascript', '.css': 'text/css', '.png': 'image/png' };
const server = http.createServer((req, res) => {
  const p = ROOT + decodeURIComponent(new URL(req.url, 'http://x').pathname);
  fs.readFile(p, (e, b) => {
    if (e) { res.statusCode = 404; res.end('nf'); return; }
    res.setHeader('content-type', MIME[p.slice(p.lastIndexOf('.'))] || 'application/octet-stream');
    res.end(b);
  });
});
const sleep = ms => new Promise(r => setTimeout(r, ms));

async function main() {
  await new Promise(r => server.listen(PORT, '127.0.0.1', r));
  const edge = spawn(EDGE, ['--headless=new', '--disable-gpu', '--no-first-run', '--hide-scrollbars',
    `--remote-debugging-port=${DP}`, '--user-data-dir=' + (process.env.TEMP || '.') + '/edge-grad-' + Date.now(),
    '--window-size=1440,900', 'about:blank'], { stdio: 'ignore' });

  let ws;
  for (let i = 0; i < 40 && !ws; i++) {
    await sleep(400);
    try {
      const list = await (await fetch(`http://127.0.0.1:${DP}/json/list`)).json();
      const page = list.find(t => t.type === 'page');
      if (page) ws = page.webSocketDebuggerUrl;
    } catch { }
  }
  const sock = new WebSocket(ws);
  let id = 0; const pending = new Map(); const errors = [];
  sock.addEventListener('message', ev => {
    const m = JSON.parse(ev.data);
    if (m.id && pending.has(m.id)) { pending.get(m.id)(m); pending.delete(m.id); return; }
    if (m.method === 'Runtime.exceptionThrown') errors.push('EXC ' + JSON.stringify(m.params.exceptionDetails).slice(0, 400));
    if (m.method === 'Runtime.consoleAPICalled' && m.params.type === 'error') errors.push('ERR ' + m.params.args.map(a => a.value || a.description).join(' ').slice(0, 300));
  });
  await new Promise((res, rej) => { sock.addEventListener('open', res); sock.addEventListener('error', rej); });
  const send = (m, p = {}) => new Promise(res => { const i = ++id; pending.set(i, res); sock.send(JSON.stringify({ id: i, method: m, params: p })); });
  const evl = async e => {
    const r = await send('Runtime.evaluate', { expression: e, awaitPromise: true, returnByValue: true });
    if (r.result?.exceptionDetails) return 'THROW:' + JSON.stringify(r.result.exceptionDetails).slice(0, 300);
    return r.result?.result?.value;
  };
  const shot = async n => {
    const r = await send('Page.captureScreenshot', { format: 'png' });
    fs.writeFileSync(`${OUT}-${n}.png`, Buffer.from(r.result.data, 'base64'));
  };

  await send('Page.enable');
  await send('Runtime.enable');
  await send('Page.navigate', { url: `http://127.0.0.1:${PORT}/index.html` });
  await sleep(1200);
  await evl('localStorage.clear()');
  await send('Page.navigate', { url: `http://127.0.0.1:${PORT}/index.html#/graduation` });
  await sleep(2800);

  console.log('== 控制台 ==', errors.length ? '\n' + errors.join('\n') : '(none)');
  console.log('== 页面 ==', await evl(`(()=>{const m=document.querySelector('#grsBody');return JSON.stringify({
    title:document.title, kpis:document.querySelectorAll('.grs-k').length,
    cons:document.querySelectorAll('.grs-con').length, terms:document.querySelectorAll('.grs-tl-i').length,
    bodyLen:m?m.innerHTML.length:0, navActive:(document.querySelector('.nav-link.on')||{}).textContent
  })})()`));

  // 推演耗时
  console.log('== 耗时 ==', await evl(`(()=>{const t=performance.now();const b=document.querySelector('#grsBody');
    const old=localStorage.getItem('zy_grad_v1');localStorage.removeItem('zy_grad_v1');
    return 'n/a'})()`));

  console.log('== 触发重算 ==', await evl(`(()=>{const r=document.querySelector('[data-gs-range="load"]');
    const t0=performance.now(); r.value=24; r.dispatchEvent(new Event('input',{bubbles:true}));
    return new Promise(res=>requestAnimationFrame(()=>setTimeout(()=>res(Math.round(performance.now()-t0)+'ms'),0)))})()`));

  await shot('1-result');

  // 切方案 B
  await evl(`document.querySelector('[data-gs-scen="B"]').click()`);
  await sleep(700);
  console.log('== 方案B ==', await evl(`document.querySelector('.grs-k b').textContent`));

  // 回放下一步
  await evl(`document.querySelector('[data-gs-step="1"]').click()`);
  await sleep(300);
  console.log('== 回放 ==', await evl(`document.querySelector('.grs-rep-h b').textContent`));
  await shot('2-replay');

  // 对比
  await evl(`document.querySelector('[data-gs-tab="compare"]').click()`);
  await sleep(900);
  console.log('== 对比 ==', await evl(`(()=>{const t=document.querySelector('.grs-table');return t?t.querySelectorAll('tbody tr').length+' rows':'no table'})()`));
  await shot('3-compare');

  // 记录
  await evl(`document.querySelector('[data-gs-save]').click()`);
  await sleep(400);
  await evl(`document.querySelector('[data-gs-tab="records"]').click()`);
  await sleep(500);
  console.log('== 记录 ==', await evl(`document.querySelectorAll('.grs-rec').length`));
  await shot('4-records');

  // 移动端
  await send('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 2, mobile: true });
  await evl(`document.querySelector('[data-gs-tab="result"]').click()`);
  await sleep(800);
  console.log('== 溢出 ==', await evl(`(()=>{const d=document.documentElement;return JSON.stringify({sw:d.scrollWidth,cw:d.clientWidth,overflow:d.scrollWidth-d.clientWidth})})()`));
  await shot('5-mobile');

  console.log('== 最终错误 ==', errors.length ? '\n' + errors.join('\n') : '(none)');
  try { process.kill(edge.pid); } catch { }
  server.close();
  process.exit(0);
}
main();
