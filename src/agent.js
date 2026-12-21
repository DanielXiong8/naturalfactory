/* 自然工厂 · 环境 Agent（规则解析 + 预览/注入）
 * 目标：自然语言 -> 结构化事件 -> 预览 -> 确认 -> 注入
 */
(function () {
  const NF = (window.NF = window.NF || {});

  // 真实世界地区名 + 国家/城市/港口名（按 12 个地区分组；长名优先）
  const REGION_WORDS = [
    { words: ["北美洲", "北美", "美国", "加拿大", "墨西哥", "纽约", "洛杉矶", "纽约港", "洛杉矶港"], ids: [0] },
    { words: ["欧洲", "英国", "法国", "德国", "意大利", "西班牙", "伦敦", "巴黎", "鹿特丹", "鹿特丹港", "汉堡港"], ids: [1] },
    { words: ["北亚", "俄罗斯", "中亚", "莫斯科", "新西伯利亚", "海参崴", "海参崴港", "圣彼得堡港"], ids: [2] },
    { words: ["东亚", "中国", "日本", "韩国", "东京", "北京", "上海", "上海港", "东京港"], ids: [3] },
    { words: ["西亚", "中东", "土耳其", "伊朗", "沙特", "以色列", "迪拜", "迪拜港", "伊斯坦布尔港", "利雅得"], ids: [4] },
    { words: ["非洲", "埃及", "尼日利亚", "肯尼亚", "埃塞俄比亚", "开罗", "拉各斯", "亚历山大港", "拉各斯港"], ids: [5] },
    { words: ["南亚", "印度", "巴基斯坦", "孟加拉", "斯里兰卡", "孟买", "德里", "孟买港", "科伦坡港"], ids: [6] },
    { words: ["东南亚", "泰国", "越南", "缅甸", "老挝", "柬埔寨", "新加坡", "曼谷", "新加坡港", "曼谷港"], ids: [7] },
    { words: ["南美洲", "南美", "巴西", "阿根廷", "智利", "秘鲁", "哥伦比亚", "圣保罗", "布宜诺斯艾利斯", "桑托斯港", "布宜诺斯艾利斯港"], ids: [8] },
    { words: ["非洲南部", "南非", "纳米比亚", "博茨瓦纳", "开普敦", "约翰内斯堡", "开普敦港", "德班港"], ids: [9] },
    { words: ["南洋群岛", "印度尼西亚", "印尼", "菲律宾", "巴布亚新几内亚", "雅加达", "马尼拉", "雅加达港", "马尼拉港"], ids: [10] },
    { words: ["大洋洲", "澳大利亚", "新西兰", "悉尼", "墨尔本", "悉尼港", "墨尔本港"], ids: [11] }
  ];

  function regionIdsFrom(text) {
    const out = new Set();
    for (const r of REGION_WORDS) for (const w of r.words) {
      if (w === "非洲" && text.includes("非洲南部")) continue;
      if (w === "南亚" && text.includes("东南亚")) continue;
      if (text.includes(w)) r.ids.forEach(i => out.add(i));
    }
    // 没有命中具体地名时，才按方位词（北/南/东/西/中）粗选地区
    if (!out.size) {
      if (text.includes("北")) [0, 1, 2, 3].forEach(i => out.add(i));
      if (text.includes("南")) [8, 9, 10, 11].forEach(i => out.add(i));
      if (text.includes("东")) [3, 7, 11].forEach(i => out.add(i));
      if (text.includes("西")) [0, 4, 8].forEach(i => out.add(i));
      if (text.includes("中")) out.add(5);
    }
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

  NF.agentPrompt = "试试：开放纽约机场 60 天 / 上海港开放 60 天 / 纽约封城 20 天 / 南亚季风爆发 30 天 / 北方干旱 50 天";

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

    if (/(开放|开启|开通|启用).*(港口|口岸|码头|港)|(港口|口岸|码头|港).*(开放|开启|开通|启用)/.test(text)) {
      if (!ids.length) return { ok: false, clarify: "开放港口的区域不明确：可写港口名（如上海港）或地区名。", raw: text };
      return { ok: true, raw: text, event: { type: "port", regionIds: ids, regionLabel: regionLabel(ids), duration: dur } };
    }

    if (/(关闭|封闭|停运).*(港口|口岸|码头|港)|(港口|口岸|码头|港).*(关闭|封闭|停运)/.test(text)) {
      if (!ids.length) return { ok: false, clarify: "关闭港口的区域不明确：可写港口名（如鹿特丹港）或地区名。", raw: text };
      return { ok: true, raw: text, event: { type: "close_port", regionIds: ids, regionLabel: regionLabel(ids), duration: dur } };
    }

    if (/风暴|台风|飓风/.test(text)) {
      if (!ids.length) return { ok: false, clarify: "风暴影响的区域不明确：可写城市名（如纽约）或地区名。", raw: text };
      return { ok: true, raw: text, event: { type: "storm", regionIds: ids, regionLabel: regionLabel(ids), duration: dur } };
    }

    if (/季风/.test(text)) {
      if (!ids.length) return { ok: false, clarify: "季风影响的区域不明确：可写地区名（如南亚、东南亚）或城市名。", raw: text };
      return { ok: true, raw: text, event: { type: "monsoon", regionIds: ids, regionLabel: regionLabel(ids), duration: dur } };
    }

    if (/(开放|开启|开通|恢复).*(机场)|(机场).*(开放|开启|开通|恢复)/.test(text)) {
      if (!ids.length) return { ok: false, clarify: "开放机场的区域不明确：可写机场名或城市名（如纽约、上海）。", raw: text };
      return { ok: true, raw: text, event: { type: "airport", regionIds: ids, regionLabel: regionLabel(ids), duration: dur } };
    }

    if (/(关闭|停运|停航|暂停).*(机场)|(机场).*(关闭|停运|停航|暂停)/.test(text)) {
      if (!ids.length) return { ok: false, clarify: "关闭机场的区域不明确：可写机场名或城市名。", raw: text };
      return { ok: true, raw: text, event: { type: "close_airport", regionIds: ids, regionLabel: regionLabel(ids), duration: 0 } };
    }

    if (/宵禁|封城|居家令|封锁城镇|封锁城市/.test(text)) {
      if (!ids.length) return { ok: false, clarify: "封城/宵禁的区域不明确：可写城市名或地区名。", raw: text };
      return { ok: true, raw: text, event: { type: "lockdown", regionIds: ids, regionLabel: regionLabel(ids), duration: dur } };
    }

    if (/关闭|封路|隔离|走廊|封锁/.test(text)) {
      if (!ids.length) return { ok: false, clarify: "关闭走廊的区域不明确：北/南/东/西/中，还是全图？", raw: text };
      return { ok: true, raw: text, event: { type: "close_corridor", regionIds: ids, regionLabel: regionLabel(ids), permeability: 0.1, duration: dur } };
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
      const fraction = /(\d+)\s*%/.test(text) ? NF.clamp(intensity(text, 0.3), 0.05, 0.6) : 0.3;
      return { ok: true, raw: text, event: { type: "cull", target: "A", regionIds: ids, regionLabel: regionLabel(ids), fraction, duration: 0 } };
    }

    if (/资源/.test(text) && /(中央|中心|聚集|集中|改道|均匀)/.test(text)) {
      const pattern = /(中央|中心|聚集|集中|改道)/.test(text) ? "center" : "uniform";
      const strength = /(\d+)\s*%/.test(text) ? NF.clamp(intensity(text, 0.8), 0.2, 1) : 0.8;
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

    return { ok: false, clarify: "我没听懂。可以换成：开放港口 / 关闭港口 / 开放机场 / 封城 / 风暴 / 季风 / 干旱 / 关闭走廊 / 投放 B / 保护区 / 清除 A / 资源向中央 / 升温 / 合作 / 投毒。", raw: text };
  };

  NF.applyAgentEvent = function (sim, ev) {
    if (!ev) return;
    switch (ev.type) {
      case "drought": NF.applyDrought(sim, ev.regionIds, ev.duration); break;
      case "port": NF.applyPort(sim, ev.regionIds, ev.duration); break;
      case "close_port": NF.applyClosePort(sim, ev.regionIds, ev.duration); break;
      case "storm": NF.applyStorm(sim, ev.regionIds, ev.duration); break;
      case "monsoon": NF.applyMonsoon(sim, ev.regionIds, ev.duration); break;
      case "airport": NF.applyAirport(sim, ev.regionIds, ev.duration); break;
      case "close_airport":
        for (const id of ev.regionIds) sim.regions[id].airport = 0;
        NF.pushNews(sim, "【机场】" + ev.regionIds.map(i => sim.regions[i].airportName).join("、") + "已经关闭，空运航线停止，跨洲扩散随之中断。", ev.regionIds, "limit");
        break;
      case "lockdown": NF.applyLockdown(sim, ev.regionIds, ev.duration); break;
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
        NF.pushNews(sim, "【环境】" + ev.regionLabel + "的气候转为" + (NF.CLIMATE_CN[ev.climate] || ev.climate) + "，之后会按照该地区的气候和两个物种的适应属性重新计算生长。", ev.regionIds);
        break;
      default:
        NF.pushNews(sim, "【Agent】无法识别这个事件：" + ev.type);
    }
    sim.trace.push({ tick: sim.tick, raw: ev.raw || "", event: ev });
    if (sim.trace.length > 50) sim.trace.shift();
  };

})();
