/* 自然工厂 · UI / 渲染 / 交互 */
(function () {
  const NF = window.NF;
  const $ = (id) => document.getElementById(id);
  const canvas = $("map");
  const ctx = canvas.getContext("2d");
  const VIEW_W = 960, MAP_W = 720, MAP_H = 540;

  const UI = {
    sim: null,
    mode: null,
    speed: 1,
    lastTick: 0,
    lastFrame: 0,
    evoSide: "A",
    evoTab: "spread",
    pendingAgent: null,
    vsSide: null,
    lastVSTick: -1,
    log: [],
    ability: null,
    toastT: null
  };
  window.NFUI = UI;

  function toast(text, ms) {
    const t = $("toast");
    t.textContent = text;
    t.classList.add("show");
    clearTimeout(UI.toastT);
    UI.toastT = setTimeout(() => t.classList.remove("show"), ms || 1600);
  }

  const dialog = $("overlay");
  function escapeText(str) {
    return String(str).replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;").replaceAll('"', "&quot;");
  }
  // 模态决策期间冻结时钟，保留玩家原来的暂停选择。
  function openModal(html, privateView = false, kind = "") {
    $("toast").classList.remove("show");
    dialog.classList.toggle("private", privateView);
    dialog.classList.toggle("evolve", kind === "evolve");
    dialog.setAttribute("closedby", (privateView || UI.sim?.over) ? "none" : "closerequest");
    $("modal").innerHTML = html;
    $("modal").querySelector("h2").id = "modalHeading";
    $("modal").scrollTop = dialog.scrollTop = 0;
    if (!dialog.open) dialog.showModal();
    else $("modal").querySelector("button:not(:disabled),select,textarea")?.focus({preventScroll:true});
    dialog.append($("toast"));
  }
  function closeModal() {
    $("stage").append($("toast"));
    dialog.close();
    UI.lastTick = performance.now();
    UI.pendingAgent = null;
    $("toast").classList.remove("show");
  }
  window.closeModal = closeModal;
  dialog.addEventListener("keydown", event => {
    // 连按确认键不能替下一位玩家接手，或跳过结果。
    if (event.repeat && (event.key === "Enter" || event.key === " ") && dialog.querySelector(".vsSteps")) {
      event.preventDefault();
    }
    if (event.key === "Escape" && (UI.vsSide || UI.sim?.over)) {
      event.preventDefault();
      if ($("newsBack")) $("newsBack").click();
      else if (UI.evoReturnVS) UI.evoClose();
    }
  });
  dialog.addEventListener("cancel", event => {
    event.preventDefault();
    if (UI.evoReturnVS) UI.evoClose();
    else if (!UI.vsSide && !UI.sim?.over) closeModal();
  });

  function fmt(n, d) { return Number(n).toFixed(d == null ? 2 : d); }

  // ---------- start / setup ----------
  function regionOptions(sel) {
    let s = "";
    for (let i = 0; i < 12; i++) {
      s += `<option value="${i}" ${i === (sel == null ? 5 : sel) ? "selected" : ""}>${NF.REGION_NAMES[i]} · ${NF.CLIMATE_CN[NF.CLIMATES[i]]}</option>`;
    }
    return s;
  }
  function distOptions(sel) {
    const opts = [["uniform", "均匀"], ["patch", "斑块"], ["gradient", "梯度"], ["random", "随机"]];
    return opts.map(o => `<option value="${o[0]}" ${o[0] === (sel || "uniform") ? "selected" : ""}>${o[1]}</option>`).join("");
  }

  function showSetup(mode) {
    const isVS = mode === "vs";
    openModal(`
      <h2>${isVS ? "双人 VS · 设置" : "单人游戏 · 设置"}</h2>
      <p class="small">选择起点和资源分布。点击「开始」随机播种，两个物种的初始总量近似相等。</p>
      <div class="row"><label for="selDist">资源分布</label><select id="selDist">${distOptions("uniform")}</select></div>
      <div class="row"><label for="selA">A 起点</label><select id="selA">${regionOptions(5)}</select></div>
      ${isVS ? `<div class="row"><label for="selB">B 起点</label><select id="selB">${regionOptions(1)}</select></div>` : ""}
      <p class="small">${isVS ? "每 40 天，A、B 轮流行动。建议先选两个不同的起点。" : "你控制 A，B 将随机出现在另一个地区。"}</p>
      <div class="row"><button class="primary" onclick="NFUI.begin('${mode}')">开始</button><button onclick="closeModal()">取消</button></div>
      ${isVS ? "" : `<div class="row batchOptions">
        <label for="seedSet">批量种子</label>
        <select id="seedSet">
          <option value="1">实验 1 · 1 至 20</option>
          <option value="97">课堂演示 · 种子 97 依次取 1 到 20</option>
        </select>
        <button onclick="NFUI.batchSetup()">批量 20 seeds</button>
      </div>`}
    `);
  }

  // Run one baseline at a time so the dialog can repaint or be cancelled between runs.
  function baseline(dist, startRegion, seed) {
    return NF.runBaseline({ distribution: dist, startRegion, seed });
  }

  const CSV_COLUMNS = ["distribution","start_region","seed","final_A","final_B","outcome","exclusion_tick","stability_peak","collapse_tick","avgR","score_A","score_B"];
  UI.lastBatch = null;
  UI.lastBatchCSV = function () {
    const runs = UI.lastBatch || [];
    const rows = [CSV_COLUMNS.join(",")];
    for (const r of runs) rows.push(CSV_COLUMNS.map(k => String(r[k]).replaceAll(",", "，")).join(","));
    return rows.join("\n") + "\n";
  };
  UI.exportCSV = function () {
    const runs = UI.lastBatch || [];
    if (!runs.length) return;
    const blob = new Blob(["\ufeff" + UI.lastBatchCSV()], { type: "text/csv;charset=utf-8" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = `naturalfactory_exp1_${runs[0].distribution}_r${runs[0].start_region}_seeds${runs[0].seed}-${runs.at(-1).seed}.csv`;
    document.body.appendChild(a);
    a.click();
    setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 0);
  };

  UI.batchSetup = function () {
    const dist = $("selDist").value, region = Number($("selA").value);
    const step = Number($("seedSet").value);
    const header = `<h2>批量实验 · 20 seeds</h2>
      <p>${escapeText($("selDist").selectedOptions[0].text)} · ${NF.REGION_NAMES[region]} · 最多 ${NF.MAX_TICKS} 天</p>
      <p class="small">${step === 1 ? "实验 1 · 种子 1 至 20" : "课堂演示 · 种子 97、194、…、1940"} · 玩家不操作</p>`;
    openModal(`${header}<p id="batchMsg" role="status">已完成 0 / 20 局</p>
      <button onclick="closeModal()">取消</button>`);
    const progress = $("batchMsg"), runs = [];
    function next() {
      if (!dialog.open || !progress.isConnected) return;
      runs.push(baseline(dist, region, (runs.length+1)*step));
      progress.textContent = "已完成 "+runs.length+" / 20 局";
      if (runs.length < 20) { setTimeout(next, 0); return; }
      UI.lastBatch = runs;
      const wins = runs.filter(r=>r.winner==="A").length;
      const draws = runs.filter(r=>r.winner==="draw").length;
      const average = key => (runs.reduce((sum,r)=>sum+r[key],0)/runs.length).toFixed(1);
      const links = runs.map(r => {
        const params = new URLSearchParams({auto:"single", dist, region, seed:r.seed, steps:r.tick});
        return `<a href="?${escapeText(params.toString())}" target="_blank" rel="noopener">
          <span>种子 ${r.seed} ↗</span> A ${r.a} / B ${r.b} · ${r.winner === "draw" ? "平局" : r.winner + " 胜"}</a>`;
      });
      const drawText = draws ? ` · 平 <b>${draws}</b>/20` : "";
      openModal(`${header}
        <p>A 胜 <b>${wins}</b>/20 · B 胜 <b>${20-wins-draws}</b>/20${drawText} · 平均分 A <b>${average("a")}</b> / B <b>${average("b")}</b></p>
        <details><summary>逐局得分与复现链接</summary><div class="batchRuns">${links.join("")}</div></details>
        <div class="row"><button class="primary" onclick="closeModal()">关闭</button><button onclick="NFUI.exportCSV()">导出 CSV</button></div>`);
    }
    setTimeout(next, 50);
  };

  UI.begin = function (mode) {
    const dist = $("selDist").value;
    const a = parseInt($("selA").value, 10);
    const b = $("selB") ? parseInt($("selB").value, 10) : null;
    const sim = NF.createWorld({ mode, startRegion: a, distribution: dist, seed: Date.now() % 1000000, fullNews: true });
    if (mode === "vs" && b != null) {
      sim.B.fill(0);
      const bd = NF.regionBounds(b);
      for (let y = bd.y0; y < bd.y1; y++) for (let x = bd.x0; x < bd.x1; x++) {
        if (sim.rng() < 0.38) sim.B[y * 64 + x] = 0.38;
      }
      sim.totalB0 = NF.sumArr(sim.B);
      sim.startRegionB = b;
      Object.assign(sim.news.at(-1), {
        text: "物种 A 在" + NF.REGION_NAMES[a] + "定殖，B 在" + NF.REGION_NAMES[b] + "定殖。",
        regionIds: [a,b]
      });
    }
    sim.statsA = null; sim.statsB = null;
    NF.recalc(sim, "A"); NF.recalc(sim, "B");
    UI.sim = sim;
    UI.mode = mode;
    UI.speed = 1;
    UI.lastTick = performance.now();
    UI.lastVSTick = -1;
    UI.evoSide = "A";
    closeModal();
    resetView();

    toast("开局：A 在 " + NF.REGION_NAMES[a] + "，资源 " + ({ uniform: "均匀", patch: "斑块", gradient: "梯度", random: "随机" }[dist]));
  };

  // ---------- game loop ----------
  function loop(ts) {
    if (!dialog.open && UI.sim && !UI.sim.paused && !UI.sim.over) {
      const interval = NF.TICK_MS / UI.speed;
      if (ts - UI.lastTick >= interval) {
        UI.lastTick = ts;
        NF.tick(UI.sim);
        afterTick();
      }
    }
    if (UI.sim && !UI.sim.paused && !UI.sim.over && !dialog.open && ts - UI.lastFrame > 50) { UI.lastFrame = ts; renderMap(); }
    requestAnimationFrame(loop);
  }

  function afterTick() {
    const sim = UI.sim;
    if (!sim) return;
    renderPanel();
    if (sim.over) { showEnd(); return; }
    if (UI.mode === "vs") startVSRound();
  }

  // ---------- map ----------
  ctx.scale(2, 2);
  const layers = $("layers");
  let layer = "all", selected = null, focusEvent = null;
  const colors = ["#79edc3", "#ff997e", "#d4d89a"];
  // 环境图层：各地区气候/地形底色（温带/寒带/季风/沙漠/雨林/草原）
  const GEO_COLORS = [
    [110, 148, 106], [122, 160, 112], [142, 174, 172], [102, 172, 116], [204, 168, 106], [190, 172, 108],
    [90, 174, 118], [64, 150, 108], [64, 150, 108], [182, 168, 108], [64, 150, 108], [204, 168, 106]
  ];
  const GEO_FEATURES = [
    { lon: -115, lat: 44, icon: "▲", name: "落基山脉", color: "#f1ead6" },
    { lon: -70, lat: -18, icon: "▲", name: "安第斯山脉", color: "#f1ead6" },
    { lon: 9.5, lat: 46.5, icon: "▲", name: "阿尔卑斯山", color: "#f1ead6" },
    { lon: 85, lat: 29, icon: "▲", name: "喜马拉雅山", color: "#f1ead6" },
    { lon: 60, lat: 60, icon: "▲", name: "乌拉尔山", color: "#f1ead6" },
    { lon: 10, lat: 23, icon: "▽", name: "撒哈拉沙漠", color: "#ffe1a0" },
    { lon: 46, lat: 22, icon: "▽", name: "阿拉伯沙漠", color: "#ffe1a0" },
    { lon: 105, lat: 42, icon: "▽", name: "戈壁沙漠", color: "#ffe1a0" },
    { lon: 22, lat: -23, icon: "▽", name: "卡拉哈里沙漠", color: "#ffe1a0" },
    { lon: 132, lat: -25, icon: "▽", name: "澳大利亚内陆沙漠", color: "#ffe1a0" },
    { lon: -60, lat: -3, icon: "≈", name: "亚马逊平原", color: "#c6f5d6" },
    { lon: 82, lat: 26, icon: "≈", name: "恒河平原", color: "#c6f5d6" },
    { lon: 116, lat: 36, icon: "≈", name: "华北平原", color: "#c6f5d6" },
    { lon: 120, lat: 26, icon: "➤", name: "东亚季风", color: "#8fd3ff" },
    { lon: 76, lat: 12, icon: "➤", name: "南亚季风", color: "#8fd3ff" },
    { lon: 104, lat: 6, icon: "➤", name: "东南亚季风", color: "#8fd3ff" },
    { lon: 0, lat: 6, icon: "➤", name: "西非季风", color: "#8fd3ff" },
    { lon: 135, lat: -14, icon: "➤", name: "澳洲季风", color: "#8fd3ff" }
  ];
  // ---------- 真实世界地图（Natural Earth 110m 预生成掩码；视觉层，64×64 模拟网格与动力学不变） ----------
  const WORLD_W = NF.WORLD.W, WORLD_H = NF.WORLD.H, WORLD_Y = NF.WORLD.Y;
  const OCEAN = 65535;
  const ROW_CELLS = [21, 21, 22];
  const ROW_START = [0, 21, 42];
  const mapCell = new Uint16Array(WORLD_W * WORLD_H).fill(OCEAN);
  const mapRegion = new Int8Array(WORLD_W * WORLD_H).fill(-1);
  const regionAnchor = NF.WORLD.anchors.map(a => a.slice());
  const regionMask = [];
  const landIdx = [];
  const landSrc = [];
  const mapEdge = document.createElement("canvas");
  mapEdge.width = WORLD_W; mapEdge.height = WORLD_H;
  (function buildWorld() {
    const region = NF.WORLD.region, edge = NF.WORLD.edge;
    const bbox = Array.from({ length: NF.REGIONS }, () => ({ x0: WORLD_W, y0: WORLD_H, x1: -1, y1: -1 }));
    for (let y = 0; y < WORLD_H; y++) for (let x = 0; x < WORLD_W; x++) {
      const reg = region[y * WORLD_W + x];
      if (reg < 0) continue;
      const bb = bbox[reg];
      if (x < bb.x0) bb.x0 = x; if (x > bb.x1) bb.x1 = x;
      if (y < bb.y0) bb.y0 = y; if (y > bb.y1) bb.y1 = y;
    }
    for (let y = 0; y < WORLD_H; y++) for (let x = 0; x < WORLD_W; x++) {
      const p = y * WORLD_W + x, reg = region[p];
      if (reg < 0) continue;
      const bb = bbox[reg], col = reg % 4, row = Math.floor(reg / 4);
      const u = (x - bb.x0 + 0.5) / (bb.x1 - bb.x0 + 1);
      const v = (y - bb.y0 + 0.5) / (bb.y1 - bb.y0 + 1);
      const lx = Math.min(15, Math.floor(u * 16));
      const ly = Math.min(ROW_CELLS[row] - 1, Math.floor(v * ROW_CELLS[row]));
      const gx = col * 16 + lx, gy = ROW_START[row] + ly;
      const cell = gy * 64 + gx;
      mapRegion[p] = reg; mapCell[p] = cell;
      landIdx.push(p); landSrc.push(cell);
    }
    const edgeCtx = mapEdge.getContext("2d");
    const edgeImg = edgeCtx.createImageData(WORLD_W, WORLD_H);
    for (let p = 0; p < edge.length; p++) {
      const t = edge[p]; if (!t) continue;
      const i = p * 4;
      if (t === 1) { edgeImg.data[i] = 176; edgeImg.data[i+1] = 220; edgeImg.data[i+2] = 210; edgeImg.data[i+3] = 205; }
      else if (t === 3) { edgeImg.data[i] = 5; edgeImg.data[i+1] = 22; edgeImg.data[i+2] = 26; edgeImg.data[i+3] = 185; }
      else { edgeImg.data[i] = 8; edgeImg.data[i+1] = 30; edgeImg.data[i+2] = 34; edgeImg.data[i+3] = 100; }
    }
    edgeCtx.putImageData(edgeImg, 0, 0);
    for (let reg = 0; reg < NF.REGIONS; reg++) {
      const c = document.createElement("canvas"); c.width = WORLD_W; c.height = WORLD_H;
      const g = c.getContext("2d");
      const img = g.createImageData(WORLD_W, WORLD_H);
      for (let p = 0; p < mapRegion.length; p++) {
        if (mapRegion[p] !== reg) continue;
        const i = p * 4;
        img.data[i] = 255; img.data[i+1] = 207; img.data[i+2] = 101; img.data[i+3] = 255;
      }
      g.putImageData(img, 0, 0);
      regionMask[reg] = c;
    }
  })();
  UI.regionPoint = id => regionAnchor[id].slice();
  // 海洋底图（16:9 渐变 + 淡经纬网 + 深浅斑块），静态绘制一次
  const oceanBg = document.createElement("canvas");
  oceanBg.width = 1920; oceanBg.height = 1080;
  (function paintOcean() {
    const g = oceanBg.getContext("2d");
    const grad = g.createLinearGradient(0, 0, 0, 1080);
    grad.addColorStop(0, "#0a2a38"); grad.addColorStop(0.55, "#082330"); grad.addColorStop(1, "#061a24");
    g.fillStyle = grad; g.fillRect(0, 0, 1920, 1080);
    g.strokeStyle = "rgba(120,180,190,0.09)"; g.lineWidth = 1.5;
    for (let k = 1; k < 6; k++) {
      const y = 1080 * k / 6;
      g.beginPath(); g.moveTo(0, y); g.bezierCurveTo(520, y - 26, 1400, y + 26, 1920, y); g.stroke();
    }
    for (let k = 1; k < 12; k++) {
      const x = 1920 * k / 12;
      g.beginPath(); g.moveTo(x, 0); g.bezierCurveTo(x - 22, 360, x + 22, 728, x, 1080); g.stroke();
    }
    for (let i = 0; i < 30; i++) {
      const rx = 80 + (i * 97) % 190, ry = 50 + (i * 53) % 110;
      const x = ((i * 173) % 1760) + 80, y = ((i * 241) % 920) + 80;
      const rg = g.createRadialGradient(x, y, 4, x, y, Math.max(rx, ry));
      rg.addColorStop(0, "rgba(70,140,150,0.10)"); rg.addColorStop(1, "rgba(70,140,150,0)");
      g.fillStyle = rg; g.beginPath(); g.ellipse(x, y, rx, ry, i * 0.7, 0, Math.PI * 2); g.fill();
    }
  })();
  const heat = document.createElement("canvas");
  heat.width = WORLD_W; heat.height = WORLD_H;
  const pixels = heat.getContext("2d");
  const field = pixels.createImageData(64, 64);
  const field32 = new Uint32Array(field.data.buffer);
  const worldImg = pixels.createImageData(WORLD_W, WORLD_H);
  const world32 = new Uint32Array(worldImg.data.buffer);

  function setMenu(visible) {
    $("start").classList.toggle("hidden", !visible);
    for (const id of ["top","main","bottom"]) $(id).inert = visible;
    window.scrollTo(0,0);
  }
  setMenu(true);

  function resetView() {
    setMenu(false);
    UI.trial = UI.mode === "single" && q.get("trial") === "wind" ? { start: null, result: "" } : null;
    layer = "all"; selected = null; focusEvent = null;
    UI.evoReturnVS = false; UI.evoTab = "spread"; UI.pendingAgent = null;
    UI.vsSide = null; UI.lastVSTick = -1;
    UI.log = UI.sim.news;
    UI.collected = false;
    $("hint").disabled = !!UI.trial;
    UI.vsRound = null;
    UI.ability = null;
    document.querySelectorAll("#abilityDock button").forEach(b => b.classList.remove("active"));
    setLayer("all");
    $("btnEvolve").disabled = UI.mode === "vs";
    $("btnEvolve").title = UI.mode === "vs" ? "在各自的行动窗口进化" : "打开物种 A 的进化树";
    $("btnPause").textContent = "暂停";
    document.querySelectorAll(".spd").forEach(b => {
      b.classList.toggle("active", b.dataset.speed === "1");
      b.setAttribute("aria-pressed", b.classList.contains("active"));
    });
  }

  function setLayer(key) {
    layer = key;
    layers.querySelectorAll("button").forEach(b => {
      b.classList.toggle("active", b.dataset.layer === key);
      b.setAttribute("aria-pressed", b.dataset.layer === key);
    });
    renderMap(); renderPanel();
  }
  layers.addEventListener("click", e => {
    if (e.target.dataset.layer) setLayer(e.target.dataset.layer);
  });
  // 主动能力：点按钮进入瞄准模式，再点地图陆地地区释放（再点同按钮取消）
  const abilityDock = $("abilityDock");
  abilityDock.addEventListener("click", e => {
    const btn = e.target.closest("button[data-ability]");
    if (!btn || !UI.sim) return;
    const key = btn.dataset.ability, def = NF.ABILITIES[key];
    if (UI.sim.over) return toast("对局已结束");
    if (UI.sim.abilityCd[key] > 0) return toast(def.name + " 冷却中（还剩 " + UI.sim.abilityCd[key] + " 天）");
    if (UI.sim.epA < def.cost) return toast("EP 不足（需要 " + def.cost + "）");
    UI.ability = UI.ability === key ? null : key;
    document.querySelectorAll("#abilityDock button").forEach(b => b.classList.toggle("active", b.dataset.ability === UI.ability));
    toast(UI.ability ? def.name + "：点击地图选择目标地区" : "已取消能力选择");
  });
  UI.useAbility = function (regionId) {
    const key = UI.ability;
    if (!key) return;
    const def = NF.ABILITIES[key];
    const result = NF.useAbility(UI.sim, key, regionId);
    if (!result.ok) return toast(result.why);
    UI.ability = null;
    document.querySelectorAll("#abilityDock button").forEach(b => b.classList.remove("active"));
    toast(def.name + " 已释放 · 花费 " + result.cost + " EP");
    renderMap(); renderPanel();
  };

  // 警戒等级只读稳定度。限时事件可并存，不覆盖当前等级。
  function level(value, collapsed = false) {
    if (collapsed) return ["崩溃", "#ff8375"];
    if (value > .8) return ["高危", "#ff997e"];
    if (value > .55) return ["警戒", "#ffcf65"];
    if (value > .3) return ["关注", "#94cbff"];
    return ["正常", "#79edc3"];
  }
  function localPercent(value) {
    const rounded = Math.round(value * 100);
    if (value < 1 && rounded === 100) return "<100%";
    if ([30,55,80].includes(rounded) && value > rounded/100) return ">" + rounded + "%";
    return rounded + "%";
  }
  const timers = { cull:"清除", closed:"限流", port:"港口", airport:"机场", lockdown:"封城", storm:"风暴", monsoon:"季风", drought:"干旱", coop:"共享", protect:"保护" };
  function events(reg) {
    return Object.keys(timers).filter(key => reg[key] > 0).map(key => timers[key] + reg[key]);
  }

  function renderMap() {
    const sim = UI.sim;
    if (!sim) return;
    // 混合两个种群的颜色，避免后画的种群遮掉前一个。（64×64 数据网格不变）
    for (let i = 0; i < NF.CELLS; i++) {
      if (layer === "geo") {
        const c = GEO_COLORS[sim.regionId[i]];
        const k = 0.88 + 0.24 * sim.R[i];
        field.data.set([Math.min(255, c[0]*k), Math.min(255, c[1]*k), Math.min(255, c[2]*k), 255], i * 4);
        continue;
      }
      const a = layer === "A" || layer === "all" ? Math.sqrt(sim.A[i]) : 0;
      const b = layer === "B" || layer === "all" ? Math.sqrt(sim.B[i]) : 0;
      const r = layer === "R" ? sim.R[i] : layer === "all" ? sim.R[i] * .52 : 0;
      const weight = Math.max(1, a + b);
      const bg = (1 - Math.min(1, a+b)) * r;
      field.data.set([13 + 185*bg + (49*a+239*b)/weight,
        39 + 173*bg + (182*a+88*b)/weight,
        47 + 99*bg + (129*a+49*b)/weight, 255], i * 4);
    }
    // 把 64×64 数据格映射到大陆形状（海洋像素透明），再叠到海洋底图上。
    world32.fill(0);
    for (let k = 0; k < landIdx.length; k++) world32[landIdx[k]] = field32[landSrc[k]];
    pixels.putImageData(worldImg, 0, 0);
    ctx.imageSmoothingEnabled = false;
    ctx.drawImage(oceanBg, 0, 0, VIEW_W, MAP_H);
    ctx.drawImage(heat, 0, WORLD_Y, WORLD_W, WORLD_H);
    ctx.drawImage(mapEdge, 0, WORLD_Y, WORLD_W, WORLD_H);
    if (focusEvent && sim.tick >= focusEvent.until) focusEvent = null;
    if (focusEvent) {
      ctx.save(); ctx.globalAlpha = 0.30;
      for (const id of focusEvent.ids) {
        const remaining = focusEvent.timer ? sim.regions[id][focusEvent.timer] : 0;
        if (!focusEvent.timer || remaining > 0) ctx.drawImage(regionMask[id], 0, WORLD_Y, WORLD_W, WORLD_H);
      }
      ctx.restore();
    }
    if (layer === "geo") {
      ctx.save();
      ctx.textAlign = "left";
      const placedGeo = [];
      const geoMarks = GEO_FEATURES.slice();
      for (let id = 0; id < NF.REGIONS; id++) {
        const ap = NF.REGION_AIRPORTS[id];
        geoMarks.push({ lon: ap.lon, lat: ap.lat, icon: "✈", name: ap.name.replace(/机场$/, ""), color: "#ffd98a" });
      }
      for (const f of geoMarks) {
        const [fx, fy] = NF.project(f.lon, f.lat);
        if (fx < 2 || fx > MAP_W - 2 || fy < WORLD_Y + 10 || fy > WORLD_Y + WORLD_H - 2) continue;
        const text = f.icon + " " + f.name;
        const w = (text.length + 1) * 10.5;
        const tx = Math.min(MAP_W - w - 4, Math.max(4, fx + 5));
        if (placedGeo.some(q => tx < q[2] && tx + w > q[0] && fy - 10 < q[3] && fy + 3 > q[1])) continue;
        placedGeo.push([tx, fy - 10, tx + w, fy + 3]);
        ctx.font = "bold 10px 'Microsoft YaHei'";
        ctx.lineWidth = 2.4; ctx.strokeStyle = "#031419e0"; ctx.fillStyle = f.color;
        ctx.strokeText(text, tx, fy);
        ctx.fillText(text, tx, fy);
      }
      ctx.restore();
    }
    // 真实港口/城镇标注（经纬度投影 + 防重叠：优先港口/主城镇，拥挤时跳过备用名）
    ctx.save();
    ctx.textAlign = "left";
    const labelRects = sim.regions.map(reg => {
      const [ax, ay] = regionAnchor[reg.id];
      const lw = 90 + Math.max(0, reg.name.length - 2) * 11, lh = 24;
      return [ax - lw/2 - 2, ay - lh/2 - 2, ax + lw/2 + 2, ay + lh/2 + 2];
    });
    const placed = [];
    const fits = (x, y, w) => {
      const r = [x, y - 10, x + w, y + 3];
      if (r[0] < 2 || r[2] > MAP_W - 2 || r[1] < WORLD_Y + 2 || r[3] > WORLD_Y + WORLD_H - 2) return false;
      for (const q of labelRects.concat(placed)) if (r[0] < q[2] && r[2] > q[0] && r[1] < q[3] && r[3] > q[1]) return false;
      return true;
    };
    const cand = [];
    for (const reg of sim.regions) {
      const place = NF.REGION_PLACES[reg.id];
      if (!place) continue;
      const pPort = NF.project(place.port.lon, place.port.lat);
      const pPort2 = NF.project(place.portAlt.lon, place.portAlt.lat);
      const pCity = NF.project(place.city.lon, place.city.lat);
      const pCity2 = NF.project(place.cityAlt.lon, place.cityAlt.lat);
      const far = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]) > 16;
      cand.push(
        { p: pPort, icon: "⚓", text: place.port.name, color: "#ffcf65", font: "bold 10px", dy: -4, prio: 0 },
        { p: pCity, icon: "•", text: place.city.name, color: "#e6f0e3", font: "10px", dy: far(pPort, pCity) ? -4 : 8, prio: 1 },
        { p: pPort2, icon: "⚓", text: place.portAlt.name, color: "#d9b25c", font: "9px", dy: far(pPort, pPort2) ? -4 : 20, prio: 2 },
        { p: pCity2, icon: "•", text: place.cityAlt.name, color: "#c3d6d0", font: "9px", dy: far(pPort, pCity2) ? -4 : 31, prio: 3 }
      );
    }
    cand.sort((a, b) => a.prio - b.prio);
    for (const m of cand) {
      const tx = Math.min(MAP_W - 70, Math.max(4, m.p[0] + 6));
      const ty = m.p[1] + m.dy;
      const size = m.prio < 2 ? 10 : 9;
      const w = (m.text.length + 2) * (size + 0.5) + 4;
      if (!fits(tx, ty, w)) continue;
      placed.push([tx, ty - 10, tx + w, ty + 3]);
      ctx.font = m.font + " 'Microsoft YaHei'";
      ctx.lineWidth = 2.4; ctx.strokeStyle = "#031419e0"; ctx.fillStyle = m.color;
      ctx.strokeText(m.icon + " " + m.text, tx, ty);
      ctx.fillText(m.icon + " " + m.text, tx, ty);
    }
    ctx.restore();
    for (const reg of sim.regions) {
      const [ax, ay] = regionAnchor[reg.id];
      const remaining = focusEvent?.timer ? reg[focusEvent.timer] : 0;
      const hot = focusEvent?.ids.includes(reg.id) && (!focusEvent.timer || remaining > 0);
      const [status, color] = level(reg.stability, reg.collapsed);
      const lw = 90 + Math.max(0, reg.name.length - 2) * 11, lh = 24;
      if (hot) {
        ctx.fillStyle = "#ffcf65";
        ctx.fillRect(ax - lw/2, ay - lh/2, lw, lh);
        ctx.font = "bold 13px 'Microsoft YaHei'";
        ctx.fillStyle = "#132829";
        const badge = focusEvent.label + (focusEvent.timer ? " · " + remaining : "");
        ctx.fillText(badge, ax - lw/2 + 8, ay + 4, lw - 16);
      } else {
        ctx.fillStyle = "#091f23e6";
        ctx.fillRect(ax - lw/2, ay - lh/2, lw, lh);
        ctx.strokeStyle = selected === reg.id ? "#ffffff" : status === "正常" ? "#9bbeb955" : color;
        ctx.lineWidth = selected === reg.id ? 2 : 1;
        ctx.strokeRect(ax - lw/2 + 0.5, ay - lh/2 + 0.5, lw - 1, lh - 1);
        ctx.font = "bold 14px 'Microsoft YaHei'";
        ctx.fillStyle = "#f6f9ee";
        ctx.fillText(reg.name + " " + localPercent(reg.stability), ax - lw/2 + 6, ay + 4, lw - 46);
        ctx.fillStyle = color;
        ctx.fillText(status === "正常" ? (events(reg)[0] || "") : status, ax + lw/2 - 42, ay + 4, 38);
      }
      const showBStart = sim.mode !== "vs" || sim.bStartRevealed;
      const start = [sim.startRegion === reg.id ? "A" : "", showBStart && sim.startRegionB === reg.id ? "B" : ""].filter(Boolean).join("/");
      if (start) {
        ctx.fillStyle = "#0a2024ed";
        ctx.fillRect(ax - 40, ay + lh/2 + 4, 80, 22);
        ctx.font = "bold 14px 'Microsoft YaHei'";
        ctx.fillStyle = colors[start === "B" ? 1 : 0];
        ctx.fillText("⚑ " + start + " 起点", ax - 34, ay + lh/2 + 20, 70);
      }
    }
    ctx.save();
    ctx.textAlign = "center";
    ctx.font = "bold 15px Arial";
    for (const bub of sim.bubbles) {
      const [x,y] = bubbleCenter(bub);
      ctx.beginPath();
      ctx.arc(x,y,11+.7*Math.sin(performance.now()/280+bub.phase),0,Math.PI*2);
      ctx.fillStyle = "#ffcf65"; ctx.fill();
      ctx.strokeStyle = "#503709"; ctx.lineWidth = 2; ctx.stroke();
      ctx.fillStyle = "#201608"; ctx.fillText(bub.value,x,y+5);
    }
    ctx.restore();
  }

  function bubbleCenter(b) {
    return [
      NF.clamp((b.x + .5) / 64 * MAP_W, 13, MAP_W - 13),
      NF.clamp((b.y + .5) / 64 * MAP_H, 13, MAP_H - 13)
    ];
  }

  function newsRows(list) {
    return list.map(n => {
      const tag = n.text.match(/^【([^】]+)】/);
      return `<div class="newsRow ${n.reaction}"><b>第 ${n.tick} 天</b>
        <span>${tag ? `<em>${escapeText(tag[1])}</em>` : ""}${escapeText(n.text.slice(tag ? tag[0].length : 0))}</span></div>`;
    }).join("");
  }

  function showNews(region = "", selectedItem = null) {
    const over = UI.sim.over;
    openModal(`<div class="newsHead"><h2>生态新闻</h2>
      <button id="newsBack">${over ? "返回结算" : "关闭"}</button></div>
      <div class="newsHead"><select id="newsRegion" aria-label="按地区筛选">
        <option value="">全部地区</option>${NF.REGION_NAMES.map((n,i)=>`<option value="${i}">${n}</option>`).join("")}
      </select><span class="small" id="newsCount" role="status"></span></div>
      <div id="newsList" tabindex="0" aria-label="本局记录"></div>`);
    $("newsBack").onclick = over ? () => showEnd(selectedItem) : closeModal;
    const filter = $("newsRegion"), list = $("newsList");
    filter.value = String(region);
    filter.onchange = () => {
      const logs = filter.value === "" ? UI.log : UI.log.filter(n => n.regionIds.includes(+filter.value));
      $("newsCount").textContent = logs.length + " 条 · 最新在前";
      list.innerHTML = logs.length ? newsRows(logs) : "<p>该地区还没有记录。</p>";
      // 同一天可能有多条新闻。用原记录定位，切换地区后重新计算位置。
      const row = list.children[logs.indexOf(selectedItem)];
      if (row) {
        row.classList.add("newsTarget");
        row.tabIndex = -1;
        if (document.activeElement !== filter) row.focus({preventScroll:true});
        row.scrollIntoView({block:"center"});
      } else list.scrollTop = 0;
    };
    filter.onchange();
  }
  $("btnNews").onclick = () => showNews();
  $("btnTopNews").onclick = () => showNews();
  $("btnAreaNews").onclick = () => showNews(selected);
  const rows = NF.REGION_NAMES.map((name,id) => {
    const b = document.createElement("button");
    b.className = "rg";
    b.innerHTML = `<span>${name}</span><i class="bar" aria-hidden="true"><i></i></i><span></span>`;
    b.onclick = () => selectRegion(id);
    $("regions").append(b);
    return b;
  });
  function selectRegion(id) {
    selected = selected === id ? null : id;
    renderMap(); renderPanel();
  }

  function guideStep(sim) {
    if (sim.tick >= sim.maxTicks*.75 || sim.regions.some(r => r.collapsed)) return 4;
    if (sim.tick >= 180 || sim.evolvedA.size) return 3;
    return UI.collected || sim.tick >= 75 ? 2 : 1;
  }

  function hintText(sim) {
    if (UI.trial) return trialText();
    if (sim.mode === "vs") return "每 40 天轮流行动。气泡由双方共享，行动时可进化。";
    switch (guideStep(sim)) {
      case 1: return "① 收集 EP　点金色气泡获得进化点。开局的 12 EP 已够进化。";
      case 2: return "② 进化　打开进化树，花 5 EP 购买「风媒」，观察定殖力。";
      case 3: return "③ 稳定度　选一个地区查看警戒。超过 30% 会限流，超过 55% 会投放 B。";
      case 4: return "④ 胜负　单区崩溃只影响当地。若未提前结束，t" + sim.maxTicks + " 比总分。";
    }
  }

  $("hint").onclick = () => {
    const sim = UI.sim;
    if (!sim || UI.trial || sim.over) return;
    const vs = sim.mode === "vs";
    const steps = [
      ["收集 EP", "每 30 天自动获得进化点。点地图上的金色气泡，" + (vs ? "双方各获得标注的 EP。" : "A 获得标注的 EP。")],
      ["进化", (vs ? "每 40 天轮流行动，在行动时进化。" : "打开进化树，先试试「风媒」。") + "节点越多，下次花费越高。退化要从末端开始。"],
      ["地区警戒", "各区独立计算稳定度。超过 30% 限流，超过 55% 投放 B，超过 80% 清除部分 A。达到 100% 后，该区持续压制 A。"],
      ["判断胜负", "B 低于初始量的 4% 且 A 高于初始量的 50%，A 胜。A 低于初始量的 4% 或全部地区崩溃，B 胜。其余到 t" + sim.maxTicks + " 比得分，" + (vs ? "同分为平局。" : "同分 A 胜。")]
    ];
    openModal(`<h2>本局指南</h2>${steps.map(([label,body],i) =>
      `<div class="entry guide ${!vs && i+1===guideStep(sim) ? "current" : ""}"><b>${"①②③④"[i]}　${label}</b><p class="small">${body}</p></div>`
    ).join("")}<button class="primary" onclick="closeModal()">返回本局</button>`);
    dialog.scrollTop = 0;
  };
  function renderPanel() {
    const sim = UI.sim;
    if (!sim) return;
    const st = NF.stats(sim);
    $("hTick").textContent = sim.tick;
    $("hEP").textContent = sim.epA + (UI.mode === "vs" ? " / " + sim.epB : "");
    $("hCollapsed").textContent = sim.regions.filter(r => r.collapsed).length;
    $("barS").style.width = Math.min(100, st.avgS * 100) + "%";
    $("barS").style.background = level(st.avgS)[1];
    $("labS").textContent = Math.round(st.avgS * 100) + "%";
    $("labResearch").textContent = Math.round((sim.research || 0) * 100) + "%";
    $("barResearch").style.width = Math.min(100, (sim.research || 0) * 100) + "%";
    $("barResearch").style.background = sim.research >= 0.95 ? "var(--coral)" : sim.research >= 0.5 ? "var(--gold)" : "var(--blue)";
    for (const [key,v] of [["Col",st.colonA],["Comp",st.compA],["Cons",st.consA]]) {
      $("h"+key).textContent = $("lab"+key).textContent = fmt(v);
      $("bar"+key).style.width = Math.min(100,v/3*100)+"%";
    }
    $("legend").innerHTML = layer === "geo"
      ? `<span>环境图层</span><span class="blue">➤ 季风</span><span>▲ 山地</span><span class="gold">▽ 沙漠</span><span>≈ 平原</span>`
      : layer === "all"
      ? `<span class="mint">● A ${fmt(st.totalA,0)}</span><span class="coral">● B ${fmt(st.totalB,0)}</span><span>平均资源 ${fmt(st.avgR)}</span>`
      : `<span>${layer === "R" ? "资源量" : "物种 "+layer+" 密度"}</span>低<i style="flex:1;height:.6rem;background:linear-gradient(90deg,#0d272f,${colors["ABR".indexOf(layer)]})"></i>高`;
    $("score").textContent = "得分 A " + NF.score(sim,"A",st) + " / B " + NF.score(sim,"B",st);
    $("btnAreaNews").hidden = selected === null;
    if (selected !== null) $("btnAreaNews").textContent = sim.regions[selected].name + "记录 ↗";
    $("regionDetail").textContent = "选区查看均值和事件";
    for (const reg of sim.regions) {
      const [status,color] = level(reg.stability, reg.collapsed);
      const active = events(reg);
      const row = rows[reg.id];
      const fill = row.children[1].firstElementChild;
      fill.style.width = Math.min(100,reg.stability*100) + "%";
      fill.style.background = color;
      row.title = reg.name + " · " + fmt(reg.stability*100,2) + "% " + status +
        (active.length ? " · 剩余天数：" + active.join("、") : "");
      row.classList.toggle("selected", selected === reg.id);
      row.setAttribute("aria-pressed", selected === reg.id);
      row.lastElementChild.style.color = color;
      row.lastElementChild.textContent = localPercent(reg.stability) + " " + status + (active.length ? " •" : "");
      if (selected === reg.id) {
        const s = NF.regionSums(sim,reg.id);
        $("regionDetail").textContent = `${reg.name} · A ${fmt(s.a)}  B ${fmt(s.b)}  资源 ${fmt(s.r)}`;
      }
    }
    $("regionEvent").textContent = selected === null ? "" : events(sim.regions[selected]).join(" · ");
    const geo = selected === null ? null : sim.regions[selected].geo;
    if (geo) {
      const reg = sim.regions[selected], tr = reg.traits;
      $("geoInfo").textContent = `气候 ${geo.climate} · 地形 ${geo.terrain} · 季风 ${geo.monsoon} · ${tr.wealth}/${tr.density} · 港口 ${reg.portName} · 机场 ${reg.airportName}`;
    } else $("geoInfo").textContent = "";
    if (UI.lastNews !== UI.log[0]) {
      UI.lastNews = UI.log[0];
      renderRecentNews(UI.log.slice(0,4));
      $("news").scrollTop = 0;
    }
    const latest = UI.log && UI.log[0];
    const ticker = latest ? "第 " + latest.tick + " 天 · " + latest.text.replace(/^【[^】]+】/, "") : "";
    if (UI.lastTicker !== ticker) {
      UI.lastTicker = ticker;
      $("tickerText").textContent = ticker || "选择起点 · 收集 EP · 进化三树 · 观察稳定度";
    }
    document.querySelectorAll("#abilityDock button").forEach(btn => {
      const key = btn.dataset.ability, def = NF.ABILITIES[key], cd = sim.abilityCd[key] || 0;
      btn.disabled = sim.over || cd > 0 || sim.epA < def.cost;
      btn.classList.toggle("active", UI.ability === key);
      const sm = btn.querySelector("small");
      if (sm) sm.textContent = cd > 0 ? "冷却 " + cd + " 天" : def.cost + " EP";
    });
    $("hint").textContent = hintText(sim);
  }

  canvas.addEventListener("click", e => {
    const sim = UI.sim;
    if (!sim || sim.over) return;
    const rect = canvas.getBoundingClientRect();
    const x = (e.clientX - rect.left) / rect.width * VIEW_W;
    const y = (e.clientY - rect.top) / rect.height * MAP_H;
    if (UI.ability) {
      const ax = Math.floor(x), ay = Math.floor(y - WORLD_Y);
      if (ax < 0 || ax >= WORLD_W || ay < 0 || ay >= WORLD_H || mapRegion[ay * WORLD_W + ax] < 0) return toast("请点击陆地地区");
      return UI.useAbility(mapRegion[ay * WORLD_W + ax]);
    }
    // 数字中心最近的气泡优先。距离相同时，选择最后画出的那一个。
    let hit = null, nearest = 16;
    for (const b of sim.bubbles) {
      const [cx,cy] = bubbleCenter(b);
      const distance = Math.hypot(x-cx,y-cy);
      if (distance <= nearest) { hit = b; nearest = distance; }
    }
    if (!hit) {
      const mx = Math.floor(x), my = Math.floor(y - WORLD_Y);
      if (mx < 0 || mx >= WORLD_W || my < 0 || my >= WORLD_H) return;
      const reg = mapRegion[my * WORLD_W + mx];
      if (reg >= 0) selectRegion(reg);
      return;
    }
    const v = NF.clickBubble(sim,hit.x,hit.y,.1);
    if (v) UI.collected = true;
    toast(UI.mode === "vs" ? "A、B 各 +" + v + " EP" : "物种 A  +" + v + " EP");
    renderMap(); renderPanel();
  });

  // ---------- speed / pause ----------
  document.querySelectorAll(".spd").forEach(btn => {
    btn.addEventListener("click", () => {
      if (!UI.sim) return;
      UI.speed = parseInt(btn.dataset.speed, 10);
      document.querySelectorAll(".spd").forEach(b => { b.classList.toggle("active", b === btn); b.setAttribute("aria-pressed",b === btn); });
    });
  });
  $("btnPause").addEventListener("click", () => {
    if (!UI.sim) return;
    UI.sim.paused = !UI.sim.paused;
    $("btnPause").textContent = UI.sim.paused ? "继续" : "暂停";
  });

  // ---------- evolution ----------
  function evoStats(side) { return side === "A" ? UI.sim.statsA : UI.sim.statsB; }
  function evoEP(side) { return side === "A" ? UI.sim.epA : UI.sim.epB; }
  function evoSet(side) { return side === "A" ? UI.sim.evolvedA : UI.sim.evolvedB; }

  function trialText() {
    const { start, result } = UI.trial;
    return result || (start === null ? "试玩 · 请进化「风媒」。首次打开进化树时开始计时。" : "试玩计时中 · 请进化「风媒」。");
  }

  function openEvolve(side) {
    if (!UI.sim || UI.sim.over) return;
    UI.evoSide = side || "A";
    if (UI.trial && UI.trial.start === null) UI.trial.start = performance.now();
    renderEvolve();
    if (UI.trial) $("hint").textContent = trialText();
  }
  window.NFUI.openEvolve = openEvolve;

  function renderEvolve() {
    const { sim, evoSide: side } = UI;
    const set = evoSet(side);
    const tabs = NF.TREES.map(t => `<button class="${t.id === UI.evoTab ? "active" : ""}" aria-pressed="${t.id === UI.evoTab}" onclick="NFUI.selectTree('${t.id}')">${t.name}</button>`).join("");
    const tree = NF.TREES.find(t => t.id === UI.evoTab);
    const nodes = tree.nodes.map(n => {
      const owned = set.has(n.id);
      const check = owned ? NF.canDevolve(sim,side,n.id) : NF.canEvolve(sim,side,n.id);
      const cost = NF.nodeCost(sim,side,n);
      const refund = Math.floor((cost-1)/2);
      const state = owned ? "✓ 已进化" : check.ok ? "可进化" : "锁定";
      const action = owned ? (check.ok ? "退化返还 " + refund + " EP" : check.why)
        : cost + " EP" + (check.ok ? "" : " · " + (n.req && !set.has(n.req) ? check.why : "还差 " + (cost-evoEP(side)) + " EP"));
      const next = tree.nodes.find(child => child.req === n.id);
      const path = [n.req && NF.NODE_BY_ID[n.req].name,n.name,next?.name].filter(Boolean).join("、");
      const detail = owned ? (check.ok ? "退化后余额 " + (evoEP(side)+refund) + " EP" : "请先退化「"+next.name+"」")
        : "基础费用 " + n.cost + " EP，加上已进化的 " + set.size + " 个节点，共需 " + cost + " EP";
      return `<button id="node-${n.id}" class="node ${owned ? "evolved" : check.ok ? "ready" : "locked"}" aria-describedby="tip-${n.id}" aria-disabled="${!check.ok}" onclick="NFUI.evoClick('${n.id}')">
        <span class="n"><i class="tierHex" aria-hidden="true">${n.tier}</i>${n.name}<small>${state}</small></span>
        <span class="d">${n.desc}</span><span class="c">${action}</span>
        <span id="tip-${n.id}" role="tooltip" class="nodeTip">${path}　·　${detail}</span>
      </button>`;
    }).join("");
    openModal(`<h2>进化树 · 物种 ${side}　<span class="gold">${evoEP(side)} EP</span></h2>
      <p class="small">${UI.trial ? trialText() : "已进化 "+set.size+" 个。费用随节点数增加，退化从末端开始，返还额见节点。"}</p>
      <div class="tabs">${tabs}</div>
      <div class="treeGrid">${nodes}</div>
      <div class="treeHint">${tree.desc}</div>
      <div class="row"><button class="primary" onclick="NFUI.evoClose()">${UI.evoReturnVS ? "返回行动" : "关闭"}</button>
        <span class="small">定殖 ${fmt(evoStats(side).colon)}　竞争 ${fmt(evoStats(side).comp)}　消耗 ${fmt(evoStats(side).cons)}</span></div>`, UI.evoReturnVS, "evolve");
    const hint = dialog.querySelector(".treeHint");
    for (const button of dialog.querySelectorAll(".node")) {
      button.onmouseenter = button.onfocus = () => {
        hint.textContent = button.querySelector(".nodeTip").textContent;
      };
      button.onmouseleave = button.onblur = () => { hint.textContent = tree.desc; };
    }
  }

  UI.evoClose = function () {
    if (UI.evoReturnVS) { UI.evoReturnVS = false; showVSAction(UI.choice); }
    else closeModal();
  };
  UI.selectTree = function (id) {
    UI.evoTab = id;
    renderEvolve();
    dialog.querySelector(".tabs .active").focus({preventScroll:true});
  };
  UI.evoClick = function (id) {
    const sim = UI.sim, side = UI.evoSide;
    const scrollTop = dialog.scrollTop;
    const owned = evoSet(side).has(id);
    const result = owned ? NF.devolveNode(sim,side,id) : NF.evolveNode(sim,side,id);
    const message = !result.ok ? result.why : owned ? "退化成功，返还 " + result.refund + " EP" : "进化成功，花费 " + result.cost + " EP";
    if (UI.trial && !UI.trial.result && result.ok && !owned && id === "s1a") {
      const ms = performance.now() - UI.trial.start;
      UI.trial.result = "风媒用时 " + (Math.ceil(ms/10)/100).toFixed(2) + " 秒 · " + (ms <= 30000 ? "30 秒内完成" : "超过 30 秒");
    }
    renderEvolve();
    dialog.scrollTop = scrollTop;
    toast(message);
    $("node-"+id).focus({preventScroll:true});
    renderPanel();
  };

  // ---------- agent ----------
  const eventNames = {
    drought:"干旱",port:"开放港口",close_port:"关闭港口",airport:"开放机场",close_airport:"关闭机场",lockdown:"封城",storm:"风暴",monsoon:"季风",close_corridor:"关闭走廊",introduce_B:"投放 B",protect:"保护区",
    cull:"清除 A",resource_shift:"资源重分布",poison:"投毒",cooperation:"合作",climate:"气候变化"
  };
  // 一个指令可能产生两条新闻。同一 tick 内也可能连续确认多次，按新闻对象关联。
  const agentNews = new WeakMap();
  const agentTimers = { drought:"drought", port:"port", close_port:"closed", airport:"airport", lockdown:"lockdown", storm:"storm", monsoon:"monsoon", close_corridor:"closed", cooperation:"coop", protect:"protect" };

  function describeAgent(ev) {
    const ids = ev.type === "resource_shift" ? UI.sim.regions.map(r => r.id) : ev.regionIds;
    const area = ids.length === NF.REGIONS ? "全图" : ids.map(i => NF.REGION_NAMES[i]).join("、");
    const points = n => +(n*100).toFixed(2);
    const pct = n => points(n) + "%";
    const effects = {
      drought: () => "资源再生速度固定降至原来的 " + Math.round(NF.DROUGHT_REGEN * 100) + "%",
      port: () => "相邻地区间的跨区扩散速度提高至 " + NF.PORT_SPREAD + " 倍，物种 A 和物种 B 的传播都会加快",
      close_port: () => "港口停运，与相邻地区之间的跨区扩散随之中断",
      storm: () => "当地物种 A 和物种 B 的定殖增长率降至原来的 75%",
      monsoon: () => "当地资源再生速度提高至 1.25 倍，湿润气候有助于两个物种生长",
      airport: () => "恢复与全球其他地区的通航，物种 A 和物种 B 每天进行跨洲混合扩散（富裕地区比例为 0.22%，其他地区为 0.16%）",
      close_airport: () => "关闭机场，停止该地区的空运航线",
      lockdown: () => "当地物种 A 和物种 B 的增长率降至原来的 70%（城市）或 80%（乡村），跨区扩散中断",
      close_corridor: () => "跨区扩散暂停，但区内扩散仍然可以进行",
      introduce_B: () => "随机选取网格，使物种 B 的密度增加 " + fmt(ev.amount) + "，最高不超过 1",
      protect: () => "当地生态稳定度提高 " + points(ev.stability) + " 个百分点，并启动保护区",
      cull: () => "基础清除比例为 " + pct(ev.fraction) + "，计入抗性后实际减少 " +
        pct(ev.fraction * (1 - (UI.sim.statsA.cullResist || 0))),
      poison: () => "目标为" + (ev.target === "both" ? "物种 A 和物种 B" : "物种 " + ev.target) +
        "，强度为 " + pct(ev.intensity) + "，单次使目标生物量减少 " + pct(ev.intensity * .25),
      resource_shift: () => (ev.pattern === "center" ? "向中央聚集" : "向平均值 0.5 均匀化") +
        (/[\d.]\s*%/.test(ev.raw) ? "，指定强度为 " : "，使用默认强度 ") + pct(ev.strength),
      cooperation: () => "两个物种共享资源，增长率都会提高",
      climate: () => "气候改为" + NF.CLIMATE_CN[ev.climate] + "，之后按照双方现有的适应属性重新计算生长"
    };
    const duration = ev.type === "protect" ? 60 : agentTimers[ev.type] ? ev.duration : 0;
    const time = duration ? duration + " 天" : ev.type === "climate" ? "持续至再次改变" : "一次生效";
    return { area, ids, time, effect: effects[ev.type]() };
  }

  function agentJSON(ev) {
    const {raw, ...data} = ev;
    const note = {
      resource_shift:"资源重分布会更新全图，regionIds 只记录指令中识别出的地点。",
      close_corridor:"引擎在限流期内会跳过跨区扩散，没有使用 permeability 字段。",
      port:"港口开放期间，相邻地区边界上的扩散权重提高到原来的 1.6 倍，但不会改变区内扩散。",
      close_port:"关闭港口与关闭走廊共用 closed 计时，在限流期内会跳过跨区扩散。",
      storm:"风暴期间，当地物种 A 和物种 B 的生长乘子为 0.75。",
      monsoon:"季风期间，当地资源再生的乘子为 1.25，只影响资源，不改变扩散或竞争。",
      airport:"机场开放期间，每天都会与所有其他地区进行少量混合（富裕地区系数为 0.0022，其他地区为 0.0016）。",
      close_airport:"把该地区的 airport 计时清零，空运航线会立即停止。",
      lockdown:"封城期间，当地增长率在城市地区为原来的 0.70 倍、在乡村地区为 0.80 倍，跨区扩散中断。",
      protect:"当前引擎固定保护 60 天。",
      climate:"气候会持续到下次改变，当前引擎没有单独使用 adaptCost 或 duration。",
      poison:"每个目标只结算一次，当前引擎没有使用 duration。",
      cooperation:"引擎使用共享计时，没有按 benefit、cost 单独结算。"
    }[ev.type];
    return `<details class="agentData"><summary>查看解析 JSON</summary>
      ${note ? `<p class="small">${note}</p>` : ""}
      <pre>${escapeText(JSON.stringify(data, null, 2))}</pre></details>`;
  }

  function agentCard(ev, info, confirm) {
    return `<div class="preview">
      <div>
        <div class="agentMeta">${confirm ? "待确认" : "注入时"} · ${info.ids.length} 个地区</div>
        <h3>${eventNames[ev.type]}<span>${info.time}</span></h3>
        <strong>${info.area}</strong>
        <p class="small">${info.effect}</p>
        ${confirm ? '<button class="primary" id="agentConfirm" onclick="NFUI.applyAgent()">确认注入</button>' : ""}
      </div>
      <canvas width="432" height="288" id="previewMap" role="img" aria-label="金色标出${info.area}"></canvas>
    </div>`;
  }

  function drawPreview(ids) {
    const g = $("previewMap").getContext("2d");
    g.font = "bold 25px Microsoft YaHei";
    g.textAlign = "center";
    UI.sim.regions.forEach(r => {
      const x = r.id%4*108, y = Math.floor(r.id/4)*96;
      const hit = ids.includes(r.id);
      g.fillStyle = hit ? "#ffcf65" : "#214346";
      g.beginPath(); g.roundRect(x+3,y+3,102,90,9); g.fill();
      g.fillStyle = hit ? "#152828" : "#bdd7cf";
      g.fillText(r.name,x+54,y+57);
    });
  }

  function renderRecentNews(list) {
    const news = $("news");
    news.replaceChildren();
    const shown = new Set();
    for (const item of list) {
      const record = agentNews.get(item);
      if (!record) {
        news.insertAdjacentHTML("beforeend",newsRows([item]));
        continue;
      }
      if (shown.has(record)) continue;
      shown.add(record);
      const { tick, event, info } = record;
      const button = document.createElement("button");
      button.className = "agentNews";
      button.setAttribute("aria-haspopup","dialog");
      button.title = "回看指令和注入结果";
      button.innerHTML = `<b>第 ${tick} 天</b><span>${eventNames[event.type]} · ${info.area} · ${info.time}</span><span>↗</span>`;
      button.onclick = () => {
        openModal(`<h2>注入记录 · 第 ${tick} 天</h2><p class="agentRaw">${escapeText(event.raw)}</p>
          ${agentCard(event,info,false)}
          <div class="small">${newsRows(record.items)}</div>${agentJSON(event)}
          <div class="row"><button onclick="closeModal()">关闭</button></div>`);
        drawPreview(info.ids);
      };
      news.append(button);
    }
  }

  function openAgent() {
    if (!UI.sim || UI.sim.over) return;
    UI.pendingAgent = null;
    openModal(`<div class="agentHead"><h2>环境 Agent</h2><span>第 ${UI.sim.tick} 天 · 模拟已暂停</span></div>
      <p class="small">输入地区和变化，核对金色范围后再确认。</p>
      <textarea id="agentBox" aria-label="环境指令" placeholder="例如，上海港开放 60 天"></textarea>
      <div class="row"><button class="primary" onclick="NFUI.parseAgent()">解析</button>
        <button onclick="NFUI.agentHelp()">示例</button><button onclick="closeModal()">取消</button></div>
      <div id="agentResult" aria-live="polite"></div><div id="trace" class="small"></div>`);
    const input = $("agentBox");
    input.focus();
    input.oninput = () => { UI.pendingAgent = null; $("agentResult").replaceChildren(); };
    const trace = UI.sim.trace;
    if (trace.length) {
      $("trace").innerHTML = `<details><summary>最近注入 · ${trace.length} 条</summary>${trace.slice().reverse().map(t =>
        `<div class="entry"><b>t${t.tick} · ${eventNames[t.event.type]}</b>
          <div>${escapeText(t.raw)}</div>${agentJSON(t.event)}</div>`).join("")}</details>`;
    }
  }
  UI.agentHelp = function () {
    $("agentBox").value = "上海港开放 60 天";
    $("agentBox").oninput();
  };
  UI.parseAgent = function () {
    const result = NF.parseCommand($("agentBox").value);
    const box = $("agentResult");
    UI.pendingAgent = null;
    if (!result.ok) {
      box.innerHTML = `<p class="gold">需要澄清　${escapeText(result.clarify)}</p>`;
      return;
    }
    const ev = { ...result.event, raw: result.raw };
    const info = describeAgent(ev);
    if (agentTimers[ev.type] && ev.type !== "protect" &&
        (!Number.isSafeInteger(ev.duration) || ev.duration <= 0 || /[-−.]\s*\d+\s*(tick|回合|代|天)/i.test(ev.raw))) {
      box.innerHTML = '<p class="gold">需要澄清　请用正整数填写持续时间，例如 30 天。</p>';
      return;
    }
    UI.pendingAgent = ev;
    box.innerHTML = agentCard(ev,info,true) + agentJSON(ev);
    drawPreview(info.ids);
  };
  UI.applyAgent = function () {
    const ev = UI.pendingAgent;
    if (!ev || !UI.sim || UI.sim.over || !dialog.open || ev.raw !== $("agentBox")?.value.trim()) return;
    UI.pendingAgent = null;
    const sim = UI.sim, info = describeAgent(ev);
    const previous = sim.news[0];
    NF.applyAgentEvent(sim,ev);
    const boundary = sim.news.indexOf(previous);
    const items = sim.news.slice(0,boundary < 0 ? sim.news.length : boundary);
    const record = { tick:sim.tick, event:ev, info, items };
    items.forEach(n => agentNews.set(n,record));
    // 金框标出最近一次注入。一次性变化只短暂定位，地区的实际计时仍由引擎管理。
    const timer = agentTimers[ev.type];
    const ticks = timer ? Math.max(...info.ids.map(id => sim.regions[id][timer])) : 24;
    focusEvent = { ids:info.ids, label:eventNames[ev.type], timer, until:sim.tick + ticks };
    closeModal();
    toast(eventNames[ev.type]+" 已注入 · "+info.ids.length+" 个地区");
    renderMap(); renderPanel();
  };

  // ---------- chart ----------
  function drawChart(cv, hist) {
    const g = cv.getContext("2d");
    const W = cv.width, H = cv.height;
    g.clearRect(0, 0, W, H);
    g.fillStyle = "#081321"; g.fillRect(0, 0, W, H);
    g.strokeStyle = "#1e3550"; g.lineWidth = 1;
    for (let i = 0; i <= 4; i++) { const y = 20 + (H - 40) * i / 4; g.beginPath(); g.moveTo(40, y); g.lineTo(W - 10, y); g.stroke(); }
    if (!hist || hist.length < 2) {
      g.fillStyle = "#8fa7c4"; g.font = "13px 'Microsoft YaHei'";
      g.fillText("至少跑 10 天才有曲线。", 60, H / 2);
      return;
    }
    g.font = "14px Arial"; g.fillStyle = "#b4ccc8";
    for (let n=0;n<=4;n++) g.fillText((1-n/4).toFixed(2),4,25+n*(H-40)/4);
    const maxPop = Math.max(1, ...hist.map(d => Math.max(d.a, d.b)));
    const x = i => 40 + (W - 50) * (hist[i].tick / Math.max(1, hist[hist.length - 1].tick));
    const yPop = v => 20 + (H - 40) * (1 - v / maxPop);
    const y01 = v => 20 + (H - 40) * (1 - v);
    const line = (fn, color, width) => {
      g.strokeStyle = color; g.lineWidth = width; g.beginPath();
      hist.forEach((d, i) => { const xx = x(i), yy = fn(d); if (i === 0) g.moveTo(xx, yy); else g.lineTo(xx, yy); });
      g.stroke();
    };
    line(d => yPop(d.a), "#4ec9b0", 2);
    line(d => yPop(d.b), "#e76f51", 2);
    line(d => y01(d.r), "#7bd88f", 1.5);
    g.setLineDash([4, 4]); line(d => y01(d.s), "#f2c14e", 1.5); g.setLineDash([]);
    g.font = "16px 'Microsoft YaHei'";
    g.fillStyle = "#4ec9b0"; g.fillText("A 生物量", 44, 14);
    g.fillStyle = "#e76f51"; g.fillText("B 生物量", 130, 14);
    g.fillStyle = "#7bd88f"; g.fillText("资源", 216, 14);
    g.fillStyle = "#f2c14e"; g.fillText("稳定度", 268, 14);
    g.fillStyle = "#b4ccc8"; g.font = "15px 'Courier New'";
    g.fillText("0",35,H-4);
    for (let n=1;n<=3;n++) g.fillText(Math.round(hist.at(-1).tick*n/4),40+(W-50)*n/4-10,H-4);
    g.fillText("第 " + hist[hist.length - 1].tick + " 天", W - 90, H - 4);
  }
  function openChart() {
    if (!UI.sim) return;
    openModal(`<h2>种群 / 资源 / 稳定度</h2>
      <p class="small">A / B 共用历史峰值归一化。资源与稳定度取均值。每 5 天采样。</p>
      <canvas id="chartCanvas" width="760" height="320" style="width:100%;background:#081321;border:2px solid #2b4a6b"></canvas>
      <div class="row"><button class="primary" onclick="closeModal()">关闭</button></div>`);
    drawChart($("chartCanvas"), UI.sim.history);
  }
  $("btnChart").addEventListener("click", openChart);

  // ---------- VS ----------
  const turnInterval = 40;
  const moves = {
    theft: ["偷取",8,"先付费，再从对手处取回至多 8 EP。"],
    gift: ["赠送 / 合作",5,"对手收到 5 EP，合作次数加 1。"],
    poison: ["投毒",10,"削弱对方最密集地区。该区和己方起点的稳定度会上升。"],
    protect: ["保护",6,"所有地区的稳定度降低 15 个百分点，最低降至 0。"],
    skip: ["跳过",0,"保留现有 EP，放弃本次行动。"]
  };
  function startVSRound(preselect) {
    const sim = UI.sim;
    if (!sim.tick || sim.tick % turnInterval || sim.tick === UI.lastVSTick || sim.over) return;
    UI.lastVSTick = sim.tick;
    sim.paused = true;
    UI.vsSide = "A";
    // 进化和交接不能覆盖轮初快照。B 的进化从 A 行动后的余额算起。
    UI.vsRound = {
      A: {ep:sim.epA, score:NF.score(sim,"A")},
      B: {ep:sim.epB, score:NF.score(sim,"B")},
      beforeEvolve: sim.epA
    };
    showVSAction(preselect);
  }

  function vsSteps(stage) {
    const sim = UI.sim;
    const labels = ["A 选卡","交接","B 选卡","结果"];
    return `<header class="vsSteps">
      <b>第 ${sim.tick / turnInterval} 轮 · 第 ${sim.tick} 天</b>
      <ol aria-label="本轮进度">${labels.map((label,i) =>
        `<li ${i===stage ? 'aria-current="step"' : ""}>${label}</li>`).join("")}</ol>
    </header>`;
  }

  function showVSAction(preselect = null) {
    const sim = UI.sim, side = UI.vsSide, ep = evoEP(side);
    if (!side) return;
    UI.choice = null;
    const cards = Object.entries(moves).map(([id,[name,cost,desc]]) =>
      `<button class="choice" data-action="${id}" aria-pressed="false" ${ep < cost ? "disabled" : ""}>
        <span class="who">${name}<span class="gold">${cost} EP</span></span>
        <span class="meta">${ep < cost ? "还差 "+(cost-ep)+" EP · " : ""}${desc}</span></button>`).join("");
    openModal(`<section class="vsTurn" data-side="${side}">
      ${vsSteps(side === "A" ? 0 : 2)}
      <div class="newsHead"><h2>玩家 ${side} 的回合　<span class="gold">${ep} EP</span></h2>
        <span>当前得分　<b class="mint">A ${NF.score(sim,"A")}</b> / <b class="coral">B ${NF.score(sim,"B")}</b></span></div>
      <p class="small">${side === "A" ? "请 B 暂时移开视线。A 确认后交接。" : "B 确认后，两人一起查看结果。"}进化立即生效。</p>
      <div class="actions">${cards}<button onclick="NFUI.vsEvolve()">打开进化树（${side}）↗</button></div>
      <footer class="vsFooter"><span id="vsSummary" aria-live="polite">选择一张行动卡，确认前可以更换。</span>
        <button class="primary" id="confirmMove" aria-describedby="vsSummary" disabled>确认行动</button></footer>
      </section>`, true);
    dialog.querySelectorAll(".choice").forEach(card => card.onclick = () => {
      UI.choice = card.dataset.action;
      const [name,cost] = moves[UI.choice];
      dialog.querySelectorAll(".choice").forEach(b => b.setAttribute("aria-pressed",b === card));
      const balance = UI.choice === "theft" ? `先支付 ${cost} 点 EP，之后预计还剩 ${ep-cost} 到 ${ep} 点 EP` : `余额将从 ${ep} 点 EP 变为 ${ep-cost} 点 EP`;
      $("vsSummary").textContent = name+" · "+balance+"。确认后不能撤销。";
      $("confirmMove").disabled = false;
    });
    $("confirmMove").onclick = () => UI.vsAction(UI.choice);
    // 预设和进化返回只选卡。重新计算余额，绝不替玩家确认。
    if (preselect && Object.hasOwn(moves,preselect)) {
      const card = dialog.querySelector(`[data-action="${preselect}"]`);
      if (!card.disabled) card.click();
      else $("vsSummary").textContent = moves[preselect][0]+" 还差 "+(moves[preselect][1]-ep)+" EP，请重新选择。";
    }
  }

  UI.vsEvolve = function () {
    if (!UI.vsSide || !$("confirmMove")) return;
    UI.evoReturnVS = true;
    openEvolve(UI.vsSide);
  };
  UI.vsAction = function (action) {
    const sim = UI.sim, side = UI.vsSide;
    if (!side || !Object.hasOwn(moves, action) || action !== UI.choice || !$("confirmMove") || $("confirmMove").disabled) return;
    const opp = side === "A" ? "B" : "A";
    const ep = evoEP(side), cost = moves[action][1];

    if (ep < cost) { toast("EP 不足"); return; }
    let detail = "双方 EP 不变";
    if (side === "A") sim.epA -= cost; else sim.epB -= cost;
    if (action === "theft") {
      const oppEP = opp === "A" ? sim.epA : sim.epB;
      const steal = Math.min(8, oppEP);
      detail = `支付 ${cost} EP，取回 ${steal} EP。${opp} 的 EP 从 ${oppEP} 变为 ${oppEP-steal}`;
      if (opp === "A") sim.epA -= steal; else sim.epB -= steal;
      if (side === "A") sim.epA += steal; else sim.epB += steal;
      NF.pushNews(sim, "【VS】玩家 " + side + " 从玩家 " + opp + " 那里偷取了 " + steal + " 点进化点（EP）。");
      sim.actionsA += side === "A" ? 1 : 0;
      sim.actionsB += side === "B" ? 1 : 0;
    } else if (action === "gift") {
      if (opp === "A") sim.epA += 5; else sim.epB += 5;
      detail = `${opp} 收到 5 EP，合作计数加 1`;
      sim.cooperation++;
      NF.pushNews(sim, "【VS】玩家 " + side + " 向玩家 " + opp + " 赠送了 5 点进化点（EP），双方合作计数加 1。");
    } else if (action === "poison") {
      // 找对手生物量最高的地区
      let best = 0, bestV = -1;
      for (const reg of sim.regions) {
        const s = NF.regionSums(sim, reg.id);
        const v = opp === "A" ? s.a : s.b;
        if (v > bestV) { bestV = v; best = reg.id; }
      }
      NF.applyPoison(sim, opp, [best], 0.55);
      detail = `${opp} 在${sim.regions[best].name}的生物量减少 13.75%。该区和己方起点的稳定度分别上升至多 16.5 和 5 个百分点`;
      const home = sim.regions[side === "A" ? sim.startRegion : (sim.startRegionB ?? sim.startRegion)];
      home.stability = NF.clamp(home.stability + 0.05, 0, 1.2);
      NF.pushNews(sim, "【VS】玩家 " + side + " 在" + sim.regions[best].name + "向玩家 " + opp + " 的物种投毒。", [best]);
    } else if (action === "protect") {
      for (const reg of sim.regions) reg.stability = NF.clamp(reg.stability - 0.15, 0, 1.2);
      detail = "所有地区稳定度降低 15 个百分点，最低为 0";
      NF.pushNews(sim, "【VS】玩家 " + side + " 启动了保护，所有地区的生态稳定度降低 15 个百分点。");
    } else {
      NF.pushNews(sim, "【VS】玩家 " + side + " 跳过了这次行动。");
    }
    const before = UI.vsRound.beforeEvolve;
    const evolution = before === ep ? "" : `进化树余额 ${before} → ${ep} EP。`;
    const result = `<div class="entry vsReceipt"><div class="newsHead">
      <b class="${side === "A" ? "mint" : "coral"}">${side} · ${moves[action][0]}</b>
      <span>行动时进化点从 ${ep} 变为 ${evoEP(side)}</span></div>
      <div class="small">${evolution}${detail}</div></div>`;
    UI.choice = null;
    if (side === "A") {
      UI.vsRound.receiptA = result;
      UI.vsRound.beforeEvolve = sim.epB;
      UI.vsSide = "B";
      openModal(`${vsSteps(1)}<section class="vsPass"><h2>请把电脑交给玩家 B</h2>
        <p>玩家 A 已确认。请 A 移开视线，由 B 接手。</p>
        <button class="primary" id="vsHandoff">我是 B，继续</button></section>`, true);
      $("vsHandoff").onclick = UI.vsHandoff;
    } else {
      UI.vsSide = null;
      const rows = ["A","B"].map(player => {
        const start = UI.vsRound[player];
        return `<tr><th scope="row" class="${player === "A" ? "mint" : "coral"}">${player}</th>
          <td>${start.ep} 变为 <b>${evoEP(player)}</b></td>
          <td>${start.score} 变为 <b>${NF.score(sim,player)}</b></td></tr>`;
      }).join("");
      const next = sim.tick + turnInterval;
      openModal(`${vsSteps(3)}<h2>本轮行动结果</h2>${UI.vsRound.receiptA}${result}
        <table class="vsTotals" aria-label="本轮开始到双方确认后的变化">
          <thead><tr><th>玩家</th><th>EP 余额</th><th>得分</th></tr></thead><tbody>${rows}</tbody>
        </table>
        <p class="small">从轮初到轮末的变化，包含进化和转账。EP 不计分。</p>
        <footer class="vsFooter"><span>${next < sim.maxTicks ? "下一轮 · t"+next+" 由 A 先行动" : "行动轮已结束 · 最迟 t"+sim.maxTicks+" 结算"}</span>
          <button class="primary" onclick="closeModal()">继续模拟</button></footer>`);
      UI.vsRound = null;
      sim.paused = false;
      $("btnPause").textContent = "暂停";
    }
    renderPanel();
  };
  UI.vsHandoff = function () { if (UI.vsSide === "B" && $("vsHandoff")) showVSAction(); };

  // ---------- end ----------
  function outcome(sim, a, b) {
    if (sim.endReason === "suppression") return ["压制 B", "B 已低于初始量的 4%，A 仍高于初始量的 50%。按种群条件判 A 胜。"];
    if (sim.endReason === "depletion") return ["A 低于生存线", "A 的生物量低于初始量的 4%，按种群条件判 B 胜。"];
    if (sim.endReason === "collapse") return ["全区崩溃", NF.REGIONS + " 个地区已全部崩溃，A 失去所有栖息地，B 胜。"];
    if (a.total === b.total) return ["限时同分", sim.winner === "draw" ? "双方同分，双人模式判为平局。" : "双方同分，按单人规则判 A 胜。"];
    const ahead = a.total > b.total, gap = Math.abs(a.total-b.total);
    const [key,label] = Math.abs(a.biomass-b.biomass) >= Math.abs(a.share-b.share)
      ? ["biomass","生物量"] : ["share","种群占比"];
    return [sim.mode === "vs" ? "限时评分" : ahead ? "评分领先" : "评分落后",
      `A ${ahead ? "领先" : "落后"} ${gap} 分。分差主要来自${label}，A 得 ${fmt(a[key],1)} 分，B 得 ${fmt(b[key],1)} 分。`];
  }

  function highlights(log) {
    // 新闻倒序保存。优先保留各类首次重大反应，有空位再补双人行动和港口事件。
    const first = new Map();
    for (const n of log) {
      if (n.reaction) first.set(n.reaction,n);
      else if (n.text.startsWith("【VS】") && !n.text.includes("跳过")) first.set("vs",n);
    }
    const key = ["collapse","cull","introduce","limit","vs","port"].map(k=>first.get(k)).filter(Boolean).slice(0,3);
    return key.length ? key.sort((a,b)=>a.tick-b.tick) : log.slice(1,4).reverse();
  }

  function scoreTable(a, b, timed) {
    const fields = [["biomass","生物量"],["share","种群占比"],["stability","稳定度余量"],["resource","平均资源"]];
    // 生物量分项可超过 55，平均稳定度超过 100% 时余量为负。所有条形共用一个零点和比例。
    const values = fields.flatMap(([key]) => [a[key],b[key]]);
    const low = Math.min(0,...values), high = Math.max(1,...values);
    const scale = 100 / (high - low);
    function meter(n) {
      const left = (Math.min(n,0) - low) * scale;
      return `<td><div class="meter"><div class="bar" aria-hidden="true">
        <i style="left:${left}%;width:${Math.abs(n)*scale}%"></i></div><b>${fmt(n,1)}</b></div></td>`;
    }
    return `<table class="breakdown" style="--zero:${-low*scale}%">
      <caption>稳定度余量和平均资源由 A/B 共用。${timed ? "分项按原值合计后取整，最高 100 分。" : "本局提前结束，得分仅供参考。"}</caption>
      <thead><tr><th scope="col"><strong>${timed ? "最终得分" : "参考得分"}</strong></th>
        <th scope="col"><strong class="mint">A　${a.total}</strong></th>
        <th scope="col"><strong class="coral">B　${b.total}</strong></th></tr></thead>
      <tbody>${fields.map(([key,label]) => `<tr data-field="${key}"><th scope="row">${label}</th>
        ${meter(a[key])}${meter(b[key])}</tr>`).join("")}</tbody>
    </table>`;
  }

  function showEnd(selectedItem = null) {
    const sim = UI.sim;
    if (!sim) return;
    renderMap(); renderPanel();
    const s = NF.stats(sim);
    const a = NF.scoreBreakdown(sim,"A",s), b = NF.scoreBreakdown(sim,"B",s);
    const timed = sim.endReason === "score";
    const draw = sim.winner === "draw";
    const title = draw ? "平局" : UI.mode === "vs" ? "玩家 " + sim.winner + " 胜" : sim.winner === "A" ? "胜利" : "失败";
    const [method,reason] = outcome(sim,a,b);
    const events = highlights(UI.log);
    const collapsed = sim.regions.filter(r=>r.collapsed).length;
    openModal(`<div class="result" data-winner="${sim.winner}">
      <div class="newsHead"><h2>${title} · ${method}</h2><span>第 ${sim.tick} 天　·　种子 ${sim.seed}</span></div>
      <p id="endReason">${reason}</p>
      ${scoreTable(a,b,timed)}
      <div class="newsHead recap"><b>关键事件</b><span class="small">崩溃地区 ${collapsed} / ${NF.REGIONS}</span>
        <button class="link" id="endNews">全部记录 · ${UI.log.length} 条 ↗</button></div>
      <div class="highlights">${events.map(n =>
        `<button class="endEvent ${n.reaction}" aria-label="查看第 ${n.tick} 天的记录　${escapeText(n.text)}">
          <b>第 ${n.tick} 天</b><span>${escapeText(n.text.replace(/^【[^】]+】/, ""))}</span><span aria-hidden="true">↗</span>
        </button>`).join("")}
      </div>
      <div class="row"><button class="primary" id="endReport" onclick="NFUI.showReport()">赛后分析报告</button><button onclick="NFUI.again()">再来一局</button><button onclick="NFUI.home()">返回主菜单</button></div>
    </div>`);
    $("endNews").onclick = () => showNews();
    $("endReport").onclick = showReport;
    dialog.querySelectorAll(".endEvent").forEach((button,i) => {
      button.onclick = () => showNews("",events[i]);
      if (events[i] === selectedItem) button.focus();
    });
    if (!selectedItem) dialog.scrollTop = 0;
  }

  function showReport() {
    const sim = UI.sim;
    if (!sim || !NF.buildReport) return;
    openModal(NF.buildReport(sim, { log: UI.log }));
    dialog.scrollTop = 0;
  }
  UI.showReport = showReport;
  UI.backToEnd = () => showEnd();

  UI.again = function () {
    const mode = UI.mode; UI.home(); showSetup(mode);
  };
  UI.home = function () {
    closeModal();
    UI.sim = null; UI.mode = null; UI.vsSide = null; $("toast").classList.remove("show");
    setMenu(true);
  };

  // ---------- buttons / help ----------
  $("btnSingle").addEventListener("click", () => showSetup("single"));
  $("btnVS").addEventListener("click", () => showSetup("vs"));
  $("btnHelp").addEventListener("click", () => {
    openModal(`
      <h2>怎么玩</h2>
      <p><b>目标：</b>单人控制 A。B 低于起始量的 4% 且 A 高于起始量的一半时获胜。A 低于起始量的 4% 或所有地区崩溃则失败。否则到 600 天比得分；同分时单人判 A 胜，双人判平局。</p>
      <p><b>实时：</b>可暂停/1x/2x/4x。地图上会冒金色 EP 气泡，点击收集；种群/资源也会自动给 EP。</p>
      <p><b>进化：</b>在扩散/竞争/适应三棵树里花 EP；有前置、费用递增、可退化。扩散=定殖，竞争=压制 B，适应=抗稳定度/气候。</p>
      <p><b>稳定度：</b>竞争压力越大、资源越少，地区稳定度越高；>30% 限流、>55% 投放 B、>80% 清除 A，到 100% 地区崩溃。</p>
      <p><b>VS：</b>本地双人，每 40 天暂停，轮流进化、确认行动。气泡双方等值：点击金色气泡 A、B 各加等量 EP；双方也都有自动收入。</p>
      <p><b>主动能力：</b>左侧三个能力需要花费 EP 并有冷却时间：孢子爆发使目标地区的物种 A 密度提高 0.18、跨区扩散速度提高至 1.5 倍；资源脉冲使当地资源再生速度提高至 1.4 倍；抑制波使当地物种 B 的生物量减少 35%。点按钮后再点地图上的陆地即可释放。</p>
      <p><b>Agent：</b>用一句话改环境，先解析预览，确认后注入。</p>
      <div class="row"><button class="primary" onclick="closeModal()">明白了</button></div>
    `);
  });
  $("btnEvolve").addEventListener("click", () => openEvolve("A"));
  $("btnAgent").addEventListener("click", openAgent);
  $("btnRestart").addEventListener("click", () => {
    if (!UI.sim) return;
    openModal(`<h2>重开？</h2><p>当前这局会丢失。</p><div class="row"><button class="primary" onclick="NFUI.again()">重开</button><button onclick="NFUI.home()">返回主菜单</button><button onclick="closeModal()">取消</button></div>`);
  });

  // ---------- error capture / auto ----------
  window.__errors = [];
  window.onerror = function (msg, src, line, col) {
    window.__errors.push(String(msg) + " @" + line + ":" + col);
    const d = document.createElement("div");
    d.id = "jserr"; d.style.display = "none"; d.textContent = window.__errors.join(" | ");
    document.body.appendChild(d);
  };

  const q = new URLSearchParams(location.search);
  if (q.get("auto") === "setup") {
    showSetup(q.get("mode") || "single");
  }
  if (q.get("auto") === "begin") {
    showSetup(q.get("mode") || "single");
    setTimeout(() => UI.begin(q.get("mode") || "single"), 80);
  }
  if (q.get("auto") === "single") {
    const dist = q.get("dist") || "uniform";
    const region = NF.clamp(parseInt(q.get("region") || "5", 10) || 0,0,NF.REGIONS-1);
    const sim = NF.createWorld({ mode: "single", startRegion: region, distribution: dist, seed: parseInt(q.get("seed") || "12345", 10), fullNews: true });
    UI.sim = sim; UI.mode = "single"; UI.speed = 1; UI.lastTick = performance.now();
    const steps = parseInt(q.get("steps") || "0", 10);
    for (let i = 0; i < steps && !sim.over; i++) NF.tick(sim);
    closeModal();
    resetView();
    renderMap(); renderPanel();
    if (!sim.over && q.get("modal") === "evolve") setTimeout(() => openEvolve("A"), 50);
    if (!sim.over && q.get("modal") === "chart") setTimeout(openChart, 50);
    if (!sim.over && q.get("modal") === "agent") setTimeout(() => {
      openAgent();
      if (q.get("cmd")) { const b = $("agentBox"); if (b) { b.value = q.get("cmd"); NFUI.parseAgent(); } }
      // 演示链接只能预填和解析。注入始终由玩家确认。
    }, 50);
    if (sim.over) setTimeout(showEnd, 50);
  } else if (q.get("auto") === "vs") {
    const sim = NF.createWorld({ mode: "vs", startRegion: 5, distribution: "uniform", seed: 12345, fullNews: true });
    UI.sim = sim; UI.mode = "vs"; UI.speed = 1; UI.lastTick = performance.now();
    const steps = parseInt(q.get("steps") || "0", 10);
    for (let i = 0; i < steps && !sim.over; i++) NF.tick(sim);
    closeModal();
    resetView();
    renderMap(); renderPanel();
    if (!sim.over && q.get("modal") === "vs") {
      startVSRound(q.get("act"));
    }
    if (sim.over) setTimeout(showEnd, 50);
  }
  if (UI.sim && q.get("paused") === "1" && !UI.sim.over) {
    UI.sim.paused = true;
    $("btnPause").textContent = "继续";
  }
  if (q.get("selftest") === "agent") {
    const cmds = [
      "北方连续干旱 50 tick",
      "东区关闭走廊 30 tick",
      "在南区投放物种 B，数量 20%",
      "西区启动保护区，稳定度 +20%",
      "清除 A 在中央区的种群",
      "把资源向中央聚集",
      "西区升温，A 的适应成本上升",
      "两个物种在东区共享资源 30 tick",
      "全面投放毒物，强度 0.3，持续 10 tick",
      "让资源分布更均匀"
    ];
    const out = cmds.map(c => { const r = NF.parseCommand(c); return { cmd: c, ok: r.ok, type: r.ok ? r.event.type : null, clarify: r.clarify || null }; });
    const pre = document.createElement("pre"); pre.id = "testout"; pre.textContent = JSON.stringify(out);
    document.body.appendChild(pre);
  }
  if (q.get("selftest") === "evolve") {
    const sim = NF.createWorld({ mode: "single", startRegion: 5, distribution: "patch", seed: 7 });
    const before = { ep: sim.epA, colon: sim.statsA.colon, comp: sim.statsA.comp, cons: sim.statsA.cons };
    const a = NF.evolveNode(sim, "A", "s1a");
    const b = NF.evolveNode(sim, "A", "c1b");
    const c = NF.evolveNode(sim, "A", "a1a");
    const pre = document.createElement("pre"); pre.id = "testout";
    pre.textContent = JSON.stringify({ before, after: { ep: sim.epA, colon: sim.statsA.colon, comp: sim.statsA.comp, cons: sim.statsA.cons }, results: [a, b, c], evolved: Array.from(sim.evolvedA) });
    document.body.appendChild(pre);
  }
  if (q.get("selftest") === "perf") {
    // T19：1000 tick 长局稳定/性能留证（不改默认 MAX_TICKS=600，只给自测放宽）
    const sim = NF.createWorld({ mode: "single", startRegion: 5, distribution: "patch", seed: 7, maxTicks: 1000 });
    sim.disableResearch = true;
    const t0 = performance.now();
    while (!sim.over && sim.tick < 1000) NF.tick(sim);
    const ms = performance.now() - t0;
    const tot = NF.total(sim);
    const pre = document.createElement("pre"); pre.id = "testout";
    pre.textContent = JSON.stringify({
      ticks: sim.tick, ms: +ms.toFixed(1), winner: sim.winner, over: sim.over,
      totalA: +tot.a.toFixed(1), totalB: +tot.b.toFixed(1), avgR: +tot.avgR.toFixed(3),
      finite: Number.isFinite(tot.a) && Number.isFinite(tot.b) && Number.isFinite(tot.avgR) && sim.regions.every(r => Number.isFinite(r.stability))
    });
    document.body.appendChild(pre);
  }
  if (q.get("selftest") === "boundary") {
    // T19 边界契约：提前胜利 / A 灭绝 / 全图崩溃 / 终局同分平局 / 起点边界 / 稳定度阈值触发
    const out = {};
    const run = (sim, n) => { for (let i = 0; i < n && !sim.over; i++) NF.tick(sim); return sim; };
    // 1) A 排斥 B：B 清零且 A 高于起始量一半 → 提前 A 胜
    let sim = NF.createWorld({ mode: "single", startRegion: 5, distribution: "uniform", seed: 11 });
    sim.B.fill(0); run(sim, 1);
    out.earlyWin = { over: sim.over, winner: sim.winner, tick: sim.tick, news: sim.news[0].text };
    // 2) A 低于起始量 4% → B 胜
    sim = NF.createWorld({ mode: "single", startRegion: 5, distribution: "uniform", seed: 11 });
    sim.A.fill(0); run(sim, 1);
    out.extinct = { over: sim.over, winner: sim.winner, tick: sim.tick, news: sim.news[0].text };
    // 3) 所有地区崩溃 → B 胜
    sim = NF.createWorld({ mode: "single", startRegion: 5, distribution: "uniform", seed: 11 });
    for (const r of sim.regions) { r.collapsed = true; r.stability = 1; }
    run(sim, 1);
    out.collapseAll = { over: sim.over, winner: sim.winner, tick: sim.tick, news: sim.news[0].text };
    // 4) 限时终局同分：单人判 A 胜、双人判平局（zero 总量 + maxTicks=1，两条得分公式输入完全对称）
    const tie = mode => {
      const s = NF.createWorld({ mode, startRegion: 5, distribution: "uniform", seed: 11, maxTicks: 1 });
      s.A.fill(0); s.B.fill(0); s.totalA0 = 0; s.totalB0 = 0;
      run(s, 1);
      return { over: s.over, winner: s.winner, tick: s.tick, scoreA: NF.score(s,"A"), scoreB: NF.score(s,"B") };
    };
    out.tieSingle = tie("single");
    out.tieVs = tie("vs");
    // 5) 起点边界：0 与 11 都能开局，A/B 初始总量近似相等且不同区
    out.startEdges = [0, 11].map(id => {
      const w = NF.createWorld({ mode: "single", startRegion: id, distribution: "patch", seed: 3 });
      return { start: id, startRegionB: w.startRegionB, totalA0: +w.totalA0.toFixed(1), totalB0: +w.totalB0.toFixed(1), diffRegion: w.startRegionB !== id };
    });
    // 6) 稳定度阈值：>0.55 投放 B、>0.8 清除、≥1.0 崩溃
    sim = NF.createWorld({ mode: "single", startRegion: 5, distribution: "uniform", seed: 11 });
    const reg = sim.regions[5];
    reg.stability = 0.57; run(sim, 1); const stage2 = reg.reactStage;
    reg.stability = 0.81; run(sim, 1); const stage3 = reg.reactStage;
    reg.stability = 1.05; run(sim, 1); const collapsed = reg.collapsed;
    out.thresholds = { stage2, stage3, collapsed };
    // 7) 干旱：固定 0.45 常量生效（drought 计时内 regen 用 NF.DROUGHT_REGEN）
    out.drought = { constant: NF.DROUGHT_REGEN, parsed: NF.parseCommand("北方连续干旱 50 tick").event.regen };
    const pre = document.createElement("pre"); pre.id = "testout";
    pre.textContent = JSON.stringify(out);
    document.body.appendChild(pre);
  }
  if (q.get("selftest") === "batch") {
    const out = [];
    for (const dist of ["uniform", "patch", "gradient", "random"]) {
      let aWin = 0, bWin = 0, draws = 0, timer = 0, sumA = 0, sumB = 0;
      for (let seed = 1; seed <= 20; seed++) {
        // Keep the original classroom benchmark comparable with the December 14 screenshots.
        const run = baseline(dist,5,seed*97);
        if (run.tick >= NF.MAX_TICKS) timer++;
        if (run.winner === "A") aWin++; else if (run.winner === "B") bWin++; else draws++;
        sumA += run.a; sumB += run.b;
      }
      out.push({ dist, aWin, bWin, draws, timer, avgA: +(sumA / 20).toFixed(1), avgB: +(sumB / 20).toFixed(1) });
    }
    const pre = document.createElement("pre"); pre.id = "testout"; pre.textContent = JSON.stringify(out);
    document.body.appendChild(pre);
  }
  if (q.get("selftest") === "build") {
    const sim = NF.createWorld({ mode: "single", startRegion: 5, distribution: "patch", seed: 7 });
    sim.epA = 1000;
    const ids = [];
    for (const tree of NF.TREES) for (const n of tree.nodes) ids.push(n.id);
    const res = ids.map(id => NF.evolveNode(sim, "A", id));
    for (let i = 0; i < 600 && !sim.over; i++) NF.tick(sim);
    const pre = document.createElement("pre"); pre.id = "testout";
    pre.textContent = JSON.stringify({ evolved: Array.from(sim.evolvedA), results: res, tick: sim.tick, over: sim.over, winner: sim.winner, totalA: +NF.total(sim).a.toFixed(1), totalB: +NF.total(sim).b.toFixed(1), scoreA: NF.score(sim, "A"), scoreB: NF.score(sim, "B"), statsA: sim.statsA });
    document.body.appendChild(pre);
  }
  if (q.get("selftest") === "sim") {
    const sim = NF.createWorld({ mode: "single", startRegion: 5, distribution: "patch", seed: 7 });
    for (let i = 0; i < 600 && !sim.over; i++) NF.tick(sim);
    const pre = document.createElement("pre"); pre.id = "testout";
    pre.textContent = JSON.stringify({ tick: sim.tick, over: sim.over, winner: sim.winner, totalA: +NF.total(sim).a.toFixed(2), totalB: +NF.total(sim).b.toFixed(2), avgR: +NF.total(sim).avgR.toFixed(3), stability: sim.regions.map(r => +r.stability.toFixed(2)), statsA: sim.statsA, scoreA: NF.score(sim, "A"), scoreB: NF.score(sim, "B"), news: sim.news.slice(0, 4).map(n => n.text) });
    document.body.appendChild(pre);
  }

  requestAnimationFrame(loop);
})();
