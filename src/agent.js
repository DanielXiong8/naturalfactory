/* 自然工厂 · 环境 Agent（规则解析 + 预览/注入）
 * 目标：自然语言 -> 结构化事件 -> 预览 -> 确认 -> 注入
 */
(function () {
  const NF = (window.NF = window.NF || {});

  const REGION_WORDS = [
    { words: ["北原"], ids: [0] }, { words: ["北岭"], ids: [1] }, { words: ["北泽"], ids: [2] }, { words: ["北林"], ids: [3] },
    { words: ["西丘"], ids: [4] }, { words: ["中央"], ids: [5, 6] }, { words: ["东谷"], ids: [6] }, { words: ["东岸"], ids: [7] },
    { words: ["南沙"], ids: [8] }, { words: ["南野"], ids: [9] }, { words: ["南湖"], ids: [10] }, { words: ["南湾"], ids: [11] }
  ];

  function regionIdsFrom(text) {
    const out = new Set();
    for (const r of REGION_WORDS) for (const w of r.words) if (text.includes(w)) r.ids.forEach(i => out.add(i));
    if (text.includes("北")) [0, 1, 2, 3].forEach(i => out.add(i));
    if (text.includes("南")) [8, 9, 10, 11].forEach(i => out.add(i));
    if (text.includes("东")) [3, 7, 11].forEach(i => out.add(i));
    if (text.includes("西")) [0, 4, 8].forEach(i => out.add(i));
    if (text.includes("中")) [5, 6].forEach(i => out.add(i));
    if (/全部|所有|全区|全图|整个/.test(text)) for (let i = 0; i < 12; i++) out.add(i);
    return Array.from(out);
  }

  function num(text, re, def) {
    const m = text.match(re);
    if (!m) return def;
    const v = parseFloat(m[1]);
    return isNaN(v) ? def : v;
  }

  function duration(text) {
    return Math.round(num(text, /(\d+)\s*(?:tick|回合|代|天)/i, 50));
  }

  function intensity(text, def) {
    let v = num(text, /(\d+(?:\.\d+)?)\s*%/, NaN);
    if (!isNaN(v)) return NF.clamp(v / 100, 0, 1);
    v = num(text, /(0?\.\d+)/, NaN);
    if (!isNaN(v)) return NF.clamp(v, 0, 1);
    return def;
  }

  function regionLabel(ids) {
    if (ids.length >= 12) return "全图";
    return ids.map(i => NF.REGION_NAMES[i]).join("、");
  }

  NF.agentPrompt = "试试：北方干旱 50 tick / 东区关闭走廊 30 tick / 在南区投放物种 B / 西区启动保护区 / 把资源向中央聚集";

  NF.parseCommand = function (raw) {
    const text = String(raw || "").trim();
    if (!text) return { ok: false, clarify: "请先输入一句环境变化。", raw: text };
    const ids = regionIdsFrom(text);
    const dur = duration(text);
    const inten = intensity(text, 0.5);

    if (/毒|投毒|下毒/.test(text)) {
      let target = null;
      if (/A|甲|物种A/.test(text) && /B|乙|物种B/.test(text)) target = "both";
      else if (/B|乙|物种B|对方|对手/.test(text)) target = "B";
      else if (/A|甲|物种A|自己/.test(text)) target = "A";
      if (!target) return { ok: false, clarify: "投毒目标不明确：对 A、B，还是两者？", raw: text };
      if (!ids.length) return { ok: false, clarify: "投毒区域不明确：北/南/东/西/中，还是全图？", raw: text };
      return { ok: true, raw: text, event: { type: "poison", target, regionIds: ids, regionLabel: regionLabel(ids), intensity: inten, duration: dur } };
    }

    if (/干旱|旱灾|降水减少|少雨|缺水/.test(text)) {
      if (!ids.length) return { ok: false, clarify: "干旱区域不明确：北/南/东/西/中，还是全图？", raw: text };
      // 规则冻结（2026-12-15）：干旱再生系数固定 ×0.45（NF.DROUGHT_REGEN），语句里的“减半/减少”等只作定性描述
      const regen = NF.DROUGHT_REGEN;
      return { ok: true, raw: text, event: { type: "drought", regionIds: ids, regionLabel: regionLabel(ids), regen, duration: dur } };
    }

    if (/关闭|封路|隔离|走廊|封锁/.test(text)) {
      if (!ids.length) return { ok: false, clarify: "关闭走廊的区域不明确：北/南/东/西/中，还是全图？", raw: text };
      return { ok: true, raw: text, event: { type: "close_corridor", regionIds: ids, regionLabel: regionLabel(ids), permeability: 0.2, duration: dur } };
    }

    if (/(投放|引入|释放|加入).*(B|乙|物种B|竞争者)/.test(text) || /(B|乙|物种B).*(投放|引入|释放)/.test(text)) {
      if (!ids.length) return { ok: false, clarify: "投放 B 的区域不明确：北/南/东/西/中，还是全图？", raw: text };
      const amount = /(\d+(?:\.\d+)?)\s*%/.test(text) ? NF.clamp(intensity(text, 0.2), 0.05, 0.6) : 0.2;
      return { ok: true, raw: text, event: { type: "introduce_B", regionIds: ids, regionLabel: regionLabel(ids), amount, duration: 0 } };
    }

    if (/保护区|保护|稳定度|加固/.test(text)) {
      if (!ids.length) return { ok: false, clarify: "保护区的区域不明确：北/南/东/西/中，还是全图？", raw: text };
      const st = /(\d+)\s*%/.test(text) ? NF.clamp(intensity(text, 0.2), 0.05, 0.5) : 0.2;
      return { ok: true, raw: text, event: { type: "protect", regionIds: ids, regionLabel: regionLabel(ids), stability: st, duration: 0 } };
    }

    if (/清除|净化|消灭|减少|削减/.test(text) && /(A|甲|物种A)/.test(text)) {
      if (!ids.length) return { ok: false, clarify: "清除 A 的区域不明确：北/南/东/西/中，还是全图？", raw: text };
      const fraction = /(\d+)\s*%/.test(text) ? NF.clamp(intensity(text, 0.25), 0.05, 0.6) : 0.25;
      return { ok: true, raw: text, event: { type: "cull", target: "A", regionIds: ids, regionLabel: regionLabel(ids), fraction, duration: 0 } };
    }

    if (/资源/.test(text) && /(中央|中心|聚集|集中|改道|均匀)/.test(text)) {
      const pattern = /(中央|中心|聚集|集中|改道)/.test(text) ? "center" : "uniform";
      const strength = /(\d+)\s*%/.test(text) ? NF.clamp(intensity(text, 0.7), 0.2, 1) : 0.7;
      return { ok: true, raw: text, event: { type: "resource_shift", pattern, strength, regionIds: ids, regionLabel: regionLabel(ids), duration: 0 } };
    }

    if (/升温|变热|降温|变冷|温度|气候/.test(text)) {
      if (!ids.length) return { ok: false, clarify: "气候变化的区域不明确：北/南/东/西/中，还是全图？", raw: text };
      const climate = /(升温|变热|热)/.test(text) ? "hot" : "cold";
      return { ok: true, raw: text, event: { type: "climate", regionIds: ids, regionLabel: regionLabel(ids), climate, adaptCost: 1.2, duration: dur } };
    }

    if (/共享|合作|共生|互惠/.test(text)) {
      if (!ids.length) return { ok: false, clarify: "合作区域不明确：北/南/东/西/中，还是全图？", raw: text };
      return { ok: true, raw: text, event: { type: "cooperation", regionIds: ids, regionLabel: regionLabel(ids), benefit: 0.2, cost: 0.1, duration: dur } };
    }

    return { ok: false, clarify: "我没听懂。可以换成：干旱 / 关闭走廊 / 投放 B / 保护区 / 清除 A / 资源向中央 / 升温 / 合作 / 投毒。", raw: text };
  };

  NF.applyAgentEvent = function (sim, ev) {
    if (!ev) return;
    switch (ev.type) {
      case "drought": NF.applyDrought(sim, ev.regionIds, ev.duration); break;
      case "close_corridor": NF.applyClose(sim, ev.regionIds, ev.duration); break;
      case "introduce_B": NF.applyIntroduceB(sim, ev.regionIds, ev.amount); break;
      case "protect": NF.applyProtect(sim, ev.regionIds, ev.stability); break;
      case "cull": NF.applyCull(sim, ev.regionIds, ev.fraction); break;
      case "resource_shift": NF.applyResourceShift(sim, ev.pattern, ev.strength); break;
      case "poison":
        if (ev.target === "A" || ev.target === "both") NF.applyPoison(sim, "A", ev.regionIds, ev.intensity);
        if (ev.target === "B" || ev.target === "both") NF.applyPoison(sim, "B", ev.regionIds, ev.intensity);
        break;
      case "cooperation": NF.applyCooperation(sim, ev.regionIds, ev.benefit, ev.duration); break;
      case "climate":
        for (const id of ev.regionIds) sim.regions[id].climate = ev.climate;
        NF.pushNews(sim, "【环境】" + ev.regionLabel + " 气候转为 " + (NF.CLIMATE_CN[ev.climate] || ev.climate) + "。");
        break;
      default:
        NF.pushNews(sim, "【Agent】未识别事件：" + ev.type);
    }
    sim.trace.push({ tick: sim.tick, raw: ev.raw || "", event: ev });
    if (sim.trace.length > 50) sim.trace.shift();
  };

})();