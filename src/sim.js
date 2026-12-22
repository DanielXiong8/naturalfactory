/* 自然工厂 · 核心模拟
 * 64×64 网格 / 12 地区 / 两物种 / 资源 / 稳定度 / EP
 */
(function () {
  const NF = (window.NF = window.NF || {});

  NF.GRID = 64;
  NF.CELLS = NF.GRID * NF.GRID;
  NF.MAX_TICKS = 600;
  NF.TICK_MS = 200;
  // 干旱期间资源再生乘数（2026-12-15 规则冻结：全图统一固定 ×0.45，不随语句强度变化）
  NF.DROUGHT_REGEN = 0.45;
  // 开放港口时相邻地区间的跨区扩散权重（相对基准 1）
  NF.PORT_SPREAD = 1.6;
  // 全球生态防御研究（解药 analog）速率：出现地区反应后逐步推进，快于/慢于取决于反应区数、科研院校与 A 的抗性
  NF.RESEARCH_RATE = 0.00035;
  // 主动能力（对齐 Plague Inc 的 ACTIVE ABILITIES：花 EP + 冷却，点地图选目标地区）
  NF.ABILITIES = {
    burst: { name: "孢子爆发", cost: 4, cooldown: 50, duration: 30, desc: "目标地区物种 A 密度提高 0.18，跨区扩散速度提高至 1.5 倍，持续 30 天" },
    pulse: { name: "资源脉冲", cost: 3, cooldown: 60, duration: 60, desc: "目标地区资源再生速度提高至 1.4 倍，持续 60 天" },
    suppress: { name: "抑制波", cost: 5, cooldown: 70, duration: 0, desc: "目标地区物种 B 生物量减少 35%" }
  };
  NF.REGION_COLS = 4;
  NF.REGION_ROWS = 3;
  NF.REGIONS = NF.REGION_COLS * NF.REGION_ROWS;
  NF.COL_EDGES = [0, 16, 32, 48, 64];
  NF.ROW_EDGES = [0, 21, 42, 64];

  NF.REGION_NAMES = [
    "北美洲", "欧洲", "北亚", "东亚",
    "西亚", "非洲", "南亚", "东南亚",
    "南美洲", "非洲南部", "南洋群岛", "大洋洲"
  ];
  // 每个地区的真实港口与城镇（含经纬度；用于地图标注与事件新闻）
  NF.REGION_PLACES = [
    { port: { name: "纽约港", lon: -74.0, lat: 40.7 }, portAlt: { name: "洛杉矶港", lon: -118.27, lat: 33.74 }, city: { name: "纽约", lon: -74.0, lat: 40.71 }, cityAlt: { name: "洛杉矶", lon: -118.24, lat: 34.05 } },
    { port: { name: "鹿特丹港", lon: 4.14, lat: 51.95 }, portAlt: { name: "汉堡港", lon: 9.99, lat: 53.55 }, city: { name: "伦敦", lon: -0.12, lat: 51.5 }, cityAlt: { name: "巴黎", lon: 2.35, lat: 48.86 } },
    { port: { name: "海参崴港", lon: 131.89, lat: 43.12 }, portAlt: { name: "圣彼得堡港", lon: 30.34, lat: 59.93 }, city: { name: "莫斯科", lon: 37.62, lat: 55.75 }, cityAlt: { name: "新西伯利亚", lon: 82.92, lat: 55.03 } },
    { port: { name: "上海港", lon: 121.47, lat: 31.23 }, portAlt: { name: "东京港", lon: 139.77, lat: 35.65 }, city: { name: "东京", lon: 139.69, lat: 35.68 }, cityAlt: { name: "北京", lon: 116.4, lat: 39.9 } },
    { port: { name: "迪拜港", lon: 55.27, lat: 25.2 }, portAlt: { name: "伊斯坦布尔港", lon: 28.98, lat: 41.0 }, city: { name: "迪拜", lon: 55.27, lat: 25.2 }, cityAlt: { name: "利雅得", lon: 46.72, lat: 24.69 } },
    { port: { name: "拉各斯港", lon: 3.39, lat: 6.45 }, portAlt: { name: "亚历山大港", lon: 29.92, lat: 31.2 }, city: { name: "开罗", lon: 31.24, lat: 30.04 }, cityAlt: { name: "拉各斯", lon: 3.38, lat: 6.52 } },
    { port: { name: "孟买港", lon: 72.84, lat: 18.95 }, portAlt: { name: "科伦坡港", lon: 79.85, lat: 6.93 }, city: { name: "孟买", lon: 72.88, lat: 19.08 }, cityAlt: { name: "德里", lon: 77.21, lat: 28.61 } },
    { port: { name: "新加坡港", lon: 103.84, lat: 1.26 }, portAlt: { name: "曼谷港", lon: 100.5, lat: 13.7 }, city: { name: "新加坡", lon: 103.82, lat: 1.35 }, cityAlt: { name: "曼谷", lon: 100.5, lat: 13.76 } },
    { port: { name: "桑托斯港", lon: -46.33, lat: -23.95 }, portAlt: { name: "布宜诺斯艾利斯港", lon: -58.37, lat: -34.6 }, city: { name: "圣保罗", lon: -46.63, lat: -23.55 }, cityAlt: { name: "布宜诺斯艾利斯", lon: -58.38, lat: -34.6 } },
    { port: { name: "开普敦港", lon: 18.42, lat: -33.92 }, portAlt: { name: "德班港", lon: 31.02, lat: -29.86 }, city: { name: "开普敦", lon: 18.42, lat: -33.92 }, cityAlt: { name: "约翰内斯堡", lon: 28.05, lat: -26.2 } },
    { port: { name: "雅加达港", lon: 106.85, lat: -6.1 }, portAlt: { name: "马尼拉港", lon: 120.98, lat: 14.6 }, city: { name: "雅加达", lon: 106.85, lat: -6.21 }, cityAlt: { name: "马尼拉", lon: 120.98, lat: 14.6 } },
    { port: { name: "悉尼港", lon: 151.21, lat: -33.86 }, portAlt: { name: "墨尔本港", lon: 144.93, lat: -37.84 }, city: { name: "悉尼", lon: 151.21, lat: -33.87 }, cityAlt: { name: "墨尔本", lon: 144.96, lat: -37.81 } }
  ];
  // 真实地理环境说明（气候 / 地形 / 季风），用于环境图层、地区详情与事件播报
  NF.REGION_GEO = [
    { climate: "温带·寒带", terrain: "落基山脉、大平原、五大湖", monsoon: "无" },
    { climate: "温带海洋性·地中海", terrain: "阿尔卑斯山脉、北欧平原", monsoon: "无" },
    { climate: "亚寒带·寒带", terrain: "西伯利亚平原、乌拉尔山、中西伯利亚高原", monsoon: "无（冬季寒潮）" },
    { climate: "温带/亚热带季风", terrain: "青藏高原、华北平原、长江中下游", monsoon: "强（东亚季风）" },
    { climate: "热带沙漠·地中海", terrain: "阿拉伯高原、伊朗高原、两河流域", monsoon: "无（干旱）" },
    { climate: "热带雨林·草原·沙漠", terrain: "撒哈拉沙漠、刚果盆地、东非高原", monsoon: "中（西非季风）" },
    { climate: "热带季风", terrain: "德干高原、印度河-恒河平原、喜马拉雅山", monsoon: "强（南亚季风）" },
    { climate: "热带雨林·热带季风", terrain: "中南半岛山地、湄公河平原", monsoon: "强（西南季风）" },
    { climate: "热带雨林·热带草原", terrain: "亚马逊平原、安第斯山脉、巴西高原", monsoon: "中（南美季风）" },
    { climate: "热带草原·沙漠", terrain: "卡拉哈里沙漠、南非高原、开普山脉", monsoon: "弱" },
    { climate: "热带雨林", terrain: "火山岛弧、马六甲海峡", monsoon: "强（季风通道）" },
    { climate: "热带沙漠·温带", terrain: "大分水岭、内陆沙漠、大堡礁", monsoon: "中（澳洲季风）" }
  ];
  // 地区属性（对齐 Plague Inc Country.Trait：富裕/贫困、城市/乡村、机场/港口、科研院校）
  NF.REGION_TRAITS = [
    { wealth: "富裕", density: "城市", airport: true, seaport: true, research: true },
    { wealth: "富裕", density: "城市", airport: true, seaport: true, research: true },
    { wealth: "中等", density: "乡村", airport: true, seaport: true, research: true },
    { wealth: "富裕", density: "城市", airport: true, seaport: true, research: true },
    { wealth: "富裕", density: "城市", airport: true, seaport: true, research: false },
    { wealth: "贫困", density: "乡村", airport: true, seaport: true, research: false },
    { wealth: "贫困", density: "乡村", airport: true, seaport: true, research: true },
    { wealth: "中等", density: "城市", airport: true, seaport: true, research: false },
    { wealth: "中等", density: "城市", airport: true, seaport: true, research: false },
    { wealth: "中等", density: "城市", airport: true, seaport: true, research: false },
    { wealth: "中等", density: "乡村", airport: true, seaport: true, research: false },
    { wealth: "富裕", density: "城市", airport: true, seaport: true, research: true }
  ];
  // 主要国际机场（名称 + 经纬度；空运航线事件的起点）
  NF.REGION_AIRPORTS = [
    { name: "纽约肯尼迪国际机场", lon: -73.78, lat: 40.64 },
    { name: "伦敦希思罗机场", lon: -0.46, lat: 51.47 },
    { name: "莫斯科谢列梅捷沃机场", lon: 37.41, lat: 55.97 },
    { name: "上海浦东国际机场", lon: 121.81, lat: 31.14 },
    { name: "迪拜国际机场", lon: 55.36, lat: 25.25 },
    { name: "开罗国际机场", lon: 31.41, lat: 30.12 },
    { name: "孟买贾特拉帕蒂·希瓦吉机场", lon: 72.87, lat: 19.09 },
    { name: "新加坡樟宜机场", lon: 103.99, lat: 1.36 },
    { name: "圣保罗瓜鲁柳斯机场", lon: -46.47, lat: -23.43 },
    { name: "约翰内斯堡坦博机场", lon: 28.25, lat: -26.14 },
    { name: "雅加达苏加诺-哈达机场", lon: 106.66, lat: -6.13 },
    { name: "悉尼金斯福德·史密斯机场", lon: 151.18, lat: -33.95 }
  ];
  NF.CLIMATES = [
    "cold", "cold", "temperate", "humid",
    "arid", "temperate", "humid", "temperate",
    "hot", "hot", "hot", "humid"
  ];
  NF.CLIMATE_CN = { cold: "寒冷", temperate: "温和", hot: "炎热", arid: "干旱", humid: "湿润" };

  NF.regionOf = function (x, y) {
    let col = 0, row = 0;
    while (col < NF.REGION_COLS - 1 && x >= NF.COL_EDGES[col + 1]) col++;
    while (row < NF.REGION_ROWS - 1 && y >= NF.ROW_EDGES[row + 1]) row++;
    return row * NF.REGION_COLS + col;
  };

  NF.regionBounds = function (id) {
    const col = id % NF.REGION_COLS;
    const row = Math.floor(id / NF.REGION_COLS);
    return {
      x0: NF.COL_EDGES[col],
      y0: NF.ROW_EDGES[row],
      x1: NF.COL_EDGES[col + 1],
      y1: NF.ROW_EDGES[row + 1]
    };
  };

  NF.regionAtCell = function (i) {
    const x = i % NF.GRID;
    const y = Math.floor(i / NF.GRID);
    return NF.regionOf(x, y);
  };

  NF.mulberry32 = function (seed) {
    let t = seed >>> 0;
    return function () {
      t += 0x6D2B79F5;
      let r = Math.imul(t ^ (t >>> 15), 1 | t);
      r ^= r + Math.imul(r ^ (r >>> 7), 61 | r);
      return ((r ^ (r >>> 14)) >>> 0) / 4294967296;
    };
  };

  NF.clamp = (v, a, b) => Math.max(a, Math.min(b, v));

  NF.createWorld = function (opts) {
    opts = opts || {};
    const rng = NF.mulberry32((opts.seed || Date.now()) >>> 0);
    const sim = {
      mode: opts.mode || "single",
      seed: opts.seed || 1,
      rng,
      tick: 0,
      maxTicks: opts.maxTicks || NF.MAX_TICKS,
      startRegion: opts.startRegion != null ? opts.startRegion : 5,
      distribution: opts.distribution || "uniform",
      R: new Float32Array(NF.CELLS),
      A: new Float32Array(NF.CELLS),
      B: new Float32Array(NF.CELLS),
      regionId: new Int8Array(NF.CELLS),
      regions: [],
      bubbles: [],
      news: [],
      fullNews: !!opts.fullNews,
      history: [],
      trace: [],
      epA: 12,
      epB: 12,
      evolvedA: new Set(),
      evolvedB: new Set(),
      statsA: null,
      statsB: null,
      totalA0: 0,
      totalB0: 0,
      capA: null,
      capB: null,
      winner: null,
      endReason: null,
      bStartRevealed: (opts.mode || "single") !== "vs",
      abilityCd: { burst: 0, pulse: 0, suppress: 0 },
      abilityLog: [],
      evoLog: [],
      research: 0,
      researchMilestone: 0,
      over: false,
      speed: 1,
      paused: false,
      actionsA: 0,
      actionsB: 0,
      cooperation: 0,
      poison: 0
    };

    for (let y = 0; y < NF.GRID; y++) {
      for (let x = 0; x < NF.GRID; x++) {
        const i = y * NF.GRID + x;
        sim.regionId[i] = NF.regionOf(x, y);
      }
    }

    // 资源分布（总量归一化到均值 0.5）
    const R = sim.R;
    if (sim.distribution === "uniform") {
      R.fill(0.5);
    } else if (sim.distribution === "gradient") {
      for (let y = 0; y < NF.GRID; y++) {
        for (let x = 0; x < NF.GRID; x++) {
          R[y * NF.GRID + x] = 0.18 + 0.64 * (x / (NF.GRID - 1));
        }
      }
    } else if (sim.distribution === "patch") {
      const centers = [];
      for (let k = 0; k < 7; k++) centers.push([rng() * 64, rng() * 64, 8 + rng() * 8]);
      for (let y = 0; y < NF.GRID; y++) {
        for (let x = 0; x < NF.GRID; x++) {
          let v = 0;
          for (const c of centers) {
            const dx = x - c[0], dy = y - c[1];
            v += Math.exp(-(dx * dx + dy * dy) / (2 * c[2] * c[2]));
          }
          R[y * NF.GRID + x] = v;
        }
      }
    } else { // random
      for (let i = 0; i < NF.CELLS; i++) R[i] = 0.1 + rng() * 0.8;
    }
    // 归一化到均值 0.5
    let sum = 0;
    for (let i = 0; i < NF.CELLS; i++) sum += R[i];
    const mean = sum / NF.CELLS || 1;
    for (let i = 0; i < NF.CELLS; i++) R[i] = NF.clamp(R[i] * 0.5 / mean, 0.05, 1.0);

    // 地区
    for (let id = 0; id < NF.REGIONS; id++) {
      const b = NF.regionBounds(id);
      const place = NF.REGION_PLACES[id];
      sim.regions.push({
        id,
        name: NF.REGION_NAMES[id],
        regionName: NF.REGION_NAMES[id],
        climate: NF.CLIMATES[id],
        geo: NF.REGION_GEO[id],
        traits: NF.REGION_TRAITS[id],
        airportName: NF.REGION_AIRPORTS[id].name,
        portName: place.port.name,
        city: place.city.name,
        x0: b.x0, y0: b.y0, x1: b.x1, y1: b.y1,
        stability: 0,
        collapsed: false,
        closed: 0,
        port: 0,
        airport: 0,
        lockdown: 0,
        spore: 0,
        pulse: 0,
        storm: 0,
        monsoon: 0,
        drought: 0,
        protect: 0,
        alert: 0,
        reactStage: 0
      });
    }

    // 播种 A：起点地区；B：另外 3 个地区
    const seedInRegion = (arr, id, p, val) => {
      const b = NF.regionBounds(id);
      for (let y = b.y0; y < b.y1; y++) {
        for (let x = b.x0; x < b.x1; x++) {
          if (rng() < p) arr[y * NF.GRID + x] = val;
        }
      }
    };
    seedInRegion(sim.A, sim.startRegion, 0.38, 0.38);
    const other = [];
    for (let id = 0; id < NF.REGIONS; id++) if (id !== sim.startRegion) other.push(id);
    // 单区播种：A、B 初始总量近似相等，避免 B 一开局 3 倍优势
    if (other.length) {
      const idx = Math.floor(rng() * other.length);
      const id = other.splice(idx, 1)[0];
      seedInRegion(sim.B, id, 0.38, 0.38);
      sim.startRegionB = id;
    }

    sim.totalA0 = sumArr(sim.A);
    sim.totalB0 = sumArr(sim.B);
    NF.recalc(sim, "A");
    NF.recalc(sim, "B");
    NF.pushNews(sim, "物种 A 在" + sim.regions[sim.startRegion].name + "定殖，物种 B 在" + sim.regions[sim.startRegionB].name + "定殖。", [sim.startRegion, sim.startRegionB]);
    NF.pushNews(sim, "单个地区崩溃只会压制当地的物种 A；只有全部地区都崩溃，才会因此判负。");
    return sim;
  };

  function sumArr(arr) {
    let s = 0;
    for (let i = 0; i < arr.length; i++) s += arr[i];
    return s;
  }
  NF.sumArr = sumArr;

  NF.pushNews = function (sim, text, regionIds = [], reaction = "") {
    // 交互局和复现局从第一步起保留完整记录。批量计算只需要最近 8 条。
    sim.news.unshift({ tick: sim.tick, text, regionIds, reaction });
    if (!sim.fullNews && sim.news.length > 8) sim.news.length = 8;
  };

  NF.regionCells = function (id) {
    const b = NF.regionBounds(id);
    const out = [];
    for (let y = b.y0; y < b.y1; y++) {
      for (let x = b.x0; x < b.x1; x++) out.push(y * NF.GRID + x);
    }
    return out;
  };

  NF.regionSums = function (sim, id) {
    const b = NF.regionBounds(id);
    let a = 0, bb = 0, r = 0, n = 0;
    for (let y = b.y0; y < b.y1; y++) {
      for (let x = b.x0; x < b.x1; x++) {
        const i = y * NF.GRID + x;
        a += sim.A[i]; bb += sim.B[i]; r += sim.R[i]; n++;
      }
    }
    return { a: a / n, b: bb / n, r: r / n, n };
  };

  NF.total = function (sim) {
    let a = 0, b = 0, r = 0;
    for (let i = 0; i < NF.CELLS; i++) { a += sim.A[i]; b += sim.B[i]; r += sim.R[i]; }
    return { a, b, r, avgR: r / NF.CELLS };
  };

  NF.stats = function (sim) {
    const t = NF.total(sim);
    let s = 0;
    for (const reg of sim.regions) s += reg.stability;
    return {
      totalA: t.a,
      totalB: t.b,
      avgR: t.avgR,
      avgS: s / NF.REGIONS,
      epA: sim.epA,
      epB: sim.epB,
      colonA: sim.statsA.colon,
      compA: sim.statsA.comp,
      consA: sim.statsA.cons,
      spreadA: sim.statsA.spread,
      resistA: sim.statsA.resist
    };
  };

  // 结算面板与判定共用未舍入的分项，最终得分只舍入一次。
  NF.scoreBreakdown = function (sim, side, stats = NF.stats(sim)) {
    const own = side === "A" ? stats.totalA : stats.totalB;
    const biomass = (own / (NF.CELLS * 0.5)) * 55;
    const stability = (1 - stats.avgS) * 20;
    const resource = stats.avgR * 15;
    const share = (own / (stats.totalA + stats.totalB + 1e-9)) * 10;
    const total = Math.min(100, Math.round(biomass + stability + resource + share));
    return { biomass, stability, resource, share, total };
  };

  NF.score = function (sim, side, stats) {
    return NF.scoreBreakdown(sim, side, stats).total;
  };

  NF.tick = function (sim) {
    if (sim.over) return;
    sim.tick++;
    const tick = sim.tick;
    const G = NF.GRID;

    for (const k in sim.abilityCd) if (sim.abilityCd[k] > 0) sim.abilityCd[k]--;
    // 事件计时
    for (const reg of sim.regions) {
      if (reg.closed > 0) {
        reg.closed--;
        if (reg.closed === 0) NF.pushNews(sim, "【港口】" + reg.name + "的 " + reg.portName + " 解除限流并重新开放，与邻区之间的跨区扩散已经恢复。", [reg.id], "port");
      }
      if (reg.port > 0) reg.port--;
      if (reg.spore > 0) reg.spore--;
      if (reg.pulse > 0) reg.pulse--;
      if (reg.airport > 0) reg.airport--;
      if (reg.lockdown > 0) reg.lockdown--;
      if (reg.storm > 0) reg.storm--;
      if (reg.monsoon > 0) reg.monsoon--;
      if (reg.drought > 0) reg.drought--;
      if (reg.protect > 0) reg.protect--;
      if (reg.cull > 0) reg.cull--;
      if (reg.coop > 0) reg.coop--;
    }

    // 资源再生 + 消耗
    for (let i = 0; i < NF.CELLS; i++) {
      const reg = sim.regions[sim.regionId[i]];
      const regen = 0.0022 * (reg.drought > 0 ? NF.DROUGHT_REGEN : 1) * (reg.monsoon > 0 ? 1.25 : 1) * (reg.pulse > 0 ? 1.4 : 1);
      let r = sim.R[i];
      r += regen * r * (1 - r) + 0.00015 * (1 - r);
      r -= 0.00045 * (sim.A[i] * sim.statsA.cons + sim.B[i] * sim.statsB.cons);
      sim.R[i] = NF.clamp(r, 0, 1);
    }

    // 扩散（资源/物种；关闭走廊降低跨区扩散；开放港口使跨区交流加快 ×1.6）
    const tmpR = new Float32Array(NF.CELLS);
    const tmpA = new Float32Array(NF.CELLS);
    const tmpB = new Float32Array(NF.CELLS);
    const D_R = 0.006, D_A = 0.10 * sim.statsA.spread, D_B = 0.10 * sim.statsB.spread;
    for (let y = 0; y < G; y++) {
      for (let x = 0; x < G; x++) {
        const i = y * G + x;
        const rid = sim.regionId[i];
        let sr = 0, sa = 0, sb = 0, sw = 0;
        const nbs = [[x - 1, y], [x + 1, y], [x, y - 1], [x, y + 1]];
        for (const [nx, ny] of nbs) {
          if (nx < 0 || ny < 0 || nx >= G || ny >= G) continue;
          const j = ny * G + nx;
          const nrid = sim.regionId[j];
          let w = 1;
          if (nrid !== rid) {
            const ra = sim.regions[rid], rb = sim.regions[nrid];
            if (ra.closed > 0 || rb.closed > 0 || ra.lockdown > 0 || rb.lockdown > 0) continue;
            if (ra.port > 0 || rb.port > 0) {
              const portReg = ra.port > 0 ? ra : rb;
              w = portReg.traits.wealth === "富裕" ? 1.8 : (NF.PORT_SPREAD || 1.6);
            }
            if ((ra.spore > 0 || rb.spore > 0) && !ra.closed && !rb.closed) w *= 1.5;
          }
          sr += sim.R[j] * w; sa += sim.A[j] * w; sb += sim.B[j] * w; sw += w;
        }
        if (!sw) { tmpR[i] = sim.R[i]; tmpA[i] = sim.A[i]; tmpB[i] = sim.B[i]; continue; }
        tmpR[i] = sim.R[i] + D_R * (sr / sw - sim.R[i]);
        tmpA[i] = sim.A[i] + D_A * (sa / sw - sim.A[i]);
        tmpB[i] = sim.B[i] + D_B * (sb / sw - sim.B[i]);
      }
    }
    sim.R = tmpR; sim.A = tmpA; sim.B = tmpB;

    // 生长 + 竞争
    const rfBase = 0.25;
    for (let i = 0; i < NF.CELLS; i++) {
      const r = sim.R[i];
      const rf = r / (r + rfBase);
      const a = sim.A[i], b = sim.B[i];
      const reg = sim.regions[sim.regionId[i]];
      let ca = 1, cb = 1;
      if (reg.climate === "cold") { ca += sim.statsA.cold; cb += sim.statsB.cold; }
      if (reg.climate === "hot") { ca += sim.statsA.hot; cb += sim.statsB.hot; }
      if (reg.climate === "arid") { ca += sim.statsA.arid; cb += sim.statsB.arid; }
      if (reg.coop > 0) { ca += 0.10; cb += 0.10; }
      if (reg.protect > 0) ca *= 0.85;
      if (reg.storm > 0) { ca *= 0.75; cb *= 0.75; }
      if (reg.lockdown > 0) { const lf = reg.traits.density === "城市" ? 0.70 : 0.80; ca *= lf; cb *= lf; }
      const alpha = 0.85 * sim.statsB.comp; // B 对 A 的压制
      const beta = 0.85 * sim.statsA.comp + (sim.statsA.suppressB || 0); // A 对 B 的压制
      const mortA = 0.0042 * (1 + (sim.statsA.mortality || 0));
      const mortB = 0.0042 * (1 + (sim.statsB.mortality || 0));
      const dA = a * (0.052 * sim.statsA.colon * ca * rf * (1 - (a + alpha * b)) - mortA);
      const dB = b * (0.052 * sim.statsB.colon * cb * rf * (1 - (b + beta * a)) - mortB);
      sim.A[i] = NF.clamp(a + dA - 0.00035 * sim.statsA.cons * a * b, 0, 1);
      sim.B[i] = NF.clamp(b + dB - 0.00035 * sim.statsB.cons * a * b, 0, 1);
    }

    // 空运航线（机场开放期间）：与所有其他地区双向少量混合，确定性、不消耗随机数；无机场时完全跳过
    for (const ap of sim.regions) {
      if (!ap.airport) continue;
      const src = NF.regionSums(sim, ap.id);
      const all = NF.total(sim);
      const ga = all.a / NF.CELLS, gb = all.b / NF.CELLS;
      const outF = ap.traits.wealth === "富裕" ? 0.0022 : 0.0016;
      for (const reg of sim.regions) {
        if (reg.id === ap.id) continue;
        const k = outF * (reg.traits.density === "城市" ? 1 : 0.8);
        for (const i of NF.regionCells(reg.id)) {
          sim.A[i] = NF.clamp(sim.A[i] + (src.a - sim.A[i]) * k, 0, 1);
          sim.B[i] = NF.clamp(sim.B[i] + (src.b - sim.B[i]) * k, 0, 1);
        }
      }
      for (const i of NF.regionCells(ap.id)) {
        sim.A[i] = NF.clamp(sim.A[i] + (ga - sim.A[i]) * outF, 0, 1);
        sim.B[i] = NF.clamp(sim.B[i] + (gb - sim.B[i]) * outF, 0, 1);
      }
    }

    // VS 对手起点隐藏：B 发生进化或扩散到其他地区后才暴露（对齐 Plague Inc 多人“起点被找到”）
    if (sim.mode === "vs" && !sim.bStartRevealed) {
      let revealed = sim.evolvedB.size > 0;
      if (!revealed) {
        for (const reg of sim.regions) {
          if (reg.id === sim.startRegionB) continue;
          if (NF.regionSums(sim, reg.id).b > 0.01) { revealed = true; break; }
        }
      }
      if (revealed) {
        sim.bStartRevealed = true;
        NF.pushNews(sim, "【情报】对手的起点已经暴露：物种 B 起源于" + sim.regions[sim.startRegionB].name + "。", [sim.startRegionB]);
      }
    }

    // 地区稳定度
    for (const reg of sim.regions) {
      if (reg.collapsed) {
        // 崩溃地区持续压制 A
        const cells = NF.regionCells(reg.id);
        for (const i of cells) sim.A[i] *= 0.985;
        continue;
      }
      const s = NF.regionSums(sim, reg.id);
      const stabilityCut = NF.clamp(sim.statsA.stabilityResist || 0, 0, 0.6);
      const pressure = (s.a * sim.statsA.comp * 1.6 + (1 - s.r) * 0.5) * (1 - stabilityCut);
      const resist = sim.statsA.resist * 0.6;
      reg.stability = NF.clamp(reg.stability + 0.0010 * pressure - 0.00045 * reg.stability - 0.00035 * resist * s.a, 0, 1.2);
      reg.alert = reg.stability;
      if (reg.stability >= 1) {
        reg.collapsed = true;
        NF.pushNews(sim, "【崩溃】" + reg.name + "（" + reg.city + "）的生态稳定度达到 100%，该地区已经崩溃，当地的物种 A 每天会继续衰减约 1.5%。", [reg.id], "collapse");
      } else if (reg.stability > 0.8 && reg.reactStage < 3) {
        reg.reactStage = 3;
        reg.cull = 80;
        const cells = NF.regionCells(reg.id);
        const cull = 1 - 0.25 * (1 - (sim.statsA.cullResist || 0));
        for (const i of cells) sim.A[i] *= cull;
        NF.pushNews(sim, "【清除】" + reg.name + "（" + reg.city + "）的生态稳定度超过 80%，当地开始清除物种 A，使当地的物种 A 减少 " + Math.round((1-cull)*1000)/10 + "%，并进入为期 80 天的清除锁定。", [reg.id], "cull");
      } else if (reg.stability > 0.55 && reg.reactStage < 2) {
        reg.reactStage = 2;
        const cells = NF.regionCells(reg.id);
        let added = 0;
        for (const i of cells) {
          if (sim.rng() < 0.18) { sim.B[i] = NF.clamp(sim.B[i] + 0.25, 0, 1); added++; }
        }
        NF.pushNews(sim, "【投放 B】" + reg.name + "（" + reg.city + "）的生态稳定度超过 55%，当地向 " + added + " 个网格投放了物种 B，每个网格的物种 B 密度增加 0.25，当地物种 B 的生物量约增加 " + (added * 0.25).toFixed(1) + "。", [reg.id], "introduce");
      } else if (reg.stability > 0.3 && reg.reactStage < 1) {
        reg.reactStage = 1;
        reg.closed = 90;
        NF.pushNews(sim, "【限流】由于" + reg.name + "的生态稳定度超过 30%，" + reg.portName + "被关闭 90 天，与邻区之间的跨区扩散随之中断。", [reg.id], "limit");
      }
    }

    // EP 自动收入 + 气泡
    if (tick % 30 === 0) {
      const t = NF.total(sim);
      sim.epA += 1 + Math.floor(t.a * 0.04);
      sim.epB += 1 + Math.floor(t.b * 0.03);
    }
    if (tick % 15 === 0 && sim.bubbles.length < 7) {
      let x = Math.floor(sim.rng() * G), y = Math.floor(sim.rng() * G);
      for (let k = 0; k < 12; k++) {
        const xx = Math.floor(sim.rng() * G), yy = Math.floor(sim.rng() * G);
        if (sim.A[yy * G + xx] > 0.05) { x = xx; y = yy; break; }
      }
      sim.bubbles.push({
        x, y,
        value: 1 + Math.floor(sim.rng() * 5),
        life: 140,
        phase: sim.rng() * 6.28
      });
    }
    for (const b of sim.bubbles) b.life--;
    sim.bubbles = sim.bubbles.filter(b => b.life > 0);

    // B AI 偶尔进化
    if (sim.mode === "single" && tick % 70 === 0) {
      NF.tryAIEvolve(sim);
    }

    // 事件计时结束
    sim.activeEvents = (sim.activeEvents || []).filter(ev => {
      ev.remaining--;
      return ev.remaining > 0;
    });

    // 历史曲线（每 5 tick）
    if (tick % 5 === 0) {
      const th = NF.total(sim);
      let ssum = 0;
      for (const reg of sim.regions) ssum += reg.stability;
      sim.history.push({ tick, a: th.a, b: th.b, r: th.avgR, s: ssum / NF.REGIONS });
      if (sim.history.length > 240) sim.history.shift();
    }

    // 全球生态防御研究（解药 analog）：任一地区进入反应阶段后开始推进；高抗性可拖慢
    let researchDone = false;
    if (!sim.disableResearch) {
      let reacting = 0, hubs = 0;
      for (const reg of sim.regions) if (reg.reactStage > 0 || reg.collapsed) { reacting++; if (reg.traits.research) hubs++; }
      if (reacting > 0 && sim.research < 1) {
        const slow = (1 - Math.min(0.6, sim.statsA.stabilityResist || 0) * 0.6) * (1 - Math.min(0.25, (sim.statsA.resist || 0) * 0.15));
        sim.research = Math.min(1, sim.research + NF.RESEARCH_RATE * (1 + reacting * 0.8 + hubs * 0.25) * slow);
        for (const m of [0.25, 0.5, 0.75, 0.95]) {
          if (sim.research >= m && sim.researchMilestone < m) {
            sim.researchMilestone = m;
            NF.pushNews(sim, "【研究】全球生态防御研究已经完成 " + Math.round(m * 100) + "%，各国正在加快防御研究，物种 A 将受到更强的抑制。");
          }
        }
        if (sim.research >= 1) researchDone = true;
      }
    }

    // 胜负
    const tot = NF.total(sim);
    const collapsed = sim.regions.filter(r => r.collapsed).length;
    if (researchDone) {
      sim.over = true; sim.winner = "B"; sim.endReason = "research";
      NF.pushNews(sim, "【研究】全球生态防御研究已全部完成，各国开始实施全面生态抑制，物种 B 获得胜利。");
    } else if (tot.b < sim.totalB0 * 0.04 && tot.a > sim.totalA0 * 0.5) {
      sim.over = true; sim.winner = "A";
      sim.endReason = "suppression";
      NF.pushNews(sim, "【胜利】物种 B 的生物量已经低于初始量的 4%，而物种 A 仍高于初始量的 50%，物种 A 获胜。");
    } else if (tot.a < sim.totalA0 * 0.04) {
      sim.over = true; sim.winner = "B";
      sim.endReason = "depletion";
      NF.pushNews(sim, "【失败】物种 A 的生物量已经低于初始量的 4%，物种 A 失败。");
    } else if (collapsed >= NF.REGIONS) {
      sim.over = true; sim.winner = "B";
      sim.endReason = "collapse";
      NF.pushNews(sim, "【失败】所有地区的生态稳定度都已经崩溃，物种 A 被全面抑制，物种 A 失败。");
    } else if (tick >= sim.maxTicks) {
      sim.over = true;
      sim.endReason = "score";
      // 规则冻结（2026-12-15）：限时终局同分——单人判 A 胜（沿用既有），双人 VS 判平局（winner="draw"）
      const scoreA = NF.score(sim, "A"), scoreB = NF.score(sim, "B");
      sim.winner = scoreA > scoreB ? "A" : scoreB > scoreA ? "B" : (sim.mode === "vs" ? "draw" : "A");
      const verdict = scoreA === scoreB ? (sim.mode === "vs" ? "双方同分，判为平局" : "单人模式下双方同分，判物种 A 获胜")
        : "物种 " + sim.winner + " 领先 " + Math.abs(scoreA-scoreB) + " 分";
      NF.pushNews(sim, "【终局】对局已经进行到第 " + sim.maxTicks + " 天，" + verdict + "。");
    }
  };

  NF.tryAIEvolve = function (sim) {
    // B 用同一套树；优先点可负担的节点
    const avail = [];
    for (const tree of NF.TREES) {
      for (const node of tree.nodes) {
        if (sim.evolvedB.has(node.id)) continue;
        if (node.req && !sim.evolvedB.has(node.req)) continue;
        const cost = NF.nodeCost(sim, "B", node);
        if (sim.epB >= cost) avail.push(node);
      }
    }
    if (avail.length) {
      const node = avail[Math.floor(sim.rng() * avail.length)];
      NF.evolveNode(sim, "B", node.id, true);
    }
  };

  NF.clickBubble = function (sim, x, y, radius) {
    radius = radius || 1.8;
    // 同格重叠时，画布最后画出的气泡在最上层。
    for (let k = sim.bubbles.length - 1; k >= 0; k--) {
      const b = sim.bubbles[k];
      if (Math.abs(b.x - x) <= radius && Math.abs(b.y - y) <= radius) {
        sim.epA += b.value;
        // 规则冻结（2026-12-15）：单人气泡归 A；VS 中气泡双方等值（点击一次 A/B 各 +value）
        if (sim.mode === "vs") sim.epB += b.value;
        sim.bubbles.splice(k, 1);
        return b.value;
      }
    }
    return 0;
  };

  NF.applyDrought = function (sim, regionIds, duration) {
    for (const id of regionIds) sim.regions[id].drought = Math.max(sim.regions[id].drought, duration);
    NF.pushNews(sim, "【环境】" + regionIds.map(i => sim.regions[i].name).join("、") + "将遭遇持续 " + duration + " 天的干旱，期间资源再生速度降至原来的 " + Math.round(NF.DROUGHT_REGEN * 100) + "%，依赖资源的增长也会随之放缓。", regionIds);
  };

  NF.applyClose = function (sim, regionIds, duration) {
    for (const id of regionIds) sim.regions[id].closed = Math.max(sim.regions[id].closed, duration);
    NF.pushNews(sim, "【地区】" + regionIds.map(i => sim.regions[i].name).join("、") + "将关闭跨区走廊 " + duration + " 天，期间跨区扩散暂停，但区内扩散仍然可以进行。", regionIds);
  };

  function adjacentRegionIds(id) {
    const col = id % 4, row = Math.floor(id / 4), ids = [];
    if (row > 0) ids.push(id - 4);
    if (row < 2) ids.push(id + 4);
    if (col > 0) ids.push(id - 1);
    if (col < 3) ids.push(id + 1);
    return ids;
  }

  NF.applyPort = function (sim, regionIds, duration) {
    for (const id of regionIds) sim.regions[id].port = Math.max(sim.regions[id].port || 0, duration);
    const portNames = regionIds.map(i => sim.regions[i].portName).join("、");
    const own = new Set(regionIds), adj = new Set();
    for (const id of regionIds) for (const n of adjacentRegionIds(id)) if (!own.has(n)) adj.add(n);
    const adjNames = Array.from(adj).map(i => NF.REGION_NAMES[i]).join("、") || "其他地区";
    NF.pushNews(sim, "【港口】" + portNames + "将开放 " + duration + " 天，期间与" + adjNames + "之间的跨区扩散速度提高至 " + (NF.PORT_SPREAD || 1.6) + " 倍，物种 A 和物种 B 的传播都会加快。", regionIds, "port");
  };

  NF.applyClosePort = function (sim, regionIds, duration) {
    for (const id of regionIds) sim.regions[id].closed = Math.max(sim.regions[id].closed, duration);
    const portNames = regionIds.map(i => sim.regions[i].portName).join("、");
    const own = new Set(regionIds), adj = new Set();
    for (const id of regionIds) for (const n of adjacentRegionIds(id)) if (!own.has(n)) adj.add(n);
    const adjNames = Array.from(adj).map(i => NF.REGION_NAMES[i]).join("、") || "其他地区";
    NF.pushNews(sim, "【港口】" + portNames + "将关闭 " + duration + " 天，期间与" + adjNames + "之间的跨区扩散中断。", regionIds, "port");
  };

  NF.applyStorm = function (sim, regionIds, duration) {
    for (const id of regionIds) sim.regions[id].storm = Math.max(sim.regions[id].storm || 0, duration);
    const cities = regionIds.map(i => sim.regions[i].city).join("、");
    const monsoonZone = regionIds.some(i => sim.regions[i].geo.monsoon.startsWith("强"));
    NF.pushNews(sim, "【风暴】" + cities + "等地将遭遇持续 " + duration + " 天的风暴，期间当地物种 A 和物种 B 的定殖增长率降至原来的 75%" +
      (monsoonZone ? "；该地区位于强季风带，风暴与洪涝风险也偏高。" : "。"), regionIds, "storm");
  };

  NF.applyAirport = function (sim, regionIds, duration) {
    for (const id of regionIds) sim.regions[id].airport = Math.max(sim.regions[id].airport || 0, duration);
    const names = regionIds.map(i => sim.regions[i].airportName).join("、");
    const rich = regionIds.some(i => sim.regions[i].traits.wealth === "富裕");
    NF.pushNews(sim, "【机场】" + names + "将开放 " + duration + " 天，恢复与全球其他地区的通航；期间物种 A 和物种 B 每天按 " + (rich ? "0.22%" : "0.16%") + " 的比例与其他地区进行跨洲混合扩散。", regionIds, "port");
  };

  NF.applyLockdown = function (sim, regionIds, duration) {
    for (const id of regionIds) sim.regions[id].lockdown = Math.max(sim.regions[id].lockdown || 0, duration);
    const names = regionIds.map(i => sim.regions[i].name).join("、");
    const urban = regionIds.some(i => sim.regions[i].traits.density === "城市");
    NF.pushNews(sim, "【封城】" + names + "将实施 " + duration + " 天的宵禁封城，期间当地物种 A 和物种 B 的增长率降至原来的 " + (urban ? "70%" : "80%") + "，跨区扩散随之中断。", regionIds, "limit");
  };

  NF.applyMonsoon = function (sim, regionIds, duration) {
    for (const id of regionIds) sim.regions[id].monsoon = Math.max(sim.regions[id].monsoon || 0, duration);
    const names = regionIds.map(i => sim.regions[i].name).join("、");
    const belt = regionIds.map(i => sim.regions[i].geo.monsoon).join("；");
    NF.pushNews(sim, "【季风】" + names + "将迎来持续 " + duration + " 天的季风爆发，期间当地资源再生速度提高至 1.25 倍，湿润气候有助于物种 A 和物种 B 生长（" + belt + "）。", regionIds, "monsoon");
  };

  NF.applyIntroduceB = function (sim, regionIds, amount) {
    for (const id of regionIds) {
      const cells = NF.regionCells(id);
      for (const i of cells) if (sim.rng() < 0.18) sim.B[i] = NF.clamp(sim.B[i] + amount, 0, 1);
    }
    NF.pushNews(sim, "【地区】已在" + regionIds.map(i => sim.regions[i].name).join("、") + "投放物种 B，每个投放格点的物种 B 密度增加 " + amount + "，当地物种 B 的生物量随之上升。", regionIds);
  };

  NF.applyProtect = function (sim, regionIds, stability) {
    for (const id of regionIds) {
      const reg = sim.regions[id];
      reg.stability = NF.clamp(reg.stability + stability, 0, 1.2);
      reg.protect = 60;
    }
    NF.pushNews(sim, "【地区】" + regionIds.map(i => sim.regions[i].name).join("、") + "启动了保护区，当地生态稳定度提高 " + Math.round(stability * 100) + " 个百分点，物种 A 的扩张速度降至原来的 85%，保护效果持续 60 天。", regionIds);
  };

  NF.applyCull = function (sim, regionIds, fraction) {
    const eff = fraction * (1 - (sim.statsA.cullResist || 0));
    for (const id of regionIds) {
      const cells = NF.regionCells(id);
      for (const i of cells) sim.A[i] *= (1 - eff);
    }
    NF.pushNews(sim, "【地区】已在" + regionIds.map(i => sim.regions[i].name).join("、") + "清除物种 A 种群，计入抗性后实际使受影响地区的物种 A 减少 " + Math.round(eff * 1000)/10 + "%。", regionIds);
  };

  NF.applyResourceShift = function (sim, pattern, strength) {
    const R = sim.R;
    if (pattern === "center") {
      for (let y = 0; y < NF.GRID; y++) {
        for (let x = 0; x < NF.GRID; x++) {
          const dx = (x - 31.5) / 32, dy = (y - 31.5) / 32;
          const d = Math.sqrt(dx * dx + dy * dy);
          const f = Math.exp(-d * d * 3);
          sim.R[y * NF.GRID + x] = NF.clamp(0.15 + 0.7 * f * strength + 0.1, 0.05, 1);
        }
      }
    } else {
      // 均匀化：向 0.5 拉
      for (let i = 0; i < NF.CELLS; i++) sim.R[i] = NF.clamp(sim.R[i] * (1 - strength) + 0.5 * strength, 0.05, 1);
    }
    NF.pushNews(sim, "【环境】资源已向" + (pattern === "center" ? "中央" : "均匀") + "重新分布，" + (pattern === "center" ? "中心区域的资源上升，边缘区域的资源下降。" : "各地区的资源都向 0.5 的平均水平靠拢。"));
  };

  NF.applyPoison = function (sim, targetSide, regionIds, intensity) {
    // 对 targetSide 的物种投毒：削弱其生物量、推高地区稳定度
    const arr = targetSide === "A" ? sim.A : sim.B;
    for (const id of regionIds) {
      const reg = sim.regions[id];
      reg.stability = NF.clamp(reg.stability + intensity * 0.3, 0, 1.2);
      const cells = NF.regionCells(id);
      for (const i of cells) arr[i] *= (1 - intensity * 0.25);
    }
    sim.poison++;
    NF.pushNews(sim, "【投毒】已在" + regionIds.map(i => sim.regions[i].name).join("、") + "对物种 " + targetSide + " 投毒，目标生物量减少 " + Math.round(intensity * 25) + "%，当地生态稳定度提高 " + Math.round(intensity * 30) + " 个百分点。", regionIds);
  };

  NF.applyCooperation = function (sim, regionIds, benefit, duration) {
    sim.cooperation++;
    for (const id of regionIds) {
      const reg = sim.regions[id];
      reg.protect = Math.max(reg.protect, 0);
      reg.coop = Math.max(reg.coop || 0, duration);
    }
    NF.pushNews(sim, "【合作】" + regionIds.map(i => sim.regions[i].name).join("、") + "将进入 " + duration + " 天的资源共享期，两个物种的增长率都提高 10%。", regionIds);
  };

  NF.useAbility = function (sim, key, regionId) {
    const def = NF.ABILITIES[key];
    if (!def) return { ok: false, why: "未知能力" };
    if (!sim || sim.over) return { ok: false, why: "对局已结束" };
    if (sim.abilityCd[key] > 0) return { ok: false, why: "冷却中（还剩 " + sim.abilityCd[key] + " 天）" };
    if (sim.epA < def.cost) return { ok: false, why: "EP 不足（需要 " + def.cost + "）" };
    if (regionId == null || regionId < 0 || regionId >= NF.REGIONS) return { ok: false, why: "请选择目标地区" };
    sim.epA -= def.cost;
    sim.abilityCd[key] = def.cooldown;
    const reg = sim.regions[regionId];
    sim.abilityLog.push({ tick: sim.tick, key, name: def.name, regionId, regionName: reg.name, cost: def.cost });
    if (key === "burst") {
      let added = 0;
      for (const i of NF.regionCells(regionId)) {
        if (sim.A[i] < 1) { sim.A[i] = NF.clamp(sim.A[i] + 0.18, 0, 1); added++; }
      }
      reg.spore = Math.max(reg.spore || 0, def.duration);
      NF.pushNews(sim, "【能力】孢子爆发已在" + reg.name + "释放：当地 " + added + " 个网格中的物种 A 密度提高 0.18，跨区扩散速度提高至 1.5 倍，效果持续 " + def.duration + " 天。", [regionId], "port");
    } else if (key === "pulse") {
      reg.pulse = Math.max(reg.pulse || 0, def.duration);
      NF.pushNews(sim, "【能力】资源脉冲已在" + reg.name + "释放：当地资源再生速度提高至 1.4 倍，效果持续 " + def.duration + " 天。", [regionId], "port");
    } else {
      let lost = 0;
      for (const i of NF.regionCells(regionId)) { lost += sim.B[i] * 0.35; sim.B[i] *= 0.65; }
      NF.pushNews(sim, "【能力】抑制波已在" + reg.name + "释放：当地的物种 B 生物量减少 35%，约减少 " + lost.toFixed(1) + "。", [regionId], "cull");
    }
    return { ok: true, cost: def.cost };
  };

  // T18 实验 1 数据口径：不操作 A 的基线局（600 tick），返回验证实验设计 §7 CSV 所需的全部指标。
  // 说明：exclusion_tick 取「对手生物量首次 < 初始量 4%」的 tick，未发生记 600；
  //      collapse_tick 取首个地区稳定度 ≥100% 的 tick，未发生记「无」；
  //      全图崩溃导致的提前失败（无 <4% 排斥）记为「B 排斥 A」，exclusion_tick 记结束 tick。
  NF.runBaseline = function (opts) {
    opts = opts || {};
    const dist = opts.distribution || "uniform";
    const region = opts.startRegion != null ? opts.startRegion : 5;
    const seed = opts.seed != null ? opts.seed : 1;
    const sim = NF.createWorld({ mode: "single", startRegion: region, distribution: dist, seed });
    let peak = 0, collapseTick = null, bBelow = null, aBelow = null;
    while (!sim.over && sim.tick < sim.maxTicks) {
      NF.tick(sim);
      for (const reg of sim.regions) if (reg.stability > peak) peak = reg.stability;
      if (collapseTick == null && sim.regions.some(r => r.collapsed)) collapseTick = sim.tick;
      const tot = NF.total(sim);
      if (bBelow == null && tot.b < sim.totalB0 * 0.04) bBelow = sim.tick;
      if (aBelow == null && tot.a < sim.totalA0 * 0.04) aBelow = sim.tick;
    }
    const tot = NF.total(sim);
    let outcome = "共存", exclusionTick = NF.MAX_TICKS;
    if (bBelow != null || aBelow != null) {
      if (bBelow != null && (aBelow == null || bBelow <= aBelow)) {
        outcome = "A 排斥 B"; exclusionTick = bBelow;
      } else {
        outcome = "B 排斥 A"; exclusionTick = aBelow;
      }
    } else if (sim.tick < sim.maxTicks) {
      outcome = "B 排斥 A"; exclusionTick = sim.tick;
    }
    return {
      distribution: dist,
      start_region: region,
      seed,
      tick: sim.tick,
      winner: sim.winner,
      final_A: +tot.a.toFixed(2),
      final_B: +tot.b.toFixed(2),
      outcome,
      exclusion_tick: exclusionTick,
      stability_peak: +peak.toFixed(3),
      collapse_tick: collapseTick == null ? "无" : collapseTick,
      avgR: +tot.avgR.toFixed(3),
      score_A: NF.score(sim, "A"),
      score_B: NF.score(sim, "B"),
      a: NF.score(sim, "A"),
      b: NF.score(sim, "B")
    };
  };

})();
