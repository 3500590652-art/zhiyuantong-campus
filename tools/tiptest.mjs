// 板块问号提示自检：数量 / 悬停显示 / 移开隐藏 / 点击固定 / 再点关闭 / 位置不越界 / summary 不误触
import http from 'node:http';
import { spawn } from 'node:child_process';
import fs from 'node:fs';

const ROOT = process.argv[2];
const OUT = process.argv[3] || 'tip';
const PORT = 8141;
const DP = 9351;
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
    `--remote-debugging-port=${DP}`, '--user-data-dir=' + (process.env.TEMP || '.') + '/edge-tip-' + Date.now(),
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
  const move = async (x, y) => { await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x, y, buttons: 0 }); await sleep(220); };
  const clickAt = async (x, y) => {
    await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x, y, buttons: 0 });
    await send('Input.dispatchMouseEvent', { type: 'mousePressed', x, y, button: 'left', clickCount: 1 });
    await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x, y, button: 'left', clickCount: 1 });
    await sleep(250);
  };
  const box = async sel => evl(`(()=>{const e=document.querySelector(${JSON.stringify(sel)});if(!e)return null;const r=e.getBoundingClientRect();
    return JSON.stringify({x:r.left+r.width/2,y:r.top+r.height/2,w:r.width,h:r.height,l:r.left,t:r.top,r:r.right,b:r.bottom})})()`);
  const pop = async () => evl(`(()=>{const p=document.querySelector('.grs-tip-pop');if(!p)return 'nopop';
    const r=p.getBoundingClientRect();return JSON.stringify({on:p.classList.contains('on'),pin:p.classList.contains('pin'),up:p.classList.contains('up'),act:document.querySelectorAll('.grs-tip-i.act').length,
      text:p.innerText.replace(/\\n/g,' | ').slice(0,90),l:Math.round(r.left),t:Math.round(r.top),r:Math.round(r.right),b:Math.round(r.bottom),
      vw:document.documentElement.clientWidth,vh:document.documentElement.clientHeight})})()`);

  await send('Page.enable');
  await send('Runtime.enable');
  await send('Page.navigate', { url: `http://127.0.0.1:${PORT}/index.html` });
  await sleep(1200);
  await evl('localStorage.clear()');
  await send('Page.navigate', { url: `http://127.0.0.1:${PORT}/index.html#/graduation` });
  await sleep(2800);
  await evl(`document.documentElement.style.scrollBehavior='auto'`);

  console.log('== 图标 ==', await evl(`(()=>{const a=[...document.querySelectorAll('[data-gs-tip]')];
    const keys=a.map(e=>e.getAttribute('data-gs-tip'));
    return JSON.stringify({n:a.length,uniq:new Set(keys).size,noLabel:a.filter(e=>!e.getAttribute('aria-label')).length,
      nativeTitle:a.filter(e=>e.hasAttribute('title')).length,
      small:a.filter(e=>e.getBoundingClientRect().width<11).length})})()`));

  // 1) 悬停显示
  const b1 = JSON.parse(await box('.grs-k:nth-child(1) [data-gs-tip]'));
  await move(b1.x, b1.y);
  console.log('== 悬停 ==', await pop());
  await shot('1-hover');

  // 2) 移开隐藏
  await move(20, 700);
  console.log('== 移开 ==', await pop());

  // 3) 点击固定 + 移开仍显示
  await clickAt(b1.x, b1.y);
  await move(20, 700);
  console.log('== 固定后移开 ==', await pop());
  await shot('2-pin');

  // 4) 再点同一个关闭
  await clickAt(b1.x, b1.y);
  console.log('== 再点关闭 ==', await pop());

  // 5) 固定后点空白关闭
  await clickAt(b1.x, b1.y);
  await clickAt(1000, 760);
  console.log('== 点空白关闭 ==', await pop());

  // 6) 靠近视口底部应向上翻，且不越界
  await evl(`document.documentElement.style.scrollBehavior='auto';window.scrollTo(0,0);document.querySelector('[data-gs-tip="sens"]').scrollIntoView({block:'center'})`);
  await sleep(700);
  const low = await evl(`(()=>{const e=document.querySelector('[data-gs-tip="sens"]');const r=e.getBoundingClientRect();
    const hit=document.elementFromPoint(r.left+r.width/2,r.top+r.height/2);
    return JSON.stringify({x:r.left+r.width/2,y:r.top+r.height/2,t:Math.round(r.top),b:Math.round(r.bottom),
      vh:document.documentElement.clientHeight,hit:hit?hit.className+'|'+hit.tagName:'none'})})()`);
  if (low !== 'none') {
    const L = JSON.parse(low);
    await move(L.x, L.y);
    console.log('== 底部翻转 ==', JSON.stringify(L), await pop());
    await shot('3-flip');
    await move(20, 700);
  } else { console.log('== 底部翻转 == (无合适锚点)'); }

  // 6b) 最右侧图标不应越界
  await evl(`window.scrollTo(0,0)`);
  await sleep(400);
  const rb = JSON.parse(await box('.grs-k:nth-child(4) [data-gs-tip]'));
  await move(rb.x, rb.y);
  console.log('== 右侧边界 ==', await pop());
  await move(20, 700);

  // 6c) 视口很矮时，贴近底部的锚点应向上翻且不越界
  await send('Emulation.setDeviceMetricsOverride', { width: 1000, height: 480, deviceScaleFactor: 1, mobile: false });
  await sleep(600);
  await evl(`document.querySelector('[data-gs-tip="sens"]').scrollIntoView({block:'end'})`);
  await sleep(500);
  const fl = JSON.parse(await evl(`(()=>{const e=document.querySelector('[data-gs-tip="sens"]');const r=e.getBoundingClientRect();
    return JSON.stringify({x:r.left+r.width/2,y:r.top+r.height/2,t:Math.round(r.top),vh:document.documentElement.clientHeight})})()`));
  await move(fl.x, fl.y);
  console.log('== 向上翻转 ==', JSON.stringify(fl), await pop());
  await shot('3-flip');
  await move(20, 300);
  await send('Emulation.setDeviceMetricsOverride', { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false });
  await sleep(500);

  // 7) summary 里的问号不应展开 details
  await evl(`window.scrollTo(0,0);document.querySelector('.grs-rule').scrollIntoView({block:'center'})`);
  await sleep(500);
  const sb = JSON.parse(await box('.grs-rule summary [data-gs-tip]'));
  await clickAt(sb.x, sb.y);
  console.log('== summary 未误触 ==', await evl(`JSON.stringify({open:document.querySelector('.grs-rule').open,pop:!!(document.querySelector('.grs-tip-pop')||{}).classList&&document.querySelector('.grs-tip-pop').classList.contains('on')})`));
  await clickAt(sb.x, sb.y);

  // 8) 三个标签页的图标覆盖
  for (const tab of ['compare', 'records', 'result']) {
    await evl(`document.querySelector('[data-gs-tab="${tab}"]').click()`);
    await sleep(900);
    console.log('== 图标/' + tab + ' ==', await evl(`(()=>{const a=[...document.querySelectorAll('#grsBody [data-gs-tip]')];
      return JSON.stringify({n:a.length,keys:a.map(e=>e.getAttribute('data-gs-tip')).join(',')})})()`));
  }
  await shot('4-result');

  // 9) 移动端
  await send('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 2, mobile: true });
  await sleep(800);
  await evl(`document.querySelector('.grs-k:nth-child(1) [data-gs-tip]').scrollIntoView({block:'center'})`);
  await sleep(900);
  const m1 = await evl(`(()=>{const e=document.querySelector('.grs-k:nth-child(1) [data-gs-tip]');const r=e.getBoundingClientRect();
    return JSON.stringify({x:r.left+r.width/2,y:r.top+r.height/2,t:Math.round(r.top)})})()`);
  const M = JSON.parse(m1);
  await move(M.x, M.y);
  console.log('== 窄屏悬停(y=' + M.t + ') ==', await pop());
  await shot('5-mobile-hover');
  await clickAt(M.x, M.y);
  console.log('== 窄屏固定 ==', await pop());
  console.log('== 窄屏溢出 ==', await evl(`(()=>{const d=document.documentElement;return JSON.stringify({sw:d.scrollWidth,cw:d.clientWidth})})()`));
  await shot('5-mobile');

  // 10) 关键板块截图（宽屏）
  await send('Emulation.setDeviceMetricsOverride', { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false });
  await sleep(600);
  await evl(`document.documentElement.style.scrollBehavior='auto';document.querySelector('[data-gs-tip="fc"]').scrollIntoView({block:'start'})`);
  await sleep(500);
  await shot('6-fc');
  await evl(`document.querySelector('[data-gs-tab="compare"]').click()`);
  await sleep(900);
  await evl(`window.scrollTo(0, document.querySelector('.grs-tab')? 0:0)`);
  await shot('7-compare');

  console.log('== 错误 ==', errors.length ? '\n' + errors.join('\n') : '(none)');
  try { process.kill(edge.pid); } catch { }
  server.close();
  process.exit(0);
}
main();
