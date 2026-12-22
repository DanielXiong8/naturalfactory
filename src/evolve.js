/* 自然工厂 · 进化树 / EP */
(function () {
  const NF = (window.NF = window.NF || {});

  NF.TREES = [
    {
      id: "spread", name: "扩散", color: "#4ec9b0",
      desc: "提高定殖与跨区传播。",
      nodes: [
        { id: "s1a", tier: 1, name: "风媒", cost: 5, desc: "定殖力提高 12%，扩散能力提高 12%", effects: { colon: 0.12, spread: 0.12 } },
        { id: "s1b", tier: 1, name: "水媒", cost: 5, desc: "定殖力提高 10%，跨区传播提高 15%", effects: { colon: 0.10, spread: 0.15 } },
        { id: "s2a", tier: 2, name: "气流上升", cost: 10, req: "s1a", desc: "定殖力提高 18%，扩散能力提高 15%", effects: { colon: 0.18, spread: 0.15 } },
        { id: "s2b", tier: 2, name: "水流网络", cost: 10, req: "s1b", desc: "定殖力提高 15%，扩散能力提高 20%", effects: { colon: 0.15, spread: 0.20 } },
        { id: "s3a", tier: 3, name: "全球走廊", cost: 20, req: "s2a", desc: "定殖力提高 25%，扩散能力提高 20%", effects: { colon: 0.25, spread: 0.20 } },
        { id: "s3b", tier: 3, name: "动物携带", cost: 20, req: "s2b", desc: "定殖力提高 20%，扩散能力提高 28%", effects: { colon: 0.20, spread: 0.28 } }
      ]
    },
    {
      id: "compete", name: "竞争", color: "#f2c14e",
      desc: "提高竞争压力与资源消耗。",
      nodes: [
        { id: "c1a", tier: 1, name: "资源效率", cost: 5, desc: "资源消耗降低 10%，定殖力提高 5%", effects: { cons: -0.10, colon: 0.05 } },
        { id: "c1b", tier: 1, name: "毒素", cost: 6, desc: "竞争压力提高 18%", effects: { comp: 0.18 } },
        { id: "c2a", tier: 2, name: "深度开采", cost: 10, req: "c1a", desc: "资源消耗提高 20%，竞争压力提高 8%", effects: { cons: 0.20, comp: 0.08 } },
        { id: "c2b", tier: 2, name: "抑制素", cost: 10, req: "c1b", desc: "竞争压力提高 22%，物种 A 对物种 B 的压制提高 10%", effects: { comp: 0.22, suppressB: 0.10 } },
        { id: "c3a", tier: 3, name: "排斥", cost: 20, req: "c2a", desc: "竞争压力提高 30%，资源消耗提高 10%", effects: { comp: 0.30, cons: 0.10 } },
        { id: "c3b", tier: 3, name: "生态位扩张", cost: 20, req: "c2b", desc: "竞争压力提高 25%，定殖力提高 10%", effects: { comp: 0.25, colon: 0.10 } }
      ]
    },
    {
      id: "adapt", name: "适应", color: "#b58cff",
      desc: "抗清除、降稳定度、适应气候。",
      nodes: [
        { id: "a1a", tier: 1, name: "耐寒", cost: 5, desc: "寒冷地区的定殖力提高 20%，抗逆能力提高 8%", effects: { cold: 0.20, resist: 0.08 } },
        { id: "a1b", tier: 1, name: "耐热", cost: 5, desc: "炎热地区的定殖力提高 20%，抗逆能力提高 8%", effects: { hot: 0.20, resist: 0.08 } },
        { id: "a2a", tier: 2, name: "抗毒", cost: 10, req: "a1a", desc: "清除效果降低 30%，抗逆能力提高 12%", effects: { cullResist: 0.30, resist: 0.12 } },
        { id: "a2b", tier: 2, name: "抗逆", cost: 10, req: "a1b", desc: "稳定度上涨速度降低 15%，抗逆能力提高 15%", effects: { stabilityResist: 0.15, resist: 0.15 } },
        { id: "a3a", tier: 3, name: "生态稳态", cost: 20, req: "a2a", desc: "稳定度自然回落加快，死亡降低 20%", effects: { stabilityResist: 0.20, resist: 0.20, mortality: -0.20 } },
        { id: "a3b", tier: 3, name: "耐旱", cost: 20, req: "a2b", desc: "干旱地区的定殖力提高 25%，抗逆能力提高 12%", effects: { arid: 0.25, resist: 0.12 } }
      ]
    }
  ];

  NF.NODE_BY_ID = {};
  for (const tree of NF.TREES) for (const node of tree.nodes) NF.NODE_BY_ID[node.id] = node;

  NF.baseStats = function () {
    return { colon: 1, comp: 1, cons: 1, spread: 1, resist: 0, suppressB: 0, cullResist: 0, stabilityResist: 0, mortality: 0, cold: 0, hot: 0, arid: 0 };
  };

  NF.nodeCost = function (sim, side, node) {
    const ev = side === "A" ? sim.evolvedA : sim.evolvedB;
    return node.cost + ev.size;
  };

  NF.recalc = function (sim, side) {
    const ev = side === "A" ? sim.evolvedA : sim.evolvedB;
    const st = NF.baseStats();
    for (const id of ev) {
      const node = NF.NODE_BY_ID[id];
      if (!node) continue;
      for (const k in node.effects) st[k] = (st[k] || 0) + node.effects[k];
    }
    st.colon = NF.clamp(st.colon, 0.3, 3);
    st.comp = NF.clamp(st.comp, 0.3, 3);
    st.cons = NF.clamp(st.cons, 0.2, 3);
    st.spread = NF.clamp(st.spread, 0.3, 3);
    st.resist = NF.clamp(st.resist, 0, 1.5);
    if (side === "A") sim.statsA = st; else sim.statsB = st;
  };

  NF.canEvolve = function (sim, side, id) {
    const node = NF.NODE_BY_ID[id];
    if (!node) return { ok: false, why: "未知节点" };
    const ev = side === "A" ? sim.evolvedA : sim.evolvedB;
    if (ev.has(id)) return { ok: false, why: "已进化" };
    if (node.req && !ev.has(node.req)) return { ok: false, why: "需要先点 " + NF.NODE_BY_ID[node.req].name };
    const cost = NF.nodeCost(sim, side, node);
    const ep = side === "A" ? sim.epA : sim.epB;
    if (ep < cost) return { ok: false, why: "EP 不足（需要 " + cost + "）" };
    return { ok: true, cost };
  };

  NF.canDevolve = function (sim, side, id) {
    const ev = side === "A" ? sim.evolvedA : sim.evolvedB;
    if (!ev.has(id)) return { ok: false, why: "未进化" };
    for (const other of ev) {
      const n = NF.NODE_BY_ID[other];
      if (n && n.req === id) return { ok: false, why: "先退化后续节点" };
    }
    return { ok: true };
  };

  NF.evolveNode = function (sim, side, id, silent) {
    const chk = NF.canEvolve(sim, side, id);
    if (!chk.ok) return chk;
    const ev = side === "A" ? sim.evolvedA : sim.evolvedB;
    ev.add(id);
    if (side === "A") sim.epA -= chk.cost; else sim.epB -= chk.cost;
    NF.recalc(sim, side);
    if (sim.evoLog) sim.evoLog.push({ tick: sim.tick, side, nodeId: id, action: "evolve", name: NF.NODE_BY_ID[id].name, cost: chk.cost });
    if (!silent && side === "A") {
      const n = NF.NODE_BY_ID[id];
      NF.pushNews(sim, "【进化】物种 A 进化出了「" + n.name + "」：" + n.desc + "。");
    }
    return { ok: true, cost: chk.cost };
  };

  NF.devolveNode = function (sim, side, id) {
    const chk = NF.canDevolve(sim, side, id);
    if (!chk.ok) return chk;
    const node = NF.NODE_BY_ID[id];
    const ev = side === "A" ? sim.evolvedA : sim.evolvedB;
    ev.delete(id);
    const refund = Math.floor((node.cost + Math.max(0, ev.size)) * 0.5);
    if (side === "A") sim.epA += refund; else sim.epB += refund;
    NF.recalc(sim, side);
    if (sim.evoLog) sim.evoLog.push({ tick: sim.tick, side, nodeId: id, action: "devolve", name: node.name, refund });
    if (side === "A") NF.pushNews(sim, "【退化】物种 A 退化了「" + node.name + "」，返还 " + refund + " 点进化点（EP）。");
    return { ok: true, refund };
  };

})();