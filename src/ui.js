/* 自然工厂 · UI / 渲染 / 交互 */
(function () {
  const NF = window.NF;
  const $ = (id) => document.getElementById(id);
  const canvas = $("map");
  const ctx = canvas.getContext("2d");
  const CELL = 544 / 64;

  const UI = {
    sim: null,
    mode: null,
    speed: 1,
    lastTick: 0,
    lastFrame: 0,
    evoSide: "A",
    evoTab: "spread",
    agentEvent: null,
    pendingAgent: null,
    vsSide: null,
    lastVSTick: -1,
    uiFrame: 0,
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

  function openModal(html) { $("modal").innerHTML = html; $("overlay").classList.remove("hidden"); }
  function closeModal() { $("overlay").classList.add("hidden"); }
  window.closeModal = closeModal;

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
      <p class="small">初始 A/B 总量相同、资源总量相同；只改变起点和资源空间分布。</p>
      <div class="row"><span>资源分布</span><select id="selDist">${distOptions("uniform")}</select></div>
      <div class="row"><span>A 起点</span><select id="selA">${regionOptions(5)}</select></div>
      ${isVS ? `<div class="row"><span>B 起点</span><select id="selB">${regionOptions(1)}</select></div>` : ""}
      <p class="small">起点：A 会播撒在所选地区；B 会出现在其他地区。</p>
      <div class="row"><button class="primary" onclick="NFUI.begin('${mode}')">开始</button><button onclick="NFUI.batchSetup()">批量 20 seeds</button><button onclick="closeModal()">取消</button></div>
    `);
  }

  UI.batchSetup = function () {
    const dist = $("selDist") ? $("selDist").value : "uniform";
    const a = $("selA") ? parseInt($("selA").value, 10) : 5;
    openModal(`<h2>批量实验 · 20 seeds</h2><p class="small">分布：${dist} · 起点：${NF.REGION_NAMES[a]} · 每局 600 tick · 不操作 A（基线）。</p><p id="batchMsg">运行中…</p>`);
    setTimeout(() => {
      let aWin = 0, bWin = 0, sumA = 0, sumB = 0;
      for (let seed = 1; seed <= 20; seed++) {
        const sim = NF.createWorld({ mode: "single", startRegion: a, distribution: dist, seed: seed * 97 });
        for (let i = 0; i < 600 && !sim.over; i++) NF.tick(sim);
        if (sim.winner === "A") aWin++; else bWin++;
        sumA += NF.score(sim, "A"); sumB += NF.score(sim, "B");
      }
      $("modal").innerHTML = `<h2>批量实验 · 20 seeds</h2>
        <p>分布 <b>${dist}</b> · 起点 <b>${NF.REGION_NAMES[a]}</b> · 600 tick</p>
        <p>A 胜 <b>${aWin}</b>/20 · B 胜 <b>${bWin}</b>/20 · 平均分 A <b>${(sumA / 20).toFixed(1)}</b> / B <b>${(sumB / 20).toFixed(1)}</b></p>
        <p class="small">这是“玩家不操作”的基线；实际对局请用开始按钮，手动收集 EP/进化。</p>
        <div class="row"><button class="primary" onclick="closeModal()">关闭</button></div>`;
    }, 50);
  };

  UI.begin = function (mode) {
    const dist = $("selDist").value;
    const a = parseInt($("selA").value, 10);
    const b = $("selB") ? parseInt($("selB").value, 10) : null;
    const sim = NF.createWorld({ mode, startRegion: a, distribution: dist, seed: Date.now() % 1000000 });
    if (mode === "vs" && b != null) {
      sim.B.fill(0);
      const bd = NF.regionBounds(b);
      for (let y = bd.y0; y < bd.y1; y++) for (let x = bd.x0; x < bd.x1; x++) {
        if (sim.rng() < 0.38) sim.B[y * 64 + x] = 0.38;
      }
      sim.totalB0 = NF.sumArr(sim.B);
      sim.startRegionB = b;
    }
    sim.statsA = null; sim.statsB = null;
    NF.recalc(sim, "A"); NF.recalc(sim, "B");
    UI.sim = sim;
    UI.mode = mode;
    UI.speed = 1;
    UI.lastTick = performance.now();
    UI.lastVSTick = -1;
    UI.evoSide = "A";
    document.querySelectorAll(".spd").forEach(b => b.classList.toggle("active", b.dataset.speed === "1"));
    $("btnPause").textContent = "暂停";
    $("start").classList.add("hidden");
    closeModal();
    $("hint").textContent = mode === "vs"
      ? "双人：每 40 tick 一个决策窗口，交接屏防偷看；先排除对方或终局分高者胜。"
      : "点击地图上的 EP 气泡收集进化点；用“进化树”分配 EP。";
    toast("开局：A 在 " + NF.REGION_NAMES[a] + "，资源 " + ({ uniform: "均匀", patch: "斑块", gradient: "梯度", random: "随机" }[dist]));
  };

  // ---------- game loop ----------
  function loop(ts) {
    if (UI.sim && !UI.sim.paused && !UI.sim.over) {
      const interval = NF.TICK_MS / UI.speed;
      if (ts - UI.lastTick >= interval) {
        UI.lastTick = ts;
        NF.tick(UI.sim);
        afterTick();
      }
    }
    if (ts - UI.lastFrame > 33) { UI.lastFrame = ts; renderMap(); renderPanel(); }
    requestAnimationFrame(loop);
  }

  function afterTick() {
    const sim = UI.sim;
    if (!sim) return;
    if (sim.over) { showEnd(); return; }
    if (UI.mode === "vs" && sim.tick % 40 === 0 && sim.tick !== UI.lastVSTick) {
      UI.lastVSTick = sim.tick;
      sim.paused = true;
      UI.vsSide = "A";
      showVSAction();
    }
  }

  // ---------- map ----------
  function regionColor(id) {
    const reg = UI.sim.regions[id];
    if (reg.collapsed) return "rgba(255,80,80,.9)";
    if (reg.closed > 0) return "rgba(111,177,255,.9)";
    return "rgba(61,98,136,.9)";
  }

  function renderMap() {
    const sim = UI.sim;
    ctx.imageSmoothingEnabled = false;
    ctx.fillStyle = "#050e18";
    ctx.fillRect(0, 0, 544, 544);
    if (!sim) return;

    for (let y = 0; y < 64; y++) {
      for (let x = 0; x < 64; x++) {
        const i = y * 64 + x;
        const r = sim.R[i], a = sim.A[i], b = sim.B[i];
        // 资源：深绿→黄褐
        const rr = Math.round(8 + 74 * r);
        const gg = Math.round(28 + 92 * r);
        const bb = Math.round(20 + 20 * r);
        ctx.fillStyle = "rgb(" + rr + "," + gg + "," + bb + ")";
        ctx.fillRect(x * CELL, y * CELL, CELL + 0.6, CELL + 0.6);
        if (a > 0.02) {
          ctx.fillStyle = "rgba(78,201,176," + Math.min(0.85, a * 1.2) + ")";
          ctx.fillRect(x * CELL, y * CELL, CELL + 0.6, CELL + 0.6);
        }
        if (b > 0.02) {
          ctx.fillStyle = "rgba(231,111,81," + Math.min(0.85, b * 1.2) + ")";
          ctx.fillRect(x * CELL, y * CELL, CELL + 0.6, CELL + 0.6);
        }
      }
    }

    // 地区边界 + 标签
    for (const reg of sim.regions) {
      ctx.strokeStyle = regionColor(reg.id);
      ctx.lineWidth = reg.collapsed ? 3 : 2;
      ctx.strokeRect(reg.x0 * CELL + 1, reg.y0 * CELL + 1, (reg.x1 - reg.x0) * CELL - 2, (reg.y1 - reg.y0) * CELL - 2);
      ctx.fillStyle = "rgba(232,241,242,.72)";
      ctx.font = "10px 'Microsoft YaHei'";
      ctx.fillText(reg.name + " " + Math.round(reg.stability * 100) + "%", reg.x0 * CELL + 5, reg.y0 * CELL + 12);
    }

    // 起点
    const sr = sim.regions[sim.startRegion];
    ctx.strokeStyle = "#f2c14e";
    ctx.lineWidth = 2;
    ctx.setLineDash([5, 4]);
    ctx.strokeRect(sr.x0 * CELL + 2, sr.y0 * CELL + 2, (sr.x1 - sr.x0) * CELL - 4, (sr.y1 - sr.y0) * CELL - 4);
    ctx.setLineDash([]);
    ctx.fillStyle = "#f2c14e";
    ctx.font = "bold 10px 'Courier New'";
    ctx.fillText("A 起点", sr.x0 * CELL + 6, sr.y1 * CELL - 6);

    // EP 气泡
    for (const bub of sim.bubbles) {
      const cx = (bub.x + 0.5) * CELL, cy = (bub.y + 0.5) * CELL;
      const pulse = 1 + 0.15 * Math.sin((performance.now() / 300) + bub.phase);
      ctx.beginPath();
      ctx.arc(cx, cy, (3.6 + bub.value * 0.6) * pulse, 0, Math.PI * 2);
      ctx.fillStyle = "rgba(242,193,78,.9)";
      ctx.fill();
      ctx.strokeStyle = "rgba(255,255,255,.8)";
      ctx.lineWidth = 1;
      ctx.stroke();
      ctx.fillStyle = "#08111f";
      ctx.font = "bold 8px 'Courier New'";
      ctx.fillText(String(bub.value), cx - 2, cy + 3);
    }

    // 玩家标记
    if (UI.mode === "vs" && sim.startRegionB != null) {
      const br = sim.regions[sim.startRegionB];
      ctx.strokeStyle = "#e76f51";
      ctx.setLineDash([3, 3]);
      ctx.strokeRect(br.x0 * CELL + 2, br.y0 * CELL + 2, (br.x1 - br.x0) * CELL - 4, (br.y1 - br.y0) * CELL - 4);
      ctx.setLineDash([]);
      ctx.fillStyle = "#e76f51";
      ctx.font = "bold 10px 'Courier New'";
      ctx.fillText("B 起点", br.x0 * CELL + 6, br.y1 * CELL - 6);
    }
  }

  // ---------- panel ----------
  function renderPanel() {
    const sim = UI.sim;
    if (!sim) return;
    UI.uiFrame++;
    const st = NF.stats(sim);
    $("hTick").textContent = sim.tick;
    $("hEP").textContent = sim.epA;
    $("hCol").textContent = fmt(st.colonA);
    $("hComp").textContent = fmt(st.compA);
    $("hCons").textContent = fmt(st.consA);
    $("hR").textContent = fmt(st.avgR);
    const collapsed = sim.regions.filter(r => r.collapsed).length;
    $("hCollapsed").textContent = collapsed;
    $("barS").style.width = Math.min(100, st.avgS * 100) + "%";
    $("labS").textContent = Math.round(st.avgS * 100) + "%";
    $("barCol").style.width = Math.min(100, st.colonA / 3 * 100) + "%";
    $("labCol").textContent = fmt(st.colonA);
    $("barComp").style.width = Math.min(100, st.compA / 3 * 100) + "%";
    $("labComp").textContent = fmt(st.compA);
    $("barCons").style.width = Math.min(100, st.consA / 3 * 100) + "%";
    $("labCons").textContent = fmt(st.consA);
    let html = "";
    for (const reg of sim.regions) {
      const status = reg.collapsed ? "崩溃" : (reg.closed > 0 ? "限流" : (reg.stability > 0.55 ? "警戒" : "正常"));
      html += `<div class="rg"><span>${reg.name}</span><span style="color:${reg.collapsed ? "#ff6b6b" : (reg.closed > 0 ? "#6fb1ff" : "#8fa7c4")}">${Math.round(reg.stability * 100)}% ${status}</span></div>`;
    }
    $("regions").innerHTML = html;
    $("news").innerHTML = sim.news.slice(0, 6).map(n => `<div>· ${n.text}</div>`).join("");
  }

  // ---------- click ----------
  canvas.addEventListener("click", (e) => {
    const sim = UI.sim;
    if (!sim || sim.over) return;
    const rect = canvas.getBoundingClientRect();
    const x = (e.clientX - rect.left) / rect.width * 64;
    const y = (e.clientY - rect.top) / rect.height * 64;
    const v = NF.clickBubble(sim, x, y, 1.8);
    if (v) {
      toast("+" + v + " EP");
      renderPanel();
    }
  });

  // ---------- speed / pause ----------
  document.querySelectorAll(".spd").forEach(btn => {
    btn.addEventListener("click", () => {
      if (!UI.sim) return;
      UI.speed = parseInt(btn.dataset.speed, 10);
      document.querySelectorAll(".spd").forEach(b => b.classList.toggle("active", b === btn));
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

  function openEvolve(side) {
    if (!UI.sim || UI.sim.over) return;
    UI.evoSide = side || "A";
    UI.evoTab = UI.evoTab || "spread";
    renderEvolve();
  }
  window.NFUI.openEvolve = openEvolve;

  function renderEvolve() {
    const sim = UI.sim;
    const side = UI.evoSide;
    const ep = evoEP(side);
    const set = evoSet(side);
    const tabs = NF.TREES.map(t => `<button class="${t.id === UI.evoTab ? "active" : ""}" onclick="NFUI.evoTab('${t.id}')">${t.name}</button>`).join("");
    const tree = NF.TREES.find(t => t.id === UI.evoTab) || NF.TREES[0];
    let nodes = "";
    for (const node of tree.nodes) {
      const ev = set.has(node.id);
      const chk = NF.canEvolve(sim, side, node.id);
      const locked = !ev && !chk.ok;
      const cost = NF.nodeCost(sim, side, node);
      nodes += `<div class="node ${ev ? "evolved" : ""} ${locked && !ev ? "locked" : ""}" onclick="NFUI.evoClick('${node.id}')">
        <div class="n">${node.name} ${ev ? "✓" : ""}</div>
        <div class="d">${node.desc}</div>
        <div class="c">${ev ? "已进化 · 点击退化" : "EP " + cost + (chk.ok ? "" : " · " + chk.why)}</div>
      </div>`;
    }
    openModal(`
      <h2>进化树 · ${side === "A" ? "物种 A" : "物种 B"}</h2>
      <p class="small">EP：<b style="color:#f2c14e">${ep}</b> · 已进化 ${set.size} 个 · 费用 = 基础 + 已进化数 · 退化返还 50%</p>
      <div class="tabs">${tabs}</div>
      <p class="small">${tree.desc}</p>
      <div class="treeGrid">${nodes}</div>
      <div class="row"><button class="primary" onclick="NFUI.evoClose()">关闭</button></div>
    `);
  }

  UI.evoClose = function () {
    closeModal();
    if (UI.evoReturnVS) { UI.evoReturnVS = false; showVSAction(); }
  };
  UI.evoTab = function (id) { UI.evoTab = id; renderEvolve(); };
  UI.evoClick = function (id) {
    const sim = UI.sim, side = UI.evoSide;
    if (evoSet(side).has(id)) {
      const r = NF.devolveNode(sim, side, id);
      if (!r.ok) toast(r.why);
      else toast("退化成功，返还 " + r.refund + " EP");
    } else {
      const r = NF.evolveNode(sim, side, id);
      if (!r.ok) toast(r.why);
      else toast("进化成功，花费 " + r.cost + " EP");
    }
    renderEvolve();
    renderPanel();
  };

  // ---------- agent ----------
  function openAgent() {
    if (!UI.sim || UI.sim.over) return;
    UI.pendingAgent = null;
    openModal(`
      <h2>环境 Agent</h2>
      <p class="small">用一句话改变环境。Agent 会解析成结构化事件，先预览，确认后才注入。</p>
      <textarea id="agentBox" placeholder="例如：北方干旱 50 tick，资源再生减半 / 东区关闭走廊 30 tick / 在南区投放物种 B / 把资源向中央聚集"></textarea>
      <div class="row">
        <button class="primary" onclick="NFUI.parseAgent()">解析</button>
        <button onclick="NFUI.agentHelp()">示例</button>
        <button onclick="closeModal()">取消</button>
      </div>
      <div id="agentResult"></div>
      <div id="trace"></div>
    `);
    const box = $("agentBox");
    box.focus();
    const trace = UI.sim.trace.slice(-5).reverse();
    $("trace").innerHTML = trace.length ? "<b>最近注入：</b><br>" + trace.map(t => "· " + t.raw + " → " + t.event.type).join("<br>") : "";
  }
  UI.agentHelp = function () {
    const b = $("agentBox");
    if (b) b.value = "北方干旱 50 tick，资源再生减半";
  };
  UI.parseAgent = function () {
    const raw = $("agentBox").value;
    const r = NF.parseCommand(raw);
    const box = $("agentResult");
    if (!r.ok) {
      UI.pendingAgent = null;
      box.innerHTML = `<p style="color:#ff6b6b"><b>需要澄清：</b>${r.clarify}</p>`;
      return;
    }
    UI.pendingAgent = r.event;
    const ev = r.event;
    const typeCN = {
      drought: "干旱", close_corridor: "关闭走廊", introduce_B: "投放 B", protect: "保护区",
      cull: "清除 A", resource_shift: "资源重分布", poison: "投毒", cooperation: "合作", climate: "气候变化"
    };
    let detail = `区域：${ev.regionLabel || "全图"}`;
    if (ev.type === "drought") detail += ` · 再生 ×${ev.regen} · ${ev.duration} tick`;
    if (ev.type === "close_corridor") detail += ` · ${ev.duration} tick`;
    if (ev.type === "introduce_B") detail += ` · 数量 ${Math.round(ev.amount * 100)}%`;
    if (ev.type === "protect") detail += ` · 稳定度 +${Math.round(ev.stability * 100)}%`;
    if (ev.type === "cull") detail += ` · 清除 ${Math.round(ev.fraction * 100)}%`;
    if (ev.type === "poison") detail += ` · 目标 ${ev.target} · 强度 ${Math.round(ev.intensity * 100)}%`;
    if (ev.type === "resource_shift") detail += ` · 模式 ${ev.pattern === "center" ? "中央聚集" : "均匀化"}`;
    if (ev.type === "cooperation") detail += ` · ${ev.duration} tick`;
    box.innerHTML = `<p><b>解析结果：</b>${typeCN[ev.type] || ev.type}<br><span class="small">${detail}</span></p>
      <div class="row"><button class="primary" onclick="NFUI.applyAgent()">确认注入</button><button onclick="NFUI.parseAgent()">重新解析</button></div>`;
  };
  UI.applyAgent = function () {
    if (!UI.pendingAgent || !UI.sim) return;
    NF.applyAgentEvent(UI.sim, UI.pendingAgent);
    toast("事件已注入");
    UI.pendingAgent = null;
    closeModal();
    renderPanel();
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
      g.fillText("至少跑 10 tick 才有曲线。", 60, H / 2);
      return;
    }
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
    g.font = "11px 'Microsoft YaHei'";
    g.fillStyle = "#4ec9b0"; g.fillText("A 生物量", 44, 14);
    g.fillStyle = "#e76f51"; g.fillText("B 生物量", 130, 14);
    g.fillStyle = "#7bd88f"; g.fillText("资源", 216, 14);
    g.fillStyle = "#f2c14e"; g.fillText("稳定度", 268, 14);
    g.fillStyle = "#8fa7c4"; g.font = "10px 'Courier New'";
    g.fillText("tick " + hist[hist.length - 1].tick, W - 80, H - 6);
  }
  function openChart() {
    if (!UI.sim) return;
    openModal(`<h2>种群 / 资源 / 稳定度</h2>
      <p class="small">A/B 生物量按当前最大值归一；资源/稳定度为 0–1。</p>
      <canvas id="chartCanvas" width="760" height="320" style="width:100%;background:#081321;border:2px solid #2b4a6b"></canvas>
      <div class="row"><button class="primary" onclick="closeModal()">关闭</button></div>`);
    drawChart($("chartCanvas"), UI.sim.history);
  }
  $("btnChart").addEventListener("click", openChart);

  // ---------- VS ----------
  function showVSAction() {
    const sim = UI.sim;
    const side = UI.vsSide;
    const ep = side === "A" ? sim.epA : sim.epB;
    openModal(`
      <h2>玩家 ${side} 的回合</h2>
      <p class="small">每 40 tick 一个行动窗口。EP：<b>${ep}</b>。对手看不到你的选择（交接屏）。</p>
      <button class="choice" onclick="NFUI.vsAction('theft')"><div class="who">偷取 <span class="tag amber">8 EP</span></div><div class="meta">抢对手 8 EP，自己 +8；短期最赚</div></button>
      <button class="choice" onclick="NFUI.vsAction('gift')"><div class="who">赠送 / 合作 <span class="tag teal">5 EP</span></div><div class="meta">给对手 5 EP，双方稳定度压力略降</div></button>
      <button class="choice" onclick="NFUI.vsAction('poison')"><div class="who">投毒 <span class="tag coral">10 EP</span></div><div class="meta">对手生物量最高的地区：对手物种 −、稳定度 +；自己稳定度也 +5%</div></button>
      <button class="choice" onclick="NFUI.vsAction('protect')"><div class="who">保护 <span class="tag teal">6 EP</span></div><div class="meta">自己所有地区稳定度 −15%</div></button>
      <div class="row">
        <button onclick="NFUI.vsEvolve()">打开进化树（${side}）</button>
        <button onclick="NFUI.vsAction('skip')">跳过</button>
      </div>
    `);
  }

  UI.vsEvolve = function () { UI.evoReturnVS = true; openEvolve(UI.vsSide); };
  UI.vsAction = function (action) {
    const sim = UI.sim;
    const side = UI.vsSide;
    const opp = side === "A" ? "B" : "A";
    let ep = side === "A" ? sim.epA : sim.epB;
    const cost = { theft: 8, gift: 5, poison: 10, protect: 6, skip: 0 }[action] || 0;
    if (ep < cost) { toast("EP 不足"); return; }
    if (side === "A") sim.epA -= cost; else sim.epB -= cost;
    if (action === "theft") {
      const oppEP = opp === "A" ? sim.epA : sim.epB;
      const steal = Math.min(8, oppEP);
      if (opp === "A") sim.epA -= steal; else sim.epB -= steal;
      if (side === "A") sim.epA += steal; else sim.epB += steal;
      NF.pushNews(sim, "【VS】" + side + " 偷取 " + opp + " 的 " + steal + " EP。");
      sim.actionsA += side === "A" ? 1 : 0;
      sim.actionsB += side === "B" ? 1 : 0;
    } else if (action === "gift") {
      if (opp === "A") sim.epA += 5; else sim.epB += 5;
      sim.cooperation++;
      NF.pushNews(sim, "【VS】" + side + " 向 " + opp + " 赠送 5 EP，合作 +1。");
    } else if (action === "poison") {
      // 找对手生物量最高的地区
      let best = 0, bestV = -1;
      for (const reg of sim.regions) {
        const s = NF.regionSums(sim, reg.id);
        const v = opp === "A" ? s.a : s.b;
        if (v > bestV) { bestV = v; best = reg.id; }
      }
      NF.applyPoison(sim, opp, [best], 0.55);
      sim.regions[side === "A" ? sim.startRegion : (sim.startRegionB || sim.startRegion)].stability = NF.clamp(
        sim.regions[side === "A" ? sim.startRegion : (sim.startRegionB || sim.startRegion)].stability + 0.05, 0, 1.2);
      sim.poison++;
    } else if (action === "protect") {
      for (const reg of sim.regions) reg.stability = NF.clamp(reg.stability - 0.15, 0, 1.2);
      NF.pushNews(sim, "【VS】" + side + " 启动保护，所有地区稳定度 −15%。");
    } else {
      NF.pushNews(sim, "【VS】" + side + " 跳过了行动。");
    }
    closeModal();
    if (side === "A") {
      UI.vsSide = "B";
      openModal(`<h2>交接屏</h2><p>请玩家 A 把电脑交给玩家 B。</p><p class="small">玩家 B 的 EP：${sim.epB}</p><div class="row"><button class="primary" onclick="NFUI.vsHandoff()">我是 B，继续</button></div>`);
    } else {
      sim.paused = false;
      UI.lastTick = performance.now();
      toast("行动结束，继续模拟");
    }
    renderPanel();
  };

  UI.vsHandoff = function () {
    closeModal();
    setTimeout(showVSAction, 50);
  };

  // ---------- end ----------
  function showEnd() {
    const sim = UI.sim;
    if (!sim) return;
    const st = NF.stats(sim);
    const scoreA = NF.score(sim, "A"), scoreB = NF.score(sim, "B");
    const win = UI.mode === "vs" ? (scoreA >= scoreB) : (sim.winner === "A");
    const timed = sim.tick >= sim.maxTicks;
    const title = UI.mode === "vs"
      ? (scoreA === scoreB ? "平局" : (scoreA > scoreB ? "玩家 A 胜" : "玩家 B 胜"))
      : (timed
        ? (sim.winner === "A" ? "胜利：A 评分更高" : "失败：B 评分更高")
        : (sim.winner === "A" ? "胜利：A 排除了 B" : "失败：A 被压制"));
    openModal(`
      <h2>${title}</h2>
      <p>tick ${sim.tick} · A 生物量 ${fmt(st.totalA)} · B 生物量 ${fmt(st.totalB)} · 平均资源 ${fmt(st.avgR)} · 平均稳定度 ${Math.round(st.avgS * 100)}%</p>
      <p>评分：A <b>${scoreA}</b> · B <b>${scoreB}</b></p>
      <p class="small">A：定殖 ${fmt(st.colonA)} · 竞争 ${fmt(st.compA)} · 消耗 ${fmt(st.consA)}；已进化 ${sim.evolvedA.size} 节点。</p>
      <p class="small">新闻：${sim.news.slice(0, 3).map(n => n.text).join(" / ")}</p>
      <div class="row"><button class="primary" onclick="NFUI.again()">再来一局</button><button onclick="NFUI.home()">返回主菜单</button></div>
    `);
  }

  UI.again = function () {
    closeModal();
    if (UI.mode === "vs") showSetup("vs"); else showSetup("single");
  };
  UI.home = function () {
    closeModal();
    UI.sim = null; UI.mode = null;
    $("start").classList.remove("hidden");
  };

  // ---------- buttons / help ----------
  $("btnSingle").addEventListener("click", () => showSetup("single"));
  $("btnVS").addEventListener("click", () => showSetup("vs"));
  $("btnHelp").addEventListener("click", () => {
    openModal(`
      <h2>怎么玩</h2>
      <p><b>目标：</b>控制物种 A，在 64×64 网格（12 地区）里压制物种 B；稳定度到 100% 的地区会反过来抑制你。</p>
      <p><b>实时：</b>可暂停/1x/2x/4x。地图上会冒金色 EP 气泡，点击收集；种群/资源也会自动给 EP。</p>
      <p><b>进化：</b>在扩散/竞争/适应三棵树里花 EP；有前置、费用递增、可退化。扩散=定殖，竞争=压制 B，适应=抗稳定度/气候。</p>
      <p><b>稳定度：</b>竞争压力越大、资源越少，地区稳定度越高；>30% 限流、>55% 投放 B、>80% 清除 A，到 100% 地区崩溃。</p>
      <p><b>VS：</b>本地双人，每 40 tick 一个行动窗口：偷 EP / 赠送 / 投毒 / 保护；终局按种群/资源/稳定度评分。</p>
      <p><b>Agent：</b>用一句话改环境，先解析预览，确认后注入。</p>
      <div class="row"><button class="primary" onclick="closeModal()">明白了</button></div>
    `);
  });
  $("btnEvolve").addEventListener("click", () => openEvolve("A"));
  $("btnAgent").addEventListener("click", openAgent);
  $("btnRestart").addEventListener("click", () => {
    if (!UI.sim) return;
    openModal(`<h2>重开？</h2><p>当前这局会丢失。</p><div class="row"><button class="primary" onclick="NFUI.again()">重开</button><button onclick="closeModal()">取消</button></div>`);
  });

  // ---------- resize ----------
  function resize() {
    const s = Math.min(2.2, (window.innerWidth - 24) / 1000, (window.innerHeight - 24) / 700);
    $("stage").style.transform = "scale(" + s.toFixed(3) + ")";
  }
  window.addEventListener("resize", resize); resize();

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
    const region = parseInt(q.get("region") || "5", 10);
    const sim = NF.createWorld({ mode: "single", startRegion: region, distribution: dist, seed: parseInt(q.get("seed") || "12345", 10) });
    UI.sim = sim; UI.mode = "single"; UI.speed = 1; UI.lastTick = performance.now();
    const steps = parseInt(q.get("steps") || "0", 10);
    for (let i = 0; i < steps && !sim.over; i++) NF.tick(sim);
    $("start").classList.add("hidden"); closeModal();
    $("hint").textContent = "点击地图上的 EP 气泡收集进化点；用“进化树”分配 EP。";
    renderMap(); renderPanel();
    if (q.get("modal") === "evolve") setTimeout(() => openEvolve("A"), 50);
    if (q.get("modal") === "chart") setTimeout(openChart, 50);
    if (q.get("modal") === "agent") setTimeout(() => {
      openAgent();
      if (q.get("cmd")) { const b = $("agentBox"); if (b) { b.value = q.get("cmd"); NFUI.parseAgent(); } }
      if (q.get("apply") === "1") setTimeout(() => NFUI.applyAgent(), 120);
    }, 50);
    if (sim.over) setTimeout(showEnd, 50);
  } else if (q.get("auto") === "vs") {
    const sim = NF.createWorld({ mode: "vs", startRegion: 5, distribution: "uniform", seed: 12345 });
    UI.sim = sim; UI.mode = "vs"; UI.speed = 1; UI.lastTick = performance.now();
    const steps = parseInt(q.get("steps") || "0", 10);
    for (let i = 0; i < steps && !sim.over; i++) NF.tick(sim);
    $("start").classList.add("hidden"); closeModal();
    $("hint").textContent = "双人：每 40 tick 一个决策窗口，交接屏防偷看；先排除对方或终局分高者胜。";
    renderMap(); renderPanel();
    if (q.get("modal") === "vs") {
      UI.vsSide = "A"; sim.paused = true;
      setTimeout(() => {
        showVSAction();
        if (q.get("act")) setTimeout(() => UI.vsAction(q.get("act")), 120);
      }, 80);
    }
    if (sim.over) setTimeout(showEnd, 50);
  }
  if (q.get("selftest") === "agent") {
    const cmds = [
      "北方连续干旱 50 tick，资源再生减半",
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
    const sim = NF.createWorld({ mode: "single", startRegion: 5, distribution: "patch", seed: 7 });
    const t0 = performance.now();
    for (let i = 0; i < 600 && !sim.over; i++) NF.tick(sim);
    const ms = performance.now() - t0;
    const pre = document.createElement("pre"); pre.id = "testout";
    pre.textContent = JSON.stringify({ ticks: sim.tick, ms: +ms.toFixed(1), winner: sim.winner, totalA: +NF.total(sim).a.toFixed(0), totalB: +NF.total(sim).b.toFixed(0) });
    document.body.appendChild(pre);
  }
  if (q.get("selftest") === "batch") {
    const out = [];
    for (const dist of ["uniform", "patch", "gradient", "random"]) {
      let aWin = 0, bWin = 0, timer = 0, sumA = 0, sumB = 0;
      for (let seed = 1; seed <= 20; seed++) {
        const sim = NF.createWorld({ mode: "single", startRegion: 5, distribution: dist, seed: seed * 97 });
        for (let i = 0; i < 600 && !sim.over; i++) NF.tick(sim);
        if (sim.tick >= sim.maxTicks) timer++;
        if (sim.winner === "A") aWin++; else bWin++;
        sumA += NF.score(sim, "A"); sumB += NF.score(sim, "B");
      }
      out.push({ dist, aWin, bWin, timer, avgA: +(sumA / 20).toFixed(1), avgB: +(sumB / 20).toFixed(1) });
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