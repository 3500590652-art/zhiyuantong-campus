// 兴趣方向自检：随专业变化 / 预测细分 / 匹配依据 / 大类分布不变 / 持久化 / 窄屏
import http from 'node:http';
import { spawn } from 'node:child_process';
import fs from 'node:fs';

const ROOT = process.argv[2];
const OUT = process.argv[3] || 'dir';
const PORT = 8143;
const DP = 9353;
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
    `--remote-debugging-port=${DP}`, '--user-data-dir=' + (process.env.TEMP || '.') + '/edge-dir-' + Date.now(),
    '--window-size=1440,980', 'about:blank'], { stdio: 'ignore' });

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
  await evl(`document.documentElement.style.scrollBehavior='auto'`);

  // 打开人物信息面板
  await evl(`document.querySelector('[data-gs-edit]').click()`);
  await sleep(500);

  const dirState = () => evl(`(()=>{const s=document.querySelector('#gsDir');if(!s)return 'noSel';
    return JSON.stringify({n:s.options.length,val:s.value,opts:[...s.options].map(o=>o.text),
      hint:(document.querySelector('[data-gs-hint="dir"]')||{}).textContent})})()`);
  const fc = () => evl(`(()=>{const box=document.querySelector('.grs-fc-dir');if(!box)return 'noBlock';
    const cols=[...box.querySelectorAll('.grs-fc-b')].map(c=>({
      title:c.querySelector('h5 span').textContent,
      sub:c.querySelector('h5 span:last-child').textContent,
      rows:[...c.querySelectorAll('.grs-fcd-i')].map(r=>({
        n:r.querySelector('.gp-nm').textContent,
        p:r.querySelector('b').textContent,
        m:r.querySelector('em').textContent}))}));
    const why=[...document.querySelectorAll('.grs-fc-why li')].map(li=>li.textContent.trim().slice(0,120));
    const chips=[...document.querySelectorAll('.grs-fc-inputs span')].map(s=>s.textContent);
    const cats=[...document.querySelectorAll('.grs-fc-k b')].map(b=>b.textContent);
    const cap=(document.querySelector('.grs-fc-dir')||{}).previousElementSibling;
    return JSON.stringify({cap:cap?cap.innerText.replace(/\\n/g,' '):'',cols,cats,chips,why,
      sumJob:cols[0]?cols[0].rows.reduce((a,r)=>a+parseInt(r.p),0):null,
      sumPost:cols[1]?cols[1].rows.reduce((a,r)=>a+parseInt(r.p),0):null})})()`);

  console.log('== 默认(cs) 方向 ==', await dirState());
  console.log('== 默认(cs) 预测 ==', await fc());

  // 换专业 → 方向选项应整体替换
  await evl(`(()=>{const s=document.querySelector('#gsMajor');s.value='fin';s.dispatchEvent(new Event('change',{bubbles:true}))})()`);
  await sleep(900);
  console.log('== 换 fin 后方向 ==', await dirState());
  console.log('== 换 fin 后预测 ==', await fc());

  // 换方向 → 预测细分变化，但四大类不变
  const before = JSON.parse(await fc());
  await evl(`(()=>{const s=document.querySelector('#gsDir');s.value='bank';s.dispatchEvent(new Event('change',{bubbles:true}))})()`);
  await sleep(900);
  const after = JSON.parse(await fc());
  console.log('== 换 bank 后方向值 ==', await evl(`document.querySelector('#gsDir').value`));
  console.log('== 换 bank 后 就业/考研 ==', JSON.stringify(after.cols.map(c => [c.title, c.sub, c.rows.map(r => r.n + ' ' + r.p)])));
  console.log('== 四大类是否不变 ==', JSON.stringify(before.cats) === JSON.stringify(after.cats) ? 'YES' : 'NO ' + JSON.stringify([before.cats, after.cats]));
  console.log('== 匹配依据 ==', JSON.stringify(after.why, null, 1));
  console.log('== 输入 chips ==', JSON.stringify(after.chips));

  // 体制内方向（师范教师）应挂到「体制内」，且改方向不改变毕业推演
  await evl(`(()=>{const s=document.querySelector('#gsMajor');s.value='math';s.dispatchEvent(new Event('change',{bubbles:true}))})()`);
  await sleep(1000);
  const kpiBefore = await evl(`[...document.querySelectorAll('.grs-k b')].map(b=>b.textContent).join(' | ')`);
  await evl(`(()=>{const s=document.querySelector('#gsDir');s.value='teach';s.dispatchEvent(new Event('change',{bubbles:true}))})()`);
  await sleep(1000);
  const math1 = JSON.parse(await fc());
  console.log('== math/teach ==', JSON.stringify(math1.cols.map(c => [c.title, c.sub, c.rows.map(r => r.n + ' ' + r.p)])));
  console.log('== math/teach 依据 ==', math1.why[3]);
  const kpiAfter = await evl(`[...document.querySelectorAll('.grs-k b')].map(b=>b.textContent).join(' | ')`);
  console.log('== 改方向后 KPI 是否不变 ==', kpiBefore === kpiAfter ? 'YES (' + kpiAfter + ')' : 'NO ' + kpiBefore + ' -> ' + kpiAfter);
  await evl(`window.scrollTo(0,0)`);
  await sleep(400);
  await shot('0-edit');

  // 落盘持久化
  await evl(`window.scrollTo(0,0)`);
  await send('Page.navigate', { url: `http://127.0.0.1:${PORT}/index.html#/graduation` });
  await sleep(2600);
  console.log('== 刷新后方向 ==', await evl(`(()=>{const s=document.querySelector('#gsDir');return s? s.value : 'noSel'})()`));
  console.log('== 刷新后卡片标题 ==', await evl(`(()=>{const b=document.querySelector('.grs-fc-dir');return b?b.previousElementSibling.innerText.replace(/\\n/g,' '):'none'})()`));

  // 截图
  await evl(`document.querySelector('[data-gs-tip="fc"]')?1:1`);
  await evl(`document.querySelector('.grs-fc-dir').scrollIntoView({block:'center'})`);
  await sleep(500);
  await shot('1-fc');
  await evl(`document.querySelector('.grs-fc-why').scrollIntoView({block:'center'})`);
  await sleep(400);
  await shot('2-why');

  // 窄屏
  await send('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 2, mobile: true });
  await sleep(800);
  await evl(`window.scrollTo(0,0)`);
  await sleep(300);
  await evl(`document.querySelector('[data-gs-edit]').click()`);
  await sleep(500);
  await shot('3-mobile-edit');
  await evl(`document.querySelector('.grs-fc-dir').scrollIntoView({block:'center'})`);
  await sleep(400);
  await shot('4-mobile-fc');
  console.log('== 窄屏溢出 ==', await evl(`(()=>{const d=document.documentElement;return JSON.stringify({sw:d.scrollWidth,cw:d.clientWidth})})()`));

  console.log('== 错误 ==', errors.length ? JSON.stringify(errors) : 'none');
  sock.close(); edge.kill(); server.close();
}
main().catch(e => { console.error(e); process.exit(1); });
