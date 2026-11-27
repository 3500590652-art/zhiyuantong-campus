/* =========================================================================
   毕业沙盘 Graduation Sandbox
   ---------------------------------------------------------------------------
   设计原则：
   1) 不给单一答案 —— 结果为概率分布 + 路径分布 + 区间，而非一句「能/不能毕业」
   2) 可追溯 —— 每次推演带种子，同种子同参数必复现；每条结论可回溯到学期明细
   3) 约束显性 —— 毕业证 / 学位证两套条件逐条体检，缺口与达成率同屏
   4) 假设可调 —— 参数分「策略 / 努力 / 假设」三组，改动即时反映到分布
   ========================================================================= */
(function () {
  'use strict';

  /* ---------------- 基础工具 ---------------- */
  var Q = function (s, r) { return (r || document).querySelector(s); };
  var QA = function (s, r) { return Array.prototype.slice.call((r || document).querySelectorAll(s)); };
  var esc = function (s) {
    return String(s == null ? '' : s).replace(/[&<>"]/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c];
    });
  };
  var clamp = function (v, a, b) { return Math.min(b, Math.max(a, v)); };
  var pct = function (v) { return Math.round(v * 100) + '%'; };
  var pct1 = function (v) { return (Math.round(v * 1000) / 10) + '%'; };
  var med = function (a) { if (!a.length) return 0; var b = a.slice().sort(function (x, y) { return x - y; }); var m = b.length >> 1; return b.length % 2 ? b[m] : (b[m - 1] + b[m]) / 2; };
  var quant = function (a, q) { if (!a.length) return 0; var b = a.slice().sort(function (x, y) { return x - y; }); var i = (b.length - 1) * q, lo = Math.floor(i), hi = Math.ceil(i); return b[lo] + (b[hi] - b[lo]) * (i - lo); };
  var sum = function (a) { return a.reduce(function (s, x) { return s + x; }, 0); };

  /* ---------------- 规则（毕业 / 学位两套口径） ---------------- */
  var RULES = {
    credits: 160,      // 毕业总学分
    required: 118,     // 必修课学分
    majorElec: 24,     // 专业选修
    genElec: 10,       // 通识选修
    practice: 6,       // 实践学分
    thesis: 8,         // 毕业设计学分
    defense: 148,      // 允许答辩的最低已修学分（不含毕设）
    cet4: 425,         // 学位：四级
    fitness: 50,       // 学位：体测
    gpaDegree: 2.0,    // 学位：平均绩点
    normal: 8,         // 标准学制学期数
    max: 12            // 最长学习年限（6 年）
  };

  /* ---------------- 课程库 ---------------- */
  var REQ = [
    { id: 'os', n: '操作系统', c: 4, d: 0.62, core: 1 },
    { id: 'comp', n: '编译原理', c: 3, d: 0.70, core: 1 },
    { id: 'net', n: '计算机网络', c: 3, d: 0.52 },
    { id: 'db', n: '数据库系统', c: 3, d: 0.46 },
    { id: 'ai', n: '人工智能导论', c: 3, d: 0.40 },
    { id: 'se', n: '软件工程', c: 3, d: 0.38 },
    { id: 'ds', n: '数据结构', c: 4, d: 0.66, core: 1, rt: 1 }
  ];
  var MAJ = [
    { id: 'm1', n: '大数据技术', c: 3, d: 0.56 },
    { id: 'm2', n: '云计算与容器', c: 2, d: 0.44 },
    { id: 'm3', n: '网络空间安全', c: 3, d: 0.58 },
    { id: 'm4', n: '移动应用开发', c: 2, d: 0.36 },
    { id: 'm5', n: '嵌入式系统', c: 3, d: 0.62 },
    { id: 'm6', n: '数字图像处理', c: 2, d: 0.48 },
    { id: 'm7', n: '自然语言处理', c: 3, d: 0.66 },
    { id: 'm8', n: '人机交互设计', c: 2, d: 0.34 }
  ];
  var GEN = [
    { id: 'g1', n: '艺术鉴赏', c: 2, d: 0.22 },
    { id: 'g2', n: '创新创业基础', c: 2, d: 0.30 },
    { id: 'g3', n: '中国传统文化', c: 2, d: 0.26 },
    { id: 'g4', n: '学术写作', c: 2, d: 0.24 },
    { id: 'g5', n: '心理学与生活', c: 2, d: 0.20 }
  ];
  var CMAP = {};
  REQ.concat(MAJ, GEN).forEach(function (c) { CMAP[c.id] = c; });

  /* ---------------- 专业库 ----------------
     hard：课程难度偏移（同一名学生在不同专业的课业压力差异）
     w   ：出口权重修正（乘在加权抽样上）
     wIdx：综合竞争力里四项指标的权重，体现专业看重什么
     以下为演示参数，不代表任何院校或专业的真实统计。 */
  var MAJORS = [
    {
      id: 'cs', n: '计算机科学与技术', code: '080901', cat: '工科', hard: 0.00,
      w: { '大厂 / 头部企业': 1.45, '中厂 / 成长型企业': 1.22, '考研上岸': 0.95, '保研（推免）': 1.10, '考公 / 事业单位': 0.70, '创业 / 自由职业': 1.05, '中小企业': 0.85 },
      hot: '岗位总量仍在，但校招明显向「有项目、有实习」的人集中',
      road: '大三暑期实习 → 秋招研发岗；或考研转算法 / 升学',
      risk: '技术栈更新快，只有课程成绩撑不住头部岗位',
      need: ['项目经验', '实习', '算法基础'],
      wIdx: { academic: 0.22, stable: 0.20, practice: 0.38, clarity: 0.20 }
    },
    {
      id: 'se', n: '软件工程', code: '080902', cat: '工科', hard: -0.01,
      w: { '大厂 / 头部企业': 1.28, '中厂 / 成长型企业': 1.38, '中小企业': 1.05, '考研上岸': 0.85, '保研（推免）': 1.00, '考公 / 事业单位': 0.60, '创业 / 自由职业': 1.05, '待业 / 慢就业': 0.90 },
      hot: '与计算机相近，岗位更偏工程落地与交付',
      road: '实习 → 研发 / 测试 / 交付岗，或转产品',
      risk: '同质化竞争激烈，简历区分度主要靠项目',
      need: ['工程能力', '实习', '代码量'],
      wIdx: { academic: 0.20, stable: 0.18, practice: 0.42, clarity: 0.20 }
    },
    {
      id: 'ee', n: '电子信息工程', code: '080701', cat: '工科', hard: 0.05,
      w: { '大厂 / 头部企业': 0.85, '中厂 / 成长型企业': 1.10, '中小企业': 1.15, '考研上岸': 1.35, '保研（推免）': 1.15, '考公 / 事业单位': 0.85, '创业 / 自由职业': 0.80 },
      hot: '硬件、嵌入式与新能源链条岗位稳定增长，但更看学历',
      road: '考研 → 研发岗；本科直接就业多落在制造与测试',
      risk: '本科对口的研发岗偏少，深造比例高',
      need: ['实验能力', '读研意愿'],
      wIdx: { academic: 0.30, stable: 0.22, practice: 0.28, clarity: 0.20 }
    },
    {
      id: 'math', n: '数学与应用数学（师范）', code: '070101', cat: '师范', hard: 0.04,
      w: { '考公 / 事业单位': 1.15, '考研上岸': 1.15, '保研（推免）': 1.10, '大厂 / 头部企业': 0.70, '中厂 / 成长型企业': 0.85, '中小企业': 0.90, '创业 / 自由职业': 0.60, '待业 / 慢就业': 0.85 },
      hot: '教师招聘与考研双通道，编制岗竞争集中在珠三角',
      road: '教资 + 考编；或考研转统计 / 算法方向',
      risk: '教师岗笔试面试权重高，一次没上要再等一年',
      need: ['教师资格证', '笔试能力'],
      wIdx: { academic: 0.42, stable: 0.24, practice: 0.16, clarity: 0.18 }
    },
    {
      id: 'chin', n: '汉语言文学（师范）', code: '050101', cat: '师范', hard: -0.03,
      w: { '考公 / 事业单位': 1.30, '考研上岸': 1.05, '保研（推免）': 1.00, '大厂 / 头部企业': 0.55, '中厂 / 成长型企业': 0.80, '中小企业': 1.00, '创业 / 自由职业': 0.90, '待业 / 慢就业': 0.90 },
      hot: '考公考编岗位多，报名人数同样最多',
      road: '教资 + 考编，或考公 / 文案 / 新媒体',
      risk: '对口岗位供给有限，转行比例不低',
      need: ['写作', '教师资格证', '公考'],
      wIdx: { academic: 0.40, stable: 0.26, practice: 0.14, clarity: 0.20 }
    },
    {
      id: 'eng', n: '英语（师范）', code: '050201', cat: '师范', hard: 0.00,
      w: { '考公 / 事业单位': 1.00, '考研上岸': 0.95, '保研（推免）': 0.95, '大厂 / 头部企业': 0.70, '中厂 / 成长型企业': 0.95, '中小企业': 1.05, '创业 / 自由职业': 1.00 },
      hot: '教师岗稳定，外贸与跨境电商岗位有所回暖',
      road: '教资 + 专八 → 教师 / 外贸 / 翻译',
      risk: '单一语言优势在减弱，「语言 + 技能」才有溢价',
      need: ['专八', '教师资格证', '跨文化沟通'],
      wIdx: { academic: 0.38, stable: 0.24, practice: 0.18, clarity: 0.20 }
    },
    {
      id: 'preschool', n: '学前教育', code: '040106', cat: '师范', hard: -0.05,
      w: { '考公 / 事业单位': 1.05, '考研上岸': 0.80, '保研（推免）': 0.80, '大厂 / 头部企业': 0.35, '中厂 / 成长型企业': 0.60, '中小企业': 1.25, '创业 / 自由职业': 1.00, '待业 / 慢就业': 0.75 },
      hot: '普惠园扩容带来岗位，起薪普遍偏低',
      road: '幼儿园教师 / 编制，或早教与托育机构',
      risk: '出生人口下行，中长期需求承压',
      need: ['教师资格证', '实操技能'],
      wIdx: { academic: 0.32, stable: 0.24, practice: 0.30, clarity: 0.14 }
    },
    {
      id: 'fin', n: '财务管理', code: '120204', cat: '管理', hard: -0.02,
      w: { '考公 / 事业单位': 1.10, '考研上岸': 1.00, '保研（推免）': 1.00, '大厂 / 头部企业': 0.80, '中厂 / 成长型企业': 1.15, '中小企业': 1.15, '创业 / 自由职业': 0.95 },
      hot: '企业财务与银行校招稳定，证书门槛明确',
      road: '初级会计 → 事务所 / 企业财务；或考公',
      risk: '基础核算岗易被自动化替代，需持续往上考证',
      need: ['初级会计', '实习'],
      wIdx: { academic: 0.34, stable: 0.24, practice: 0.24, clarity: 0.18 }
    },
    {
      id: 'design', n: '视觉传达设计', code: '130502', cat: '艺术', hard: -0.04,
      w: { '大厂 / 头部企业': 0.75, '中厂 / 成长型企业': 1.00, '中小企业': 1.10, '考研上岸': 0.85, '保研（推免）': 0.85, '考公 / 事业单位': 0.70, '创业 / 自由职业': 1.55, '待业 / 慢就业': 1.25 },
      hot: '自由职业与工作室占比高，收入波动也大',
      road: '作品集 → 设计岗 / 接单 / 个人工作室',
      risk: '缺作品集很难入行，前两年收入不稳定',
      need: ['作品集', '软件技能'],
      wIdx: { academic: 0.18, stable: 0.16, practice: 0.46, clarity: 0.20 }
    }
  ];
  var MMAP = {};
  MAJORS.forEach(function (m) { MMAP[m.id] = m; });
  function majorOf(id) { return MMAP[id] || MAJORS[0]; }

  /* 感兴趣方向：随专业变化，每个方向给出三条就业出口、三条考研出口与匹配依据。
     em  = 该方向看重哪些能力（学业 / 实践 / 稳定 / 目标），用于算「适配度」；
     base= 该方向的就业出口落在哪一大类（work 企业 / gov 体制内 / flex 灵活）；
     job / post 里的数字依次是【权重, 相对适配度的偏移】。
     方向只用于在预测卡里做「类内细分」，不参与 exits 抽样，也不改变毕业规则。 */
  var DIRS = {
    cs: [
      { id: 'ai', n: '人工智能 / 算法', base: 'work',
        em: { a: 0.46, p: 0.22, s: 0.12, c: 0.20 },
        need: ['数学基础', '算法', '竞赛 / 论文'],
        why: '机器学习、最优化、概率论是这个方向的直接先修；算法岗普遍以硕士为门槛，本科更多落在工程实现。',
        job: [['算法工程师（推荐 / 搜广推）', 1.00, 4], ['机器学习 / 数据平台开发', 0.72, 2], ['数据分析与建模', 0.55, -4]],
        post: [['计算机科学与技术（机器学习方向）', 1.00, 6], ['电子信息（人工智能专硕）', 0.86, 0], ['应用统计（专硕）', 0.52, -6]] },
      { id: 'dev', n: '后端与系统工程', base: 'work',
        em: { a: 0.34, p: 0.38, s: 0.10, c: 0.18 },
        need: ['项目', '实习', '代码量'],
        why: '操作系统、数据库、计算机网络直接对应后端与基础架构岗，是本科就业面最宽的一条。',
        job: [['后端开发（Java / Go）', 1.00, 6], ['基础架构 / 云原生', 0.70, 2], ['数据库与中间件研发', 0.55, 0]],
        post: [['计算机科学与技术（系统结构）', 1.00, 2], ['电子信息（软件工程专硕）', 0.88, 6], ['网络空间安全', 0.55, -2]] },
      { id: 'sec', n: '网络安全 / 攻防', base: 'work',
        em: { a: 0.28, p: 0.44, s: 0.10, c: 0.18 },
        need: ['CTF', '证书', '实操'],
        why: '密码学、网络协议与系统课程是底子，但这个方向更看实操与证书，本科也能直接入行。',
        job: [['安全研发', 1.00, 6], ['渗透测试 / 红队', 0.82, 8], ['安全运营（甲方）', 0.62, 0]],
        post: [['网络空间安全', 1.00, 6], ['计算机科学与技术（安全方向）', 0.85, 2], ['电子信息（网络与信息安全）', 0.60, 0]] }
    ],
    se: [
      { id: 'full', n: 'Web / 全栈与业务研发', base: 'work',
        em: { a: 0.28, p: 0.46, s: 0.10, c: 0.16 },
        need: ['项目', '工程规范', '实习'],
        why: '软件工程方法、Web 开发与数据库课程直接对应业务研发，是软工最主流的一条路。',
        job: [['后端 / 全栈开发', 1.00, 6], ['前端与跨端开发', 0.72, 2], ['测试开发', 0.55, 0]],
        post: [['软件工程（学硕）', 1.00, 2], ['电子信息（软件工程专硕）', 0.90, 6], ['计算机技术（专硕）', 0.62, 2]] },
      { id: 'arch', n: '架构 / DevOps', base: 'work',
        em: { a: 0.40, p: 0.36, s: 0.08, c: 0.16 },
        need: ['系统理解', '实习', '云原生'],
        why: '分布式与云计算课程支撑这条线，岗位少于业务研发，但对系统理解的要求更高。',
        job: [['基础架构 / SRE', 1.00, 4], ['云原生与 DevOps', 0.80, 4], ['中间件 / 存储研发', 0.62, 2]],
        post: [['计算机科学与技术（分布式系统）', 1.00, 6], ['软件工程（云计算方向）', 0.80, 2], ['电子信息（大数据技术）', 0.58, 0]] },
      { id: 'pm', n: '产品与项目管理', base: 'work',
        em: { a: 0.22, p: 0.32, s: 0.08, c: 0.38 },
        need: ['作品', '沟通', '实习'],
        why: '需求分析与项目管理类课程加上技术背景，是转产品的常见路径，但需要额外作品与实习。',
        job: [['产品经理（技术背景）', 1.00, 6], ['项目管理 / 交付', 0.78, 4], ['售前 / 解决方案', 0.60, 0]],
        post: [['工程管理（MEM）', 1.00, 6], ['工商管理（MBA，需工作经历）', 0.70, 2], ['软件工程（工程管理）', 0.62, 0]] }
    ],
    ee: [
      { id: 'chip', n: '集成电路 / 芯片设计', base: 'work',
        em: { a: 0.48, p: 0.24, s: 0.10, c: 0.18 },
        need: ['数模电', '实验', '读研'],
        why: '模拟与数字电路、半导体物理是直接先修，这个方向对学历与实验经历的要求都高。',
        job: [['数字前端设计', 1.00, 6], ['版图 / 验证工程师', 0.80, 2], ['半导体工艺与封测', 0.62, 0]],
        post: [['微电子学与固体电子学', 1.00, 6], ['集成电路工程（专硕）', 0.92, 6], ['电子科学与技术', 0.70, 2]] },
      { id: 'embed', n: '嵌入式与智能硬件', base: 'work',
        em: { a: 0.34, p: 0.40, s: 0.10, c: 0.16 },
        need: ['单片机', '项目', '调试'],
        why: '单片机、嵌入式系统与信号处理课程直接对口，是本科就业最顺的一条。',
        job: [['嵌入式软件工程师', 1.00, 6], ['硬件工程师', 0.80, 4], ['智能硬件 / 物联网方案', 0.62, 2]],
        post: [['电子信息（专硕）', 1.00, 4], ['控制科学与工程', 0.72, 0], ['仪器科学与技术', 0.58, 0]] },
      { id: 'energy', n: '新能源与电力电子', base: 'work',
        em: { a: 0.36, p: 0.32, s: 0.10, c: 0.22 },
        need: ['电力电子', '行业认知', '实习'],
        why: '电力电子、电机与自动控制是新能源链条的核心课，行业扩张期岗位增长明显。',
        job: [['电力电子研发', 1.00, 4], ['电池 / 储能系统工程师', 0.82, 2], ['新能源项目与技术支持', 0.60, 0]],
        post: [['电气工程', 1.00, 4], ['动力工程及工程热物理', 0.72, 2], ['电子信息（新能源方向）', 0.58, 0]] }
    ],
    math: [
      { id: 'teach', n: '数学教育（教师）', base: 'gov',
        em: { a: 0.44, p: 0.16, s: 0.10, c: 0.30 },
        need: ['教师资格证', '笔试', '实习'],
        why: '师范培养方案里的教育学、教材教法与教育实习直接对应教师岗，编制考试是主要关口。',
        job: [['中学数学教师（编制）', 1.00, 6], ['民办 / 国际学校数学教师', 0.70, 2], ['教培教研 / 课程研发', 0.55, 0]],
        post: [['学科教学（数学）专硕', 1.00, 6], ['数学（基础数学）', 0.78, 4], ['课程与教学论', 0.60, 2]] },
      { id: 'stat', n: '统计与数据分析', base: 'work',
        em: { a: 0.44, p: 0.26, s: 0.10, c: 0.20 },
        need: ['概率统计', '工具', '实习'],
        why: '概率论、数理统计与随机过程是统计岗的硬底子，转数据方向比纯工科更省力。',
        job: [['数据分析师', 1.00, 4], ['风控 / 精算辅助岗', 0.75, 2], ['数据运营', 0.55, -2]],
        post: [['应用统计（专硕）', 1.00, 6], ['统计学（学硕）', 0.85, 4], ['数据科学', 0.65, 0]] },
      { id: 'algo', n: '算法与运筹优化', base: 'work',
        em: { a: 0.50, p: 0.20, s: 0.10, c: 0.20 },
        need: ['建模', '编程', '读研'],
        why: '运筹、数值计算与建模能力是这个方向的入场券，通常要读研才够得着核心岗。',
        job: [['运筹 / 调度算法', 1.00, 6], ['量化研究助理', 0.70, 4], ['算法工程（数学背景）', 0.62, 0]],
        post: [['运筹学与控制论', 1.00, 8], ['计算数学', 0.82, 4], ['计算机科学与技术（算法方向）', 0.62, 0]] }
    ],
    chin: [
      { id: 'teach', n: '语文教育', base: 'gov',
        em: { a: 0.40, p: 0.16, s: 0.10, c: 0.34 },
        need: ['教师资格证', '试讲', '实习'],
        why: '师范方向的古代文学、语文课程与教学论加教育实习，直接对应教师招聘。',
        job: [['中学语文教师（编制）', 1.00, 6], ['民办学校 / 国际中文教师', 0.70, 2], ['教研 / 教材编辑', 0.55, 0]],
        post: [['学科教学（语文）专硕', 1.00, 6], ['中国现当代文学', 0.80, 4], ['课程与教学论（语文）', 0.62, 2]] },
      { id: 'gov', n: '公文与行政管理（考公）', base: 'gov',
        em: { a: 0.36, p: 0.14, s: 0.10, c: 0.40 },
        need: ['公考', '写作', '时政'],
        why: '写作、公文与政策文本处理是汉语言的核心优势，对口的公考岗位也最多。',
        job: [['公务员 / 事业单位文职', 1.00, 8], ['国企行政 / 党务', 0.78, 4], ['办公室文秘', 0.60, 0]],
        post: [['公共管理（MPA）', 1.00, 6], ['中国语言文学（学硕）', 0.75, 2], ['法律（非法学）', 0.60, 0]] },
      { id: 'media', n: '内容与新媒体', base: 'work',
        em: { a: 0.28, p: 0.34, s: 0.08, c: 0.30 },
        need: ['作品集', '平台运营', '实习'],
        why: '写作与文本能力可以迁移到内容行业，但需要作品集与平台运营经验补足。',
        job: [['内容编辑 / 新媒体运营', 1.00, 4], ['品牌文案 / 策划', 0.78, 2], ['出版 / 图书编辑', 0.62, 0]],
        post: [['新闻与传播（专硕）', 1.00, 4], ['出版（专硕）', 0.72, 2], ['中国现当代文学', 0.62, 2]] }
    ],
    eng: [
      { id: 'teach', n: '英语教育', base: 'gov',
        em: { a: 0.38, p: 0.18, s: 0.10, c: 0.34 },
        need: ['专八', '教师资格证', '试讲'],
        why: '英语教学法、二语习得与教育实习直接对应教师岗，专八与教资是硬门槛。',
        job: [['中学英语教师（编制）', 1.00, 6], ['民办 / 国际学校教师', 0.75, 2], ['少儿英语教研', 0.55, 0]],
        post: [['学科教学（英语）专硕', 1.00, 6], ['外国语言学及应用语言学', 0.80, 4], ['英语语言文学', 0.65, 2]] },
      { id: 'trade', n: '外贸与跨境电商', base: 'work',
        em: { a: 0.22, p: 0.46, s: 0.08, c: 0.24 },
        need: ['平台运营', '商务沟通', '实习'],
        why: '语言优势叠加平台运营能力，是英语专业就业面最宽的一条，起薪很大程度看业绩。',
        job: [['跨境电商运营', 1.00, 6], ['外贸业务员 / 跟单', 0.82, 4], ['海外市场专员', 0.62, 0]],
        post: [['国际商务（专硕）', 1.00, 4], ['国际贸易学', 0.72, 0], ['翻译（笔译 / 口译）', 0.58, 0]] },
      { id: 'trans', n: '翻译与本地化', base: 'work',
        em: { a: 0.38, p: 0.34, s: 0.10, c: 0.18 },
        need: ['笔译量', 'CATTI', '行业知识'],
        why: '笔译、口译与本地化课程直接对口，但纯翻译岗位在收缩，需要叠加行业知识。',
        job: [['本地化 / 技术文档', 1.00, 4], ['笔译 / 审校', 0.78, 2], ['会议口译助理', 0.55, 0]],
        post: [['翻译（MTI）', 1.00, 6], ['英语笔译 / 口译方向', 0.82, 2], ['国际传播', 0.60, 0]] }
    ],
    preschool: [
      { id: 'teach', n: '幼儿园教师与编制', base: 'gov',
        em: { a: 0.32, p: 0.28, s: 0.10, c: 0.30 },
        need: ['教师资格证', '技能', '见习'],
        why: '学前五大领域课程、琴舞画技能与见习直接对应幼儿园教师岗，编制与教资是主路径。',
        job: [['公办园教师（编制）', 1.00, 6], ['民办园 / 普惠园教师', 0.80, 2], ['幼儿园管理岗', 0.55, 0]],
        post: [['学前教育（学硕）', 1.00, 4], ['学前教育（专硕）', 0.88, 4], ['教育管理', 0.60, 0]] },
      { id: 'care', n: '早教与托育运营', base: 'work',
        em: { a: 0.20, p: 0.46, s: 0.08, c: 0.26 },
        need: ['亲子课程', '沟通', '运营'],
        why: '亲子课程、保育与机构运营能力对应托育行业，岗位多但稳定性弱于编制。',
        job: [['早教课程顾问 / 教师', 1.00, 6], ['托育机构主管', 0.72, 2], ['母婴 / 亲子活动策划', 0.55, 0]],
        post: [['学前教育（专硕，托育方向）', 1.00, 4], ['发展与教育心理学', 0.70, 0], ['社会工作（MSW）', 0.58, 0]] },
      { id: 'dev', n: '儿童内容与课程研发', base: 'work',
        em: { a: 0.30, p: 0.38, s: 0.08, c: 0.24 },
        need: ['作品', '教研', '儿童心理'],
        why: '儿童发展心理学与玩教具设计支撑课程研发，需要作品与教研经历才站得住。',
        job: [['幼教课程研发', 1.00, 4], ['童书 / 玩教具设计', 0.75, 2], ['儿童内容运营', 0.58, 0]],
        post: [['学前教育（课程与教学论）', 1.00, 4], ['教育技术学', 0.70, 0], ['设计学（儿童产品方向）', 0.55, 2]] }
    ],
    fin: [
      { id: 'acct', n: '会计与审计（事务所）', base: 'work',
        em: { a: 0.40, p: 0.34, s: 0.10, c: 0.16 },
        need: ['初级会计', 'CPA', '实习'],
        why: '中级财务会计、审计学与税法直接对应事务所与会计岗，证书是最硬的通货。',
        job: [['会计师事务所审计', 1.00, 4], ['企业会计 / 总账', 0.78, 2], ['税务师事务所', 0.60, 0]],
        post: [['会计（MPAcc）', 1.00, 6], ['审计（专硕）', 0.80, 4], ['财政学', 0.58, 0]] },
      { id: 'corp', n: '企业财务与资金管理', base: 'work',
        em: { a: 0.32, p: 0.38, s: 0.10, c: 0.20 },
        need: ['财务系统', '报表', '实习'],
        why: '财务管理、成本与管理会计课程对应企业财务岗，重流程与系统操作。',
        job: [['财务分析 / FP&A', 1.00, 4], ['资金 / 结算管理', 0.75, 2], ['成本会计', 0.60, 0]],
        post: [['工商管理（财务管理方向）', 1.00, 2], ['会计（MPAcc）', 0.85, 4], ['金融（专硕）', 0.62, 0]] },
      { id: 'bank', n: '银行与金融风控', base: 'work',
        em: { a: 0.34, p: 0.32, s: 0.10, c: 0.24 },
        need: ['证书', '院校背景', '面试'],
        why: '金融学、商业银行业务与信贷课程对应银行与风控岗，校招很看院校与证书。',
        job: [['银行管培 / 柜面', 1.00, 4], ['信贷 / 风控专员', 0.80, 2], ['证券 / 基金运营', 0.58, 0]],
        post: [['金融（MF）', 1.00, 4], ['应用经济学（金融学）', 0.82, 2], ['金融工程', 0.60, 0]] }
    ],
    design: [
      { id: 'brand', n: '品牌与平面设计', base: 'work',
        em: { a: 0.20, p: 0.50, s: 0.08, c: 0.22 },
        need: ['作品集', '版式', '软件'],
        why: '字体、版式与品牌课程直接对应平面岗，作品集的分量远大于绩点。',
        job: [['品牌 / 平面设计师', 1.00, 6], ['包装与印刷设计', 0.75, 2], ['广告公司美术指导', 0.60, 0]],
        post: [['设计学（视觉传达）', 1.00, 6], ['艺术设计（专硕）', 0.88, 6], ['传播学（视觉传播）', 0.58, 0]] },
      { id: 'ui', n: 'UI / 交互与体验设计', base: 'work',
        em: { a: 0.24, p: 0.48, s: 0.08, c: 0.20 },
        need: ['交互案例', '工具', '实习'],
        why: '界面与交互课程加上工具能力对应互联网设计岗，需要成体系的交互案例。',
        job: [['UI / 视觉设计师', 1.00, 6], ['交互 / UX 设计师', 0.80, 4], ['设计系统 / 组件库维护', 0.58, 0]],
        post: [['设计学（交互设计）', 1.00, 6], ['艺术设计（数字媒体）', 0.85, 4], ['工业设计工程', 0.62, 0]] },
      { id: 'studio', n: '自由职业与工作室', base: 'flex',
        em: { a: 0.14, p: 0.44, s: 0.08, c: 0.34 },
        need: ['个人风格', '客户资源', '接单'],
        why: '插画、接单与个人品牌是这个专业的传统出口，收入波动大，靠客户与作品慢慢积累。',
        job: [['插画 / 独立设计接单', 1.00, 6], ['个人工作室 / 主理人', 0.78, 4], ['电商视觉外包', 0.60, 0]],
        post: [['美术学（插画方向）', 1.00, 0], ['艺术设计（专硕）', 0.82, 4], ['艺术管理', 0.58, 0]] }
    ]
  };
  function dirsOf(mid) { return DIRS[mid] || DIRS.cs; }
  function dirOf(mid, did) {
    var L = dirsOf(mid);
    for (var i = 0; i < L.length; i++) if (L[i].id === did) return L[i];
    return L[0];
  }

  /* 已挂科、尚未通过的专业基础课：由「累计挂科门次」填充进重修池。
     这些课的学分不在已修 109 之内，重修通过后才会计入总学分与必修学分。 */
  var FAILPOOL = [
    { id: 'f1', n: '高等数学（下）', c: 4, d: 0.64 },
    { id: 'f2', n: '线性代数', c: 3, d: 0.55 },
    { id: 'f3', n: '大学物理', c: 3, d: 0.60 },
    { id: 'f4', n: '概率论与数理统计', c: 3, d: 0.62 },
    { id: 'f5', n: '离散数学', c: 3, d: 0.52 },
    { id: 'f6', n: '电路与电子技术', c: 3, d: 0.66 },
    { id: 'f7', n: '大学英语（三）', c: 3, d: 0.45 },
    { id: 'f8', n: '计算机组成原理', c: 4, d: 0.60 },
    { id: 'f9', n: '面向对象程序设计', c: 3, d: 0.55 },
    { id: 'f10', n: '马克思主义基本原理', c: 3, d: 0.38 },
    { id: 'f11', n: '信号与系统', c: 3, d: 0.63 }
  ];
  var REQIDS = {};
  REQ.forEach(function (c) { REQIDS[c.id] = 1; });
  FAILPOOL.forEach(function (c) { REQIDS[c.id] = 1; });
  function isReqCourse(c) { return !!REQIDS[c.id]; }

  /* ---------------- 状态 ---------------- */
  var KEY = 'zy_grad_v1';
  var ST = null;

  function defaults() {
    return {
      tab: 'result',
      active: 'A',
      seed: 20261118,
      runs: 300,
      base: {
        majorId: 'cs', dirId: 'ai', grade: 2023, gradYear: 2027,
        /* fails = 数据结构之外的其他挂科门数；默认 1 门，加上待重修的数据结构即起点 2 门 */
        gpa: 3.21, fails: 1,
        dsPassed: false, cet4: false, fitness: 48, practice: 4
      },
      scen: {
        A: { name: '现状节奏', load: 20, retake: 'next', summer: false, thesis: 'early', focus: 'balanced', internship: false, elec: 'easy', hours: 20, consistency: 0.65, passBase: 'neutral', market: 'normal', disruption: 0.10, mentor: 'normal' },
        B: { name: '稳毕业', load: 20, retake: 'next', summer: true, thesis: 'early', focus: 'balanced', internship: true, elec: 'easy', hours: 30, consistency: 0.90, passBase: 'neutral', market: 'normal', disruption: 0.04, mentor: 'good' },
        C: { name: '冲就业', load: 24, retake: 'late', summer: false, thesis: 'early', focus: 'job', internship: true, elec: 'hard', hours: 17, consistency: 0.50, passBase: 'neutral', market: 'good', disruption: 0.12, mentor: 'normal' }
      },
      records: [],
      replay: { i: 0, playing: false, pick: null }
    };
  }

  function load() {
    var d = defaults();
    try {
      var raw = localStorage.getItem(KEY);
      if (!raw) return d;
      var o = JSON.parse(raw);
      if (!o || typeof o !== 'object') return d;
      d.tab = o.tab === 'compare' || o.tab === 'records' ? o.tab : 'result';
      d.active = o.scen && o.scen[o.active] ? o.active : 'A';
      if (o.seed) d.seed = +o.seed || d.seed;
      if (o.base) for (var k in d.base) if (typeof o.base[k] !== 'undefined') d.base[k] = o.base[k];
      /* v1 的「累计挂科」是含数据结构的合计数，v2 起改为「不含数据结构」的独立字段。
         旧存档按 dsPassed 回退一门，保证起点合计不变，也不会把用户填的 0 变成 1。 */
      if (o.v !== 2) {
        var mig = function (b) {
          if (!b) return;
          b.fails = clamp(Math.round(+b.fails || 0) - (b.dsPassed ? 0 : 1), 0, 12);
        };
        mig(d.base);
        if (Array.isArray(o.records)) o.records.forEach(function (r) { mig(r.base); });
        /* 立刻回写版本号：load() 每次进路由都会跑，不回写会被重复迁移，门数一路被减到 0。
           注意要写迁移后的 d.base，而不是原始 o.base。 */
        o.v = 2;
        o.base = d.base;
        try { localStorage.setItem(KEY, JSON.stringify(o)); } catch (e2) { }
      }
      if (!MMAP[d.base.majorId]) d.base.majorId = 'cs';
      /* 兴趣方向必须属于当前专业：换过专业、或旧存档里没有这一项时，落回该专业的第一个方向 */
      d.base.dirId = dirOf(d.base.majorId, d.base.dirId).id;
      d.base.grade = normGrade(d.base.grade);
      d.base.gradYear = normGradYear(d.base.gradYear, d.base.grade);
      d.base.gpa = clamp(+d.base.gpa || 3.21, 1, 4);
      d.base.fails = clamp(Math.round(+d.base.fails || 0), 0, 12);
      ['A', 'B', 'C'].forEach(function (id) {
        if (o.scen && o.scen[id]) for (var kk in d.scen[id]) if (typeof o.scen[id][kk] !== 'undefined') d.scen[id][kk] = o.scen[id][kk];
      });
      if (Array.isArray(o.records)) d.records = o.records.slice(0, 12);
      return d;
    } catch (e) { return d; }
  }
  function save() {
    try {
      localStorage.setItem(KEY, JSON.stringify({
        v: 2, tab: ST.tab, active: ST.active, seed: ST.seed, base: ST.base,
        scen: ST.scen, records: ST.records
      }));
    } catch (e) { }
  }

  /* ---------------- 伪随机：可复现 ---------------- */
  function hashSeed(str, base) {
    var h = (base >>> 0) || 1;
    for (var i = 0; i < str.length; i++) h = Math.imul(h ^ str.charCodeAt(i), 16777619);
    h ^= h >>> 13; h = Math.imul(h, 2246822507); h ^= h >>> 16;
    return h >>> 0;
  }
  function rngOf(seed) {
    var a = seed >>> 0;
    return function () {
      a = (a + 0x6D2B79F5) | 0;
      var t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  /* ---------------- 学业基线 ---------------- */
  var GRADE_MIN = 2021, GRADE_MAX = 2026;
  function normGrade(v) {
    var g = Math.round(+v);
    if (!isFinite(g)) return 2023;
    return clamp(g, GRADE_MIN, GRADE_MAX);
  }
  /* 预计毕业年份：最早可提前 1 年，最晚不超过最长学习年限（入学 + 6 年） */
  function normGradYear(v, grade) {
    var y = Math.round(+v);
    if (!isFinite(y)) y = grade + 4;
    return clamp(y, grade + 3, grade + 6);
  }
  /* 第 t 学期对应的毕业年份（秋季学期在当年，春季学期在次年） */
  function yearOfTerm(t, grade) {
    return grade + Math.floor((t - 1) / 2) + (t % 2 === 0 ? 1 : 0);
  }

  function profile() {
    var b = ST.base;
    var M = majorOf(b.majorId);
    var D = dirOf(M.id, b.dirId);
    /* 规则 R1：用户填写的门数原样保留，只做 0–12 的整数夹紧，绝不与数据结构开关求 max。
       以前写成 Math.max(输入, dsF) 会把用户填的 0 悄悄改成 1，
       「不挂科」在进入模型的第一个环节就被覆盖掉了。 */
    var failsOwn = clamp(Math.round(+b.fails || 0), 0, 12);
    /* 数据结构是否占一门，只由开关决定；两者分开计数，互不覆盖 */
    var dsFail = b.dsPassed ? 0 : 1;
    return {
      majorId: M.id, majorName: M.n, majorHard: M.hard, majorW: M.w,
      dirId: D.id, dirName: D.n,
      grade: normGrade(b.grade), gradYear: normGradYear(b.gradYear, normGrade(b.grade)),
      fails: failsOwn,               // 用户填写的「其他课程」挂科门数（原样）
      dsFail: dsFail,                // 数据结构贡献的 0 / 1 门
      failsBase: failsOwn + dsFail,  // 起点合计，仅用于展示与初值，不回写输入
      credits: 109 + (b.dsPassed ? 4 : 0),
      requiredDone: 95 + (b.dsPassed ? 4 : 0),
      majorElec: 8,
      genElec: 6,
      practice: b.practice,
      gpa: clamp(+b.gpa || 3.21, 1, 4),
      cet4: !!b.cet4,
      fitness: b.fitness,
      dsPassed: !!b.dsPassed
    };
  }

  /* ---------------- 单科通过概率 ---------------- */
  var PASS_ADJ = { opt: 0.38, neutral: 0, cons: -0.34 };
  function courseP(c, st, sc, P, load, retake, disrupted) {
    /* 专业难度偏移：同难度课程在课业更重的专业里略微更难通过 */
    var p0 = clamp(1.05 - 0.40 * (c.d + (P.majorHard || 0)), 0.06, 0.97);
    var z = Math.log(p0 / (1 - p0));
    z += (sc.hours - 20) * 0.075;              // 每周课外投入
    z += (st.gpa - 3.0) * 0.75;                // 既有学业基础
    z += (sc.consistency - 0.62) * 0.55;       // 投入持续性
    if (retake) z += 0.72;                     // 重修：学过一遍
    z += PASS_ADJ[sc.passBase] || 0;           // 假设：评分尺度
    z -= Math.max(0, load - 20) * 0.095;       // 单学期负荷（超 20 学分开始惩罚）
    if (disrupted) z -= 0.85;                  // 该学期突发中断
    if (sc.summer) z -= 0.06;                  // 暑期小学期挤占精力
    return clamp(1 / (1 + Math.exp(-z)), 0.02, 0.985);
  }

  function thesisP(st, sc, P, sameTerm) {
    var p = 0.68 + (sc.hours - 20) * 0.006 + (st.gpa - 3) * 0.10;
    p += { good: 0.10, normal: 0, weak: -0.12 }[sc.mentor] || 0;
    if (sc.focus === 'job') p -= 0.10;
    if (sc.internship && sc.thesis === 'early') p -= 0.06;
    if (st.thesisTry > 0) p += 0.16;
    if (sameTerm) p *= 0.70;
    return clamp(p, 0.12, 0.96);
  }

  /* ---------------- 组课 ---------------- */
  function buildPlan(st, sc, P, t) {
    var plan = [], load = 0;
    // 暑期小学期：第 7 学期前的一个短学期，可多修约 5 学分
    var tgt = sc.load + (sc.summer && t === 7 ? 5 : 0);
    var has = function (c) { return st.passed[c.id] || st.fails.some(function (f) { return f.id === c.id; }); };
    var newReq = REQ.filter(function (c) { return !has(c); });
    var retakes = st.fails.slice();
    var queue = [];

    if (sc.retake === 'clear') {
      if (t >= RULES.normal) queue = retakes.map(function (c) { return { c: c, rt: 1, clr: 1 }; });
      queue = queue.concat(newReq.map(function (c) { return { c: c }; }));
    } else if (sc.retake === 'late') {
      queue = newReq.map(function (c) { return { c: c }; }).concat(retakes.map(function (c) { return { c: c, rt: 1 }; }));
    } else {
      queue = retakes.map(function (c) { return { c: c, rt: 1 }; }).concat(newReq.map(function (c) { return { c: c }; }));
    }

    for (var i = 0; i < queue.length; i++) {
      var it = queue[i];
      if (plan.length && load + it.c.c > tgt + 2) continue;  // 排不下，留到下期
      plan.push(it); load += it.c.c;
    }

    // 专业选修补位
    var needMaj = RULES.majorElec - st.maj;
    if (needMaj > 0) {
      var added = 0;
      var pool = MAJ.filter(function (c) { return !has(c); }).sort(function (a, b) {
        return sc.elec === 'hard' ? b.d - a.d : a.d - b.d;
      });
      for (var j = 0; j < pool.length; j++) {
        if (added >= needMaj) break;
        if (load + pool[j].c > tgt) break;
        plan.push({ c: pool[j] }); load += pool[j].c; added += pool[j].c;
      }
    }
    // 通识选修补位
    var needGen = RULES.genElec - st.gen;
    if (needGen > 0) {
      var added2 = 0;
      var pool2 = GEN.filter(function (c) { return !has(c); }).sort(function (a, b) {
        return sc.elec === 'hard' ? b.d - a.d : a.d - b.d;
      });
      for (var k = 0; k < pool2.length; k++) {
        if (added2 >= needGen) break;
        if (load + pool2[k].c > tgt) break;
        plan.push({ c: pool2[k] }); load += pool2[k].c; added2 += pool2[k].c;
      }
    }
    return { plan: plan, load: load };
  }

  function isGrad(st) {
    return st.credits >= RULES.credits && st.req >= RULES.required &&
      st.maj >= RULES.majorElec && st.gen >= RULES.genElec &&
      st.prac >= RULES.practice && st.thesisDone;
  }

  /* ---------------- 出口抽样 ---------------- */
  var EXITS = ['保研（推免）', '考研上岸', '大厂 / 头部企业', '中厂 / 成长型企业', '中小企业', '考公 / 事业单位', '创业 / 自由职业', '待业 / 慢就业'];
  var ECM = { '保研（推免）': '#1F4D3F', '考研上岸': '#2E6B57', '大厂 / 头部企业': '#2F6FA8', '中厂 / 成长型企业': '#5B8FBF', '中小企业': '#9AB4C9', '考公 / 事业单位': '#9A6B2F', '创业 / 自由职业': '#7A4A6E', '待业 / 慢就业': '#B4AEA4' };
  var W = function (o) { var r = {}; EXITS.forEach(function (k) { r[k] = Math.max(0, o[k] || 0); }); return r; };

  function exitOf(st, sc, P, onTime, rng) {
    var g = st.gpa;
    var mkt = { good: 0.10, normal: 0, tight: -0.10 }[sc.market] || 0;
    var pen = onTime ? 0 : 0.12;
    var top = (g >= 3.55 && st.failsTotal === 0 && onTime);
    var w;

    if (sc.focus === 'postgrad') {
      w = W({
        '保研（推免）': top ? 0.45 : 0.02,
        '考研上岸': clamp(0.26 + (g - 3) * 0.20 + (sc.hours - 18) * 0.007 - pen, 0.05, 0.62),
        '大厂 / 头部企业': clamp(0.06 + (st.internDone ? 0.06 : 0) + mkt, 0.01, 0.3),
        '中厂 / 成长型企业': clamp(0.16 + mkt * 0.4, 0.05, 0.35),
        '中小企业': 0.12, '考公 / 事业单位': 0.10,
        '创业 / 自由职业': 0.03, '待业 / 慢就业': clamp(0.10 - mkt * 0.5, 0.02, 0.3)
      });
    } else if (sc.focus === 'job') {
      w = W({
        '保研（推免）': top ? 0.18 : 0,
        '考研上岸': 0.05,
        '大厂 / 头部企业': clamp(0.10 + (st.internDone ? 0.21 : 0) + (g - 3) * 0.09 + mkt, 0.02, 0.55),
        '中厂 / 成长型企业': clamp(0.30 + (g - 3) * 0.08 + mkt * 0.5, 0.10, 0.60),
        '中小企业': 0.24, '考公 / 事业单位': 0.09,
        '创业 / 自由职业': 0.04,
        '待业 / 慢就业': clamp(0.13 - mkt * 0.8 + pen, 0.02, 0.34)
      });
    } else if (sc.focus === 'civil') {
      w = W({
        '保研（推免）': top ? 0.10 : 0,
        '考研上岸': 0.09,
        '大厂 / 头部企业': 0.06,
        '中厂 / 成长型企业': 0.16,
        '中小企业': 0.20,
        '考公 / 事业单位': clamp(0.22 + (sc.hours - 18) * 0.010 - pen, 0.08, 0.50),
        '创业 / 自由职业': 0.03,
        '待业 / 慢就业': clamp(0.15 - mkt * 0.4 + pen, 0.03, 0.34)
      });
    } else if (sc.focus === 'startup') {
      w = W({
        '保研（推免）': 0, '考研上岸': 0.05,
        '大厂 / 头部企业': 0.06, '中厂 / 成长型企业': 0.18, '中小企业': 0.24,
        '考公 / 事业单位': 0.07,
        '创业 / 自由职业': clamp(0.24 + mkt * 0.5, 0.08, 0.5),
        '待业 / 慢就业': clamp(0.18 - mkt * 0.5 + pen, 0.03, 0.36)
      });
    } else {
      w = W({
        '保研（推免）': top ? 0.28 : 0,
        '考研上岸': clamp(0.14 + (g - 3) * 0.12 - pen, 0.04, 0.40),
        '大厂 / 头部企业': clamp(0.09 + (st.internDone ? 0.10 : 0) + (g - 3) * 0.08 + mkt, 0.02, 0.42),
        '中厂 / 成长型企业': clamp(0.27 + (g - 3) * 0.06 + mkt * 0.5, 0.10, 0.52),
        '中小企业': 0.22, '考公 / 事业单位': 0.12,
        '创业 / 自由职业': 0.04,
        '待业 / 慢就业': clamp(0.11 - mkt * 0.6 + pen, 0.02, 0.30)
      });
    }
    w = majorWeighted(w, P);
    var tot = sum(EXITS.map(function (k) { return w[k]; })) || 1;
    var r = rng() * tot, acc = 0;
    for (var i = 0; i < EXITS.length; i++) { acc += w[EXITS[i]]; if (r <= acc) return EXITS[i]; }
    return '中小企业';
  }
  /* 专业对出口的修正：只改相对权重，不改变「已毕业」这个前提 */
  function majorWeighted(w, P) {
    var mw = P.majorW || {}, o = {};
    EXITS.forEach(function (k) { o[k] = w[k] * (mw[k] == null ? 1 : mw[k]); });
    return o;
  }

  /* ---------------- 单次推演 ---------------- */
  function runOne(P, sc, rng, idx) {
    var st = {
      credits: P.credits, req: P.requiredDone, maj: P.majorElec, gen: P.genElec, prac: P.practice,
      gpaSum: P.gpa * P.credits, gpaW: P.credits, gpa: P.gpa,
      cet4: P.cet4, fit: P.fitness,
      passed: {}, fails: [], failEvents: 0, failsBase: P.failsBase,
      failsTotal: P.failsBase,
      thesisStart: 0, thesisTry: 0, thesisDone: false, internDone: false,
      terms: [], gradTerm: 0, degree: false, lastTerm: 5
    };
    /* 规则 R3：重修池 = 数据结构（若未过）+ 用户填写的其他挂科，按固定顺序取前 N 门。
       填 0 门且数据结构已通过时，池子为空 —— 不再凭空塞进一门。 */
    if (!P.dsPassed) st.fails.push(CMAP.ds); else st.passed.ds = 1;
    for (var q = 0; q < (P.fails || 0) && q < FAILPOOL.length; q++) st.fails.push(FAILPOOL[q]);

    for (var t = 6; t <= RULES.max; t++) {
      var rec = { t: t, courses: [], events: [], startCredits: st.credits, disc: false };
      var disrupted = rng() < sc.disruption;
      rec.disc = disrupted;

      /* 1. 组课 */
      var bp = buildPlan(st, sc, P, t);
      var load = bp.load;

      /* 2. 逐门判定 */
      for (var i = 0; i < bp.plan.length; i++) {
        var it = bp.plan[i], c = it.c;
        var p = courseP(c, st, sc, P, load, !!it.rt, disrupted);
        var ok = rng() < p;
        // 补考：不占用下学期课位，但通过率低于正常修读，绩点按 60-65 分计
        var mk = false;
        if (!ok) {
          var pmk = clamp(0.44 + (sc.hours - 20) * 0.008 + (PASS_ADJ[sc.passBase] || 0) * 0.6
            + (it.rt ? 0.10 : 0), 0.16, 0.74);
          mk = rng() < pmk;
        }
        rec.courses.push({ id: c.id, n: c.n, c: c.c, ok: ok, mk: mk, p: p, rt: !!it.rt, clr: !!it.clr });
        /* 规则 R4：起点门数与推演新增分开记。起点 P.failsBase 只会被算一次，
           这里只累加「本次推演期间新挂掉的那一次」，同一门课重修再挂算新的一次（门次语义）。 */
        if (!ok) { st.failEvents++; st.failsTotal++; }
        if (ok || mk) {
          st.credits += c.c;
          if (isReqCourse(c)) st.req += c.c;
          if (c.id.charAt(0) === 'm') st.maj += c.c;
          if (c.id.charAt(0) === 'g') st.gen += c.c;
          st.passed[c.id] = 1;
          st.fails = st.fails.filter(function (f) { return f.id !== c.id; });
          var gp = ok
            ? clamp(2.15 + (1 - c.d) * 1.65 + (sc.hours - 20) * 0.022 + (rng() - 0.5) * 0.7, 1, 4)
            : clamp(1.0 + rng() * 0.3, 1, 1.3);
          st.gpaSum += c.c * gp; st.gpaW += c.c;
        } else {
          /* 规则 R5：同一门课在池中只保留一条，否则重修会被重复排课、重复占学分 */
          if (!st.fails.some(function (f) { return f.id === c.id; })) st.fails.push(c);
          st.gpaW += c.c; // 挂科按 0 绩点计入，拉低平均绩点
        }
      }
      st.gpa = st.gpaW ? st.gpaSum / st.gpaW : P.gpa;

      /* 3. 里程碑：四级 / 体测 / 实践 / 实习 */
      if (!st.cet4) {
        var pc = clamp(0.38 + (sc.hours - 20) * 0.014 + (st.gpa - 3) * 0.16 + (sc.consistency - 0.62) * 0.20, 0.12, 0.92);
        if (rng() < pc) { st.cet4 = true; rec.events.push({ k: 'CET-4 通过（≥425）', v: 'good' }); }
      }
      if (st.fit < RULES.fitness && rng() < 0.72) {
        st.fit = 56; rec.events.push({ k: '体测补测达标', v: 'good' });
      }
      if (st.prac < RULES.practice) {
        if (sc.internship && !st.internDone) {
          if (rng() < 0.86) { st.internDone = true; st.prac = Math.min(6, st.prac + 2); rec.events.push({ k: '暑期实习完成 +2 实践学分', v: 'good' }); }
        } else if (rng() < (0.28 + (sc.hours - 16) * 0.012)) {
          st.prac = Math.min(6, st.prac + 2); rec.events.push({ k: '竞赛 / 项目 +2 实践学分', v: 'good' });
        }
      }

      /* 4. 毕业设计：开题 → 答辩 */
      var startTerm = sc.thesis === 'early' ? 7 : 8;
      if (!st.thesisDone && !st.thesisStart && t >= startTerm) {
        st.thesisStart = t;
        rec.events.push({ k: '毕业设计开题', v: '' });
      }
      if (!st.thesisDone && st.thesisStart && t >= st.thesisStart) {
        var sameTerm = (t === st.thesisStart);
        if (!sameTerm) {
        if (st.credits < RULES.defense) {
          rec.events.push({ k: '已修学分未达 ' + RULES.defense + '，答辩延后', v: 'bad' });
        } else {
          st.thesisTry++;
          var pt = thesisP(st, sc, P, sameTerm);
          if (rng() < pt) {
            st.thesisDone = true; st.credits += RULES.thesis;
            rec.events.push({ k: '毕设答辩通过 +' + RULES.thesis + ' 学分', v: 'good' });
          } else {
            rec.events.push({ k: sameTerm ? '赶答辩未通过，延期一学期' : '答辩未通过，延期一学期', v: 'bad' });
          }
        }
        }
      }

      rec.endCredits = st.credits;
      rec.gpa = st.gpa;
      rec.load = load;
      st.terms.push(rec);
      st.lastTerm = t;

      if (isGrad(st)) { st.gradTerm = t; break; }
    }

    st.degree = st.gradTerm > 0 && st.cet4 && st.fit >= RULES.fitness && st.gpa >= RULES.gpaDegree;
    var onTime = st.gradTerm > 0 && st.gradTerm <= RULES.normal;
    st.exit = st.gradTerm > 0 ? exitOf(st, sc, P, onTime, rng) : '待业 / 慢就业';
    st.idx = idx;

    return {
      idx: idx,
      gradTerm: st.gradTerm,
      degree: st.degree,
      credits: st.credits,
      req: st.req, maj: st.maj, gen: st.gen, prac: st.prac,
      cet4: st.cet4, fit: st.fit, gpa: st.gpa,
      thesisDone: st.thesisDone, failsTotal: st.failsTotal,
      failsBase: st.failsBase, failEvents: st.failEvents,
      internDone: st.internDone,
      exit: st.exit,
      terms: st.terms,
      lastTerm: st.lastTerm
    };
  }

  /* ---------------- 路径标签 ---------------- */
  var PATHS = ['按期 · 一次通过 · 双证', '按期 · 补修后 · 双证', '按期 · 仅毕业证（无学位）', '延毕 · 双证', '延毕 · 仅毕业证', '未在最长年限内毕业'];
  var PATH_COLOR = ['#1F4D3F', '#5E8F79', '#C9A96E', '#2F6FA8', '#8FA9BF', '#C9C3B8'];

  function pathLabel(r) {
    if (!r.gradTerm) return PATHS[5];
    var onT = r.gradTerm <= RULES.normal;
    if (r.degree) return onT ? (r.failsTotal ? PATHS[1] : PATHS[0]) : PATHS[3];
    return onT ? PATHS[2] : PATHS[4];
  }

  /* ---------------- 聚合 ---------------- */
  function sim(P, sc, n, seed, salt, fixed) {
    // fixed=true 时只按 salt 定流：敏感性分析里各变体共用同一串随机数（共同随机数法），
    // 差异才不会被抽样噪声淹没。
    var key = fixed ? salt : (salt + '|' + [sc.load, sc.retake, sc.summer, sc.thesis, sc.focus, sc.internship, sc.elec,
      sc.hours, sc.consistency, sc.passBase, sc.market, sc.disruption, sc.mentor].join(','));
    var rng = rngOf(hashSeed(key, seed));
    var runs = [];
    for (var i = 0; i < n; i++) runs.push(runOne(P, sc, rng, i));
    return summarize(runs, P, sc);
  }

  function summarize(runs, P, sc) {
    var n = runs.length;
    var grad = runs.filter(function (r) { return r.gradTerm > 0; });
    var deg = runs.filter(function (r) { return r.degree; });
    var onTime = grad.filter(function (r) { return r.gradTerm <= 8; });
    var onTimeDeg = runs.filter(function (r) { return r.degree && r.gradTerm > 0 && r.gradTerm <= 8; });
    var delay = grad.filter(function (r) { return r.gradTerm > 8; });

    var terms = grad.map(function (r) { return r.gradTerm; });
    var hist = { 8: 0, 9: 0, 10: 0, 11: 0, 12: 0, none: n - grad.length };
    terms.forEach(function (t) { if (hist[t] != null) hist[t]++; else if (t > 12) hist.none++; });

    var paths = {};
    PATHS.forEach(function (p) { paths[p] = 0; });
    runs.forEach(function (r) { paths[pathLabel(r)]++; });

    var exits = {};
    EXITS.forEach(function (k) { exits[k] = 0; });
    grad.forEach(function (r) { exits[r.exit]++; });

    var cons = {
      credits: runs.filter(function (r) { return r.credits >= RULES.credits; }).length / n,
      req: runs.filter(function (r) { return r.req >= RULES.required; }).length / n,
      maj: runs.filter(function (r) { return r.maj >= RULES.majorElec; }).length / n,
      gen: runs.filter(function (r) { return r.gen >= RULES.genElec; }).length / n,
      prac: runs.filter(function (r) { return r.prac >= RULES.practice; }).length / n,
      thesis: runs.filter(function (r) { return r.thesisDone; }).length / n,
      cet4: runs.filter(function (r) { return r.cet4; }).length / n,
      fit: runs.filter(function (r) { return r.fit >= RULES.fitness; }).length / n,
      gpa: runs.filter(function (r) { return r.gpa >= RULES.gpaDegree; }).length / n
    };

    // 学分累积曲线（按学期取中位）
    var curve = [];
    for (var t = 6; t <= 12; t++) {
      var at = runs.filter(function (r) { return r.terms.length >= t - 5; })
        .map(function (r) { return r.terms[t - 6].endCredits; });
      if (!at.length) break;
      curve.push({ t: t, v: med(at) });
    }

    // 代表性样本：中位毕业学期 + 贴近中位挂科次数 + 学分最接近要求
    var pool = grad.length ? grad : runs;
    var medT = pool.length ? med(pool.map(function (r) { return r.gradTerm || 99; })) : 0;
    var cands = pool.filter(function (r) { return (r.gradTerm || 99) === medT; });
    if (!cands.length) cands = pool;
    /* 代表性样本：先贴近挂科次数的中位，再让学分接近毕业要求。
       只按学分挑会挑到「挂了又补回来」的极端样本，读起来像系统在硬塞挂科。 */
    var medEv = med(runs.map(function (r) { return r.failEvents; })) || 0;
    cands.sort(function (a, b) {
      var da = Math.abs(a.failEvents - medEv), db = Math.abs(b.failEvents - medEv);
      if (da !== db) return da - db;
      return Math.abs(a.credits - RULES.credits) - Math.abs(b.credits - RULES.credits);
    });
    var rep = cands[0] || runs[0];

    /* 供「过程回放」切换的另外两条轨迹：
       zero  —— 推演期间一次都没挂过的样本（起点 0 门时即「全程零挂科」）
       delay —— 中位之后才毕业的样本（看延毕是怎么拖出来的）
       找不到就置空，界面上不出现对应按钮。 */
    var zeroS = runs.filter(function (r) { return r.failEvents === 0; })
      .sort(function (a, b) { return (b.gradTerm ? 1 : 0) - (a.gradTerm ? 1 : 0); })[0] || null;
    var delayS = runs.filter(function (r) { return r.gradTerm > RULES.normal; })[0] || null;

    return {
      n: n, sc: sc,
      gradP: grad.length / n,
      degreeP: deg.length / n,
      onTimeP: onTime.length / n,
      onTimeDegreeP: onTimeDeg.length / n,
      delayP: delay.length / n,
      noneP: (n - grad.length) / n,
      medTerm: medT,
      termLo: terms.length ? quant(terms, 0.1) : 0,
      termHi: terms.length ? quant(terms, 0.9) : 0,
      hist: hist,
      paths: paths,
      exits: exits,
      cons: cons,
      curve: curve,
      medCredits: med(runs.map(function (r) { return r.credits; })),
      medFails: med(runs.map(function (r) { return r.failsTotal; })),
      medEvents: med(runs.map(function (r) { return r.failEvents; })),
      /* 推演期间完全没有新增挂科的样本占比：起点 0 门时，这就是「全程零挂科」的概率 */
      zeroNewP: runs.filter(function (r) { return r.failEvents === 0; }).length / n,
      medGpa: med(runs.map(function (r) { return r.gpa; })),
      degreesOfGrad: grad.length ? deg.length / grad.length : 0,
      rep: rep,
      samples: { rep: rep, zero: zeroS, delay: delayS },
      gradN: grad.length
    };
  }

  /* ---------------- 敏感性 ---------------- */
  function sensitive(P, sc, seed) {
    var base = sim(P, sc, 150, seed, 'S', true).gradP;
    var V = [
      ['每周投入 −8 小时', Object.assign({}, sc, { hours: Math.max(8, sc.hours - 8) })],
      ['每周投入 +8 小时', Object.assign({}, sc, { hours: Math.min(45, sc.hours + 8) })],
      ['评分尺度转保守', Object.assign({}, sc, { passBase: 'cons' })],
      ['就业市场收紧', Object.assign({}, sc, { market: 'tight' })],
      ['中断风险 +15%', Object.assign({}, sc, { disruption: Math.min(0.5, sc.disruption + 0.15) })],
      ['导师匹配偏弱', Object.assign({}, sc, { mentor: 'weak' })],
      ['负荷 +4 学分', Object.assign({}, sc, { load: Math.min(28, sc.load + 4) })],
      ['负荷 −4 学分', Object.assign({}, sc, { load: Math.max(12, sc.load - 4) })],
      ['改「先修新课」', Object.assign({}, sc, { retake: 'late' })],
      ['参加暑期小学期', Object.assign({}, sc, { summer: true })]
    ];
    return V.map(function (v) {
      var r = sim(P, v[1], 150, seed, 'S', true);
      return { n: v[0], d: (r.gradP - base) * 100 };
    }).sort(function (a, b) { return Math.abs(b.d) - Math.abs(a.d); });
  }

  /* ---------------- 计算与缓存 ---------------- */
  var CACHE = { key: '', res: null };
  function computeAll() {
    var P = profile();
    var key = ST.active + '|' + ST.seed + '|' + JSON.stringify(P) + '|' + JSON.stringify(ST.scen);
    if (CACHE.key !== key) CACHE = { key: key, res: {} };
    var res = CACHE.res;
    if (!res[ST.active]) res[ST.active] = sim(P, ST.scen[ST.active], ST.runs, ST.seed, ST.active);
    if (!res.sens) res.sens = sensitive(P, ST.scen[ST.active], ST.seed);
    return res;
  }
  // 对比页需要另外两套方案：按需补算，切换参数时不必全量重跑
  function ensureAll(res) {
    var P = profile();
    ['A', 'B', 'C'].forEach(function (id) {
      if (!res[id]) res[id] = sim(P, ST.scen[id], ST.runs, ST.seed, id);
    });
    return res;
  }

  /* ---------------- 参数字段定义 ---------------- */
  var FIELDS = [
    { g: 'strat', k: 'load', t: '每学期选课负荷', type: 'range', min: 12, max: 28, step: 1, unit: ' 学分', hint: '超过 22 学分后，单科通过率随负荷下降' },
    { g: 'strat', k: 'retake', t: '挂科处理', type: 'seg', opts: [['next', '立即重修'], ['late', '先修新课'], ['clear', '只参加清考']], hint: '清考只有一次机会，通过概率低于重修' },
    { g: 'strat', k: 'elec', t: '选课取向', type: 'seg', opts: [['easy', '稳妥（低难度）'], ['hard', '硬核（高难度）']], hint: '硬核选修拉高能力上限，也拉高挂科与绩点波动' },
    { g: 'strat', k: 'summer', t: '暑期小学期', type: 'seg', opts: [[false, '不参加'], [true, '参加']], hint: '多出约 6 学分容量，但压缩复习时间' },
    { g: 'strat', k: 'thesis', t: '毕业设计节奏', type: 'seg', opts: [['early', '第 7 学期开题'], ['late', '第 8 学期开题']], hint: '第 8 学期开题只能同学期赶答辩，通过率打折' },
    { g: 'strat', k: 'internship', t: '暑期实习', type: 'seg', opts: [[false, '不参加'], [true, '参加']], hint: '补实践学分、提升就业出口，占用毕设精力' },
    { g: 'strat', k: 'focus', t: '毕业去向侧重', type: 'seg', opts: [['balanced', '均衡'], ['job', '就业'], ['postgrad', '考研'], ['civil', '考公'], ['startup', '创业']], hint: '决定出口分布的权重，也会反过来影响学业投入' },

    { g: 'effort', k: 'hours', t: '每周课外投入', type: 'range', min: 8, max: 45, step: 1, unit: ' 小时', hint: '自习、作业、实验、备考的合计时间' },
    { g: 'effort', k: 'consistency', t: '投入持续性', type: 'range', min: 0.3, max: 1, step: 0.05, unit: '', fmt: 'pct', hint: '三天打鱼两天晒网会放大成绩波动' },

    { g: 'assume', k: 'passBase', t: '评分尺度假设', type: 'seg', opts: [['opt', '宽松'], ['neutral', '中性'], ['cons', '偏严']], hint: '同一份卷子在不同年份的给分松紧' },
    { g: 'assume', k: 'market', t: '就业市场假设', type: 'seg', opts: [['good', '景气'], ['normal', '平稳'], ['tight', '收紧']], hint: '影响就业类出口的权重' },
    { g: 'assume', k: 'disruption', t: '中断风险', type: 'range', min: 0, max: 0.3, step: 0.05, unit: '', fmt: 'pct', hint: '每学期发生疾病、家庭变故等导致状态下滑的概率' },
    { g: 'assume', k: 'mentor', t: '毕设导师匹配', type: 'seg', opts: [['good', '契合'], ['normal', '一般'], ['weak', '偏弱']], hint: '导师方向与选题的匹配度' }
  ];
  var GRP = [['strat', '策略', '选择'], ['effort', '努力', '投入'], ['assume', '假设', '外部']];

  function fieldVal(k, v) {
    var f = null;
    for (var i = 0; i < FIELDS.length; i++) if (FIELDS[i].k === k) f = FIELDS[i];
    if (!f) return String(v);
    if (f.type === 'seg') {
      for (var j = 0; j < f.opts.length; j++) if (String(f.opts[j][0]) === String(v)) return f.opts[j][1];
      return String(v);
    }
    if (f.fmt === 'pct') return Math.round(v * 100) + '%';
    return v + (f.unit || '');
  }

  /* ---------------- 图表 ---------------- */
  function histSVG(h, n) {
    var keys = [['8', '第8学期'], ['9', '第9学期'], ['10', '第10学期'], ['11', '第11学期'], ['12', '第12学期'], ['none', '未毕业']];
    var max = Math.max.apply(null, keys.map(function (k) { return h[k[0]]; }).concat([1]));
    return '<div class="grs-hist">' + keys.map(function (k) {
      var v = h[k[0]] || 0, p = n ? v / n : 0;
      var hh = v ? Math.max(6, Math.round(96 * v / max)) : 2;
      return '<div class="grs-hb' + (k[0] === 'none' ? ' none' : '') + '" title="' + k[1] + '：' + pct(p) + '">' +
        '<span class="gp-v">' + (v ? pct(p) : '—') + '</span>' +
        '<i class="gp-bar" style="height:' + hh + 'px"></i>' +
        '<span class="gp-x">' + (k[0] === 'none' ? '未毕业' : 'T' + k[0]) + '</span></div>';
    }).join('') + '</div>';
  }

  function curveSVG(res) {
    var ids = ['A', 'B', 'C'];
    var colors = { A: '#1F4D3F', B: '#2F6FA8', C: '#9A6B2F' };
    var W = 620, H = 210, pl = 40, pr = 30, pt = 18, pb = 26;
    var x0 = 6, x1 = 12;
    /* 纵轴按数据自适应：固定 100 起会把三条线挤成一条，看不出方案差异 */
    var vs = [160];
    ids.forEach(function (id) { (res[id].curve || []).forEach(function (p) { vs.push(p.v); }); });
    var mn = Math.min.apply(null, vs), mx = Math.max.apply(null, vs);
    var pad = Math.max(4, (mx - mn) * 0.2);
    var y0 = Math.floor((mn - pad) / 5) * 5, y1 = Math.ceil((mx + pad) / 5) * 5;
    if (y1 - y0 < 20) y1 = y0 + 20;
    var sx = function (t) { return pl + (t - x0) / (x1 - x0) * (W - pl - pr); };
    var sy = function (v) { return H - pb - (v - y0) / (y1 - y0) * (H - pt - pb); };
    var g = '', ticks = [];
    var span = y1 - y0;
    var step = span <= 40 ? 5 : span <= 90 ? 10 : span <= 200 ? 20 : 50;
    for (var v = Math.ceil(y0 / step) * step; v <= y1 + 0.001; v += step) ticks.push(v);
    ticks.forEach(function (v) {
      g += '<line x1="' + pl + '" y1="' + sy(v) + '" x2="' + (W - pr) + '" y2="' + sy(v) + '" stroke="#EFECE5" stroke-width="1"/>';
      if (v !== 160) g += '<text x="' + (pl - 7) + '" y="' + (sy(v) + 3) + '" text-anchor="end" font-size="9.5" fill="#8B9096">' + v + '</text>';
    });
    g += '<line x1="' + pl + '" y1="' + sy(160) + '" x2="' + (W - pr) + '" y2="' + sy(160) + '" stroke="#C9A96E" stroke-width="1" stroke-dasharray="4 3"/>';
    g += '<text x="' + (pl + 2) + '" y="' + (sy(160) - 5) + '" font-size="9.5" fill="#B08D4E">毕业线 160</text>';
    for (var t = 6; t <= 12; t++) {
      g += '<text x="' + sx(t) + '" y="' + (H - 9) + '" text-anchor="middle" font-size="9.5" fill="#8B9096">T' + t + '</text>';
    }
    // 先画线，再画端点与末端标签，避免被覆盖
    var ends = [];
    ids.forEach(function (id) {
      var c = res[id].curve;
      if (!c.length) return;
      var pts = c.map(function (p) { return sx(p.t) + ',' + sy(p.v); }).join(' ');
      g += '<polyline points="' + pts + '" fill="none" stroke="' + colors[id] + '" stroke-width="2" stroke-linejoin="round" stroke-linecap="round"/>';
      c.forEach(function (p) {
        g += '<circle cx="' + sx(p.t) + '" cy="' + sy(p.v) + '" r="2.6" fill="#fff" stroke="' + colors[id] + '" stroke-width="1.6"/>';
      });
      var last = c[c.length - 1];
      ends.push({ id: id, x: sx(last.t), y: sy(last.v), c: colors[id] });
    });
    // 末端标签简单避让
    ends.sort(function (a, b) { return a.y - b.y; });
    ends.forEach(function (e, i) {
      var dy = 0;
      if (i > 0 && Math.abs(e.y - ends[i - 1].y) < 11) dy = 11;
      g += '<text x="' + (e.x + 7) + '" y="' + (e.y + 3 + dy) + '" font-size="10" font-weight="600" fill="' + e.c + '">' + e.id + '</text>';
    });
    return '<svg viewBox="0 0 ' + W + ' ' + H + '" style="width:100%;height:auto">' + g + '</svg>' +
      '<div class="grs-legend">' + ids.map(function (id) {
        return '<span><i style="background:' + colors[id] + ';height:2px"></i>' + id + ' · ' + esc(res[id].sc.name) + '</span>';
      }).join('') + '<span>纵轴为累计学分中位数（按三条线的取值范围自适应，便于看清差异）；只在仍有在读样本的学期取点</span></div>';
  }

  function torSVG(list) {
    var top = list.slice(0, 6);
    var mx = Math.max.apply(null, top.map(function (x) { return Math.abs(x.d); }).concat([1]));
    return '<div class="grs-tor">' + top.map(function (x) {
      var w = Math.abs(x.d) / mx * 50;
      var left = x.d >= 0 ? 50 : 50 - w;
      return '<div class="grs-tor-r"><span class="gp-lb">' + esc(x.n) + '</span>' +
        '<span class="grs-tor-bar"><i class="gp-z"></i><i class="' + (x.d >= 0 ? 'r' : 'l') + '" style="left:' + left + '%;width:' + w + '%"></i></span>' +
        '<span class="vv">' + (x.d >= 0 ? '+' : '') + (Math.round(x.d * 10) / 10) + '<b>pp</b></span></div>';
    }).join('') + '</div>' +
      '<div class="grs-axis"><span>← 降低按期毕业率</span><span>基线</span><span>提高 →</span></div>';
  }

  /* ---------------- 视图：参数面板 ---------------- */
  function sideHTML() {
    var sc = ST.scen[ST.active];
    var out = '';
    out += '<div class="grs-side-h"><b>参数 ' + tip('side') + '</b><span>' + esc(sc.name) + '</span></div>';
    out += '<div class="grs-scen">' + ['A', 'B', 'C'].map(function (id) {
      return '<button type="button" data-gs-scen="' + id + '" class="' + (ST.active === id ? 'on' : '') + '">' +
        '<b>方案 ' + id + '</b><i>' + esc(ST.scen[id].name) + '</i></button>';
    }).join('') + '</div>';

    out += '<div class="grs-panel">';
    GRP.forEach(function (g) {
      out += '<div class="grs-grp" data-gs-grp="' + g[0] + '">' +
        '<div class="grs-grp-h" data-gs-fold="' + g[0] + '"><span class="gp-k">' + g[2] + '</span><b>' + g[1] + ' ' + tip('grp-' + g[0]) + '</b><i>▾</i></div>' +
        '<div class="grs-grp-b">';
      FIELDS.filter(function (f) { return f.g === g[0]; }).forEach(function (f) {
        out += '<div class="grs-f">';
        if (f.type === 'range') {
          var v = sc[f.k];
          out += '<label>' + f.t + '<b data-gs-out="' + f.k + '">' + fieldVal(f.k, v) + '</b></label>' +
            '<input type="range" data-gs-range="' + f.k + '" min="' + f.min + '" max="' + f.max + '" step="' + f.step + '" value="' + v + '">' +
            '<div class="grs-rg"><span>' + fieldVal(f.k, f.min) + '</span><span>' + fieldVal(f.k, f.max) + '</span></div>';
        } else {
          out += '<label>' + f.t + '</label><div class="grs-seg" data-gs-seg="' + f.k + '">' +
            f.opts.map(function (o) {
              return '<button type="button" data-v="' + o[0] + '" class="' + (String(sc[f.k]) === String(o[0]) ? 'on' : '') + '">' + o[1] + '</button>';
            }).join('') + '</div>';
        }
        if (f.hint) out += '<span class="gp-hint">' + f.hint + '</span>';
        out += '</div>';
      });
      out += '</div></div>';
    });
    out += '</div>';

    out += '<div class="grs-acts">' +
      '<button type="button" data-gs-reset="1">恢复默认</button>' +
      '<button type="button" class="pri" data-gs-save="1">存入记录</button>' +
      '</div>';
    out += '<div class="grs-seed"><span>随机种子</span><input type="number" data-gs-seed="1" value="' + ST.seed + '">' +
      '<button type="button" class="grs-lk" data-gs-reseed="1">换一批</button></div>';
    return out;
  }

  /* ---------------- 板块提示（悬停显示 / 点击固定） ----------------
     全页共用一个浮层：图标只带 key，文案集中在 TIPS，避免把 HTML 塞进 data-title。
     浮层挂在 body 上并用 position:fixed —— .grs-k 是 overflow:hidden，放卡片里会被裁掉。 */
  var TIPS = {
    snap: { t: '学业现状快照', d: '推演的起点：已修学分、绩点、挂科、学位条件等 8 项。改动人物信息后这里同步更新，但不会覆盖你填写的数字。' },
    person: { t: '人物信息', d: '专业、兴趣方向、年级、预计毕业年份、绩点、挂科门次。专业决定课业难度与出口权重；<b>兴趣方向随专业变化</b>，只用来在预测卡里做就业 / 考研的类内细分；<b>挂科门次原样进入模型，不会被其它开关改大</b>。' },
    status: { t: '学籍状态', d: '只补充「挂科门数以外」的既有条件：数据结构是否待重修、CET-4、体测、实践学分。它们决定约束体检与出口抽样的起点。' },
    side: { t: '参数面板', d: '当前方案的全部可调项，改动只作用于正在编辑的方案。切到别的方案，会整体换一套参数。' },
    'grp-strat': { t: '策略', d: '怎么排布这四年：单学期负荷、重修时机、暑期修课、毕设节奏、去向侧重、选修难度、是否实习。' },
    'grp-effort': { t: '努力', d: '每周投入小时数、投入持续性、评分尺度假设。它们直接进入单科通过概率，是抬升按期毕业率最直接的杠杆。' },
    'grp-assume': { t: '假设', d: '不由你决定的外部条件：就业市场、中断风险、导师匹配。用来回答「运气差一点会怎样」。' },

    'kpi-ontime': { t: '按期拿到双证', d: '毕业证 + 学位证，且在<b>第 8 学期（标准学制）内</b>完成。分母是全部抽样，所以延毕与未毕业都被扣掉了。' },
    'kpi-grad': { t: '最终能毕业（含延毕）', d: '只要在最长 6 年内拿到毕业证就算毕业，不要求学位证。延毕 = 超过 T8 才毕业；未毕业 = 到 T12 仍未达标。' },
    'kpi-term': { t: '毕业学期中位数', d: 'T = 学期。把已毕业样本的毕业学期排序取中位；下一行是 10%–90% 分位区间。<b>两者都只统计已毕业样本</b>，未毕业单独显示在第二张卡。' },
    'kpi-fails': { t: '挂科门次', d: '大数字 = 起点 + 推演新增的中位数。<b>起点</b>是你填的门数（数据结构未过再 +1）；<b>推演新增</b>是第 6 学期起每次首考未通过的次数，补考通过也记 1 次。判断输入是否被保留，看「起点」这一段，不看大数字。' },
    verdict: { t: '判读', d: '把四个指标与敏感性合成一段人话：现在最可能的结果、最值得动的变量、最容易卡住的环节。' },

    fc: { t: '未来发展预测', d: '以人物信息为起点，把抽样折叠成<b>四大类去向 + 四项竞争力 + 毕业年份落点</b>。换专业、改绩点或挂科数，这一整块立刻重算。' },
    'fc-cats': { t: '四大类去向', d: '升学（保研 + 考研）、企业就业（大厂 / 中厂 / 中小）、体制内（考公 / 事业单位）、灵活或未落实（创业 / 自由职业 / 待业）。<b>只统计已毕业样本</b>。' },
    'fc-dir': { t: '就业与考研方向', d: '你在人物信息里选的<b>兴趣方向</b>决定这一块：把上面的大类占比，拆成三条就业出口与三条考研出口。百分比 = 大类占比 × 类内份额；条长只表示类内相对占比。<b>方向不改变四大类分布，也不改变毕业推演</b>。' },
    'fc-idx': { t: '竞争力拆解', d: '四项 0–100 的相对刻度：学业基础、课程稳定性、实践与项目、目标清晰度，按专业权重加权成综合分。它是同一个人换专业时的相对刻度，<b>不是排名百分位</b>。' },
    'fc-profile': { t: '专业画像', d: '所选专业的行业趋势、典型路径、主要风险与关键筹码。只影响出口权重与课业难度，不改变毕业规则。' },
    'fc-year': { t: '毕业年份落点', d: '把学期换算成日历年（第 t 学期 → 入学年 + ⌊(t−1)/2⌋，春季学期再 +1）。高亮的是你填的预计毕业年份，最右是最长年限仍未毕业的占比。' },

    cons: { t: '约束体检', d: '按毕业证与学位证两套口径逐条判定，概率 = 抽样中该条在毕业时成立的比例。条最短的那条，就是最该先补的。' },
    hist: { t: '毕业学期分布', d: '横轴为毕业学期（T8–T12），纵轴为该结果的样本占比。最右的斜纹柱，是到最长年限仍未毕业的样本。' },
    paths: { t: '毕业路径分布', d: '同样是「毕业」，走法差别很大：一次通过、补修后通过、只拿毕业证、延毕。这层差异比「能不能毕业」更值得看。' },
    replay: { t: '过程回放', d: '从全部抽样里取一条完整轨迹，逐学期看课程、通过概率与事件。○ 是这一次抽样新发生的未通过，<b>不是把你填的起点改掉了</b>。' },
    exits: { t: '毕业后可能走向', d: '8 类出口的分布，只统计已毕业样本。权重 = 去向侧重 × 专业权重 × 绩点 / 实习 / 是否按期 × 市场假设，再归一化抽样。' },
    sens: { t: '不确定性来自哪里', d: '逐项只扰动一个参数、其余不变，观察按期毕业率移动多少（单位：百分点）。条越长，说明这个假设越值得盯。' },
    rules: { t: '模型口径与假设', d: '全部公式与假设：约束、人物信息怎么进入推演、单科通过概率、毕设、抽样与复现、出口抽样。所有数字都可以在这里回溯。' },

    cmp: { t: '三套方案的差别', d: '三列共用同一份人物信息与毕业规则，差异只来自策略、投入与假设。绿色为该行最优，红色为最差。' },
    curve: { t: '学分累积轨迹', d: '按学期取累计学分中位数。曲线越早穿过 160 的虚线，越有余量应对意外；三条线的斜率差，就是「负荷 × 通过率」的差别。' },
    diff: { t: '路径差异', d: '各方案下六条毕业路径的堆叠占比。注意「按期双证」与「延毕」此消彼长的关系。' },
    'cmp-param': { t: '参数差异对照', d: '逐项列出三套方案的参数，灰色表示与方案 A 相同。改一处参数，看分布怎么移动，比看单个数字更有意义。' },
    records: { t: '推演记录', d: '每条保存当时的参数快照与随机种子。点「复现」会恢复参数并重跑，数字与当时一致——这是结果可追溯的基础。最多 12 条。' },
    howto: { t: '如何用这个沙盘', d: '五步：填人物信息 → 先看约束 → 一次只改一个变量 → 对比方案 → 存记录回看假设是否成立。' }
  };

  function tip(k) {
    var d = TIPS[k];
    if (!d) return '';
    return '<i class="grs-q grs-tip-i" data-gs-tip="' + k + '" role="button" tabindex="0"' +
      ' aria-expanded="false" aria-label="' + esc(d.t) + '，悬停查看说明，点击固定">?</i>';
  }

  var tipPop = null, tipAnchor = null, tipPinned = false;

  function tipPopEl() {
    if (tipPop && tipPop.parentNode) return tipPop;
    tipPop = document.createElement('div');
    tipPop.className = 'grs-tip-pop';
    tipPop.setAttribute('role', 'tooltip');
    document.body.appendChild(tipPop);
    return tipPop;
  }

  function placeTip() {
    if (!tipAnchor || !tipAnchor.isConnected) { hideTip(); return; }
    var a = tipAnchor.getBoundingClientRect();
    var w = tipPop.offsetWidth, h = tipPop.offsetHeight;
    var vw = document.documentElement.clientWidth, vh = document.documentElement.clientHeight;
    /* 锚点被滚出视口后不再跟随，避免浮层贴在边缘和内容脱节 */
    if (a.bottom < 0 || a.top > vh) { hideTip(); return; }
    var gap = 9, pad = 12;
    /* 默认在图标下方；下方放不下且上方有空间时翻到上方 */
    var below = (a.bottom + gap + h <= vh - pad) || (a.top - gap - h < pad);
    var top = below ? a.bottom + gap : a.top - gap - h;
    var left = a.left + a.width / 2 - w / 2;
    left = clamp(left, pad, Math.max(pad, vw - pad - w));
    top = clamp(top, pad, Math.max(pad, vh - pad - h));
    tipPop.style.left = Math.round(left) + 'px';
    tipPop.style.top = Math.round(top) + 'px';
    tipPop.classList.toggle('up', !below);
    /* 小三角对齐图标中心，并限制在浮层内 */
    var ax = clamp(a.left + a.width / 2 - left - 4, 12, Math.max(12, w - 20));
    tipPop.style.setProperty('--ax', Math.round(ax) + 'px');
  }

  function showTip(anchor, pin) {
    var d = TIPS[anchor.getAttribute('data-gs-tip')];
    if (!d) return;
    var el = tipPopEl();
    if (tipAnchor && tipAnchor !== anchor) {
      tipAnchor.classList.remove('act');
      tipAnchor.setAttribute('aria-expanded', 'false');
    }
    el.innerHTML = '<b>' + d.t + '</b><p>' + d.d + '</p>' +
      '<span class="grs-tip-pin">' + (pin ? '已固定 · 再点问号或点空白处关闭' : '点击问号可固定') + '</span>';
    el.classList.add('on');
    el.classList.toggle('pin', !!pin);
    tipAnchor = anchor;
    tipPinned = !!pin;
    anchor.classList.add('act');
    anchor.setAttribute('aria-expanded', 'true');
    placeTip();
  }

  function hideTip() {
    if (tipPop) {
      tipPop.classList.remove('on');
      tipPop.classList.remove('pin');
      tipPop.innerHTML = '';
    }
    if (tipAnchor) {
      tipAnchor.classList.remove('act');
      tipAnchor.setAttribute('aria-expanded', 'false');
    }
    tipAnchor = null;
    tipPinned = false;
  }

  /* 重绘后锚点已被替换掉时，顺手收掉浮层 */
  function pruneTip() {
    if (tipAnchor && !tipAnchor.isConnected) hideTip();
  }

  function toggleTip(anchor) {
    if (tipPinned && tipAnchor === anchor) { hideTip(); return; }
    showTip(anchor, true);
  }

  /* ---------------- 视图：结果 ---------------- */
  function consRow(name, cur, need, p, unit) {
    var cls = p >= 0.9 ? '' : (p >= 0.7 ? 'mid' : 'low');
    var chip = p >= 0.9 ? ['ok', '稳'] : (p >= 0.7 ? ['mid', '边缘'] : ['low', '风险']);
    return '<div class="grs-con">' +
      '<div class="grs-con-n"><b>' + esc(name) + '</b><span>' + esc(cur) + '</span></div>' +
      '<div class="grs-con-bar ' + cls + '"><i style="width:' + Math.max(2, Math.round(p * 100)) + '%"></i></div>' +
      '<div class="grs-con-p"><b>' + pct(p) + '</b><span class="chip ' + chip[0] + '">' + chip[1] + '</span></div>' +
      '</div>';
  }

  function viewResult(res) {
    var R = res[ST.active], sc = R.sc, P = profile();
    var good = R.gradP >= 0.75 && R.onTimeP >= 0.55;
    var risky = R.gradP < 0.55;
    var k1 = good ? 'good' : (risky ? 'bad' : 'warn');

    var h = '';
    /* KPI */
    h += '<div class="grs-kpis">' +
      '<div class="grs-k ' + k1 + '"><span>按期拿到双证 ' + tip('kpi-ontime') + '</span>' +
      '<b>' + pct(R.onTimeDegreeP) + '</b><i>双证率（含延毕）<b>' + pct(R.degreeP) + '</b></i></div>' +
      '<div class="grs-k ' + (R.gradP >= 0.9 ? 'good' : (R.gradP >= 0.7 ? 'warn' : 'bad')) + '"><span>最终能毕业（含延毕） ' + tip('kpi-grad') + '</span>' +
      '<b>' + pct(R.gradP) + '</b><i>延毕 <b>' + pct(R.delayP) + '</b> · 未毕业 <b>' + pct(R.noneP) + '</b></i></div>' +
      '<div class="grs-k ' + (R.medTerm <= 8 ? 'good' : 'warn') + '"><span>毕业学期中位数 ' + tip('kpi-term') + '</span>' +
      '<b>' + (R.medTerm ? 'T' + Math.round(R.medTerm) : '—') + '</b>' +
      '<i>80% 落在 <b>' + (R.termLo ? 'T' + Math.round(R.termLo) + '–T' + Math.round(R.termHi) : '未毕业') + '</b></i></div>' +
      '<div class="grs-k ' + (R.medEvents <= 0.5 ? 'good' : (R.medEvents <= 2 ? 'warn' : 'bad')) + '"><span>挂科门次 ' + tip('kpi-fails') + '</span>' +
      '<b>' + Math.round(R.medFails) + '<em> 门</em></b><i>起点 <b>' + P.failsBase + '</b>' +
      (P.dsFail ? '（含数据结构）' : '') + ' · 推演新增中位 <b>' + R.medEvents.toFixed(1) + '</b> 门次 · ' +
      (P.failsBase === 0 ? '全程零挂科 <b>' + pct(R.zeroNewP) + '</b>' : '后续零新增 <b>' + pct(R.zeroNewP) + '</b>') +
      '</i></div>' +
      '</div>';

    /* 判读 */
    var levers = res.sens.filter(function (x) { return x.d > 0.8; }).slice(0, 2);
    var leverTxt = levers.length
      ? '在当前参数附近，' + levers.map(function (x) { return '「' + x.n + '」可把按期毕业率抬升约 ' + (Math.round(x.d)) + ' 个百分点'; }).join('；') + '。'
      : '当前参数已在局部最优点附近，继续加投入的边际收益很小，重点应放在降低中断风险。';
    h += '<div class="grs-verdict"><b>这个结果怎么读：</b>' + tip('verdict') + '方案 ' + ST.active + ' 的 ' + R.n + ' 次抽样里，按期拿到双证占 <span class="hi">' + pct(R.onTimeDegreeP) + '</span>，' +
      '拿到双证（含延毕）<b>' + pct(R.degreeP) + '</b>，最终毕业（含延毕）<b>' + pct(R.gradP) + '</b>，中位毕业学期 <b>' + (R.medTerm ? 'T' + Math.round(R.medTerm) : '未毕业') + '</b>。' +
      '这是一张分布，不是一个确定结论。' +
      '<ul><li>' + esc(leverTxt) + '</li>' +
      '<li>最可能卡住的环节：' + esc(topRisk(R)) + '。</li>' +
      '<li>同种子（' + ST.seed + '）可复现同一组结果；换种子会得到幅度相近但细节不同的分布。</li></ul></div>';

    /* 发展预测：人物信息 → 专业画像 → 去向 / 年份落点 */
    h += forecastHTML(P, R, sc);

    /* 约束 + 学期分布 */
    h += '<div class="grs-2">';
    h += '<div class="grs-card"><h4>约束体检 ' + tip('cons') + ' <span class="gp-tag">毕业证</span><span class="gp-r">达成概率</span></h4>' +
      '<p class="gp-sub">按毕业审核口径逐条判定，概率 = 抽样中该条在毕业时成立的比例。</p>' +
      '<div class="grs-cons">' +
      consRow('总学分 ≥ 160', '中位 ' + Math.round(R.medCredits) + ' 学分', 160, R.cons.credits) +
      consRow('必修课 118 学分', '含核心课与重修', 118, R.cons.req) +
      consRow('专业选修 ≥ 24', '当前 ' + P.majorElec + ' / 24', 24, R.cons.maj) +
      consRow('通识选修 ≥ 10', '当前 ' + P.genElec + ' / 10', 10, R.cons.gen) +
      consRow('实践学分 ≥ 6', '当前 ' + P.practice + ' / 6 · 实习 / 竞赛 / 志愿', 6, R.cons.prac) +
      consRow('毕业设计通过', '开题 → 答辩', 1, R.cons.thesis) +
      '</div>' +
      '<h4 style="margin-top:16px">约束体检 <span class="gp-tag">学位证</span></h4>' +
      '<div class="grs-cons">' +
      consRow('CET-4 ≥ 425', P.cet4 ? '已通过' : '当前未通过', 425, R.cons.cet4) +
      consRow('体测 ≥ 50 分', P.fitness >= 50 ? '已达标' : '当前 ' + P.fitness + ' 分', 50, R.cons.fit) +
      consRow('平均绩点 ≥ 2.0', '起点 ' + (Math.round(P.gpa * 100) / 100).toFixed(2) + ' · 毕业时中位 ' + (Math.round(R.medGpa * 100) / 100).toFixed(2), 2, R.cons.gpa) +
      '</div></div>';

    h += '<div class="grs-card"><h4>毕业学期分布 ' + tip('hist') + ' <span class="gp-r">n=' + R.n + '</span></h4>' +
      '<p class="gp-sub">横轴为毕业学期，纵轴为该结果的样本占比。T8 为标准学制内毕业。</p>' +
      histSVG(R.hist, R.n) +
      '<div class="grs-axis"><span>标准学制 4 年</span><span>最长学习年限 6 年</span></div>' +
      '<p class="gp-sub" style="margin:12px 0 0">路径差异：' + esc(dominantPath(R)) + '。' +
      '毕业不等于拿到学位——抽样中毕业者里 <b>' + pct(R.degreesOfGrad) + '</b> 同时满足学位条件。</p></div>';
    h += '</div>';

    /* 路径分布 */
    h += '<div class="grs-card"><h4>毕业路径分布 ' + tip('paths') + ' <span class="gp-tag">怎么毕业的</span><span class="gp-r">按样本占比</span></h4>' +
      '<p class="gp-sub">同样是「毕业」，路径差别很大：一次通过、补修后通过、只拿毕业证、延毕。这是沙盘要展示的第一层差异。</p>' +
      '<div class="grs-rows">' + PATHS.map(function (p, i) {
        var v = (R.paths[p] || 0) / R.n;
        return '<div class="grs-row' + (v < 0.02 ? ' dim' : '') + '"><span class="gp-lb">' + esc(p) + '</span>' +
          '<span class="gp-tr"><i style="width:' + Math.max(0.6, v * 100) + '%;background:' + PATH_COLOR[i] + '"></i></span>' +
          '<span class="gp-pc">' + pct(v) + '</span></div>';
      }).join('') + '</div></div>';

    /* 回放 */
    h += replayHTML(R);

    /* 出口 + 敏感性 */
    h += '<div class="grs-2">';
    var ex = EXITS.map(function (k) { return { k: k, v: R.gradN ? R.exits[k] / R.gradN : 0 }; })
      .sort(function (a, b) { return b.v - a.v; });
    h += '<div class="grs-card"><h4>毕业后可能走向 ' + tip('exits') + ' <span class="gp-r">仅统计已毕业样本</span></h4>' +
      '<p class="gp-sub">以当前「去向侧重」与假设为权重抽样，因此是分布而非预测。</p><div class="grs-rows">' +
      ex.map(function (x) {
        return '<div class="grs-row' + (x.v < 0.02 ? ' dim' : '') + '"><span class="gp-lb">' + esc(x.k) + '</span>' +
          '<span class="gp-tr"><i style="width:' + Math.max(0.6, x.v * 100) + '%;background:' + (ECM[x.k] || '#9AB4C9') + '"></i></span>' +
          '<span class="gp-pc">' + pct(x.v) + '</span></div>';
      }).join('') + '</div></div>';

    h += '<div class="grs-card"><h4>不确定性来自哪里 ' + tip('sens') + ' <span class="gp-r">按期毕业率变化</span></h4>' +
      '<p class="gp-sub">逐项扰动一个参数（其余不变），观察按期毕业率移动多少。条形越长，说明这个假设越值得盯。</p>' +
      torSVG(res.sens) + '</div>';
    h += '</div>';

    /* 口径 */
    h += rulesHTML();
    return h;
  }

  function topRisk(R) {
    var arr = [
      ['CET-4 未通过', 1 - R.cons.cet4],
      ['毕业设计答辩', 1 - R.cons.thesis],
      ['总学分凑不满 160', 1 - R.cons.credits],
      ['专业选修学分缺口', 1 - R.cons.maj],
      ['实践学分未达标', 1 - R.cons.prac],
      ['体测未达标', 1 - R.cons.fit]
    ].sort(function (a, b) { return b[1] - a[1]; });
    return arr[0][0] + '（' + pct(arr[0][1]) + ' 的样本在此失守）';
  }
  function dominantPath(R) {
    var best = PATHS[0], bv = -1;
    PATHS.forEach(function (p) { if ((R.paths[p] || 0) > bv) { bv = R.paths[p] || 0; best = p; } });
    return '最常见路径是「' + best + '」，占 ' + pct(bv / R.n);
  }

  /* ---------------- 发展预测 ----------------
     把「专业 × 人物填写 × 本次推演」合成为一张可读的预测卡：
     大类去向分布 + 四项竞争力 + 按年份的落点 + 专业画像。
     全部是对本次抽样的重述，不引入新的魔法数字（权重口径见「模型口径」）。 */
  function forecast(P, R, sc) {
    var M = majorOf(P.majorId);
    var g = R.gradN || 0;
    var ex = function (k) { return g ? (R.exits[k] || 0) / g : 0; };

    var study = ex('保研（推免）') + ex('考研上岸');
    var work = ex('大厂 / 头部企业') + ex('中厂 / 成长型企业') + ex('中小企业');
    var gov = ex('考公 / 事业单位');
    var flex = ex('创业 / 自由职业') + ex('待业 / 慢就业');

    /* 四项指标：与「模型口径」中的公式一一对应，可在界面上被验证 */
    var acad = clamp(50 + (P.gpa - 2.8) * 42, 4, 99);
    /* 课程稳定性：起点挂科与推演新增分开扣分，避免起点被重复惩罚 */
    var extraFails = R.medEvents || 0;
    var stab = clamp(92 - P.failsBase * 10 - extraFails * 7, 4, 99);
    var prac = clamp(22 + (sc.internship ? 16 : 0) + (P.practice / 6) * 32 + (R.rep.internDone ? 18 : 0), 4, 99);
    var clar = clamp(44 + (sc.focus === 'balanced' ? 6 : 20) + (sc.consistency - 0.6) * 70, 4, 99);
    var wi = M.wIdx;
    var comp = acad * wi.academic + stab * wi.stable + prac * wi.practice + clar * wi.clarity;

    /* 按用户填写的预计毕业年份，统计「该年或更早毕业」的样本占比 */
    var yrHit = 0;
    for (var t = 6; t <= 12; t++) {
      if (yearOfTerm(t, P.grade) <= P.gradYear) yrHit += (R.hist[t] || 0);
    }
    var yrP = R.n ? yrHit / R.n : 0;

    /* 兴趣方向：把上面的大类占比，在所选方向的三条出口上做类内细分。
       适配度 = 四项指标按方向看重程度加权；类内份额 = 方向权重 × 适配度修正后归一化。
       这里只做分解，不改 exits 的抽样权重，所以大类分布与不加方向时完全一致。 */
    var D = dirOf(M.id, P.dirId);
    var em = D.em;
    var emSum = (em.a + em.p + em.s + em.c) || 1;
    var fit = clamp((acad * em.a + prac * em.p + stab * em.s + clar * em.c) / emSum, 4, 99);
    var catKey = D.base === 'gov' ? 'gov' : (D.base === 'flex' ? 'flex' : 'work');
    var catP = catKey === 'gov' ? gov : (catKey === 'flex' ? flex : work);
    var catName = catKey === 'gov' ? '体制内' : (catKey === 'flex' ? '灵活 / 未落实' : '企业就业');

    /* 方向最看重的两项能力里，哪一项是你当前的短板（用于「匹配依据」） */
    var DIMS = [['a', '学业基础', acad], ['p', '实践与项目', prac], ['s', '课程稳定性', stab], ['c', '目标清晰度', clar]];
    var emph = DIMS.filter(function (d) { return (em[d[0]] || 0) >= 0.18; })
      .sort(function (x, y) { return (em[y[0]] || 0) - (em[x[0]] || 0); });
    var weak = emph.slice().sort(function (x, y) { return x[2] - y[2]; })[0] || DIMS[0];

    /* 年份落点：把毕业学期换算成日历年。只保留有样本的年份与用户填写的年份，
       避免出现一整列永远为 0 的空档。 */
    var byYear = {};
    for (var k = 6; k <= 12; k++) {
      var yv = yearOfTerm(k, P.grade);
      byYear[yv] = (byYear[yv] || 0) + (R.hist[k] || 0);
    }
    var years = [];
    for (var y = P.grade + 3; y <= P.grade + 6; y++) {
      var pr = R.n ? (byYear[y] || 0) / R.n : 0;
      if (pr > 0.0005 || y === P.gradYear) years.push({ y: y, p: pr });
    }

    return {
      M: M, study: study, work: work, gov: gov, flex: flex,
      acad: acad, stab: stab, prac: prac, clar: clar, comp: comp,
      yrP: yrP, years: years, stdYear: P.grade + 4,
      D: D, fit: fit, catP: catP, catName: catName, weak: weak, emph: emph,
      jobRows: dirSplit(D.job, fit), postRows: dirSplit(D.post, fit)
    };
  }

  /* 方向内部的出口分解：先按适配度修正权重，再归一化成类内份额 */
  function dirSplit(list, fit) {
    var rows = list.map(function (it) {
      var m = clamp(fit + (it[2] || 0), 4, 99);
      return { n: it[0], m: m, s: Math.max(0.01, it[1]) * (0.60 + 0.80 * m / 100) };
    });
    var tot = 0;
    for (var i = 0; i < rows.length; i++) tot += rows[i].s;
    tot = tot || 1;
    rows.forEach(function (r) { r.share = r.s / tot; });
    return rows;
  }

  function idxHint(k, v, P, sc) {
    var T = {
      acad: ['绩点低于学位线，先保住 2.0', '绩点在门槛之上，但仍卡住保研与大厂初筛', '绩点已是加分项，可冲保研与头部岗位'],
      stab: ['重修池偏大，会持续挤占课位', '有挂科记录，补修节奏决定能否按期', '课程通过稳定，按时毕业的地基是牢的'],
      prac: ['几乎没有可写的项目与实习', '有实践学分，但缺一段完整实习', '实践与项目是主要筹码，能补上学业短板'],
      clar: ['去向还是「均衡」，权重被摊薄', '方向基本明确，但投入还不够聚焦', '目标清晰，抽样里的出口会明显集中']
    };
    var i = v >= 72 ? 2 : (v >= 50 ? 1 : 0);
    void P; void sc;
    return T[k][i];
  }

  /* 方向列：一行一个出口，数字是在全部样本里的占比，条长是类内份额 */
  function dirCol(title, sub, rows, catP) {
    /* 方向占比普遍很小，10% 以下保留一位小数，避免三条都缩成 1% */
    var p1 = function (v) { var n = v * 100; return (n >= 9.95 ? Math.round(n) : n.toFixed(1)) + '%'; };
    return '<div class="grs-fc-b"><h5><span class="grs-h5-l">' + title + '</span><span>' + sub + '</span></h5>' +
      '<div class="grs-fcd">' + rows.map(function (r) {
        return '<div class="grs-fcd-i">' +
          '<div class="grs-fcd-t"><span class="gp-nm">' + esc(r.n) + '</span><b>' + p1(catP * r.share) + '</b></div>' +
          '<div class="grs-fcd-b"><span class="grs-fcd-bar"><i style="width:' + Math.max(3, Math.round(r.share * 100)) + '%"></i></span>' +
          '<em>类内 ' + Math.round(r.share * 100) + '% · 适配 ' + Math.round(r.m) + '</em></div>' +
          '</div>';
      }).join('') + '</div></div>';
  }

  function forecastHTML(P, R, sc) {
    var F = forecast(P, R, sc), M = F.M;
    var compWord = F.comp >= 72 ? '较强' : (F.comp >= 58 ? '中上' : (F.comp >= 44 ? '中等' : '偏弱'));
    var h = '';

    h += '<div class="grs-card grs-fc"><h4>未来发展预测 ' + tip('fc') + ' <span class="gp-tag">按你的填写</span>' +
      '<span class="gp-r">' + esc(M.n) + ' · ' + P.grade + ' 级 · 预计 ' + P.gradYear + ' 年毕业</span></h4>' +
      '<p class="gp-sub">以你填写的人物信息为起点，把 ' + R.n + ' 次抽样折叠成「大类去向 + 就业 / 考研方向 + 能力结构 + 年份落点」。' +
      '换专业、换兴趣方向、改绩点或挂科数，这一整块会立刻重算。</p>';

    /* 依据：把驱动这张卡的输入明写出来，便于追溯 */
    h += '<div class="grs-fc-inputs">' + [
      ['专业', M.n], ['兴趣方向', F.D.n], ['年级', P.grade + ' 级'], ['预计毕业', P.gradYear + ' 年'],
      ['绩点', (Math.round(P.gpa * 100) / 100).toFixed(2)], ['累计挂科', P.failsBase + ' 门']
    ].map(function (it) {
      return '<span><i>' + it[0] + '</i><b>' + esc(it[1]) + '</b></span>';
    }).join('') + '</div>';

    /* 一句话诊断 */
    h += '<div class="grs-fc-say"><b>如果按现在的条件走下去：</b>抽样里 <span class="hi">' + pct(F.work) + '</span> 走向企业就业，' +
      '<b>' + pct(F.study) + '</b> 继续升学，<b>' + pct(F.gov) + '</b> 进入体制内；' +
      '按你预计的 <b>' + P.gradYear + '</b> 年毕业，落在这个年份或更早的样本占 <span class="hi">' + pct(F.yrP) + '</span>。' +
      '另外有 <b>' + pct(R.noneP) + '</b> 的样本在最长年限内没能毕业。</div>';

    /* 四大类去向 */
    var cats = [
      ['企业就业', F.work, '#2F6FA8', '大厂 / 中厂 / 中小企业'],
      ['升学深造', F.study, '#2E6B57', '保研 + 考研'],
      ['体制内', F.gov, '#9A6B2F', '考公 / 事业单位'],
      ['灵活 / 未落实', F.flex, '#B4AEA4', '自由职业 / 创业 / 待业']
    ];
    h += '<div class="grs-fc-cap"><b>四大类去向 ' + tip('fc-cats') + '</b><span>仅统计已毕业样本</span></div>';
    h += '<div class="grs-fc-top">' + cats.map(function (c) {
      return '<div class="grs-fc-k"><span>' + c[0] + '</span><b>' + pct(c[1]) + '</b><i>' + c[3] + '</i></div>';
    }).join('') + '</div>';
    h += '<div class="grs-fc-stack">' + cats.map(function (c) {
      return c[1] < 0.005 ? '' : '<i style="width:' + (c[1] * 100) + '%;background:' + c[2] + '" title="' + c[0] + ' ' + pct(c[1]) + '"></i>';
    }).join('') + '</div>';

    /* 方向预测：所选专业 × 兴趣方向，在大类内部拆成就业 / 考研两条线 */
    h += '<div class="grs-fc-cap"><b>就业与考研方向 ' + tip('fc-dir') + '</b>' +
      '<span>' + esc(M.n) + ' × ' + esc(F.D.n) + '</span></div>';
    h += '<div class="grs-fc-2 grs-fc-dir">' +
      dirCol('就业方向预测', '对应「' + F.catName + ' ' + pct(F.catP) + '」', F.jobRows, F.catP) +
      dirCol('考研方向预测', '对应「升学 ' + pct(F.study) + '」', F.postRows, F.study) +
      '</div>';
    h += '<p class="grs-fc-note">条长 = 该方向在本大类内部的相对占比；百分比 = 全部样本中的占比（大类占比 × 类内份额），10% 以下保留一位小数。' +
      '某一大类样本很少时（如升学），1% 与 2% 的差别不必当真，看「类内」份额更稳。' +
      '<b>方向只决定大类内部往哪走，不改变上面的四大类分布，也不改变毕业推演。</b></p>';

    /* 匹配依据：把「为什么是这几个方向」写成人话 */
    var em = F.D.em;
    var emphTxt = F.emph.slice(0, 2).map(function (d) {
      return '「' + d[1] + '」' + Math.round((em[d[0]] || 0) * 100) + '%';
    }).join(' · ');
    /* 展示用的是四舍五入后的整数，分档也用它，避免出现「56 分 · 差距明显」 */
    var fitR = Math.round(F.fit);
    var fitWord = fitR >= 72 ? '基本对齐' : (fitR >= 56 ? '够用但不突出' : '差距明显');
    var advice = fitR >= 72
      ? '当前条件已经够得上这个方向，接下来要把优势变成可验证的材料：项目、实习、证书或作品集。'
      : (fitR >= 56
        ? '条件是够的，但不够突出。把「' + F.weak[1] + '」从 ' + Math.round(F.weak[2]) + ' 分补到 60 分以上，类内的机会会明显往这边偏。'
        : '当前条件与这个方向的要求有明显距离，先把「' + F.weak[1] + '」（现在 ' + Math.round(F.weak[2]) + '）补到及格线，再谈方向本身。');

    h += '<div class="grs-fc-why"><h5><span class="grs-h5-l">匹配依据</span><span>专业 × 兴趣方向 × 你的现状</span></h5><ul>' +
      '<li><b>专业与方向的对应</b>：' + esc(F.D.why) + '</li>' +
      '<li><b>本方向更看</b>：' + emphTxt + '；关键筹码是 ' +
      F.D.need.map(function (t) { return '「' + esc(t) + '」'; }).join('、') + '。</li>' +
      '<li><b>你当前的刻度</b>：学业 ' + Math.round(F.acad) + ' · 实践 ' + Math.round(F.prac) +
      ' · 稳定 ' + Math.round(F.stab) + ' · 目标 ' + Math.round(F.clar) +
      '（绩点 ' + (Math.round(P.gpa * 100) / 100).toFixed(2) + ' / 实践学分 ' + P.practice + '/6 / 起点挂科 ' + P.failsBase + ' 门）。</li>' +
      '<li><b>判断</b>：方向适配度 <b>' + fitR + '</b> / 100（' + fitWord + '）。' + esc(advice) + '</li>' +
      '</ul></div>';

    /* 竞争力 + 专业画像 */
    h += '<div class="grs-fc-2">';
    h += '<div class="grs-fc-b"><h5><span class="grs-h5-l">竞争力拆解 ' + tip('fc-idx') + '</span><span>综合 <b>' + Math.round(F.comp) + '</b> / 100 · ' + compWord + '</span></h5>' +
      '<div class="grs-fc-idx">' +
      [['acad', '学业基础'], ['stab', '课程稳定性'], ['prac', '实践与项目'], ['clar', '目标清晰度']].map(function (it) {
        var v = F[it[0]];
        var cls = v >= 70 ? 'ok' : (v >= 50 ? 'mid' : 'low');
        return '<div class="grs-fc-ir"><span class="gp-nm">' + it[1] + '</span>' +
          '<span class="grs-fc-it ' + cls + '"><i style="width:' + Math.round(v) + '%"></i></span>' +
          '<span class="gp-vv">' + Math.round(v) + '</span></div>' +
          '<div class="grs-fc-ih">' + idxHint(it[0], v, P, sc) + '</div>';
      }).join('') + '</div>' +
      '<p class="grs-fc-note">综合分按本专业的权重加权（' + esc(M.n) + '：学业 ' + Math.round(M.wIdx.academic * 100) +
      '% / 稳定 ' + Math.round(M.wIdx.stable * 100) + '% / 实践 ' + Math.round(M.wIdx.practice * 100) +
      '% / 目标 ' + Math.round(M.wIdx.clarity * 100) + '%）。它是同一名学生在不同专业间的相对刻度，不是排名百分位。</p></div>';

    h += '<div class="grs-fc-b"><h5><span class="grs-h5-l">专业画像 ' + tip('fc-profile') + '</span><span>' + esc(M.n) + ' · ' + esc(M.code) + '</span></h5>' +
      '<dl class="grs-fc-dl">' +
      '<dt>行业趋势</dt><dd>' + esc(M.hot) + '</dd>' +
      '<dt>典型路径</dt><dd>' + esc(M.road) + '</dd>' +
      '<dt>主要风险</dt><dd>' + esc(M.risk) + '</dd>' +
      '<dt>关键筹码</dt><dd class="tags">' + M.need.map(function (t) { return '<span>' + esc(t) + '</span>'; }).join('') + '</dd>' +
      '</dl></div>';
    h += '</div>';

    /* 年份落点 */
    var nY = F.years.length + 1;
    h += '<div class="grs-fc-yr"><div class="grs-fc-yh"><b class="grs-yh-t">毕业年份落点 ' + tip('fc-year') + '</b>' +
      '<span>入学 ' + P.grade + ' 年 · 标准学制 ' + F.stdYear + ' 年 · 最长 ' + (P.grade + 6) + ' 年</span></div>' +
      '<div class="grs-fc-years" style="--nY:' + nY + '">' + F.years.map(function (y) {
        var on = y.y === P.gradYear;
        return '<div class="grs-fc-y' + (on ? ' on' : '') + (y.p < 0.005 ? ' dim' : '') + '">' +
          '<b>' + y.y + '</b><i>' + (y.p < 0.005 ? '—' : pct(y.p)) + '</i>' +
          '<span>' + (on ? '你预计' : (y.y === F.stdYear ? '标准学制' : '　')) + '</span>' +
          '<em style="--w:' + Math.round(y.p * 100) + '%"></em></div>';
      }).join('') +
      '<div class="grs-fc-y dim"><b>' + (P.grade + 6) + '+</b><i>' + pct(R.noneP) + '</i><span>未毕业</span><em style="--w:' + Math.round(R.noneP * 100) + '%"></em></div>' +      '</div></div>';

    h += '<p class="grs-fc-note" style="margin-top:12px">' +
      '这些百分比全部来自本次 ' + R.n + ' 次抽样，换种子会得到幅度相近、细节不同的分布；' +
      '专业修正只改变出口的相对权重与课业难度，不改变毕业规则。' +
      '<b>它描述的是一群同龄人在这个条件下的可能走向，不是对某个人的断言。</b></p>';

    h += '</div>';
    return h;
  }

  /* ---------------- 回放 ---------------- */
  function replayHTML(R) {
    var S = R.samples || {};
    /* 没手动选过轨迹时：用户声明「不挂科」（起点 0 门）就先给他看零挂科那条，
       否则看中位样本。手动点过按钮后以用户选择为准。 */
    var pick = ST.replay.pick;
    if (!pick) pick = (profile().failsBase === 0 && S.zero) ? 'zero' : 'rep';
    if (pick === 'zero' && !S.zero) pick = 'rep';
    if (pick === 'delay' && !S.delay) pick = 'rep';
    var rep = (pick === 'zero' ? S.zero : (pick === 'delay' ? S.delay : R.rep)) || R.rep;
    var i = clamp(ST.replay.i, 0, rep.terms.length - 1);
    var cur = rep.terms[i];
    var tl = rep.terms.map(function (t, k) {
      var bad = t.courses.some(function (c) { return !c.ok; });
      var ev = t.events.find(function (e) { return e.v === 'good'; });
      return '<div class="grs-tl-i ' + (k < i ? 'done' : '') + (k === i ? 'cur' : '') + (bad ? ' bad' : '') + '" data-gs-term="' + k + '">' +
        '<i class="gp-dot"></i><div class="gp-bx"><b>第 ' + t.t + ' 学期</b>' +
        '<span>' + (t.endCredits - t.startCredits) + ' 学分 · 累计 ' + t.endCredits + '</span>' +
        '<em class="' + (bad ? 'bad' : (ev ? '' : 'warn')) + '">' + (bad ? '有挂科' : (ev ? '顺利' : '无异常')) + '</em></div></div>';
    }).join('');

    var cos = cur.courses.map(function (c) {
      return '<div class="grs-co"><span class="gp-st ' + (c.ok ? 'ok' : (c.mk ? 'mk' : 'no')) + '">' + (c.ok ? '●' : (c.mk ? '◐' : '○')) + '</span>' +
        '<span class="gp-nm">' + esc(c.n) + (c.rt ? ' · 重修' : '') + (c.mk ? ' · 补考通过' : '') + '</span>' +
        '<span class="gp-cr">' + c.c + ' 学分</span>' +
        '<span class="gp-pp">' + Math.round(c.p * 100) + '%</span></div>';
    }).join('');

    var evs = cur.events.map(function (e) {
      return '<span class="' + (e.v || '') + '">' + esc(e.k) + '</span>';
    }).join('');

    var total = rep.terms.length;

    return '<div class="grs-card" id="grsReplayCard"><h4>过程回放 ' + tip('replay') + ' <span class="gp-tag">第 ' + rep.idx + ' 号样本 · 新增挂科 ' + rep.failEvents + ' 门次</span>' +
      '<span class="gp-r">同种子可复现</span></h4>' +
      '<div class="grs-pick"><span>换一条轨迹：</span>' +
      '<button type="button" data-gs-pick="rep" class="' + (pick === 'rep' ? 'on' : '') + '">中位样本</button>' +
      (S.zero ? '<button type="button" data-gs-pick="zero" class="' + (pick === 'zero' ? 'on' : '') + '">零挂科样本</button>' : '') +
      (S.delay ? '<button type="button" data-gs-pick="delay" class="' + (pick === 'delay' ? 'on' : '') + '">延毕样本</button>' : '') +
      '<em>共 ' + R.n + ' 条，这里只展示 1 条</em></div>' +
      '<p class="gp-sub">' + (pick === 'zero'
        ? '这条轨迹在第 6 学期之后一次都没有新增挂科，说明「不挂科」这条路线在这组参数下确实存在。'
        : (pick === 'delay'
          ? '这条轨迹拖到标准学制之后才毕业，可以逐学期看清是哪一环把它拖住的。'
          : '这是抽样中位附近的一条完整轨迹，用来解释「结果是怎么发生的」。')) +
      '点任意学期查看该学期的课程与事件。' +
      '回放里的 ○ 是这一次抽样新发生的未通过，<b>不是把你填写的起点改掉了</b>——起点 ' + (rep.failsBase || 0) + ' 门，' +
      '第 6 学期起的每次判定都是独立抽样。</p>' +
      '<div class="grs-tl">' + tl + '</div>' +
      '<div class="grs-rep" id="grsRep">' +
      '<div class="grs-rep-h"><b>第 ' + cur.t + ' 学期</b>' +
      '<span class="gp-meta">修读 ' + cur.courses.length + ' 门 · ' + cur.load + ' 学分 · 学期末累计 ' + cur.endCredits + ' 学分 · 绩点 ' + (Math.round(cur.gpa * 100) / 100) + '</span>' +
      '<span class="gp-ctrl">' +
      '<button type="button" data-gs-step="-1" title="上一学期">‹</button>' +
      '<button type="button" class="gp-play" data-gs-play="1">' + (ST.replay.playing ? '暂停' : '▶ 播放') + '</button>' +
      '<button type="button" data-gs-step="1" title="下一学期">›</button>' +
      '</span></div>' +
      '<div class="grs-rep-b"><div class="grs-rep-c">' + (cos || '<div class="grs-co"><span class="gp-nm" style="color:#8B9096">本学期无课程安排</span></div>') +
      (evs ? '<div class="grs-rep-ev">' + evs + '</div>' : '') +
      '<div class="grs-rep-sum">' +
      '<span>累计学分 <b>' + cur.endCredits + '</b> / 160</span>' +
      '<span>本学期绩点 <b>' + (Math.round(cur.gpa * 100) / 100) + '</b></span>' +
      '<span>进度 <b>' + (i + 1) + ' / ' + total + '</b></span>' +
      '<span>' + (ST.replay.playing ? '播放中…' : '已暂停') + '</span>' +
      '</div></div></div></div>' +
      '<div class="grs-legend" style="margin-top:10px">' +
      '<span>● 通过</span><span>◐ 补考通过</span><span>○ 挂科（进入重修池）</span><span>百分比为该次抽样的单科通过概率</span></div>' +
      '</div>';
  }

  /* ---------------- 视图：对比 ---------------- */
  function viewCompare(res) {
    ensureAll(res);
    var ids = ['A', 'B', 'C'];
    var h = '';

    h += '<div class="grs-card"><h4>三套方案的差别 ' + tip('cmp') + ' <span class="gp-tag">同一名学生 · 同一组约束</span>' +
      '<span class="gp-r">n=' + ST.runs + ' / 方案</span></h4>' +
      '<p class="gp-sub">三列共用同一份学业现状与毕业规则，差异只来自策略、投入与假设。绿色为该行最优，红色为最差。</p>' +
      '<div class="grs-cmp"><table class="grs-table"><thead><tr><th>指标</th>' +
      ids.map(function (id) {
        var c = { A: '#1F4D3F', B: '#2F6FA8', C: '#9A6B2F' }[id];
        return '<th><span class="cd" style="background:' + c + '"></span>' + id + ' · ' + esc(res[id].sc.name) + '</th>';
      }).join('') + '</tr></thead><tbody>';

    var rows = [
      ['按期双证率', function (r) { return r.onTimeDegreeP; }, 'pct', true],
      ['最终毕业率', function (r) { return r.gradP; }, 'pct', true],
      ['按期毕业率', function (r) { return r.onTimeP; }, 'pct', true],
      ['延毕比例', function (r) { return r.delayP; }, 'pct', false],
      ['未毕业比例', function (r) { return r.noneP; }, 'pct', false],
      ['毕业学期中位', function (r) { return r.medTerm || 99; }, 'term', false],
      ['挂科门次中位', function (r) { return r.medFails; }, 'num', false],
      ['毕业学分中位', function (r) { return r.medCredits; }, 'num', null],
      ['CET-4 通过率', function (r) { return r.cons.cet4; }, 'pct', true],
      ['毕设通过率', function (r) { return r.cons.thesis; }, 'pct', true],
      ['主出口', function (r) { return r.gradN ? topExit(r) : '—'; }, 'txt', null]
    ];

    rows.forEach(function (row, ri) {
      var vals = ids.map(function (id) { return row[1](res[id]); });
      var best = null, worst = null;
      if (row[3] === true) {
        var mx = Math.max.apply(null, vals), mn = Math.min.apply(null, vals);
        best = vals.indexOf(mx); worst = vals.indexOf(mn);
      } else if (row[3] === false) {
        var mx2 = Math.max.apply(null, vals), mn2 = Math.min.apply(null, vals);
        best = vals.indexOf(mn2); worst = vals.indexOf(mx2);
      }
      h += '<tr' + (ri === 5 ? ' class="sep"' : '') + '><td>' + row[0] + '</td>' + vals.map(function (v, k) {
        var t;
        if (row[2] === 'pct') t = pct(v);
        else if (row[2] === 'term') t = v > 12 ? '未毕业' : 'T' + Math.round(v);
        else if (row[2] === 'num') t = Math.round(v);
        else t = esc(v);
        var cls = '';
        if (row[3] !== null && ids.length > 1) {
          if (k === best && String(v) !== String(vals[worst])) cls = ' class="best"';
          else if (k === worst && String(v) !== String(vals[best])) cls = ' class="worst"';
        }
        return '<td' + cls + '>' + t + '</td>';
      }).join('') + '</tr>';
    });
    h += '</tbody></table></div></div>';

    /* 学分曲线叠加 */
    h += '<div class="grs-card"><h4>学分累积轨迹 ' + tip('curve') + ' <span class="gp-r">按学期中位数</span></h4>' +
      '<p class="gp-sub">曲线越早穿过 160 的虚线，越有余量应对意外。同一条线在三套方案下的斜率差异，就是「负荷 × 通过率」的直接体现。</p>' +
      curveSVG(res) + '</div>';

    /* 路径对比 */
    h += '<div class="grs-card"><h4>路径差异 ' + tip('diff') + ' <span class="gp-r">同一目标，不同走法</span></h4>' +
      '<p class="gp-sub">堆叠条为该方案下各路径的样本占比。注意「按期双证」与「延毕」此消彼长的关系。</p>' +
      '<div class="grs-diff">' + ids.map(function (id) {
        return '<div class="grs-diff-r"><span class="gp-lb">' + id + ' · ' + esc(res[id].sc.name) + '</span>' +
          '<span class="grs-diff-b">' + PATHS.map(function (p, k) {
            var v = (res[id].paths[p] || 0) / res[id].n * 100;
            return v < 0.4 ? '' : '<i style="width:' + v + '%;background:' + PATH_COLOR[k] + '" title="' + esc(p) + ' ' + pct(v / 100) + '"></i>';
          }).join('') + '</span></div>';
      }).join('') + '</div>' +
      '<div class="grs-legend" style="margin-top:10px">' + PATHS.map(function (p, k) {
        return '<span><i style="background:' + PATH_COLOR[k] + ';height:8px;width:8px;border-radius:2px"></i>' + esc(p) + '</span>';
      }).join('') + '</div></div>';

    /* 参数差异 */
    h += '<div class="grs-card"><h4>参数差异对照 ' + tip('cmp-param') + ' <span class="gp-r">相对方案 A</span></h4>' +
      '<div class="grs-cmp"><table class="grs-table"><thead><tr><th>参数</th>' +
      ids.map(function (id) { return '<th>' + id + '</th>'; }).join('') + '</tr></thead><tbody>' +
      FIELDS.map(function (f) {
        var vals = ids.map(function (id) { return fieldVal(f.k, res[id].sc[f.k]); });
        var same = vals[0] === vals[1] && vals[1] === vals[2];
        return '<tr><td>' + f.t + '</td>' + vals.map(function (v, k) {
          return '<td class="' + (v !== vals[0] ? '' : 'mut') + '">' + esc(v) + '</td>';
        }).join('') + '</tr>';
      }).join('') +
      '</tbody></table></div>' +
      '<div class="grs-legend"><span>灰色表示与方案 A 相同；改动一处参数，看分布怎么移动，比看单个数字更有意义。</span></div></div>';

    h += rulesHTML();
    return h;
  }

  function topExit(r) {
    var best = '—', bv = -1;
    EXITS.forEach(function (k) { if (r.exits[k] > bv) { bv = r.exits[k]; best = k; } });
    return best + ' ' + pct(bv / Math.max(1, r.gradN));
  }

  /* ---------------- 视图：记录 ---------------- */
  function viewRecords() {
    var h = '<div class="grs-card"><h4>推演记录 ' + tip('records') + ' <span class="gp-tag">可复现</span><span class="gp-r">最多 12 条</span></h4>' +
      '<p class="gp-sub">每条记录保存了当时的参数快照与随机种子。点「复现」会恢复参数并重跑，得到的数字与当时一致——这是结果可追溯的基础。</p>';
    if (!ST.records.length) {
      h += '<div class="grs-empty">还没有记录。<br>调好参数后点左侧「存入记录」，即可保存这次推演。</div>';
    } else {
      h += '<div class="grs-recs">' + ST.records.map(function (r, i) {
        var who = r.major ? esc(r.major) + ' · ' : '';
        var st2 = [
          r.grade ? r.grade + ' 级' : '',
          r.gpa ? '绩点 ' + (Math.round(r.gpa * 100) / 100).toFixed(2) : '',
          (r.fails != null) ? '挂科 ' + (r.fails + (r.base && r.base.dsPassed === false ? 1 : 0)) + ' 门' : '',
          r.gradYear ? '预计 ' + r.gradYear : ''
        ].filter(Boolean).join(' · ');
        return '<div class="grs-rec"><div class="gp-tm">' + esc(r.tm) + '<br><span style="font-size:9.5px">seed ' + r.seed + '</span></div>' +
          '<div class="gp-bd"><b>' + who + esc(r.name) + ' · ' + esc(r.scenName) + '</b>' +
          (st2 ? '<span>' + st2 + '</span>' : '') +
          '<span>按期双证 ' + pct(r.degreeP) + ' · 毕业 ' + pct(r.gradP) + ' · 中位 T' + (r.term || '—') + ' · ' + r.runs + ' 次抽样</span></div>' +
          '<div class="gp-ac"><button type="button" data-gs-restore="' + i + '">复现</button>' +
          '<button type="button" data-gs-del="' + i + '">删除</button></div></div>';
      }).join('') + '</div>';
    }
    h += '</div>';
    h += '<div class="grs-card"><h4>如何用这个沙盘 ' + tip('howto') + '</h4><p class="gp-sub" style="margin-bottom:0">' +
      '<b>0. 先填人物信息</b>：专业、年级、绩点、挂科门次是推演的起点，也直接决定「未来发展预测」那张卡。<br>' +
      '<b>1. 先看约束</b>：哪一条最容易失守，决定了你该先补什么。<br>' +
      '<b>2. 再改一个变量</b>：一次只动一个参数，看分布怎么移动，避免把多个因素混在一起。<br>' +
      '<b>3. 对比方案</b>：切到「方案对比」，同一名学生在三种走法下的路径差异会直接摆出来。<br>' +
      '<b>4. 存记录</b>：把「如果这学期少选 4 学分」这类假设存下来，过一学期再回来看它是否成立。' +
      '</p></div>';
    h += rulesHTML();
    return h;
  }

  /* ---------------- 口径说明 ---------------- */
  function rulesHTML() {
    return '<details class="grs-rule"><summary>模型口径与假设（点开看算法）' + tip('rules') + '</summary><div class="grs-rule-b">' +
      '<h5>一、约束（硬条件）</h5><ul>' +
      '<li><b>毕业证</b>：总学分 ≥ ' + RULES.credits + '，其中必修 ' + RULES.required + '、专业选修 ≥ ' + RULES.majorElec +
      '、通识选修 ≥ ' + RULES.genElec + '、实践 ≥ ' + RULES.practice + '，毕业设计通过。</li>' +
      '<li><b>学位证</b>：在毕业基础上，CET-4 ≥ ' + RULES.cet4 + '、体测 ≥ ' + RULES.fitness + '、平均绩点 ≥ ' + RULES.gpaDegree + '。</li>' +
      '<li><b>年限</b>：标准学制 ' + RULES.normal + ' 学期，最长 ' + RULES.max + ' 学期（6 年），超出即判定「未毕业」。</li>' +
      '</ul><h5>二、人物信息怎么进入推演</h5><ul>' +
      '<li><b>专业</b>：修正两处——课程难度整体偏移（±0.05）、出口权重的乘数（例如工科专业提高企业类出口、师范专业提高体制内出口）。' +
      '它不改变毕业规则，只改变同一个人在不同专业里的相对难易与去向倾向。</li>' +
      '<li><b>年级 / 预计毕业年份</b>：年级决定学期与日历年的一一对应（第 t 学期 → 入学年份 + ⌊(t−1)/2⌋，春季学期加 1 年）；' +
      '预计毕业年份用于统计「在该年或更早毕业」的样本占比，并标在毕业年份落点上。</li>' +
      '<li><b>平均绩点</b>：既作为单科通过概率的基础项，也直接决定学位线是否达成；手动填写，参与全部抽样。</li>' +
      '<li><b>其他课程挂科门次</b>：只表示「除数据结构以外」的已挂门数，填 0 就是无挂科；' +
      '该数字原样进入模型，系统不会因为其它开关把它改大。</li>' +
      '<li><b>数据结构开关</b>：唯一决定这门核心课是否占一门重修；未通过时与上面填写的门数相加得到「起点合计」。</li>' +
      '<li><b>重修池</b> = 数据结构（若未通过）+ 其他挂科，按高等数学（下）、线性代数、大学物理……的固定顺序取前 N 门。' +
      '这些课的已修学分并不计入 109，必须重修通过后才补回总学分与必修学分——挂科越多，课位越紧张。</li>' +
      '<li><b>两个计数分开</b>：起点门数只算一次（不随推演重复累加）；推演新增是第 6 学期之后每次首考未通过各记 1 门次。' +
      '「全程零挂科」= 推演期间新增为 0 的样本占比。</li>' +
      '</ul><h5>三、单科通过概率</h5><ul>' +
      '<li>基础通过率：<code>p₀ = 1.05 − 0.40 × (课程难度 + 专业难度偏移)</code>。</li>' +
      '<li>再叠加逻辑斯蒂修正：每周投入 <code>(投入 − 20) × 0.075</code>、既有绩点 <code>(绩点 − 3.0) × 0.75</code>、' +
      '投入持续性 <code>(持续性 − 0.62) × 0.55</code>、是否重修（+0.72）、评分尺度假设、单学期负荷（超 20 学分后每学分 −0.095）、中断事件（−0.85）。</li>' +
      '<li>首考未通过时先给一次补考：<code>p = clamp(0.44 + (投入−20)×0.008 + 尺度修正×0.6 + 重修 0.10, 0.16, 0.74)</code>，' +
      '补考通过按 1.0–1.3 绩点计、学分补回，但仍记 1 次未通过；补考也不过则留在重修池进入下一学期。</li>' +
      '</ul><h5>四、毕业设计</h5><ul>' +
      '<li>第 7 或第 8 学期开题；已修学分达到 ' + RULES.defense + ' 才允许答辩。</li>' +
      '<li>答辩通过率受投入、绩点、导师匹配、是否就业导向、是否同期赶答辩影响；未通过则延期一学期并小幅提升下次通过率。</li>' +
      '</ul><h5>五、抽样与复现</h5><ul>' +
      '<li>默认每个方案 ' + ST.runs + ' 次独立抽样，随机数由「种子 + 方案参数」哈希生成；人物信息不参与随机流，' +
      '因此同一名学生在不同专业、不同绩点下的对比不会被抽样噪声干扰。</li>' +
      '<li>同一种子 + 同一参数 → 完全相同的结果；换种子会得到幅度相近、细节不同的分布。</li>' +
      '<li>敏感性分析对每个参数做单项扰动，共 10 项，观察按期毕业率的变化（单位：百分点）。</li>' +
      '</ul><h5>六、出口抽样与未来发展预测</h5><ul>' +
      '<li>先按「去向侧重」给出 8 类出口权重，再乘专业权重、并按绩点 / 实习 / 是否按期 / 市场假设修正，最后归一化抽样。出口分布只统计已毕业样本。</li>' +
      '<li>发展预测里的四项指标：<code>学业基础 = 50 + (绩点 − 2.8) × 46</code>；' +
      '<code>课程稳定性 = 92 − 挂科起点 × 10 − 新增挂科 × 7</code>；' +
      '<code>实践与项目 = 22 + 实习假设 16 + (实践学分/6) × 32 + 抽中实习 18</code>；' +
      '<code>目标清晰度 = 44 + 侧重加成(均衡 6 / 其他 20) + (持续性 − 0.6) × 70</code>；' +
      '综合分 = 四项按专业权重加权。</li>' +
      '<li>就业 / 考研方向：只在你选的「兴趣方向」内部做细分。<code>适配度 = 四项指标按该方向看重程度加权</code>；' +
      '<code>类内份额 ∝ 方向权重 × (0.60 + 0.80 × 适配度)</code>，再归一化；' +
      '方向百分比 = 所属大类占比 × 类内份额。<b>方向不参与出口抽样，因此不改变四大类分布与毕业推演</b>。</li>' +
      '<li>这些指标是同一名学生换专业、改绩点时的相对刻度，<b>不是排名百分位，也不是测评结论</b>。</li>' +
      '</ul>' +
      '<div class="grs-disc">本沙盘用于展示「约束 → 选择 → 结果分布」的推演方法，所有专业、课程、成绩与规则均为演示数据，<b>不构成学籍结论、发展预测或毕业承诺</b>。真实毕业审核以教务系统与学院认定为准。</div>' +
      '</div></details>';
  }

  /* ---------------- 页面 ---------------- */
  /* ---------------- 学生状态条 ---------------- */
  function personHTML() {
    var b = ST.base, P = profile();
    var gradeOpts = '';
    for (var g = GRADE_MAX; g >= GRADE_MIN; g--) {
      gradeOpts += '<option value="' + g + '"' + (g === P.grade ? ' selected' : '') + '>' + g + ' 级</option>';
    }
    var majorOpts = MAJORS.map(function (m) {
      return '<option value="' + m.id + '"' + (m.id === P.majorId ? ' selected' : '') + '>' +
        esc(m.n) + '（' + esc(m.cat) + '）</option>';
    }).join('');
    /* 兴趣方向随专业变化：选项由当前专业的方向表直接生成 */
    var dl = dirsOf(P.majorId);
    var dirOpts = dl.map(function (d) {
      return '<option value="' + d.id + '"' + (d.id === P.dirId ? ' selected' : '') + '>' + esc(d.n) + '</option>';
    }).join('');

    return '<div class="grs-edit" role="group" aria-label="人物信息">' +
      '<div class="grs-edit-in">' +
      '<div class="grs-edit-l">人物信息 ' + tip('person') + ' · 这些是推演的「起点」，改动会同时作用于三套方案</div>' +

      '<div class="grs-ed"><label for="gsMajor">专业</label>' +
      '<select id="gsMajor" data-gs-sel="majorId">' + majorOpts + '</select>' +
      '<span class="grs-ed-h">决定课业难度、出口权重与可选方向</span></div>' +

      '<div class="grs-ed"><label for="gsDir">感兴趣方向</label>' +
      '<select id="gsDir" data-gs-sel="dirId">' + dirOpts + '</select>' +
      '<span class="grs-ed-h" data-gs-hint="dir">随专业变化 · 共 ' + dl.length + ' 个方向，决定预测里的就业 / 考研细分</span></div>' +

      '<div class="grs-ed"><label for="gsGrade">年级</label>' +
      '<select id="gsGrade" data-gs-sel="grade">' + gradeOpts + '</select>' +
      '<span class="grs-ed-h">标准毕业年份 <b>' + (P.grade + 4) + '</b></span></div>' +

      '<div class="grs-ed"><label for="gsGY">预计毕业年份</label>' +
      '<input type="number" id="gsGY" data-gs-num="gradYear" min="' + (P.grade + 3) + '" max="' + (P.grade + 6) + '" step="1" value="' + P.gradYear + '">' +
      '<span class="grs-ed-h">可早于或晚于学制，用来核对落点</span></div>' +

      '<div class="grs-ed"><label for="gsGPA">平均绩点</label>' +
      '<input type="number" id="gsGPA" data-gs-num="gpa" min="1" max="4" step="0.01" value="' + (Math.round(P.gpa * 100) / 100).toFixed(2) + '">' +
      '<span class="grs-ed-h">学位线 2.0 · 保研参考 3.5</span></div>' +

      '<div class="grs-ed"><label for="gsFail">其他课程挂科门次</label>' +
      '<input type="number" id="gsFail" data-gs-num="fails" min="0" max="12" step="1" value="' + P.fails + '">' +
      '<span class="grs-ed-h" data-gs-hint="fails">' + failHint(P) + '</span></div>' +

      '<div class="grs-edit-l">学籍状态 ' + tip('status') + ' · 这几项决定约束体检的起点</div>' +

      '<div class="grs-ed"><label>数据结构（核心课）</label><div class="grs-sw">' +
      '<button type="button" data-gs-base-flag="dsPassed" data-v="false" class="' + (!b.dsPassed ? 'on' : '') + '" title="仍挂科，需重修">待重修</button>' +
      '<button type="button" data-gs-base-flag="dsPassed" data-v="true" class="' + (b.dsPassed ? 'on' : '') + '" title="已补考通过">已补考通过</button>' +
      '</div></div>' +
      '<div class="grs-ed"><label>CET-4</label><div class="grs-sw">' +
      '<button type="button" data-gs-base-flag="cet4" data-v="false" class="' + (!b.cet4 ? 'on' : '') + '">未通过</button>' +
      '<button type="button" data-gs-base-flag="cet4" data-v="true" class="' + (b.cet4 ? 'on' : '') + '">已通过</button>' +
      '</div></div>' +
      '<div class="grs-ed"><label>体测（50 分达标）</label><div class="grs-sw">' +
      '<button type="button" data-gs-base-flag="fit48" data-v="48" class="' + (b.fitness < 50 ? 'on' : '') + '" title="48 分，未达标">48 分</button>' +
      '<button type="button" data-gs-base-flag="fit48" data-v="56" class="' + (b.fitness >= 50 ? 'on' : '') + '" title="56 分，已达标">56 分</button>' +
      '</div></div>' +
      '<div class="grs-ed"><label>实践学分</label><div class="grs-sw">' +
      '<button type="button" data-gs-base-flag="prac" data-v="4" class="' + (b.practice < 6 ? 'on' : '') + '">4 / 6</button>' +
      '<button type="button" data-gs-base-flag="prac" data-v="6" class="' + (b.practice >= 6 ? 'on' : '') + '">6 / 6</button>' +
      '</div></div>' +

      '</div></div>';
  }

  /* 「其他课程挂科门次」的即时说明：只解释，不回写输入 */
  function failHint(P) {
    if (P.fails === 0 && P.dsFail === 0) return '0 门 = 无挂科记录，重修池为空';
    if (P.fails === 0) return '不含数据结构；该项待重修，已通过请切换下方开关';
    return '不含数据结构 · 起点合计 ' + P.failsBase + ' 门';
  }

  function snapInner() {
    var b = ST.base, P = profile();
    var M = majorOf(P.majorId);
    var isOpen = Q('.grs-edit') ? Q('.grs-edit').classList.contains('open') : false;
    var cells = [
      ['已修学分', P.credits + ' <i>/ 160</i>', ''],
      ['平均绩点', (Math.round(P.gpa * 100) / 100).toFixed(2), ''],
      ['累计挂科', P.failsBase + ' <i>门</i>', P.failsBase === 0 ? 'ok' : (P.failsBase <= 2 ? 'warn' : 'risk')],
      ['必修进度', P.requiredDone + ' <i>/ 118</i>', ''],
      ['专业选修', P.majorElec + ' <i>/ 24</i>', 'warn'],
      ['CET-4', b.cet4 ? '已通过' : '未通过', b.cet4 ? 'ok' : 'risk'],
      ['体测', b.fitness + ' <i>分</i>', b.fitness >= 50 ? 'ok' : 'risk'],
      ['实践学分', P.practice + ' <i>/ 6</i>', P.practice >= 6 ? 'ok' : 'warn']
    ];
    return '<div class="grs-snap-id"><b>林知远 · 2023031218 ' + tip('snap') + '</b><span>' + esc(M.n) + ' · ' + P.grade +
      ' 级 · 预计 ' + P.gradYear + ' 年毕业</span></div>' +
      cells.map(function (s) {
        return '<div class="grs-snap-i ' + s[2] + '"><span>' + s[0] + '</span><b>' + s[1] + '</b></div>';
      }).join('') +
      '<div class="grs-snap-more"><button type="button" class="grs-lk pri' + (isOpen ? ' on' : '') + '" data-gs-edit="1">' +
      (isOpen ? '收起人物信息' : '填写人物信息') + '</button></div>';
  }

  function pageHTML() {
    var b = ST.base;

    return '<section class="p-hero sm"><div class="p-hero-in">' +
      '<div class="crumb"><a href="#/">首页</a><span class="sep">/</span><span>毕业沙盘</span></div>' +
      '<h1>毕业沙盘</h1>' +
      '<p class="p-intro">先填专业、感兴趣方向、年级、绩点与挂科门次，再把这名学生放进毕业规则里推演 ' + ST.runs + ' 次：能不能毕业、走哪条路毕业、毕业后大概落在哪一类行业与哪个考研方向。调策略、调投入、调假设，看整个分布怎么移动。这里没有标准答案，只有不同选择下的概率与代价。</p>' +
      '</div><span class="p-no">C / SANDBOX</span></section>' +

      '<div class="grs"><div class="grs-bar"><div class="grs-bar-in">' +
      '<div class="grs-snap">' + snapInner() + '</div>' +
      personHTML() +
      '</div></div>' +

      '<div class="grs-wrap">' +
      '<aside class="grs-side" id="grsSide">' + sideHTML() + '</aside>' +
      '<div class="grs-main" id="grsMain">' +
      '<div class="grs-tabs">' +
      '<button type="button" class="grs-tab ' + (ST.tab === 'result' ? 'on' : '') + '" data-gs-tab="result">当前方案</button>' +
      '<button type="button" class="grs-tab ' + (ST.tab === 'compare' ? 'on' : '') + '" data-gs-tab="compare">方案对比<i>3</i></button>' +
      '<button type="button" class="grs-tab ' + (ST.tab === 'records' ? 'on' : '') + '" data-gs-tab="records">推演记录<i>' + ST.records.length + '</i></button>' +
      '<span class="gp-sp">演示数据 · 不构成学籍结论</span>' +
      '</div><div id="grsBody"></div></div>' +
      '</div></div>';
  }

  /* ---------------- 绘制 ---------------- */
  var raf = 0;
  function schedule() {
    if (raf) return;
    raf = requestAnimationFrame(function () { raf = 0; paintBody(); });
  }
  function paintBody() {
    var body = Q('#grsBody');
    if (!body) return;
    var res = computeAll();
    if (ST.tab === 'result') body.innerHTML = viewResult(res);
    else if (ST.tab === 'compare') body.innerHTML = viewCompare(res);
    else body.innerHTML = viewRecords();
    ST.replay.i = clamp(ST.replay.i, 0, Math.max(0, res[ST.active].rep.terms.length - 1));
    pruneTip();
  }
  function paintSide() {
    var s = Q('#grsSide');
    if (s) s.innerHTML = sideHTML();
    pruneTip();
  }
  /* 只刷新数值：状态条 + 挂科说明。不动输入框 DOM，避免打断正在输入的焦点 */
  function syncSnap() {
    var bar = Q('.grs-snap');
    if (bar) bar.innerHTML = snapInner();
    var hint = Q('[data-gs-hint="fails"]');
    if (hint) hint.textContent = failHint(profile());
  }
  /* 重建面板：只有「年级 / 专业」这种会改变选项范围的字段才需要 */
  function paintSnap(rebuild) {
    syncSnap();
    if (!rebuild) return;
    var ed = Q('.grs-edit');
    if (ed && ed.parentNode) {
      var open = ed.classList.contains('open');
      var tmp = document.createElement('div');
      tmp.innerHTML = personHTML();
      var nw = tmp.firstChild;
      if (open) nw.classList.add('open');
      ed.parentNode.replaceChild(nw, ed);
      pruneTip();
    }
  }
  function afterBaseChange(rebuild) {
    CACHE.key = '';
    paintSnap(!!rebuild);
    schedule();
    save();
  }

  /* ---------------- 事件 ---------------- */
  var bound = false;
  function bind() {
    if (bound) return; bound = true;

    document.addEventListener('input', function (e) {
      var r = e.target.closest('[data-gs-range]');
      if (r) {
        var k = r.getAttribute('data-gs-range');
        var v = parseFloat(r.value);
        ST.scen[ST.active][k] = v;
        var lab = Q('[data-gs-out="' + k + '"]');
        if (lab) lab.textContent = fieldVal(k, v);
        schedule(); return;
      }
      var rb = e.target.closest('[data-gs-base]');
      if (rb) {
        /* 兼容旧版基线滑块（现已改为数字输入，走 change 事件） */
        var bk = rb.getAttribute('data-gs-base');
        ST.base[bk] = parseFloat(rb.value);
        syncSnap(); schedule(); return;
      }
    });

    document.addEventListener('change', function (e) {
      /* 专业 / 年级：下拉选择 */
      var sel = e.target.closest('[data-gs-sel]');
      if (sel) {
        var sk = sel.getAttribute('data-gs-sel');
        if (sk === 'majorId') {
          ST.base.majorId = MMAP[sel.value] ? sel.value : 'cs';
          /* 换专业后原方向多半不属于新专业：落到新专业的第一个方向，避免出现不存在的选项 */
          ST.base.dirId = dirsOf(ST.base.majorId)[0].id;
        } else if (sk === 'dirId') {
          ST.base.dirId = dirOf(ST.base.majorId, sel.value).id;
          ST.replay = { i: 0, playing: false, pick: null };
          /* 方向只影响预测卡的类内细分，不改变推演结果，因此不必重建面板 */
          afterBaseChange(false); return;
        } else if (sk === 'grade') {
          var og = normGrade(ST.base.grade);
          ST.base.grade = normGrade(sel.value);
          /* 若预计毕业年份还是默认值，就跟着年级一起平移 */
          if (Math.round(+ST.base.gradYear) === og + 4) ST.base.gradYear = ST.base.grade + 4;
          ST.base.gradYear = normGradYear(ST.base.gradYear, ST.base.grade);
        }
        ST.replay = { i: 0, playing: false, pick: null };
        /* 专业 / 年级会改变下拉选项与年份取值范围，需要重建面板 */
        afterBaseChange(true); return;
      }

      /* 绩点 / 挂科门次 / 预计毕业年份：手动输入 */
      var num = e.target.closest('[data-gs-num]');
      if (num) {
        var nk = num.getAttribute('data-gs-num');
        var raw = parseFloat(num.value);
        if (!isFinite(raw)) {
          /* 空值：把输入框恢复成上一个有效值，不再整块重建 */
          num.value = nk === 'gpa' ? (Math.round(ST.base.gpa * 100) / 100).toFixed(2)
            : (nk === 'fails' ? Math.round(+ST.base.fails || 0) : Math.round(+ST.base.gradYear));
          syncSnap(); return;
        }
        var nv;
        if (nk === 'gpa') nv = clamp(Math.round(raw * 100) / 100, 1, 4);
        else if (nk === 'fails') nv = clamp(Math.round(raw), 0, 12);
        else nv = normGradYear(raw, ST.base.grade);
        ST.base[nk] = nv;
        /* 夹紧后的值就地写回输入框，用户看到的就是真正生效的值 */
        if (String(num.value) !== String(nv)) num.value = nv;
        afterBaseChange(false); return;
      }

      var s = e.target.closest('[data-gs-seed]');
      if (s) {
        var v = parseInt(s.value, 10);
        ST.seed = (isFinite(v) && v > 0) ? v : 20261118;
        CACHE.key = '';
        schedule(); save(); return;
      }
    });

    document.addEventListener('click', function (e) {
      var t;

      /* 板块问号：点击固定 / 再点关闭。放在最前，避免连带触发卡片里的其它动作 */
      if ((t = e.target.closest('[data-gs-tip]'))) {
        e.preventDefault();
        toggleTip(t);
        return;
      }

      /* 折叠参数组 */
      if ((t = e.target.closest('[data-gs-fold]'))) {
        var grp = t.parentElement;
        grp.classList.toggle('closed');
        return;
      }

      /* 切换方案 */
      if ((t = e.target.closest('[data-gs-scen]'))) {
        ST.active = t.getAttribute('data-gs-scen');
        ST.replay = { i: 0, playing: false, pick: null };
        paintSide(); schedule(); save(); return;
      }

      /* 分段选择 */
      var sb = e.target.closest('[data-gs-seg] button');
      if (sb) {
        var wrap = sb.parentElement, k = wrap.getAttribute('data-gs-seg'), raw = sb.getAttribute('data-v');
        var f = null;
        for (var i = 0; i < FIELDS.length; i++) if (FIELDS[i].k === k) f = FIELDS[i];
        var val = raw;
        if (f && f.opts) {
          for (var j = 0; j < f.opts.length; j++) if (String(f.opts[j][0]) === raw) val = f.opts[j][0];
        }
        ST.scen[ST.active][k] = val;
        paintSide(); schedule(); save(); return;
      }

      /* 基线开关 */
      if ((t = e.target.closest('[data-gs-base-flag]'))) {
        var fk = t.getAttribute('data-gs-base-flag'), fv = t.getAttribute('data-v');
        if (fk === 'dsPassed') ST.base.dsPassed = (fv === 'true');
        else if (fk === 'cet4') ST.base.cet4 = (fv === 'true');
        else if (fk === 'fit48') ST.base.fitness = parseInt(fv, 10);
        else if (fk === 'prac') ST.base.practice = parseInt(fv, 10);
        QA('[data-gs-base-flag="' + fk + '"]').forEach(function (b) {
          b.classList.toggle('on', b.getAttribute('data-v') === fv);
        });
        syncSnap(); CACHE.key = ''; schedule(); save(); return;
      }

      /* 展开 / 收起人物信息 */
      if (e.target.closest('[data-gs-edit]')) {
        var ed = Q('.grs-edit');
        if (ed) {
          ed.classList.toggle('open');
          var lk = Q('[data-gs-edit]');
          if (lk) lk.classList.toggle('on');
        }
        return;
      }

      /* Tab */
      if ((t = e.target.closest('[data-gs-tab]'))) {
        ST.tab = t.getAttribute('data-gs-tab');
        QA('.grs-tab').forEach(function (b) { b.classList.toggle('on', b === t); });
        ST.replay.playing = false;
        paintBody(); save(); return;
      }

      /* 恢复默认 */
      if (e.target.closest('[data-gs-reset]')) {
        var d = defaults();
        ST.scen[ST.active] = d.scen[ST.active];
        ST.replay = { i: 0, playing: false, pick: null };
        CACHE.key = '';
        paintSide(); paintBody(); save(); return;
      }

      /* 换种子 */
      if (e.target.closest('[data-gs-reseed]')) {
        ST.seed = Math.floor(Math.random() * 900000) + 100000;
        CACHE.key = '';
        var sd = Q('[data-gs-seed]'); if (sd) sd.value = ST.seed;
        schedule(); save(); return;
      }

      /* 存入记录 */
      if (e.target.closest('[data-gs-save]')) {
        var res = computeAll(), R = res[ST.active], P = profile();
        var now = new Date();
        var tm = ('0' + (now.getMonth() + 1)).slice(-2) + '-' + ('0' + now.getDate()).slice(-2) + ' ' +
          ('0' + now.getHours()).slice(-2) + ':' + ('0' + now.getMinutes()).slice(-2);
        ST.records.unshift({
          tm: tm, seed: ST.seed, scen: ST.active, scenName: R.sc.name,
          name: '方案 ' + ST.active, runs: ST.runs,
          major: P.majorName, grade: P.grade, gpa: P.gpa, fails: P.fails, gradYear: P.gradYear,
          degreeP: R.degreeP, gradP: R.gradP, term: Math.round(R.medTerm) || 0,
          params: JSON.parse(JSON.stringify(ST.scen[ST.active])),
          base: JSON.parse(JSON.stringify(ST.base))
        });
        ST.records = ST.records.slice(0, 12);
        save();
        var tabRec = document.querySelector('[data-gs-tab="records"] i');
        if (tabRec) tabRec.textContent = ST.records.length;
        var btn = e.target.closest('[data-gs-save]');
        if (btn) { var old = btn.textContent; btn.textContent = '已保存'; setTimeout(function () { btn.textContent = old; }, 1400); }
        paintBody();
        return;
      }

      /* 复现 */
      if ((t = e.target.closest('[data-gs-restore]'))) {
        var r = ST.records[+t.getAttribute('data-gs-restore')];
        if (!r) return;
        ST.active = r.scen;
        ST.scen[r.scen] = JSON.parse(JSON.stringify(r.params));
        ST.base = JSON.parse(JSON.stringify(r.base));
        ST.seed = r.seed;
        ST.tab = 'result';
        ST.replay = { i: 0, playing: false, pick: null };
        CACHE.key = '';
        render();
        return;
      }
      if ((t = e.target.closest('[data-gs-del]'))) {
        ST.records.splice(+t.getAttribute('data-gs-del'), 1);
        save(); paintBody(); return;
      }

      /* 回放 */
      if ((t = e.target.closest('[data-gs-pick]'))) {
        ST.replay.pick = t.getAttribute('data-gs-pick');
        ST.replay.i = 0;
        ST.replay.playing = false;
        refreshReplay(); return;
      }
      if ((t = e.target.closest('[data-gs-term]'))) {
        ST.replay.i = +t.getAttribute('data-gs-term');
        ST.replay.playing = false;
        refreshReplay(); return;
      }
      if ((t = e.target.closest('[data-gs-step]'))) {
        ST.replay.playing = false;
        ST.replay.i += +t.getAttribute('data-gs-step');
        refreshReplay(); return;
      }
      if (e.target.closest('[data-gs-play]')) {
        togglePlay(); return;
      }
    });

    document.addEventListener('keydown', function (e) {
      if (e.key === 'Escape' && tipAnchor) { hideTip(); return; }
      if (!Q('#grsBody') || ST.tab !== 'result') return;
      if (e.target && /INPUT|TEXTAREA|SELECT/.test(e.target.tagName)) return;
      if (ST.replay.playing) return;
      if (e.key === 'ArrowRight') { ST.replay.i++; refreshReplay(); }
      if (e.key === 'ArrowLeft' && ST.replay.i > 0) { ST.replay.i--; refreshReplay(); }
    });

    /* ---- 板块问号的悬停 / 固定 / 位置跟随 ----
       悬停：进入图标即显示，移开即隐藏；已经固定时，悬停其它图标不抢焦点。
       固定：点击问号固定，再点同一个问号或点空白处关闭。 */
    document.addEventListener('pointerover', function (e) {
      var a = e.target.closest && e.target.closest('[data-gs-tip]');
      if (!a || tipPinned || a === tipAnchor) return;
      showTip(a, false);
    });
    document.addEventListener('pointerout', function (e) {
      var a = e.target.closest && e.target.closest('[data-gs-tip]');
      if (!a || tipPinned) return;
      var to = e.relatedTarget;
      if (to && (to === a || (tipPop && tipPop.contains(to)))) return;
      hideTip();
    });
    /* 键盘可达：Tab 聚焦即预览，失焦即收起（固定状态除外） */
    document.addEventListener('focusin', function (e) {
      var a = e.target.closest && e.target.closest('[data-gs-tip]');
      if (a && !tipPinned) showTip(a, false);
    });
    document.addEventListener('focusout', function (e) {
      var a = e.target.closest && e.target.closest('[data-gs-tip]');
      if (a && !tipPinned) hideTip();
    });
    document.addEventListener('click', function (e) {
      if (!tipAnchor || tipPinned === false) return;
      if (e.target.closest && e.target.closest('[data-gs-tip]')) return;
      hideTip();
    });
    /* 滚动（含左侧面板内部滚动）与窗口尺寸变化时重新贴合图标 */
    window.addEventListener('scroll', function () { if (tipAnchor) placeTip(); }, true);
    window.addEventListener('resize', function () { if (tipAnchor) placeTip(); });
  }

  var playTimer = null;
  function togglePlay() {
    if (ST.replay.playing) {
      ST.replay.playing = false;
      if (playTimer) { clearInterval(playTimer); playTimer = null; }
      refreshReplay(); return;
    }
    var res = computeAll();
    var total = res[ST.active].rep.terms.length;
    if (ST.replay.i >= total - 1) ST.replay.i = 0;
    ST.replay.playing = true;
    refreshReplay();
    playTimer = setInterval(function () {
      var r2 = CACHE.res[ST.active].rep.terms.length;
      if (ST.replay.i >= r2 - 1) {
        ST.replay.playing = false;
        if (playTimer) { clearInterval(playTimer); playTimer = null; }
        refreshReplay(); return;
      }
      ST.replay.i++;
      refreshReplay();
    }, 900);
  }

  function refreshReplay() {
    var body = Q('#grsBody');
    if (!body) return;
    var res = CACHE.res || computeAll();
    var R = res[ST.active];
    ST.replay.i = clamp(ST.replay.i, 0, Math.max(0, R.rep.terms.length - 1));
    var host = Q('#grsReplayCard');
    if (!host) { paintBody(); return; }
    var wrap = document.createElement('div');
    wrap.innerHTML = replayHTML(R);
    if (host.parentNode) host.parentNode.replaceChild(wrap.firstChild, host);
    pruneTip();
  }

  /* ---------------- 入口 ---------------- */
  function render() {
    var app = document.getElementById('app');
    if (!app) return;
    ST = ST || load();
    app.innerHTML = pageHTML();
    bind();
    CACHE.key = '';
    paintBody();
    if (typeof renderNav === 'function') {
      try { renderNav('graduation'); } catch (e) { }
    }
    document.title = '毕业沙盘 · 智园通';
    if (typeof syncHeader === 'function') { try { syncHeader(); } catch (e) { } }
    window.scrollTo(0, 0);
  }


  window.render_graduation = function (sub) {
    ST = load();
    if (sub === 'compare' || sub === 'records' || sub === 'result') ST.tab = sub;
    render();
  };

  /* 本脚本在主导航脚本之后注入：首屏直接命中 #/graduation 时，route() 已经先跑过一次并落到 404。
     这里补一次重新路由，保证深链可用。 */
  function retry() {
    if (/^#\/graduation/.test(location.hash || '') && !document.querySelector('.grs')) {
      try { window.dispatchEvent(new Event('hashchange')); } catch (e) { }
    }
  }
  retry();
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', retry);
})();
