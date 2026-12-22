/* 自然工厂 · 赛后分析报告
 * 用生物学视角回顾玩家每一次选择/进化，解释胜负并列出本局使用的公式。
 */
(function () {
  const NF = (window.NF = window.NF || {});

  function f(n, d = 1) { return Number(n).toFixed(d); }
  function pct(n, d = 0) { return (Number(n) * 100).toFixed(d) + "%"; }
  function esc(s) {
    return String(s == null ? "" : s).replace(/[&<>"']/g, c => ({
      "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
    }[c]));
  }
  function joinNames(ids, names) {
    if (!ids || !ids.length) return "全图";
    return ids.map(i => names[i] || ("地区 " + i)).join("、");
  }

  const TREE_BIO = {
    spread: "传播与定殖性状：提高定殖力和扩散系数，类似提高繁殖体产量、传播媒介效率或扩散能力，使物种更快占据空生态位；但资源消耗与稳定度反馈仍会限制其无限增长。",
    compete: "竞争性状：提高竞争压力或对物种 B 的压制，符合竞争排斥原理——更强的资源争夺和化感/毒素作用会把竞争者压到生存线以下；不过过度扩张会加速资源消耗并推高地区稳定度，带来限流、清除甚至崩溃的反作用。",
    adapt: "适应性状：提高抗逆、抗清除、稳定度抗性或气候适应，降低被清除和气候限制的概率，属于防御型投资；它通常不直接提高传播速度，而是提高种群在压力环境中的存活与维持能力。"
  };
  const STAT_CN = {
    colon: "定殖力", comp: "竞争压力", cons: "资源消耗", spread: "扩散系数",
    resist: "抗逆", stabilityResist: "稳定度抗性", cullResist: "抗清除",
    suppressB: "对物种 B 的压制", mortality: "死亡率修正",
    cold: "寒冷适应", hot: "炎热适应", arid: "干旱适应"
  };
  const ABILITY_BIO = {
    burst: "孢子爆发相当于人为增加繁殖体密度与扩散能力：提高局部物种 A 密度（提高 0.18）并加快跨区扩散（速度提高至 1.5 倍），类似接种量/繁殖体压力（propagule pressure）的瞬间提升。",
    pulse: "资源脉冲相当于一次资源补贴或湿润期输入：提高目标地区的资源再生速度，间接提高环境承载力，使当地种群能维持更大的生物量。",
    suppress: "抑制波相当于针对竞争者的生物防治或拮抗作用：直接削减物种 B 35% 的生物量，缓解 B 对资源和空间的竞争压力。"
  };
  const AGENT_BIO = {
    drought: "干旱降低资源再生率（降至 45%），环境承载力下降，依赖资源的增长随之放缓——类似干旱/升温对初级生产力的限制。",
    port: "开放港口增加跨区传播通道和繁殖体压力（扩散速度提高至 1.6 倍，富裕港口更高），加速两物种在地区之间的扩散与基因流。",
    close_port: "关闭港口形成扩散屏障，阻断与邻区之间的跨区扩散，类似地理隔离。",
    airport: "开放机场恢复长距离通航，增加跨洲传播机会，类似航空传播或生物入侵途径；富裕地区混合更快。",
    close_airport: "关闭机场切断长距离空运航线，降低跨洲传播风险。",
    lockdown: "封城/宵禁降低当地增长（城市降至 70%、乡村降至 80%）并阻断跨区扩散，相当于减少接触率与流动性的防控措施。",
    storm: "风暴是突发环境扰动，使两物种定殖增长率降至 75%；强季风带还会叠加洪涝风险。",
    monsoon: "季风爆发带来湿润期，资源再生速度提高至 1.25 倍，相当于资源脉冲与初级生产力提升。",
    close_corridor: "关闭走廊阻断跨区扩散，形成区域隔离，但区内扩散仍然可以进行。",
    introduce_B: "投放物种 B 相当于引入竞争物种/入侵种，增加其繁殖体压力并改变竞争平衡。",
    protect: "保护区相当于降低人为干扰与竞争压力的生态缓冲：稳定度提高、物种 A 扩张速度降至 85%，但会持续 60 天。",
    cull: "清除物种 A 种群造成种群瓶颈和选择压力；A 的抗清除属性会削弱实际清除比例。",
    resource_shift: "资源重新分布改变环境异质性与资源供给格局：向中央聚集形成中心资源斑块，均匀化则降低空间异质性。",
    poison: "投毒施加选择压力并直接削减目标生物量，同时提高当地生态稳定度（扰动/毒性压力）。",
    cooperation: "资源共享/合作提高两个物种的增长率，类似互利共生或资源互补对群落生产力的促进。",
    climate: "气候变化改变温度/降水适应条件，只有具备相应适应属性（耐寒/耐热/耐旱）的物种才能充分利用新环境。"
  };

  function nodeTree(id) {
    for (const tree of NF.TREES || []) if (tree.nodes.some(n => n.id === id)) return tree;
    return null;
  }
  function nodeName(id) {
    return (NF.NODE_BY_ID && NF.NODE_BY_ID[id] && NF.NODE_BY_ID[id].name) || id;
  }
  function nodeDesc(id) {
    return (NF.NODE_BY_ID && NF.NODE_BY_ID[id] && NF.NODE_BY_ID[id].desc) || "";
  }
  function effectsText(node) {
    if (!node || !node.effects) return "";
    return Object.entries(node.effects).map(([k, v]) => {
      const label = STAT_CN[k] || k;
      const n = Number(v);
      if (k === "colon" || k === "comp" || k === "cons" || k === "spread") {
        const base = k === "cons" ? "消耗" : label;
        return base + (n >= 0 ? "提高 " : "降低 ") + pct(Math.abs(n));
      }
      return label + (n >= 0 ? "提高 " : "降低 ") + pct(Math.abs(n));
    }).join("，");
  }

  function eventBio(ev) {
    if (!ev) return "";
    if (ev.type === "poison") {
      const side = ev.target === "both" ? "物种 A 和物种 B" : "物种 " + ev.target;
      return "对" + side + "投毒施加定向选择压力，直接削减目标生物量并提高当地生态稳定度（强度 " + pct(ev.intensity) + "）。";
    }
    return AGENT_BIO[ev.type] || "环境条件改变会通过资源、扩散或增长系数影响种群动态。";
  }
  function vsBio(text) {
    if (text.includes("偷取")) return "偷取 EP 改变双方可用于进化投资的资源，体现生活史中的资源分配权衡（trade-off）。";
    if (text.includes("赠送")) return "赠送 EP 提高双方合作计数，等价于把资源转给竞争者换取合作收益。";
    if (text.includes("投毒")) return "向对手物种投毒施加定向选择压力：降低对手生物量，同时提高当地稳定度。";
    if (text.includes("保护")) return "启动保护全面降低稳定度，相当于一次人为生态缓冲/修复。";
    if (text.includes("跳过")) return "跳过行动保留 EP，相当于延迟投资，等待更好的进化时机。";
    return "双人行动直接改变 EP 分配或生态条件，进而影响种群竞争。";
  }

  function collectChoices(sim, log) {
    const items = [];
    const evo = sim.evoLog || [];
    for (const e of evo) {
      if (e.side !== "A" && sim.mode !== "vs") continue;
      const tree = nodeTree(e.nodeId);
      const node = NF.NODE_BY_ID && NF.NODE_BY_ID[e.nodeId];
      const action = e.action === "devolve" ? "退化" : "进化";
      items.push({
        tick: e.tick,
        kind: "进化选择",
        title: "物种 " + e.side + " " + action + "「" + e.name + "」",
        detail: (e.action === "devolve" ? "返还 " + e.refund + " 点 EP" : "花费 " + e.cost + " 点 EP") +
          (tree ? " · " + tree.name + "树" : ""),
        bio: (node ? "性状效果：" + nodeDesc(e.nodeId) + "。" : "") +
          (e.action === "devolve" ? "退化回收 EP，相当于减少专化投资、重新分配资源。" : (TREE_BIO[tree && tree.id] || ""))
      });
    }
    // 兼容没有 evoLog 的旧局：从新闻记录里补出进化选择
    if (!evo.length && log) {
      for (const n of log) {
        if (!/^【(进化|退化)】/.test(n.text)) continue;
        const m = n.text.match(/「([^」]+)」/);
        items.push({ tick: n.tick, kind: "进化选择", title: m ? m[1] : n.text.replace(/^【[^】]+】/, ""), detail: n.text.replace(/^【[^】]+】/, ""), bio: "进化性状改变物种的生长、竞争或适应系数。" });
      }
    }
    for (const a of sim.abilityLog || []) {
      const def = NF.ABILITIES && NF.ABILITIES[a.key];
      items.push({
        tick: a.tick,
        kind: "主动能力",
        title: (def ? def.name : a.name || a.key) + " · " + a.regionName,
        detail: "花费 " + a.cost + " 点 EP" + (def ? " · " + def.desc : ""),
        bio: ABILITY_BIO[a.key] || "主动能力直接改变目标地区的种群、资源或竞争者状态。"
      });
    }
    for (const t of sim.trace || []) {
      const ev = t.event || {};
      items.push({
        tick: t.tick,
        kind: "环境注入",
        title: (ev.type ? (eventTitle(ev.type)) : "环境事件") + " · " + (ev.regionLabel || joinNames(ev.regionIds, sim.regions.map(r => r.name))),
        detail: "指令：" + (t.raw || ev.raw || ""),
        bio: eventBio(ev)
      });
    }
    for (const n of log || []) {
      if (!/^【VS】/.test(n.text)) continue;
      items.push({
        tick: n.tick,
        kind: "VS 行动",
        title: "双人行动",
        detail: n.text.replace(/^【VS】/, ""),
        bio: vsBio(n.text)
      });
    }
    items.sort((x, y) => x.tick - y.tick);
    return items;
  }
  function eventTitle(type) {
    return {
      drought: "干旱", port: "开放港口", close_port: "关闭港口", airport: "开放机场",
      close_airport: "关闭机场", lockdown: "封城", storm: "风暴", monsoon: "季风",
      close_corridor: "关闭走廊", introduce_B: "投放物种 B", protect: "保护区",
      cull: "清除物种 A", resource_shift: "资源重分布", poison: "投毒",
      cooperation: "合作", climate: "气候变化"
    }[type] || type;
  }

  function evolutionHtml(sim, side) {
    const ev = side === "A" ? sim.evolvedA : sim.evolvedB;
    const st = side === "A" ? sim.statsA : sim.statsB;
    const base = NF.baseStats ? NF.baseStats() : { colon: 1, comp: 1, cons: 1, spread: 1 };
    const nodes = ev ? Array.from(ev) : [];
    const groups = (NF.TREES || []).map(tree => {
      const mine = tree.nodes.filter(n => nodes.includes(n.id));
      if (!mine.length) return "";
      return `<div class="evoGroup"><b>${esc(tree.name)}树（${mine.length} 个节点）</b><ul>` +
        mine.map(n => `<li><b>${esc(n.name)}</b>：${esc(n.desc)}</li>`).join("") + `</ul></div>`;
    }).filter(Boolean).join("");
    const stats = [
      ["定殖力", st.colon, base.colon], ["竞争压力", st.comp, base.comp],
      ["资源消耗", st.cons, base.cons], ["扩散系数", st.spread, base.spread],
      ["抗逆", st.resist, 0], ["稳定度抗性", st.stabilityResist, 0],
      ["抗清除", st.cullResist, 0], ["对 B 压制", st.suppressB, 0],
      ["寒冷适应", st.cold, 0], ["炎热适应", st.hot, 0], ["干旱适应", st.arid, 0],
      ["死亡率修正", st.mortality || 0, 0]
    ].filter(([, v, b]) => Math.abs(v - b) > 1e-9);
    const statLines = stats.map(([label, v, b]) => {
      if (["定殖力", "竞争压力", "资源消耗", "扩散系数"].includes(label)) {
        return `<span>${label}：基础 ${f(b, 2)} → 本局 ${f(v, 2)}（${v >= b ? "+" : ""}${f((v - b) * 100, 0)}%）</span>`;
      }
      return `<span>${label}：${v >= 0 ? "+" : ""}${pct(v, 0)}</span>`;
    }).join("");
    const bio = side === "A"
      ? "生物学解读：扩散树提高传播/定殖（繁殖体扩散与扩散系数），竞争树提高资源争夺与抑制（竞争排斥），适应树提高抗逆与环境耐受（降低清除和气候压力）。A 的最终性状会同时进入生长、扩散与稳定度公式。"
      : "对手的进化同样进入同一套生长、扩散与稳定度公式；观察 B 的树可以帮助判断它在传播、竞争或抗性上的投资方向。";
    return `<div class="evoCard">
      <h3>物种 ${side} 的进化效应</h3>
      ${nodes.length ? groups : '<p class="small">本局没有进化任何节点，保持祖先性状。</p>'}
      ${statLines ? `<div class="evoStats">${statLines}</div>` : ""}
      <p class="small">${bio}</p>
    </div>`;
  }

  function regionStage(reg) {
    if (reg.collapsed) return "崩溃";
    if (reg.reactStage >= 3) return "清除";
    if (reg.reactStage === 2) return "投放 B";
    if (reg.reactStage === 1) return "限流";
    return "正常";
  }
  function regionTimers(reg) {
    const out = [];
    if (reg.closed > 0) out.push("限流/关闭走廊 " + reg.closed + " 天");
    if (reg.port > 0) out.push("港口开放 " + reg.port + " 天");
    if (reg.airport > 0) out.push("机场通航 " + reg.airport + " 天");
    if (reg.lockdown > 0) out.push("封城 " + reg.lockdown + " 天");
    if (reg.storm > 0) out.push("风暴 " + reg.storm + " 天");
    if (reg.monsoon > 0) out.push("季风 " + reg.monsoon + " 天");
    if (reg.drought > 0) out.push("干旱 " + reg.drought + " 天");
    if (reg.protect > 0) out.push("保护区 " + reg.protect + " 天");
    if (reg.spore > 0) out.push("孢子爆发 " + reg.spore + " 天");
    if (reg.pulse > 0) out.push("资源脉冲 " + reg.pulse + " 天");
    return out.join("、") || "—";
  }

  NF.buildReport = function (sim, opts = {}) {
    if (!sim) return "";
    const log = opts.log || sim.news || [];
    const stats = NF.stats(sim);
    const a = NF.scoreBreakdown(sim, "A", stats);
    const b = NF.scoreBreakdown(sim, "B", stats);
    const names = sim.regions.map(r => r.name);
    const winner = sim.winner;
    const isDraw = winner === "draw";
    const winnerName = isDraw ? "平局" : winner === "A" ? "物种 A" : "物种 B";
    const modeName = sim.mode === "vs" ? "双人 VS（本地轮流）" : "单人（玩家控制物种 A）";
    const distName = { uniform: "均匀分布", patch: "斑块分布", gradient: "梯度分布", random: "随机分布" }[sim.distribution] || sim.distribution;
    const startA = names[sim.startRegion], startB = names[sim.startRegionB];
    const endReason = sim.endReason || "";

    // ---- 胜负与原因 ----
    let reasonLead = "";
    if (endReason === "suppression") reasonLead = "物种 B 的生物量跌破初始量的 4%，同时物种 A 仍高于初始量的 50%，触发「压制 B」提前胜利——物种 A 通过竞争排斥把 B 压到了生存线以下。";
    else if (endReason === "depletion") reasonLead = "物种 A 的生物量跌破初始量的 4%，无法维持种群，触发「A 低于生存线」——物种 B 通过竞争、资源限制或清除压力获胜。";
    else if (endReason === "collapse") reasonLead = "全部 12 个地区的生态稳定度达到 100% 并崩溃，物种 A 失去所有栖息地并受到全面抑制——这是生态扰动反噬，物种 B 获胜。";
    else if (endReason === "research") reasonLead = "全球生态防御研究达到 100%，各国实施全面生态抑制，物种 B 获胜——这是反应区数量、科研院校与 A 抗性共同作用下的「解药竞赛」结果。";
    else if (endReason === "score") {
      reasonLead = `第 ${sim.tick} 天达到限时终点，按四项得分总和判定：物种 A ${a.total} 分，物种 B ${b.total} 分` +
        (isDraw ? "，双方同分，本局为平局。" : `，${winnerName} 获胜。`);
    } else reasonLead = `本局在第 ${sim.tick} 天结束，${winnerName} 获胜。`;

    const parts = [
      ["biomass", "生物量（种群现存规模）", "生物量越高，说明物种在 64×64 网格中的现存量越大，直接反映种群增长与资源利用的结果。"],
      ["share", "种群占比（相对竞争优势）", "占比越高，说明在 A/B 总生物量中占据更大份额，体现竞争排斥与生态位占据能力。"],
      ["stability", "稳定度余量（生态稳定程度）", "稳定度是生态系统对 A 扩张的扰动反馈：稳定度越高，余量分越低；超过阈值会触发限流、投放 B、清除甚至崩溃，降低该分项。"],
      ["resource", "平均资源（资源基础）", "平均资源反映环境承载力与剩余资源基础；资源再生受干旱、季风、资源脉冲和两物种消耗共同影响。"]
    ];
    const diffs = parts.map(([k, label, bio]) => ({ k, label, bio, a: a[k], b: b[k], d: a[k] - b[k] }))
      .sort((x, y) => Math.abs(y.d) - Math.abs(x.d));
    const topDiff = diffs[0];
    const winnerParts = parts.map(([k]) => ({ k, d: winner === "A" ? a[k] - b[k] : b[k] - a[k] }))
      .sort((x, y) => y.d - x.d);

    const regions = sim.regions;
    const reactCounts = { 0: 0, 1: 0, 2: 0, 3: 0, collapse: 0 };
    for (const reg of regions) {
      if (reg.collapsed) reactCounts.collapse++;
      else reactCounts[reg.reactStage || 0]++;
    }
    const choices = collectChoices(sim, log);
    const evoA = sim.evolvedA ? sim.evolvedA.size : 0;
    const evoB = sim.evolvedB ? sim.evolvedB.size : 0;
    const abilities = (sim.abilityLog || []).length;
    const agents = (sim.trace || []).length;
    const vsActions = (log || []).filter(n => /^【VS】/.test(n.text) && !n.text.includes("跳过")).length;
    const research = sim.research || 0;

    const whyBullets = [];
    whyBullets.push(`<li><b>判定依据：</b>${esc(reasonLead)}</li>`);
    if (endReason === "score" && !isDraw) {
      const led = winnerParts.filter(p => p.d > 0.05).map(p => {
        const meta = parts.find(x => x[0] === p.k);
        return `${meta[1]}领先 ${f(p.d)} 分`;
      });
      if (led.length) whyBullets.push(`<li><b>分差来源：</b>${esc(winnerName)} 在以下维度占优——${led.join("、")}。四项合计决定胜负。</li>`);
    }
    whyBullets.push(`<li><b>最大分项差距：</b>${esc(topDiff.label)}上 A 得 ${f(topDiff.a)} 分、B 得 ${f(topDiff.b)} 分（相差 ${f(Math.abs(topDiff.d))} 分）。${esc(topDiff.bio)}</li>`);
    whyBullets.push(`<li><b>生态反馈：</b>本局触发限流 ${reactCounts[1]} 区、投放物种 B ${reactCounts[2]} 区、清除物种 A ${reactCounts[3]} 区、崩溃 ${reactCounts.collapse} 区；全球防御研究推进到 ${pct(research, 0)}。${research >= 0.95 ? "研究已接近或完成全面抑制，A 的时间窗口被压缩。" : research >= 0.5 ? "研究进度过半，A 若继续扩大扰动，可能被防御研究反超。" : "研究尚未构成决定性压力。"}</li>`);
    whyBullets.push(`<li><b>选择投入：</b>物种 A 共进化 ${evoA} 个节点，释放主动能力 ${abilities} 次，注入环境事件 ${agents} 次${sim.mode === "vs" ? `，双方确认 VS 行动 ${vsActions} 次` : ""}；对手物种 B 进化 ${evoB} 个节点。${evoA === 0 && abilities === 0 && agents === 0 ? "A 没有进行主动干预，结果完全由初始性状与生态过程决定。" : "这些选择通过改变生长、扩散、竞争、抗性或稳定度系数，累积成最终的生态结果。"}</li>`);

    const bioConclusion = [];
    if (endReason === "research") bioConclusion.push("防御研究的速度取决于进入反应的地区数、科研院校数量以及 A 的稳定度抗性和抗逆；A 引发的扰动越多，反而可能越早把「解药」推到 100%，这是高调扩张的代价。");
    else if (endReason === "collapse") bioConclusion.push("这是生态扰动反噬的典型过程：竞争压力与资源消耗推高稳定度，超过阈值触发限流/投放 B/清除，最终全部崩溃，A 失去栖息地。");
    else if (endReason === "depletion") bioConclusion.push("物种 A 未能维持正增长：资源供给不足、竞争压力、死亡与清除共同使种群跌破生存线，表现为竞争排斥失败。");
    else if (endReason === "suppression") bioConclusion.push("物种 A 通过更高的定殖/竞争能力把 B 压到生存线以下，体现竞争排斥原理：对资源与空间的争夺足以让竞争者在种群层面消失。");
    else if (isDraw) bioConclusion.push("双方在四项生态得分上完全打平，说明两种生活史策略在不同维度上互相抵消：一方的生物量优势被另一方的稳定度/资源或占比抵消。");
    else {
      const edge = winner === "A" ? a.total - b.total : b.total - a.total;
      bioConclusion.push(`限时评分制下，${winnerName} 以 ${edge} 分优势获胜；得分不是单一生物量，而是同时衡量种群规模（生物量）、竞争优势（占比）、生态稳定性（稳定度余量）和资源基础（平均资源）。`);
    }
    if ((sim.statsA.resist || 0) > 0 || (sim.statsA.stabilityResist || 0) > 0 || (sim.statsA.cullResist || 0) > 0) {
      bioConclusion.push("物种 A 在适应树上的投入提高了抗逆/抗清除/稳定度抗性，降低了被清除和稳定度上涨的压力，这是它维持种群或延长生存时间的重要防御机制。");
    }
    if ((sim.statsA.comp || 1) > 1.05 || (sim.statsA.colon || 1) > 1.05) {
      bioConclusion.push("物种 A 的定殖力/竞争压力高于基础值，直接放大了生长项与对 B 的压制项，使其在资源争夺中占据优势；但更高的扩张也可能加速资源消耗与稳定度上升，存在生态权衡。");
    }
    if (abilities > 0 || agents > 0) {
      bioConclusion.push("主动能力与 Agent 环境事件改变了局部的繁殖体压力、资源供给、扩散屏障或选择压力，属于对生态过程的外源干预；这些干预的效果会通过后续的生长/扩散/稳定度公式继续放大。");
    }

    // ---- 时间线 ----
    const timeline = choices.length ? choices.map(c => `
      <div class="choiceItem">
        <div class="choiceHead"><span class="choiceTick">第 ${c.tick} 天</span><span class="choiceKind">${esc(c.kind)}</span><b>${esc(c.title)}</b></div>
        <div class="small">${esc(c.detail)}</div>
        <div class="choiceBio">${esc(c.bio)}</div>
      </div>`).join("") : `<p class="small">本局没有记录到玩家主动选择（进化 / 主动能力 / 环境注入 / VS 行动）；物种完全按照初始性状与资源、扩散、竞争、稳定度规则演化。</p>`;

    const evoHtml = (sim.mode === "vs" || sim.mode === "single")
      ? evolutionHtml(sim, "A") + evolutionHtml(sim, "B")
      : "";

    const regionRows = regions.map(reg => {
      const s = NF.regionSums(sim, reg.id);
      return `<tr><td>${esc(reg.name)}</td><td>${pct(reg.stability, 0)}</td><td>${esc(regionStage(reg))}</td><td>${esc(regionTimers(reg))}</td><td>${esc(reg.airportName)}</td></tr>`;
    }).join("");

    const formulaScore = `
      <div class="formulaLine"><b>总分（四项合计后封顶 100）：</b>总分 = min(100, round(生物量分 + 稳定度余量分 + 资源分 + 占比分))</div>
      <div class="formulaLine">生物量分 = 己方总生物量 ÷ (64×64×0.5) × 55 = 己方总生物量 ÷ 2048 × 55</div>
      <div class="formulaLine">稳定度余量分 = (1 − 平均稳定度) × 20</div>
      <div class="formulaLine">资源分 = 平均资源 × 15</div>
      <div class="formulaLine">占比分 = 己方生物量 ÷ (A 生物量 + B 生物量) × 10（A/B 共用稳定度与资源分）</div>
      <div class="formulaLine"><b>本局代入：</b>A：生物量分 ${f(a.biomass)} + 稳定度余量分 ${f(a.stability)} + 资源分 ${f(a.resource)} + 占比分 ${f(a.share)} → ${a.total} 分；B：生物量分 ${f(b.biomass)} + 稳定度余量分 ${f(b.stability)} + 资源分 ${f(b.resource)} + 占比分 ${f(b.share)} → ${b.total} 分。</div>`;
    const formulaDynamics = `
      <div class="formulaLine"><b>种群增长：</b>ΔN = N × [0.052 × 定殖力 × 环境事件系数 × R ÷ (R + 0.25) × (1 − (N + 竞争系数 × 对手)) − 死亡率] − 0.00035 × 资源消耗 × N × 对手</div>
      <div class="formulaLine">其中 竞争系数：B 对 A 为 0.85 × B 竞争压力；A 对 B 为 0.85 × A 竞争压力 + A 对 B 压制。环境事件系数包含气候适应（+耐寒/耐热/耐旱）、合作（+0.10）、保护区（×0.85）、风暴（×0.75）、封城（城市 ×0.70 / 乡村 ×0.80）。</div>
      <div class="formulaLine"><b>扩散：</b>N′ = N + 0.10 × 扩散系数 × (邻居加权平均 − N)；开放港口跨区权重 ×1.6（富裕地区 ×1.8），孢子爆发 ×1.5，关闭走廊/封城时跨区扩散为 0。</div>
      <div class="formulaLine"><b>资源再生：</b>R′ = R + 0.0022 × 干旱系数(0.45) × 季风系数(1.25) × 脉冲系数(1.4) × R(1−R) + 0.00015(1−R) − 0.00045 × (A×A消耗 + B×B消耗)</div>
      <div class="formulaLine"><b>稳定度：</b>S′ = S + 0.0010 × [(A 均值 × 1.6 × A 竞争压力 + (1−资源均值) × 0.5) × (1 − min(0.6, 稳定度抗性))] − 0.00045 × S − 0.00035 × 抗逆 × A 均值</div>
      <div class="formulaLine">稳定度阈值：超过 30% 触发限流 90 天；超过 55% 投放物种 B；超过 80% 清除物种 A 并锁定 80 天；达到 100% 该区崩溃并每天衰减约 1.5%。</div>
      <div class="formulaLine"><b>全球防御研究：</b>Δ研究 = 0.00035 × (1 + 反应区数 × 0.8 + 科研院校数 × 0.25) × (1 − min(0.6, 0.6×稳定度抗性)) × (1 − min(0.25, 0.15×抗逆))；达到 25/50/75/95% 预警，100% 判 B 胜。</div>
      <div class="formulaLine"><b>本局参数：</b>A 定殖力 ${f(stats.colonA, 2)}、竞争压力 ${f(stats.compA, 2)}、资源消耗 ${f(stats.consA, 2)}、扩散系数 ${f(stats.spreadA, 2)}、抗逆 ${f(stats.resistA, 2)}；B 定殖力 ${f(sim.statsB.colon, 2)}、竞争压力 ${f(sim.statsB.comp, 2)}、扩散系数 ${f(sim.statsB.spread, 2)}。</div>
      <div class="formulaLine"><b>进化与能力：</b>进化节点费用 = 基础费用 + 已进化节点数；退化返还 = floor((基础费用 + 退化后节点数) × 0.5)。孢子爆发 / 资源脉冲 / 抑制波分别消耗 4 / 3 / 5 EP，冷却 50 / 60 / 70 天。</div>`;

    return `<div class="report">
      <div class="reportHead">
        <div><h2>赛后分析报告</h2><span class="small">第 ${sim.tick} 天 · ${esc(modeName)} · 种子 ${sim.seed}</span></div>
        <button class="link" id="reportBack" onclick="NFUI.backToEnd()">返回结算</button>
      </div>
      <div class="reportBanner ${isDraw ? "draw" : winner === "A" ? "winA" : "winB"}">
        <span class="small">本局结果</span>
        <b>${esc(winnerName)}${isDraw ? "" : " 获胜"}</b>
        <span>${esc(reasonLead)}</span>
      </div>
      <div class="reportGrid">
        <div><small>模式</small><b>${esc(modeName)}</b></div>
        <div><small>资源分布</small><b>${esc(distName)}</b></div>
        <div><small>起点</small><b>A：${esc(startA)} / B：${esc(startB)}</b></div>
        <div><small>结束原因</small><b>${esc({ suppression: "压制 B", depletion: "A 低于生存线", collapse: "全区崩溃", research: "防御研究完成", score: "限时评分" }[endReason] || endReason || "—")}</b></div>
        <div><small>物种 A 总分</small><b class="mint">${a.total}</b></div>
        <div><small>物种 B 总分</small><b class="coral">${b.total}</b></div>
      </div>

      <section class="reportSection">
        <h3>谁赢了，为什么赢</h3>
        <ul class="reportWhy">${whyBullets.join("")}</ul>
        ${bioConclusion.map(x => `<p class="reportBio">${esc(x)}</p>`).join("")}
      </section>

      <section class="reportSection">
        <h3>每一次选择及其生物学效应（${choices.length} 项）</h3>
        <div class="choiceList">${timeline}</div>
      </section>

      <section class="reportSection">
        <h3>进化效应</h3>
        <div class="evoGrid">${evoHtml}</div>
      </section>

      <section class="reportSection">
        <h3>生态反馈与地区状态</h3>
        <div class="reportTableWrap"><table class="reportTable">
          <thead><tr><th>地区</th><th>稳定度</th><th>反应阶段</th><th>当前事件</th><th>机场</th></tr></thead>
          <tbody>${regionRows}</tbody>
        </table></div>
      </section>

      <section class="reportSection">
        <h3>本局用到的公式</h3>
        <div class="formulaBox">${formulaScore}</div>
        <div class="formulaBox">${formulaDynamics}</div>
      </section>

      <div class="row"><button class="primary" onclick="NFUI.backToEnd()">返回结算</button><button onclick="NFUI.home()">返回主菜单</button></div>
    </div>`;
  };
})();