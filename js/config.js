(function(){
const G = window.G;

/* 构建号：和 index.html 里的 ?v= 保持一致。
   设置面板会显示它，用来确认浏览器拿到的到底是哪一版脚本。 */
G.BUILD = '20261201-01';

const STAR_TYPES = [
  {id:'red',   name:'红矮星', color:'#ff7a52', core:'#ffc9a8', w:.600, size:0.70, value:1,   glow:0.45},
  {id:'yellow',name:'黄矮星', color:'#ffd36b', core:'#fff6d8', w:.260, size:0.95, value:5,   glow:0.62},
  {id:'blue',  name:'蓝巨星', color:'#7fd4ff', core:'#e8fbff', w:.080, size:1.25, value:20,  glow:0.80},
  {id:'white', name:'白矮星', color:'#dfeaff', core:'#ffffff', w:.048, size:0.60, value:100, glow:0.70},
  {id:'black', name:'黑洞',   color:'#ff5b8a', core:'#2a0a14', w:.007, size:1.00, value:1000,glow:0.55},
  {id:'pulsar',name:'脉冲星', color:'#c8a6ff', core:'#ffffff', w:.005, size:0.85, value:300,  glow:0.90}
];

const BUILDINGS = [
  {id:'b1', name:'业余望远镜', icon:'◎', base:3,     out:0.1,   desc:'50mm 折射镜'},
  {id:'b2', name:'天文台',     icon:'⊙', base:20,    out:0.4,   desc:'圆顶反射镜'},
  {id:'b3', name:'巡天相机',   icon:'▣', base:220,   out:2,     desc:'广角自动拍摄'},
  {id:'b4', name:'射电阵列',   icon:'⋔', base:2400,  out:10,    desc:'多天线干涉'},
  // 收拢旧科技倍率后，成长突破由中高阶设施承担；前四种设备不变。
  {id:'b5', name:'太空望远镜', icon:'◍', base:26000, out:144,   desc:'近地轨道光学镜', vision:2},
  {id:'b6', name:'轨道观测站', icon:'⊛', base:2.8e5, out:690,   desc:'高轨常驻测站', need:1e5},
  {id:'b7', name:'星表引擎',   icon:'⧉', base:4e6,   out:3300,  desc:'自动识别入库', tech:'r4'},
  {id:'b8', name:'深空探测器', icon:'⍟', base:6.6e7, out:18000, desc:'远距离就近采样', need:1e9},
  {id:'b9', name:'引力透镜阵', icon:'⊘', base:1.02e9,out:90000, desc:'利用前景质量聚焦', tech:'r8'},
  {id:'b10',name:'相干观测网', icon:'⋈', base:1.5e10,out:4.8e5, desc:'跨星区同步采样', tech:'r11'},
  {id:'b11',name:'远端中继站', icon:'⟳', base:2e11,  out:3e6,   desc:'超远距数据回传', vision:5},
  {id:'b12',name:'深空主阵',   icon:'✺', base:2.8e12,out:1.95e7, desc:'全波段极限曝光', tech:'r12'}
];

const CLICK_UPGRADES = [
  {id:'c1', name:'校准目镜', icon:'◉', cost:90,    mul:2,   desc:'点击 ×2'},
  {id:'c2', name:'星表缓存', icon:'▤', cost:1200,  mul:2, desc:'点击 ×2'},
  {id:'c3', name:'双路采样', icon:'∷', cost:15000, mul:2, desc:'点击 ×2'},
  {id:'c4', name:'同步读出', icon:'⌁', cost:2e4,   pct:.01, desc:'点击 += 秒产出 1%'},
  {id:'c5', name:'并行采样', icon:'⊞', cost:1e6,   mul:2.5, desc:'点击 ×2.5'},
  {id:'c6', name:'联合测光', icon:'✧', cost:3e6,   pct:.02, desc:'点击 += 秒产出 2%'},
  {id:'c7', name:'弱光识别', icon:'✳', cost:1e8,   mul:3, desc:'点击 ×3'},
  {id:'c8', name:'引力微调', icon:'⌖', cost:3e8,   crit:.03, desc:'暴击率 +3%'},
  {id:'c9', name:'多重曝光',   icon:'▦', cost:3e9,   mul:4,   desc:'点击 ×4'},
  {id:'c10',name:'阵列联机', icon:'⧫', cost:3e10,  pct:.04, desc:'点击 += 秒产出 4%'}
];

/* 设施专属升级：数量达到门槛后可在「升级」页花星尘买下，只强化这一类设施。
   取代旧的“达到数量自动 ×1.7”隐式奖励，同一门槛只结算一次。 */
const FACILITY_UP_TIERS = [10,25,50,100,200];
const FACILITY_UP_NAMES = {
  b1:['精密镜片','赤道仪','防抖支架','镀膜主镜','自动寻星'],
  b2:['圆顶自动化','恒温焦平面','光谱仪组','自适应副镜','远程值守'],
  b3:['广角镜组','低噪声传感器','快速快门','拼接焦面','实时预处理'],
  b4:['低噪声接收器','更长基线','相位校准','宽带馈源','自动寻源'],
  b5:['稳像组件','遮阳帆','深冷制冷','大口径副镜','自主排程'],
  b6:['自动值守模块','冗余电源','高速下行链路','批量编排','无人维护'],
  b7:['增量索引','去重模型','并行训练','异常初筛','自适应采样'],
  b8:['离子推进','深空导航','轻量化载荷','中继链路','自主决策'],
  b9:['面形校准','长焦合成','波前传感','多目标跟踪','联合反演'],
  b10:['纠缠分发','时钟同步','节点自检','数据压缩','全域调度'],
  b11:['稳定通道','带宽扩展','双向校验','冗余中继','跨域路由'],
  b12:['极限曝光','背景抑制','全谱接收','事件触发','边界巡查']
};
const FACILITY_UPGRADES = [];
const FACILITY_UP_BY = {};
for(const b of BUILDINGS){
  FACILITY_UP_BY[b.id] = [];
  FACILITY_UP_TIERS.forEach((need, t)=>{
    const up = {
      id:'f_' + b.id + '_' + (t + 1), building:b.id, need, tier:t + 1, mul:2,
      name:(FACILITY_UP_NAMES[b.id] || [])[t] || (b.name + ' 改造 ' + (t + 1)),
      icon:b.icon,
      cost:Math.round(b.base * Math.pow(1.175, need) * 10),
      desc:b.name + '产出 ×2'
    };
    FACILITY_UPGRADES.push(up);
    FACILITY_UP_BY[b.id].push(up);
  });
}

const TECH = [
  {id:'r1', name:'光电读出', cost:3, need:100, click:1.25, desc:'点击基础量 +25%', col:0, row:3},
  {id:'r2', name:'自适应光学', cost:6, vision:2, desc:'拉远至 3 片星海', req:['r1'], col:1, row:4},
  {id:'r3', name:'光谱测光', cost:8, value:1.25, desc:'星尘价值 +25%，发现光谱与脉冲异常', req:['r1'], col:1, row:2},
  {id:'r4', name:'自动编目', cost:16, click:1.5, desc:'解锁星表引擎，点击基础量 ×1.5，发现暗弱天体与残骸', req:['r3'], col:2, row:2},
  {id:'r5', name:'星际中继', cost:30, vision:3, desc:'拉远至 7 片星海', req:['r2'], col:2, row:4},
  {id:'r6', name:'远程值守', cost:60, offline:.8, hours:8, desc:'离线上限 8 小时，效率至少 80%', req:['r5'], col:3, row:5},
  {id:'r7', name:'巨构工程', cost:40, desc:'解锁戴森环、戴森球', req:['r4'], col:3, row:2},
  {id:'r8', name:'引力透镜', cost:100, vision:4, desc:'拉远至 18 片星海，解锁透镜阵与透镜类发现', req:['r5'], col:3, row:4},
  {id:'r9', name:'设施校准', cost:160, g:1.25, desc:'设施产出 +25%，解锁环世界', req:['r7','r8'], col:4, row:3},
  {id:'r10', name:'深空测绘', cost:380, desc:'解锁恒星计算阵列', req:['r9'], col:5, row:3},
  {id:'r11', name:'相干网络', cost:800, vision:5, desc:'拉远至 40 片星海，解锁相干观测网与巡天总控', req:['r10'], col:6, row:3},
  {id:'r12', name:'全域观测', cost:2600, vision:6, desc:'拉远至全星图，解锁深空主阵与深空干线', req:['r11'], col:7, row:3},
  {id:'r13', name:'范围观测', cost:12, area:5, desc:'点击观测量 +24%，射线覆盖更多恒星', req:['r1'], col:1, row:0},
  {id:'r14', name:'弹射观测', cost:55, bounce:{times:1,stars:3}, desc:'弹射 1 次 × 3 颗，点击观测量 ×1.54', req:['r13'], col:2, row:0},
  {id:'r15', name:'连锁采样', cost:500, bounce:{times:2,stars:6}, desc:'弹射 2 次 × 6 颗，替代上一档，点击观测量 ×3.16', req:['r14'], col:3, row:0},
  {id:'r16', name:'连续读出', cost:700, combo:3, desc:'连击窗口 820 毫秒，8 次/秒达 ×4，衰减放缓', req:['r13'], col:2, row:1}
];

/* 星型分布：斑块种子数、稀有星型下限、逐星独立抽取比例。
   种子越多、jitter 越大，星型越均匀；越小则越成片。 */
const STAR_FIELD = {seeds:420, minSeeds:2, jitter:.7};

/* 推近上限（× fitZoom）：固定值，不随科技变化 */
const ZOOM_IN_MAX = 3;

/* 无限画布：去掉相机围栏，视野半径改为以观测点（相机）为圆心。
   false 就退回「一层一容器、相机被夹在容器中央」的旧行为。 */
const INFINITE = true;
const PAN_LIMIT = 2.6;    // 非无限模式下相机可移动的范围（容器半径的倍数）

const COMBO = {
  cap:4,
  window:[460, 620, 760, 820],
  cpsTop:[12, 10, 9, 8],
  durSec:60,
  decay:[.55, .42, .36, .32],
  dpsShare:.05
};

// 视野 = 两件事：能记录到多远 (frac)、能拉多远 (out)
//   推近上限固定为 ZOOM_IN_MAX（3× fitZoom），不随科技变化
//   out：拉远上限，屏幕横跨多少个「星海」。null = 整个宇宙
const VISIONS = [
  {ring:3,  frac:.14, out:1,    name:'邻域',   chapter:0, motif:'eyepiece'},
  {ring:6,  frac:.28, out:3,    name:'星野',   chapter:1, motif:'constellation', meteor:1.5},
  {ring:10, frac:.44, out:7,    name:'银河',   chapter:1, motif:'dust'},
  {ring:14, frac:.60, out:18,   name:'本星系群',chapter:2, motif:'dwarfs'},
  {ring:18, frac:.78, out:40,   name:'宇宙',   chapter:3, motif:'filament'},
  {ring:25, frac:1,   out:null, name:'深空',   chapter:4, motif:'rift'}
];

const CHAPTERS = [
  {name:'开站', sub:'第一章', ring:3,  bg:'#0a1030', neb:['#1b2f6b','#2a1b5e'], tint:'#7fb0ff'},
  {name:'远站', sub:'第二章', ring:8,  bg:'#080d24', neb:['#243a7a','#6a2a5e'], tint:'#9fc4ff'},
  {name:'联测', sub:'第三章', ring:12, bg:'#070a20', neb:['#3b2a7a','#1d4a6b'], tint:'#b6a6ff'},
  {name:'深空', sub:'第四章', ring:16, bg:'#06081a', neb:['#51246b','#1a3c5e'], tint:'#c9a6ff'},
  {name:'总表', sub:'终章', ring:24, bg:'#04050f', neb:['#6b2140','#241a4a'], tint:'#ffb0c4'}
];

const MILESTONES = [
  {id:'m1',  n:1,    name:'第一颗',      log:1},
  {id:'m2',  pct:.01, name:'星表初成',   log:2},
  {id:'m3',  pct:.05, name:'邻域概览',   log:3},
  {id:'m4',  pct:.15, name:'星野展开',   log:4},
  {id:'m5',  pct:.30, name:'三成天区',   log:6},
  {id:'m6',  pct:.50, name:'半程',       log:9},
  {id:'m7',  pct:.75, name:'银河深处',   log:12},
  {id:'m8',  pct:1,   name:'本星系完成', log:16, prestige:true, big:true}
];

/* 研究按历史最高单轮总登记发放，跃迁不重发。
   合计 6,826 点；16 项科技合计 5,470，余额 1,356（收入的 19.9%）。 */
const OBS_MILESTONES = [
  {id:'o1',  n:1,     r:1,    name:'第一颗'},
  {id:'o_readout', n:100, r:3, name:'百颗记录'},
  {id:'o2',  n:2e3,   r:12,   name:'首个星团'},
  {id:'o3',  n:1e4,   r:20,   name:'一万颗'},
  {id:'o4',  n:1e5,   r:40,   name:'十万颗'},
  {id:'o5',  n:1e6,   r:90,   name:'首片星海'},
  {id:'o6',  n:1e7,   r:160,  name:'千万颗'},
  {id:'o7',  n:5e7,   r:300,  name:'半个星系'},
  {id:'o8',  n:2e8,   r:700,  name:'首个星系'},
  {id:'o9',  n:1e9,   r:1200, name:'十亿颗'},
  {id:'o10', n:1e10,  r:1800, name:'百亿颗'},
  {id:'o11', n:1e11,  r:2500, name:'千亿颗'}
];

const CORE_UPGRADES = [
  {id:'u1', name:'熟练读图', icon:'◎', cost:2,   desc:'开局点击 ×10'},
  {id:'u2', name:'留存设备', icon:'⏣', cost:5,   desc:'开局送望远镜与天文台'},
  {id:'u3', name:'设备图纸', icon:'▧', cost:10,  desc:'设施升级费用 -15%'},
  {id:'u4', name:'星核增效', icon:'✦', cost:18,  desc:'每个星核 +5% → +8%'},
  {id:'u5', name:'自动采购', icon:'⟳', cost:30,  desc:'解锁设施自动购买'},
  {id:'u6', name:'常驻增幅', icon:'∞', cost:50,  desc:'设施产出 +10%'},
  {id:'u7', name:'流星监测', icon:'☄', cost:75,  desc:'流星频率 ×2'},
  {id:'u8', name:'巨构蓝图', icon:'⬡', cost:110, desc:'下次起每轮开局送戴森环，占本轮名额'},
  {id:'u9', name:'离线记录', icon:'◷', cost:170, desc:'离线效率 +15%'},
  {id:'u10',name:'留存阵列', icon:'⧉', cost:250, desc:'开局送 1 台射电阵列'}
];

const FACTIONS = [
  {id:'f1', name:'联合观测', icon:'❖', desc:'均衡', bonus:'全局 ×1.5，科技费用 -30%', cost:'禁用暗科技'},
  {id:'f2', name:'快速巡天', icon:'⌁', desc:'点击', bonus:'点击 ×5，暴击 +10%', cost:'设施 ×0.7'},
  {id:'f3', name:'夜间值守', icon:'☾', desc:'离线', bonus:'离线 100%，上限 24h', cost:'点击 ×0.5'},
  {id:'f4', name:'试验组',   icon:'✷', desc:'暗科技', bonus:'熄灭 ×3', cost:'星尘 ×0.5', hidden:true}
];

/* 每种巨构每轮一座；只乘设施产出，不直接乘点击基础量或星尘价值。 */
const MEGAS = [
  {id:'m1', name:'戴森环', icon:'◯', cost:2e5,  mult:2,    max:1, tech:'r7', color:'#ffd36b', desc:'设施产出 ×2'},
  {id:'m2', name:'戴森球', icon:'⬤', cost:2e7,  mult:2,    max:1, tech:'r7', req:'m1', color:'#ffb86b', desc:'设施产出 ×2'},
  {id:'m3', name:'环世界', icon:'◎', cost:2e8,  mult:1.75, max:1, tech:'r9', color:'#85d9b0', desc:'设施产出 ×1.75'},
  {id:'m4', name:'恒星计算阵列', icon:'⬢', cost:3e9, mult:2, max:1, tech:'r10', color:'#91c9ff', desc:'设施产出 ×2'},
  {id:'m5', name:'巡天总控', icon:'✷', cost:3e10, mult:2, max:1, tech:'r11', req:'m3', color:'#c8a6ff', desc:'设施产出 ×2'},
  {id:'m6', name:'深空干线', icon:'⌇', cost:3e11, mult:2.5, max:1, tech:'r12', color:'#a9eef2', desc:'设施产出 ×2.5'}
];

const ACHIEVEMENTS = [
  {id:'a1', name:'首条记录', cond:s=>s.stats.totalObserved>=1, desc:'观测 1 颗恒星'},
  {id:'a2', name:'百万星表', cond:s=>s.stats.totalObserved>=1e6, desc:'累计观测 100 万颗'},
  {id:'a3', name:'千亿星表', cond:s=>s.stats.totalObserved>=1e11, desc:'累计观测 1,000 亿颗'},
  {id:'a4', name:'手动记录', cond:s=>s.stats.clicks>=1000, desc:'点击 1,000 次'},
  {id:'a5', name:'五万次点击', cond:s=>s.stats.clicks>=50000, desc:'点击 5 万次'},
  {id:'a6', name:'百连击', cond:s=>s.stats.bestCombo>=100, desc:'达成 100 连击'},
  {id:'a7', name:'十台望远镜', cond:s=>s.buildings.b1>=10, desc:'拥有 10 台业余望远镜'},
  {id:'a8', name:'两百座设施', cond:s=>s.stats.buildingsBuilt>=200, desc:'累计购买 200 座设施'},
  {id:'a9', name:'首座巨构', cond:s=>s.stats.megasBuilt>=1, desc:'建成 1 座巨构'},
  {id:'a10',name:'三项工程', cond:s=>Object.values(s.megas).filter(n=>n>0).length>=3, desc:'同一轮拥有 3 种巨构'},
  {id:'a11',name:'首颗流星', cond:s=>s.stats.meteors>=1, desc:'捕捉 1 颗流星'},
  {id:'a12',name:'二十五颗流星', cond:s=>s.stats.meteors>=25, desc:'捕捉 25 颗流星'},
  {id:'a13',name:'首次跃迁', cond:s=>s.stats.prestiges>=1, desc:'完成 1 次跃迁'},
  {id:'a14',name:'流派选择', cond:s=>Object.keys(s.stats.factionsUsed||{}).length>=1, desc:'选择流派完成跃迁'},
  {id:'a15',name:'凌晨值班', cond:s=>{const h=new Date().getHours();return s.stats.totalObserved>1e6&&(h>=2&&h<4);}, desc:'2:00–4:00 在线且观测过百万'},
  {id:'a16',name:'全天星表', cond:s=>s.stats.totalObserved>=2e11, desc:'观测 2,000 亿颗恒星'},
  {id:'a17',name:'百次暴击', cond:s=>s.stats.crits>=100, desc:'暴击 100 次'},
  {id:'a18',name:'三次跃迁', cond:s=>s.stats.prestiges>=3, desc:'完成 3 次跃迁'},
  {id:'a19',name:'百万熄灭', cond:s=>s.stats.extinguished>=1e6, desc:'熄灭 100 万颗恒星'},
  {id:'a20',name:'半数熄灭', cond:s=>G.Universe.destroyedRatio()>=.5, desc:'熄灭比例达到 50%'},
  {id:'a21',name:'保留方案', cond:s=>s.endings.zero, desc:'试验报告中选择继续'},
  {id:'a22',name:'暂停试验', cond:s=>s.endings.last, desc:'试验报告中选择暂停'},
  {id:'a23',name:'对照档案', cond:s=>s.endings.echo, desc:'同时保存全天星表与试验报告'},
  {id:'a24',name:'首份总表', cond:s=>s.mv && s.mv.life>=1, desc:'封存 1 份总表'},
  {id:'a25',name:'十份总表', cond:s=>s.mv && s.mv.life>=10, desc:'封存 10 份总表'},
  {id:'a26',name:'二次跃迁', cond:s=>s.stats.prestiges>=2, desc:'完成 2 次跃迁'},
  {id:'a27',name:'百份总表', cond:s=>s.mv && s.mv.life>=100, desc:'封存 100 份总表'}
];

// 发现卡片只有一次处理动作；报价在发现时确定，日志记录已经核实的结果。
const DISCOVERIES = [
  {id:'experiment', name:'试验记录', dark:true, reward:'fragments', action:'存档',
    story:'远站发来一份抽能试验报告：目标恒星亮度下降，接收端读数上升。',
    result:'已存入暗物质栏。启用后会损耗已登记的恒星。'},
  {id:'probe', name:'旧探测器', reward:'dust', log:5, action:'读取', locate:true,
    story:'收到低功率信标，存储器内有旧校准表。',
    result:'校准表可用，省下一笔调试开销。'},
  {id:'plate', name:'重号底片', reward:'research', log:7, action:'拆分', locate:true,
    story:'旧星表将两颗近距恒星记成了同一编号。',
    result:'已拆成两条记录。'},
  {id:'service', name:'检修单', reward:'dust', log:8, action:'归档',
    story:'数据包夹着一份赤道仪检修单和拆装图。',
    result:'图纸已转交机房。'},
  {id:'binary', name:'食双星', reward:'research', log:10, action:'入库', locate:true,
    story:'单点光源出现固定周期的亮度跌落。',
    result:'按食双星入库。'},
  {id:'pulse', name:'周期脉冲', tech:'r3', reward:'research', log:11, action:'记录', locate:true,
    story:'多频段同时收到等间隔脉冲信号。',
    result:'确认为脉冲星，已用作授时参考。'},
  {id:'lines', name:'谱线偏移', tech:'r3', reward:'research', log:13, action:'存档', locate:true,
    story:'一颗暗星的吸收线偏离标准位置，校准灯读数正常。',
    result:'排除仪器误差，原始光谱留待复测。'},
  {id:'lens', name:'透镜重像', tech:'r8', reward:'research', log:14, action:'合并', locate:true,
    story:'两处光斑光谱一致，中间存在大质量前景天体。',
    result:'确认为引力透镜重像，合并为同一光源。'},
  {id:'beacon', name:'导航浮标', tech:'r8', reward:'dust', log:15, action:'导入', locate:true,
    story:'旧浮标仍在广播参考星坐标。',
    result:'有效坐标已导入星表。'},
  {id:'dustband', name:'尘埃带暗星', tech:'r4', reward:'research', log:18, action:'收录', locate:true,
    story:'长曝光叠加后，尘埃带边缘显出几颗暗星。',
    result:'已收录，模糊点标为待查。'},
  {id:'ring', name:'环状残骸', tech:'r4', reward:'dust', log:19, action:'测绘', locate:true,
    story:'恒星前方存在规则遮光，轮廓呈残缺环状。',
    result:'结构尺寸已入工程库。'},
  {id:'clock', name:'钟差记录', tech:'r3', reward:'dust', log:20, action:'修正',
    story:'两站上报的脉冲到达时间相差半拍。',
    result:'修正了B站钟差，数据已对齐。'},
  {id:'emptydock', name:'废弃泊位', tech:'r4', reward:'research', log:21, action:'登记',
    story:'中继站外拍到六个空泊位，无船只与标识。',
    result:'尺寸与接口已登记。'},
  {id:'seeing', name:'视宁度窗口', reward:'boost', amount:2, duration:180000, log:51, action:'记录', locate:true,
    story:'本地上空出现短时稳定视宁度，设施读出明显转好。',
    result:'已按窗口时段提高设施采样率。'}
];

const LOGS = [
  {id:1,  text:'主镜校准完毕，首批发回坐标已入库。'},
  {id:2,  text:'接续旧星表编号，未确认条目保留原注记。'},
  {id:3,  text:'每条记录加上设备编号，便于日后排查误差。'},
  {id:4,  text:'已测天区折叠归档，主屏只留待测区。'},
  {id:5,  text:'导入旧探测器的校准参数，直接沿用。'},
  {id:6,  text:'邻近天区拼接完成，补测了边角漏区。'},
  {id:7,  text:'拆分了一组重号双星，旧号留作索引。'},
  {id:8,  text:'按旧检修图更换了驱动器磨损件。'},
  {id:9,  text:'本星系完成过半。'},
  {id:10, text:'周期性变暗光源确认为食双星。'},
  {id:11, text:'新增脉冲星授时源。'},
  {id:12, text:'整理剩余天区清单，核对交界处重影。'},
  {id:13, text:'暗星红移异常，仪器自检正常，留待复测。'},
  {id:14, text:'两处同光谱光斑确认为引力透镜重像。'},
  {id:15, text:'旧浮标坐标核对完毕，剔除失效项。'},
  {id:16, text:'本星系星表校验通过。'},
  {id:17, text:'载入上轮星核参数，跳过初校。', unlock:s=>s.stats.prestiges>0},
  {id:18, text:'长曝光底片检出尘埃带后方暗星。'},
  {id:19, text:'恒星前方残缺环结构已测绘入库。'},
  {id:20, text:'修正两站钟差，脉冲波形对齐。'},
  {id:21, text:'废弃中继站六个泊位完成测绘。'},
  {id:22, text:'星表引擎上线，自动过滤重号。', unlock:s=>(s.buildings.b7||0)>0},
  {id:23, text:'深空探测器传回首批远端采样。', unlock:s=>(s.buildings.b8||0)>0},
  {id:24, text:'引力透镜阵投用，远距暗星可分辨。', unlock:s=>(s.buildings.b9||0)>0},
  {id:25, text:'相干观测网并网，各区共用星表索引。', unlock:s=>(s.buildings.b10||0)>0},
  {id:26, text:'首座戴森环并网供电。', unlock:s=>(s.megas.m1||0)>0},
  {id:27, text:'戴森球投用，观测站满负荷运行。', unlock:s=>(s.megas.m2||0)>0},
  {id:28, text:'环世界观测区启用。', unlock:s=>(s.megas.m3||0)>0},
  {id:29, text:'恒星计算阵列通过验收。', unlock:s=>(s.megas.m4||0)>0},
  {id:30, text:'巡天总控接管本星系排程。', unlock:s=>(s.megas.m5||0)>0},
  {id:31, text:'深空干线打通，跨星系链路正常。', unlock:s=>(s.megas.m6||0)>0},
  {id:32, text:'全域视图启用。', unlock:s=>s.vision>=6},
  {id:33, text:'已归档十个星系。', unlock:s=>s.archived.filter(Boolean).length>=10},
  {id:34, text:'全天星表两千亿条记录校验通过。', unlock:s=>!!s.endings.door},
  {id:35, text:'早期折射镜封存，手写校准表留档。', unlock:s=>(s.buildings.b1||0)>=30},
  {id:36, text:'正式版星表归档，未查明遗迹维持原注。', unlock:s=>!!s.endings.door},
  {id:37, text:'原始底片与整编星表分库保存。', unlock:s=>!!s.endings.door},
  {id:38, text:'上份总表封存，新建本轮目录。', unlock:s=>(s.mv.life||0)>0},
  {id:39, text:'读取前轮校准记录。', unlock:s=>(s.mv.life||0)>0},
  {id:40, text:'二次交接完成，过期参数移入备注。', unlock:s=>s.stats.prestiges>=2},
  {id:41, text:'第二份总表归档。', unlock:s=>(s.mv.life||0)>=2},
  {id:42, text:'总表移交完毕。', unlock:s=>!!s.endings.door},
  {id:43, text:'熄灭试验占本星系已登记对象的 10%。'},
  {id:44, text:'熄灭比例 30%，原始星表已另存备份。'},
  {id:45, text:'熄灭比例 50%。'},
  {id:46, text:'熄灭比例 70%，可用观测目标减少。'},
  {id:47, text:'熄灭比例 90%，等待处理决定。'},
  {id:48, text:'决定：保留试验方案。'},
  {id:49, text:'决定：暂停试验，恢复常规观测。'},
  {id:50, text:'全天星表与熄灭试验报告并列归档。'},
  {id:51, text:'记录到一次短时稳定视宁度窗口。'}
];

const DARK_TECH = [
  {id:'d1', name:'抽能装置', icon:'☄', cost:{frag:1},          desc:'解锁「熄灭」模式：点击熄灭恒星，获取暗物质'},
  {id:'d2', name:'抑制损耗', icon:'⊖', cost:{dm:1e3},          desc:'熄灭惩罚 -30%'},
  {id:'d3', name:'定向坍缩', icon:'⊕', cost:{dm:5e3},          desc:'熄灭效率 ×5'},
  {id:'d4', name:'余热回收', icon:'♻', cost:{dm:5e4},          desc:'熄灭同时获得等量星尘'},
  {id:'d5', name:'连锁诱导', icon:'⋔', cost:{dm:2e5, frag:2},  desc:'熄灭连锁范围扩大'},
  {id:'d6', name:'损耗入账', icon:'▦', cost:{dm:1e6, frag:3},  desc:'熄灭恒星计入观测数'},
  {id:'d7', name:'巨构：黑洞引擎', icon:'⬤', cost:{dm:5e6, frag:3}, desc:'熄灭 ×3，全局 ×2'},
  {id:'d8', name:'范围抽能', icon:'✺', cost:{dm:5e7, frag:5},  desc:'主动：熄灭视野内 5% 恒星（冷却 5 分钟）'},
  {id:'d9', name:'重燃装置', icon:'✦', cost:{dm:2e8, frag:5},  desc:'重燃全部已熄灭恒星'},
  {id:'d10',name:'试验收尾', icon:'⌾', cost:{dm:1e9, frag:13}, desc:'熄灭 99.5% 后可提交处理决定'}
];

const WARN_STAGES = [
  {ratio:.10, log:43, text:'熄灭比例 10%'},
  {ratio:.30, log:44, text:'熄灭比例 30%'},
  {ratio:.50, log:45, text:'熄灭比例 50%'},
  {ratio:.70, log:46, text:'熄灭比例 70%'},
  {ratio:.90, log:47, text:'熄灭比例 90%'}
];

const SHOP_TECH_ORDER = TECH.map(t=>t.id);

/* ── 尺度阶梯 ────────────────────────────────────────────────
   恒星 1
     ×2,000 → 星团      2,000
     ×500   → 星海      1,000,000
     ×200   → 星系      200,000,000
     ×1,000 → 宇宙      200,000,000,000  = 2e11
   ─────────────────────────────────────────────────────────── */
const STARS_PER_CLUSTER = 2000;
const CLUSTERS_PER_SEA = 500;
const SEAS_PER_GALAXY = 200;
const GALAXIES_PER_UNIVERSE = 1000;

const SEA_STARS = STARS_PER_CLUSTER * CLUSTERS_PER_SEA;              // 1e6
const GALAXY_STARS = SEA_STARS * SEAS_PER_GALAXY;                    // 2e8
const UNIVERSE_STARS = GALAXY_STARS * GALAXIES_PER_UNIVERSE;         // 2e11

const PRESTIGE_GALAXIES = 10;          // 归档多少个星系后可跃迁
/* 跃迁资格：已结算星核总量 = floor(sqrt(历史累计生产星尘 / PRESTIGE_K)) */
const PRESTIGE_K = 6e8;
const CELL_STARS = STARS_PER_CLUSTER;
const CELL_DOTS = STARS_PER_CLUSTER;
const DOT_STARS = 1;

// depth: 0 = 最宏观。layer 名字 = “你现在站在哪个容器里”
const LAYERS = [
  {id:'universe', depth:0, see:'星系', inWho:'宇宙',   childStars:GALAXY_STARS, n:GALAXIES_PER_UNIVERSE, glyph:'arc'},
  {id:'galaxy',   depth:1, see:'星海', inWho:'星系',   childStars:SEA_STARS,    n:SEAS_PER_GALAXY,       glyph:'dash'},
  {id:'sea',      depth:2, see:'星团', inWho:'星海',   childStars:STARS_PER_CLUSTER, n:CLUSTERS_PER_SEA, glyph:'dot'},
  {id:'cluster',  depth:3, see:'恒星', inWho:'星团',   childStars:1,            n:STARS_PER_CLUSTER,     glyph:'star'}
];

const HIERARCHY = {
  starsPerDot: DOT_STARS,
  starsPerCell: STARS_PER_CLUSTER,
  clustersPerSea: CLUSTERS_PER_SEA,
  seasPerGalaxy: SEAS_PER_GALAXY,
  galaxiesPerUniverse: GALAXIES_PER_UNIVERSE,
  starsPerCluster: STARS_PER_CLUSTER,
  starsPerSea: SEA_STARS,
  starsPerGalaxy: GALAXY_STARS,
  starsPerUniverse: UNIVERSE_STARS
};


const MV_MODS = [
  {id:'mv1', name:'强光区', icon:'✦', desc:'点击 ×3',      click:3},
  {id:'mv2', name:'密集区', icon:'✷', desc:'设施产出 ×2',  build:2},
  {id:'mv3', name:'清晰度', icon:'◈', desc:'全局 ×1.5',    global:1.5},
  {id:'mv4', name:'富样本', icon:'⌬', desc:'研究 +50%',    research:1.5},
  {id:'mv5', name:'流星群', icon:'☄', desc:'流星频率 ×2',  meteor:2},
  {id:'mv6', name:'高能区', icon:'✧', desc:'暴击率 +8%',   crit:.08}
];

function sectorCap(){ return CELL_STARS; }
function sectorResearch(ring){
  return 1 + Math.floor((ring || 0) * .6);
}

G.CFG = {STAR_TYPES, BUILDINGS, CLICK_UPGRADES, FACILITY_UPGRADES, FACILITY_UP_BY, FACILITY_UP_TIERS,
  OBS_MILESTONES, TECH, VISIONS, CHAPTERS, MILESTONES,
  CORE_UPGRADES, FACTIONS, MEGAS, ACHIEVEMENTS, LOGS, DISCOVERIES, sectorCap, sectorResearch, SHOP_TECH_ORDER,
  DARK_TECH, WARN_STAGES, MV_MODS, UNIVERSE_STARS, GALAXY_STARS, CELL_STARS, CELL_DOTS, DOT_STARS,
  STARS_PER_CLUSTER, CLUSTERS_PER_SEA, SEAS_PER_GALAXY, GALAXIES_PER_UNIVERSE, SEA_STARS,
  PRESTIGE_GALAXIES, PRESTIGE_K, ZOOM_IN_MAX, STAR_FIELD, LAYERS, HIERARCHY, COMBO, INFINITE, PAN_LIMIT};
})();
