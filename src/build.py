"""智园通 V2 构建脚本：源码 _src.html + 优化层 -> index.html -> dist/

用法：python src/build.py
"""
import os
import re
import shutil

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SRC = os.path.join(ROOT, '_src.html')
CSS = os.path.join(ROOT, 'src', 'opt.css')
JS = os.path.join(ROOT, 'src', 'opt.js')
GRAD_CSS = os.path.join(ROOT, 'src', 'grad.css')
GRAD_JS = os.path.join(ROOT, 'src', 'grad.js')
OUT = os.path.join(ROOT, 'index.html')
DIST = os.path.join(ROOT, 'dist')

FAVICON = (
    "data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 64 64'%3E"
    "%3Crect width='64' height='64' rx='10' fill='%231F4D3F'/%3E"
    "%3Ctext x='32' y='45' font-size='36' text-anchor='middle' fill='%23FBFAF8'"
    " font-family='Songti SC,serif'%3E%E6%99%BA%3C/text%3E%3C/svg%3E"
)

HEAD_EXTRA = (
    '<meta content="智园通 · 一站式校园综合服务管理平台：校园办事、社区管理、食宿服务、学校规划、'
    '就业实习五大板块一次登录全打通，并支持 AI 办事助手与校园一张图。" name="description">\n'
    '<meta content="#FBFAF8" name="theme-color">\n'
    '<link rel="icon" href="' + FAVICON + '">\n'
    '<link rel="preload" as="image" href="images/hero-affair.webp" fetchpriority="high">\n'
)


def sub_once(text, old, new, label):
    if text.count(old) != 1:
        raise SystemExit('✗ [%s] 匹配 %d 次（应为 1 次）' % (label, text.count(old)))
    return text.replace(old, new)


def main():
    s = open(SRC, encoding='utf-8').read()

    # 1. 移除失效的平台注入脚本（线上 404，且为同步阻塞请求）
    s = sub_once(
        s,
        '<script data-page-node-id="78e2ZK85mEaZNxtZBYQeqC" src="/page/page_comm/inject.js"></script>\n',
        '', 'remove inject.js')

    # 2. head：描述 / theme-color / favicon / 首屏图预加载
    s = sub_once(
        s,
        '<meta data-page-node-id="UZjsSYB99bkqWYyvveyV16" content="width=device-width, initial-scale=1" name="viewport">',
        '<meta data-page-node-id="UZjsSYB99bkqWYyvveyV16" content="width=device-width, initial-scale=1" name="viewport">\n'
        + HEAD_EXTRA, 'head extra')

    # 3. 首屏进度条 DOM
    s = sub_once(
        s,
        "'<div class=\"hero-foot\"><div class=\"hero-foot-in\">'",
        "'<div class=\"hero-foot\"><i class=\"hero-prog\" id=\"heroProg\"></i><div class=\"hero-foot-in\">'",
        'hero progress dom')

    # 4. 切换幻灯片时重置进度条
    s = sub_once(
        s,
        "    count.textContent=pad(cur+1)+' / '+pad(slides.length);\n  };",
        "    count.textContent=pad(cur+1)+' / '+pad(slides.length);\n"
        "    const hp=$('#heroProg'),hz=$('#hero');\n"
        "    if(hp&&hz){hz.classList.remove('running');void hz.offsetWidth;hz.classList.add('running');}\n  };",
        'hero progress reset')

    # 5. 方向键：仅在首屏可见、且焦点不在输入框时翻页
    s = sub_once(
        s,
        "window.addEventListener('keydown',e=>{\n  if(!heroCtl||!document.querySelector('.hero'))return;",
        "window.addEventListener('keydown',e=>{\n"
        "  if(!heroCtl)return;\n"
        "  const _h=document.querySelector('.hero');\n"
        "  if(!_h||_h.getBoundingClientRect().bottom<220)return;\n"
        "  const _t=e.target;\n"
        "  if(_t&&(_t.tagName==='INPUT'||_t.tagName==='TEXTAREA'||_t.tagName==='SELECT'||_t.isContentEditable))return;",
        'arrow key guard')

    # 6. 图片扫描改为 rAF 节流，避免每次 DOM 变更全量遍历
    s = sub_once(
        s,
        """      new MutationObserver(function(){ if(window.ZY_FIX_IMG) window.ZY_FIX_IMG(app); })
        .observe(app,{childList:true,subtree:true});""",
        """      var _q=0;
      new MutationObserver(function(){
        if(_q) return;
        _q=requestAnimationFrame(function(){_q=0;if(window.ZY_FIX_IMG) window.ZY_FIX_IMG(app);});
      }).observe(app,{childList:true,subtree:true});""",
        'image observer throttle')

    # 7. 首屏图高优先级 / 其余图解码异步
    s = sub_once(
        s,
        """'<img src="'+m.cover+'" alt="'+m.name+'"'+(i===0?'':' loading="lazy"')+'>'""",
        """'<img src="'+m.cover+'" alt="'+m.name+'" decoding="async"'+(i===0?' fetchpriority="high"':' loading="lazy"')+'>'""",
        'slide img priority')
    s = sub_once(
        s,
        ''' alt="" loading="lazy">''',
        ''' alt="" loading="lazy" decoding="async">''',
        'event img decoding')

    # 8. 注入优化层
    css = open(CSS, encoding='utf-8').read()
    js = open(JS, encoding='utf-8').read()
    s = sub_once(s, '</head>', '<style>\n' + css + '\n</style>\n</head>', 'inject css')
    s = sub_once(s, '</body>', '<script>\n' + js + '\n</script>\n</body>', 'inject js')

    # 8.5 毕业沙盘：路由注册 + 导航/菜单/页脚入口 + 首页入口条 + 样式与脚本
    s = sub_once(
        s,
        'const SPECIAL_PAGES={map:1,admin:1,about:1,notices:1,policies:1};',
        'const SPECIAL_PAGES={map:1,admin:1,about:1,notices:1,policies:1,graduation:1};',
        'graduation route')

    s = sub_once(
        s,
        "'<div class=\"nav-item\"><a class=\"nav-link'+(activeId==='map'?' on':'')+'\" href=\"#/map\">校园一张图</a></div>';",
        "'<div class=\"nav-item\"><a class=\"nav-link'+(activeId==='map'?' on':'')+'\" href=\"#/map\">校园一张图</a></div>'+\n"
        "    '<div class=\"nav-item\"><a class=\"nav-link'+(activeId==='graduation'?' on':'')+'\" href=\"#/graduation\">毕业沙盘</a></div>';",
        'graduation nav')

    s = sub_once(
        s,
        "      '<a href=\"#/map\">校园一张图 · 空间数字孪生</a>'+",
        "      '<a href=\"#/map\">校园一张图 · 空间数字孪生</a>'+\n"
        "      '<a href=\"#/graduation\">毕业沙盘 · 学业路径推演</a>'+",
        'graduation mobile menu')

    s = sub_once(
        s,
        "'<div class=\"foot-col\"><h5>平台能力</h5><a href=\"#/map\">校园一张图</a>",
        "'<div class=\"foot-col\"><h5>平台能力</h5><a href=\"#/graduation\">毕业沙盘</a><a href=\"#/map\">校园一张图</a>",
        'graduation footer')

    band = (
        "  '<section class=\"grs-band\"><div class=\"grs-band-in\">'+\n"
        "    '<div><span class=\"k\">推演沙盘</span>'+\n"
        "      '<h3>把「能不能毕业」<br>变成一道<b>可以反复试算</b>的题</h3>'+\n"
        "      '<p>给定学业现状与毕业规则，调选课负荷、挂科处理、每周投入与外部假设，'+\n"
        "      '直接看到按期双证率、延毕比例、路径分布与去向概率。结果不是一个答案，而是一张可对比的分布图。</p>'+\n"
        "      '<a class=\"go\" href=\"#/graduation\">进入毕业沙盘'+ic('arrowR',13)+'</a></div>'+\n"
        "    '<div class=\"grs-band-list\">'+\n"
        "      '<div><i>01</i><span><b>约束体检</b>毕业证与学位证两套口径逐条判定，缺口与达成率同屏</span></div>'+\n"
        "      '<div><i>02</i><span><b>过程回放</b>逐学期回放课程通过与挂科，定位卡点发生在哪一步</span></div>'+\n"
        "      '<div><i>03</i><span><b>方案对比</b>三套策略并排，同一名学生的不同走法直接对照</span></div>'+\n"
        "    '</div>'+\n"
        "  '</div></section>'+\n"
    )
    s = sub_once(
        s,
        "  '<section class=\"sec\"><div class=\"sec-in\">'+\n    '<div class=\"sec-head\"><h3>常用服务</h3>",
        band + "  '<section class=\"sec\"><div class=\"sec-in\">'+\n    '<div class=\"sec-head\"><h3>常用服务</h3>",
        'graduation home band')

    gcss = open(GRAD_CSS, encoding='utf-8').read()
    gjs = open(GRAD_JS, encoding='utf-8').read()
    s = sub_once(s, '</head>', '<style>\n' + gcss + '\n</style>\n</head>', 'inject grad css')
    s = sub_once(s, '</body>', '<script>\n' + gjs + '\n</script>\n</body>', 'inject grad js')

    # 9. 图片引用统一改为 WebP
    s = re.sub(r'(images/[\w-]+)\.jpg', r'\1.webp', s)

    open(OUT, 'w', encoding='utf-8').write(s)

    # 10. 产出可发布目录（只带用到的 webp，不带 7MB 原图）
    # dist 里还有发布平台写入的 .genie / .workbuddy 元数据，只覆盖构建产物、不整目录删除
    os.makedirs(os.path.join(DIST, 'images'), exist_ok=True)
    shutil.copy2(OUT, os.path.join(DIST, 'index.html'))
    # 平台首次发布时会把入口 index.html 重命名为「应用名.html」，保持两份内容一致，避免入口歧义
    legacy = os.path.join(DIST, '智园通.html')
    if os.path.exists(legacy):
        shutil.copy2(OUT, legacy)
    used = set(re.findall(r'images/([\w-]+\.webp)', s))
    for name in sorted(used):
        src = os.path.join(ROOT, 'images', name)
        if not os.path.exists(src):
            raise SystemExit('✗ 缺少图片：' + name)
        shutil.copy2(src, os.path.join(DIST, 'images', name))

    size = os.path.getsize(OUT) / 1024
    total = sum(os.path.getsize(os.path.join(dp, f))
                for dp, _, fs in os.walk(DIST) for f in fs) / 1024
    print('✓ index.html   %.0f KB' % size)
    print('✓ dist/        共 %.1f MB（含 %d 张 webp）' % (total / 1024, len(used)))


if __name__ == '__main__':
    main()
