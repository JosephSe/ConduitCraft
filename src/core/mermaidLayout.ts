import { expandStageToFit, placedNodeSize, type AutoLayoutOptions, type LayoutDirection, type LayoutSpacing } from './layout';
import type { DiagramDocument, DiagramFrame, DiagramNode, DiagramZone, NodeKind, StreamTone } from '../types';
import { frameAndDescendantIds, frameAround, frameAtCentre, notesInFrames } from './frameOps';

export interface SmartLayoutResult {
  components: number;
  frames: number;
  zones: number;
}

export interface LayoutSubgraph {
  id: string;
  title: string;
  nodeIds: string[];
  parent?: LayoutSubgraph;
  direction?: 'LR' | 'TD';
}

interface Item {
  k: string;
  w: number;
  h: number;
  d: number;
  kind?: NodeKind;
  entry?: number;
  ext?: number;
  mv: (x: number, y: number) => void;
}

interface Edge {
  from: string;
  to: string;
  label?: string;
  tone?: StreamTone;
  route?: string;
}

interface INode {
  k: string;
  it?: Item;
  m: number;
  c: number;
  dum: boolean;
  d: number;
  ext?: number;
  pri: number;
  sub: number;
  ch: number;
  r: number;
  y: number;
}

const snap = (v: number): number => Math.round(v / 16) * 16;
const mapOf = <T>(keys: string[], v: () => T) => new Map(keys.map((k) => [k, v()]));
const arrMap = <T>(keys: string[]) => mapOf<T[]>(keys, () => []);
const YES_RE = /^(yes|true|ok|pass|valid|allow|allowed|success|approve|approved|accept|hit|match|continue|next|primary)\b/i;
const NO_RE = /^(no|false|fail|failed|error|err|reject|rejected|deny|denied|invalid|miss|timeout|cancel|abort|retry|fallback|exception)\b/i;
const START_TITLE_RE = /^(start|begin|entry|intake|application\b)|\b(start|begin|received|submitted|initiated|triggered)\b/i;

function nodeEntryTier(node: DiagramNode, inDeg: number, outDeg: number): number {
  if (inDeg > 0 || outDeg === 0) return 2;
  if (node.kind === 'store' || node.shape === 'bucket') return 3;
  if (node.shape === 'pill' || node.shape === 'circle' || node.kind === 'actor' || node.kind === 'client' || node.kind === 'scheduler') return 0;
  const title = node.title.replace(/<[^>]+>/g, ' ').trim();
  return START_TITLE_RE.test(title) ? 1 : 2;
}

function computeNodeEntries(doc: DiagramDocument): Map<string, number> {
  const ids = new Set(doc.nodes.map((n) => n.id));
  const inDeg = new Map<string, number>();
  const outDeg = new Map<string, number>();
  for (const e of doc.edges) {
    if (e.from === e.to || e.route === 'under' || !ids.has(e.from) || !ids.has(e.to)) continue;
    outDeg.set(e.from, (outDeg.get(e.from) ?? 0) + 1);
    inDeg.set(e.to, (inDeg.get(e.to) ?? 0) + 1);
  }
  return new Map(doc.nodes.map((n) => [n.id, nodeEntryTier(n, inDeg.get(n.id) ?? 0, outDeg.get(n.id) ?? 0)]));
}

function packPava(items: INode[], desired: number[], gap: number): number[] {
  const m = items.length;
  if (m <= 1) return m === 1 ? [desired[0]] : [];
  const shifts = [0];
  for (let i = 1; i < m; i++) {
    shifts.push(shifts[i - 1] + (items[i - 1].c + items[i].c) / 2 + (items[i - 1].dum || items[i].dum ? Math.min(gap, 24) : gap));
  }
  const sSum: number[] = [], sCnt: number[] = [];
  for (let i = 0; i < m; i++) {
    sSum.push(desired[i] - shifts[i]); sCnt.push(1);
    while (sSum.length >= 2) {
      const k = sSum.length - 1;
      if (sSum[k - 1] / sCnt[k - 1] > sSum[k] / sCnt[k]) {
        sSum[k - 1] += sSum[k]; sCnt[k - 1] += sCnt[k]; sSum.pop(); sCnt.pop();
      } else break;
    }
  }
  const out: number[] = [];
  for (let i = 0, idx = 0; i < sSum.length; i++) {
    const u = sSum[i] / sCnt[i];
    for (let j = 0; j < sCnt[i]; j++) out.push(u + shifts[idx++]);
  }
  return out;
}

function pairCross(up: INode[], lo: INode[], adjDown: Map<string, string[]>): number {
  const pos = new Map(lo.map((n, i) => [n.k, i]));
  const targets: number[] = [];
  for (const u of up) {
    const list = (adjDown.get(u.k) ?? []).map((k) => pos.get(k)).filter((p): p is number => p !== undefined).sort((a, b) => a - b);
    for (const p of list) targets.push(p);
  }
  let c = 0;
  for (let i = 0; i < targets.length; i++) for (let j = i + 1; j < targets.length; j++) if (targets[i] > targets[j]) c++;
  return c;
}

function buildDag(keys: string[], edges: Edge[], itemMap: Map<string, Item>) {
  const keySet = new Set(keys);
  const startTier = keys.length ? Math.min(...keys.map((k) => itemMap.get(k)!.entry ?? 2)) : 2;
  const isPrimary = (k: string) => startTier <= 1 && (itemMap.get(k)!.entry ?? 2) === startTier;
  const primIn = mapOf(keys, () => 0);
  const primOut = arrMap<Edge>(keys);
  const sec: Edge[] = [];
  for (const e of edges) {
    if (e.from === e.to || !keySet.has(e.from) || !keySet.has(e.to)) continue;
    if (isPrimary(e.to) && !isPrimary(e.from)) continue;
    if (e.tone === 'rose' || e.route === 'under') sec.push(e);
    else { primOut.get(e.from)!.push(e); primIn.set(e.to, primIn.get(e.to)! + 1); }
  }
  const roots = [...keys].sort((a, b) => {
    const pa = isPrimary(a) ? 0 : 1, pb = isPrimary(b) ? 0 : 1;
    if (pa !== pb) return pa - pb;
    const za = primIn.get(a) ? 1 : 0, zb = primIn.get(b) ? 1 : 0;
    if (za !== zb) return za - zb;
    const ea = itemMap.get(a)!.entry ?? 2, eb = itemMap.get(b)!.entry ?? 2;
    const d = za ? (primIn.get(a)! - primOut.get(a)!.length) - (primIn.get(b)! - primOut.get(b)!.length) : ea - eb;
    return d || itemMap.get(a)!.d - itemMap.get(b)!.d;
  });

  const vis = new Set<string>(), act = new Set<string>();
  const dagEdges: Edge[] = [], dagOut = arrMap<Edge>(keys), dagIn = arrMap<Edge>(keys);
  const add = (e: Edge) => { dagEdges.push(e); dagOut.get(e.from)!.push(e); dagIn.get(e.to)!.push(e); };
  const dfs = (u: string) => {
    vis.add(u); act.add(u);
    for (const e of primOut.get(u)!) if (!act.has(e.to)) { add(e); if (!vis.has(e.to)) dfs(e.to); }
    act.delete(u);
  };
  for (const k of roots) if (!vis.has(k)) dfs(k);

  const canReach = (start: string, target: string) => {
    const seen = new Set([start]);
    for (const st = [start]; st.length; ) {
      const cur = st.pop()!;
      if (cur === target) return true;
      for (const e of dagOut.get(cur)!) if (!seen.has(e.to)) { seen.add(e.to); st.push(e.to); }
    }
    return false;
  };
  for (const e of sec) if (e.route !== 'under' && !(isPrimary(e.to) && !isPrimary(e.from)) && !canReach(e.to, e.from)) add(e);
  return [dagEdges, dagOut, dagIn] as const;
}

function topoRank(keys: string[], dagOut: Map<string, Edge[]>, dagIn: Map<string, Edge[]>) {
  const indeg = mapOf(keys, () => 0), rank = mapOf(keys, () => 0);
  for (const k of keys) indeg.set(k, dagIn.get(k)!.length);
  const topo: string[] = [], q = keys.filter((k) => !indeg.get(k));
  while (q.length) {
    const u = q.shift()!, r = rank.get(u)!;
    topo.push(u);
    for (const e of dagOut.get(u)!) {
      if (rank.get(e.to)! < r + 1) rank.set(e.to, r + 1);
      const next = indeg.get(e.to)! - 1;
      indeg.set(e.to, next);
      if (!next) q.push(e.to);
    }
  }
  for (const k of keys) if (!topo.includes(k)) topo.push(k);
  return [topo, rank] as const;
}

function boxSpan(ns: DiagramNode[]): [number, number, number, number] {
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const n of ns) {
    if (n.x < x0) x0 = n.x;
    if (n.y < y0) y0 = n.y;
    if (n.x + n.width > x1) x1 = n.x + n.width;
    if (n.y + n.height > y1) y1 = n.y + n.height;
  }
  return [x0, y0, x1, y1];
}

function layoutComp(
  compItems: Item[],
  compEdges: Edge[],
  dir: 'LR' | 'TD',
  lGap: number,
  nGap: number,
  main0: number,
  centerLine: number | undefined,
  minCross: number | undefined,
  pinLR: boolean,
  expLbl: boolean,
  blocked?: Set<string>,
) {
  const itemMap = new Map(compItems.map((it) => [it.k, it]));
  const keys = compItems.map((it) => it.k);
  const startTier = compItems.length ? Math.min(...compItems.map((it) => it.entry ?? 2)) : 2;
  const isPrimary = (k: string) => startTier <= 1 && (itemMap.get(k)!.entry ?? 2) === startTier;
  const [dagEdges, dagOut, dagIn] = buildDag(keys, compEdges, itemMap);
  const [topo, rank] = topoRank(keys, dagOut, dagIn);

  const pinned = new Map<string, string>();
  if (pinLR && dir === 'LR') {
    for (const it of compItems) {
      if (!isPrimary(it.k) && (it.kind === 'actor' || it.kind === 'scheduler') && !compEdges.some((e) => e.to === it.k)) {
        const outs = compEdges.filter((e) => e.from === it.k);
        if (outs.length === 1 && (rank.get(outs[0].to) ?? 0) >= 2) pinned.set(it.k, outs[0].to);
      }
    }
  }

  const protRanks = new Set<number>();
  if (blocked) for (const id of blocked) if (rank.has(id)) protRanks.add(rank.get(id)!);
  const feeders = new Set<string>();
  for (const u of topo) {
    if (pinned.has(u) || isPrimary(u)) continue;
    const outs = dagOut.get(u)!.filter((e) => !pinned.has(e.to));
    const ins = dagIn.get(u)!.filter((e) => !pinned.has(e.from));
    if (outs.length && (!ins.length || ins.every((e) => feeders.has(e.from) && dagOut.get(e.from)!.length === 1))) feeders.add(u);
  }
  for (let i = topo.length - 1; i >= 0; i--) {
    const u = topo[i];
    if (!feeders.has(u)) continue;
    const outs = dagOut.get(u)!.filter((e) => !pinned.has(e.to));
    if (!outs.length) continue;
    const tr = Math.min(...outs.map((e) => rank.get(e.to)!)) - 1;
    if ((!blocked || dir !== 'LR' || blocked.has(u) || !protRanks.has(tr)) && tr > rank.get(u)!) rank.set(u, tr);
  }

  const subD = mapOf(keys, () => 0), chD = mapOf(keys, () => 0);
  for (let i = topo.length - 1; i >= 0; i--) subD.set(topo[i], Math.max(0, ...dagOut.get(topo[i])!.map((e) => 1 + subD.get(e.to)!)));
  for (const u of topo) if (!pinned.has(u)) for (const e of dagOut.get(u)!) chD.set(e.to, Math.max(chD.get(e.to)!, chD.get(u)! + 1));

  const iMap = new Map<string, INode>();
  const active = compItems.filter((it) => !pinned.has(it.k));
  const rawMinR = active.length ? Math.min(...active.map((it) => rank.get(it.k)!)) : 0;
  if (active.some((it) => isPrimary(it.k) && rank.get(it.k) === rawMinR) && active.some((it) => !isPrimary(it.k) && rank.get(it.k) === rawMinR)) {
    for (const it of active) if (!isPrimary(it.k)) rank.set(it.k, rank.get(it.k)! + 1);
  }
  const minR = active.length ? Math.min(...active.map((it) => rank.get(it.k)!)) : 0;
  for (const it of active) {
    const r = rank.get(it.k)! - minR;
    rank.set(it.k, r);
    let pos = false, neg = false;
    for (const e of dagIn.get(it.k)!) {
      const lbl = e.label?.trim() ?? '';
      if (NO_RE.test(lbl) || e.tone === 'rose') neg = true;
      if (YES_RE.test(lbl) || e.tone === 'emerald') pos = true;
    }
    iMap.set(it.k, {
      k: it.k, it, m: dir === 'LR' ? it.w : it.h, c: dir === 'LR' ? it.h : it.w,
      dum: false, d: it.d, ext: it.ext, pri: pos && !neg ? -1 : neg && !pos ? 1 : 0,
      sub: subD.get(it.k)!, ch: chD.get(it.k)!, r, y: 0,
    });
  }

  const adjD = new Map<string, string[]>();
  const adjU = new Map<string, string[]>();
  const link = (u: string, v: string) => {
    (adjD.get(u) ?? adjD.set(u, []).get(u)!).push(v);
    (adjU.get(v) ?? adjU.set(v, []).get(v)!).push(u);
  };
  let dumId = 0;
  for (const e of dagEdges) {
    if (pinned.has(e.from) || pinned.has(e.to)) continue;
    const rF = rank.get(e.from)!;
    const rT = rank.get(e.to)!;
    if (rT <= rF) continue;
    const s = iMap.get(e.from)!;
    const d = iMap.get(e.to)!;
    let prev = e.from;
    for (let r = rF + 1; r < rT; r++) {
      const dk = `__d_${++dumId}`;
      iMap.set(dk, { k: dk, m: 0, c: 28, dum: true, d: s.d + dumId * 0.001, pri: d.pri, sub: Math.max(0, d.sub - (rT - r)), ch: s.ch + (r - rF), r, y: 0 });
      link(prev, dk);
      prev = dk;
    }
    link(prev, e.to);
  }

  const maxR = iMap.size ? Math.max(...[...iMap.values()].map((n) => n.r)) : 0;
  const layers: INode[][] = Array.from({ length: maxR + 1 }, () => []);
  for (const n of iMap.values()) layers[n.r].push(n);
  const cmpN = (a: INode, b: INode) => a.pri - b.pri || b.sub - a.sub || a.d - b.d;
  for (const L of layers) {
    const anyExt = L.some((n) => n.ext !== undefined);
    L.sort((a, b) => (anyExt && (a.ext ?? Infinity) !== (b.ext ?? Infinity) ? (a.ext ?? Infinity) - (b.ext ?? Infinity) : cmpN(a, b)));
  }

  const totalCross = () => layers.slice(0, -1).reduce((s, _, r) => s + pairCross(layers[r], layers[r + 1], adjD), 0);
  let bestOrder = layers.map((l) => [...l]);
  let bestCross = totalCross();
  const sweep = (r: number, refR: number, adj: Map<string, string[]>) => {
    const refO = new Map(layers[refR].map((n, i) => [n.k, i]));
    const curO = new Map(layers[r].map((n, i) => [n.k, i]));
    layers[r].sort((a, b) => {
      const score = (n: INode) => {
        const nb = (adj.get(n.k) ?? []).filter((k) => refO.has(k));
        return nb.length ? nb.reduce((s, k) => s + refO.get(k)!, 0) / nb.length : curO.get(n.k)!;
      };
      const d = score(a) - score(b);
      return Math.abs(d) > 1e-6 ? d : cmpN(a, b);
    });
    const L = layers[r];
    for (let g = 0, mv = true; L.length > 1 && g < L.length * 2 && mv; g++) {
      mv = false;
      for (let i = 0; i < L.length - 1; i++) {
        const cost = () => (r > 0 ? pairCross(layers[r - 1], L, adjD) : 0) + (r < maxR ? pairCross(L, layers[r + 1], adjD) : 0);
        const bef = cost();
        [L[i], L[i + 1]] = [L[i + 1], L[i]];
        if (cost() < bef) mv = true;
        else [L[i], L[i + 1]] = [L[i + 1], L[i]];
      }
    }
  };
  for (let pass = 0; pass < 3 && bestCross > 0; pass++) {
    for (let r = 1; r <= maxR && bestCross > 0; r++) {
      sweep(r, r - 1, adjU);
      const c = totalCross();
      if (c < bestCross) { bestCross = c; bestOrder = layers.map((l) => [...l]); }
    }
    for (let r = maxR - 1; r >= 0 && bestCross > 0; r--) {
      sweep(r, r + 1, adjD);
      const c = totalCross();
      if (c < bestCross) { bestCross = c; bestOrder = layers.map((l) => [...l]); }
    }
  }
  for (let r = 0; r <= maxR; r++) layers[r] = bestOrder[r];

  const baseC = centerLine ?? 0;
  for (const L of layers) {
    if (!L.length) continue;
    if (L.length === 1) { L[0].y = L[0].ext ?? baseC; continue; }
    const p = packPava(L, L.map((_, i) => i), nGap);
    const shift = baseC - (p[p.length - 1] + L[L.length - 1].c / 2 - (p[0] - L[0].c / 2)) / 2 - (p[0] - L[0].c / 2);
    L.forEach((n, i) => (n.y = p[i] + shift));
    if (L.some((n) => n.ext !== undefined)) {
      const pa = packPava(L, L.map((n, i) => n.ext ?? n.y + i * 0.01), nGap);
      L.forEach((n, i) => (n.y = pa[i]));
    }
  }

  const align = (r: number, prim: Map<string, string[]>, fb: Map<string, string[]>) => {
    const L = layers[r];
    if (!L.length) return;
    const avg = (keysList: string[] | undefined) => {
      const nbs = (keysList ?? []).map((k) => iMap.get(k)!).filter(Boolean);
      if (!nbs.length) return undefined;
      if (nbs.length === 1) return nbs[0].y;
      const maxCh = Math.max(...nbs.map((n) => n.ch + n.sub));
      let ws = 0, cs = 0;
      for (const nb of nbs) { const w = !nb.dum && nb.ch + nb.sub === maxCh ? 2.5 : 1; ws += w; cs += nb.y * w; }
      return cs / ws;
    };
    const p = packPava(L, L.map((n) => {
      const pA = avg(prim.get(n.k));
      if (pA !== undefined) return n.ext !== undefined ? pA * 0.75 + n.ext * 0.25 : pA;
      const fA = avg(fb.get(n.k));
      if (fA !== undefined) return n.ext !== undefined ? fA * 0.65 + n.ext * 0.35 : fA;
      return n.ext ?? n.y;
    }), nGap);
    L.forEach((n, i) => (n.y = p[i]));
  };
  for (let pass = 0; pass < 3; pass++) {
    for (let r = maxR - 1; r >= 0; r--) align(r, adjD, adjU);
    for (let r = 1; r <= maxR; r++) align(r, adjU, adjD);
  }
  if (layers.length > 1 && layers[0].length === 1) {
    align(0, adjD, adjU);
    for (let r = 1; r <= maxR; r++) align(r, adjU, adjD);
  }

  const reals = [...iMap.values()].filter((n) => !n.dum);
  if (reals.length && minCross !== undefined) {
    const minEdge = Math.min(...reals.map((n) => n.y - n.c / 2));
    if (minEdge < minCross || centerLine === undefined) {
      const d = minCross - minEdge + (minEdge < minCross ? 8 : 0);
      for (const n of iMap.values()) n.y += d;
    }
  }

  const pos = new Map<string, [number, number]>();
  let curM = main0;
  for (let r = 0; r <= maxR; r++) {
    const bm = Math.max(0, ...layers[r].filter((n) => !n.dum).map((n) => n.m));
    if (!bm) continue;
    for (const n of layers[r]) {
      if (n.dum || !n.it) continue;
      const [cw, ch] = [n.it.w, n.it.h];
      const cPos = snap(n.y - (dir === 'LR' ? ch : cw) / 2);
      const cVal = minCross !== undefined ? Math.max(minCross, cPos) : cPos;
      const mVal = snap(curM + (bm - (dir === 'LR' ? cw : ch)) / 2);
      pos.set(n.k, dir === 'LR' ? [mVal, cVal] : [cVal, mVal]);
    }
    let gap = lGap;
    if (expLbl && dir === 'LR' && r < maxR) {
      const lK = new Set(layers[r].filter((n) => !n.dum).map((n) => n.k));
      const rK = new Set(layers[r + 1].filter((n) => !n.dum).map((n) => n.k));
      for (const e of compEdges) {
        if (e.label && lK.has(e.from) && rK.has(e.to)) {
          const w = Math.max(88, Math.round(e.label.length * 7.6 + 26));
          if (w > gap) gap = Math.max(lGap, Math.min(lGap + 116, Math.ceil((w + 24) / 16) * 16));
        }
      }
    }
    curM += bm + gap;
  }

  for (const [ak, tk] of pinned) {
    const a = itemMap.get(ak)!, gp = pos.get(tk), g = itemMap.get(tk);
    if (gp && g) pos.set(ak, [snap(gp[0] + (g.w - a.w) / 2), Math.max(52, gp[1] - a.h - 44)]);
  }

  let l = Infinity, t = Infinity, r = -Infinity, b = -Infinity;
  for (const [k, [px, py]] of pos) {
    const it = itemMap.get(k)!;
    l = Math.min(l, px); t = Math.min(t, py); r = Math.max(r, px + it.w); b = Math.max(b, py + it.h);
  }
  return [pos, [l, t, r, b]] as const;
}

function layoutGraph(
  items: Item[],
  edges: Edge[],
  dir: 'LR' | 'TD',
  lGap: number,
  nGap: number,
  pad: [number, number, number, number],
  center?: number,
  minC?: number,
  pinLR = false,
  expLbl = false,
  blocked?: Set<string>,
) {
  if (!items.length) return [220, 120] as const;
  const [pL, pT, pR, pB] = pad;
  const itemMap = new Map(items.map((it) => [it.k, it]));
  const isolated: Item[] = [], conn = new Set<string>();
  const undir = arrMap<string>(items.map((i) => i.k)), indeg = mapOf(items.map((i) => i.k), () => 0);
  for (const e of edges) {
    if (e.from !== e.to && itemMap.has(e.from) && itemMap.has(e.to)) {
      undir.get(e.from)!.push(e.to); undir.get(e.to)!.push(e.from); indeg.set(e.to, indeg.get(e.to)! + 1);
    }
  }
  for (const it of items) (undir.get(it.k)!.length || it.ext !== undefined ? conn.add(it.k) : isolated.push(it));

  const comps: Item[][] = [];
  const seen = new Set<string>();
  for (const it of items) {
    if (!conn.has(it.k) || seen.has(it.k)) continue;
    const comp: Item[] = [];
    seen.add(it.k);
    for (const s = [it.k]; s.length; ) {
      const u = s.pop()!;
      comp.push(itemMap.get(u)!);
      for (const v of undir.get(u)!) if (!seen.has(v) && conn.has(v)) { seen.add(v); s.push(v); }
    }
    comp.sort((a, b) => a.d - b.d);
    comps.push(comp);
  }

  const avgExt = (c: Item[]) => {
    const vals = c.map((x) => x.ext).filter((v): v is number => v !== undefined);
    return vals.length ? vals.reduce((s, v) => s + v, 0) / vals.length : undefined;
  };
  const isEntry = (c: Item[]) => Math.min(...c.map((it) => it.entry ?? 2));
  comps.sort((a, b) => {
    const ea = avgExt(a), eb = avgExt(b);
    if (ea !== undefined || eb !== undefined) {
      if (ea === undefined) return 1;
      if (eb === undefined) return -1;
      if (Math.abs(ea - eb) > 1e-6) return ea - eb;
    }
    return isEntry(a) - isEntry(b) || b.length - a.length || a[0].d - b[0].d;
  });

  const main0 = dir === 'LR' ? pL : pT;
  let nextC = minC ?? (dir === 'LR' ? pT : pL);
  let maxR = 0, maxB = 0;

  comps.forEach((comp, idx) => {
    const set = new Set(comp.map((c) => c.k));
    const [pos, bounds] = layoutComp(
      comp, edges.filter((e) => set.has(e.from) && set.has(e.to)), dir, lGap, nGap, main0,
      comps.length === 1 ? center : undefined, idx === 0 ? (minC ?? (dir === 'LR' ? pT : pL)) : nextC, pinLR, expLbl, blocked,
    );
    for (const [k, [px, py]] of pos) itemMap.get(k)!.mv(px, py);
    nextC = Math.max(nextC, snap((dir === 'LR' ? bounds[3] : bounds[2]) + Math.round(nGap * 1.6)));
    maxR = Math.max(maxR, bounds[2]);
    maxB = Math.max(maxB, bounds[3]);
  });

  if (isolated.length) {
    isolated.sort((a, b) => a.d - b.d);
    const isL = dir === 'LR', solo = isolated.length === 1;
    const soloPos = (p: number) => (center !== undefined && solo ? Math.max(minC ?? p, snap(center - (isL ? isolated[0].h : isolated[0].w) / 2)) : p);
    const x0 = !isL && comps.length ? nextC : !isL ? soloPos(pL) : pL;
    let curY = isL && comps.length ? nextC : isL ? soloPos(pT) : pT;
    for (let i = 0; i < isolated.length; i += isL ? 3 : 4) {
      const row = isolated.slice(i, i + (isL ? 3 : 4)), rowH = Math.max(...row.map((r) => r.h));
      for (let x = x0, j = 0; j < row.length; j++) {
        const it = row[j], sx = snap(x), sy = snap(curY + (rowH - it.h) / 2);
        it.mv(sx, sy);
        maxR = Math.max(maxR, sx + it.w); maxB = Math.max(maxB, sy + it.h);
        x += it.w + nGap;
      }
      curY += rowH + nGap;
    }
  }
  return [Math.max(220, Math.round(maxR + pR)), Math.max(120, Math.round(maxB + pB))] as const;
}

function groupEdges(
  edges: DiagramDocument['edges'],
  members: Set<string>,
  byId: Map<string, DiagramNode>,
  dir: 'LR' | 'TD',
  mode: 'none' | 'in' | 'out' | 'both',
  cKey?: Map<string, string>,
) {
  const internal: Edge[] = [];
  const extSum = new Map<string, [number, number]>();
  for (const e of edges) {
    const a = members.has(e.from), b = members.has(e.to);
    if (a && b) {
      const kf = cKey ? cKey.get(e.from) : e.from, kt = cKey ? cKey.get(e.to) : e.to;
      if (kf && kt && kf !== kt) internal.push({ from: kf, to: kt, label: e.label, tone: e.tone, route: e.route });
    } else if ((mode === 'in' && !a && b) || (mode === 'out' && a && !b) || (mode === 'both' && (a || b))) {
      const key = cKey ? cKey.get(b ? e.to : e.from) : b ? e.to : e.from;
      const outer = byId.get(b ? e.from : e.to);
      if (outer && key) {
        const c = dir === 'LR' ? outer.y + outer.height / 2 : outer.x + outer.width / 2;
        const p = extSum.get(key) ?? [0, 0];
        extSum.set(key, [p[0] + c, p[1] + 1]);
      }
    }
  }
  return [internal, extSum] as const;
}

function sizeAll(doc: DiagramDocument): void {
  for (const n of doc.nodes) Object.assign(n, placedNodeSize(n, doc.diagramKind));
}

export function smartLayoutMermaid(doc: DiagramDocument, subgraphMemberIds?: Set<string>): void {
  if (!doc.nodes.length) return;
  sizeAll(doc);
  const dir = doc.direction || 'LR';
  const entries = computeNodeEntries(doc);
  layoutGraph(
    doc.nodes.map((n, d) => ({ k: n.id, w: n.width, h: n.height, d, kind: n.kind, entry: entries.get(n.id) ?? 2, mv: (x, y) => { n.x = x; n.y = y; } })),
    doc.edges, dir, dir === 'LR' ? 104 : 96, 56, dir === 'LR' ? [72, 196, 72, 72] : [64, 96, 64, 72],
    dir === 'LR' ? 352 : 840, dir === 'LR' ? 196 : 64, true, true, subgraphMemberIds,
  );
  expandStageToFit(doc);
}

export function layoutSubgraphClusters(
  doc: DiagramDocument,
  subgraphs: LayoutSubgraph[],
  nodeSg: Map<string, LayoutSubgraph | undefined>,
  gaps?: { clusterLayer: number; clusterNode: number; rootLayer: number; rootNode: number },
): void {
  const g = gaps ?? { clusterLayer: 72, clusterNode: 40, rootLayer: 96, rootNode: 56 };
  sizeAll(doc);
  const byId = new Map(doc.nodes.map((n) => [n.id, n]));
  const nodeDecl = new Map(doc.nodes.map((n, i) => [n.id, i]));
  const sgDecl = new Map(subgraphs.map((s, i) => [s, i]));
  const dir = doc.direction || 'LR';
  const entries = computeNodeEntries(doc);

  for (const mode of doc.edges.length ? (['none', 'in', 'out'] as const) : (['none'] as const)) {
    const nClust = new Map<string, string>();
    const pack = (sg: LayoutSubgraph): [number, number, (x: number, y: number) => void, string[], number] | null => {
      const directs = doc.nodes.filter((n) => nodeSg.get(n.id) === sg);
      const kids = subgraphs.filter((c) => c.parent === sg).map((c) => [c, pack(c)] as const)
        .filter((x): x is [LayoutSubgraph, NonNullable<ReturnType<typeof pack>>] => Boolean(x[1]));
      if (!directs.length && !kids.length) return null;

      const sgDir = sg.direction ?? dir;
      const off = new Map<string, [number, number]>();
      const ids: string[] = [];
      for (const n of directs) { ids.push(n.id); nClust.set(n.id, n.id); }
      for (const [c, box] of kids) for (const nid of box[3]) { ids.push(nid); nClust.set(nid, `__sg_${c.id}`); }

      const prev = mode !== 'none' ? boxSpan(ids.map((id) => byId.get(id)!)) : null;
      const [internal, extSum] = groupEdges(doc.edges, new Set(ids), byId, sgDir, mode, nClust);
      const mkItem = (k: string, w: number, h: number, d: number, entry: number, kind?: NodeKind): Item => {
        const ex = extSum.get(k);
        return { k, w, h, d, kind, entry, ext: ex ? ex[0] / ex[1] : undefined, mv: (x, y) => off.set(k, [x, y]) };
      };
      const items: Item[] = [
        ...directs.map((n) => mkItem(n.id, n.width, n.height, mode === 'out' ? Math.round(sgDir === 'LR' ? n.y : n.x) : nodeDecl.get(n.id)!, entries.get(n.id) ?? 2, n.kind)),
        ...kids.map(([c, box]) => mkItem(`__sg_${c.id}`, box[0], box[1], mode === 'out' ? Math.round(Math.min(...box[3].map((id) => (sgDir === 'LR' ? byId.get(id)!.y : byId.get(id)!.x)))) : box[4], Math.min(...box[3].map((id) => entries.get(id) ?? 2)))),
      ];
      const [w, h] = layoutGraph(items, internal, sgDir, g.clusterLayer, g.clusterNode, [24, 60, 24, 24], undefined, undefined, false, true);
      const mv = (ox: number, oy: number) => {
        for (const n of directs) { const [lx, ly] = off.get(n.id) ?? [24, 60]; n.x = ox + lx; n.y = oy + ly; }
        for (const [c, box] of kids) { const [lx, ly] = off.get(`__sg_${c.id}`) ?? [24, 60]; box[2](ox + lx, oy + ly); }
      };
      if (prev && extSum.size) mv(prev[0] - 24, prev[1] - 60);
      return [w, h, mv, ids, Math.min(...items.map((i) => i.d), sgDecl.get(sg)!)];
    };

    const topSgs = subgraphs.filter((sg) => !sg.parent);
    if (mode !== 'none') {
      const minC = (s: LayoutSubgraph): number => {
        const ns = s.nodeIds.map((id) => byId.get(id)).filter((n): n is DiagramNode => Boolean(n));
        if (ns.length) return boxSpan(ns)[dir === 'LR' ? 0 : 1];
        const kids = subgraphs.filter((c) => c.parent === s);
        return kids.length ? Math.min(...kids.map(minC)) : 0;
      };
      topSgs.sort((a, b) => (mode === 'in' ? minC(a) - minC(b) : minC(b) - minC(a)));
    }

    const rootItems: Item[] = [];
    const rootC = new Map<string, string>();
    for (const sg of topSgs) {
      const box = pack(sg);
      if (!box) continue;
      const key = `__sg_${sg.id}`;
      for (const nid of box[3]) rootC.set(nid, key);
      rootItems.push({ k: key, w: box[0], h: box[1], d: box[4], entry: Math.min(...box[3].map((id) => entries.get(id) ?? 2)), mv: box[2] });
    }
    for (const n of doc.nodes) {
      if (rootC.has(n.id)) continue;
      rootC.set(n.id, n.id);
      rootItems.push({ k: n.id, w: n.width, h: n.height, d: nodeDecl.get(n.id)!, kind: n.kind, entry: entries.get(n.id) ?? 2, mv: (x, y) => { n.x = x; n.y = y; } });
    }
    const [rootEdges] = groupEdges(doc.edges, new Set(doc.nodes.map((n) => n.id)), byId, dir, 'none', rootC);
    layoutGraph(rootItems, rootEdges, dir, g.rootLayer, g.rootNode, [72, dir === 'LR' ? 196 : 96, 72, 72], dir === 'LR' ? 352 : 840, dir === 'LR' ? 196 : 64, false, true);
  }
  expandStageToFit(doc);
}

export function layoutSwimlanesIfNeeded(doc: DiagramDocument, subgraphs: LayoutSubgraph[]): void {
  const byId = new Map(doc.nodes.map((n) => [n.id, n]));
  const topLevel = subgraphs
    .filter((sg) => !sg.parent)
    .map((sg, idx) => ({ sg, idx, members: sg.nodeIds.map((id) => byId.get(id)).filter((n): n is DiagramNode => Boolean(n)) }))
    .filter((e) => e.members.length);
  if (topLevel.length < 2) return;

  const grouped = new Set<string>();
  const spans = topLevel.map((e) => {
    for (const m of e.members) grouped.add(m.id);
    const sp = boxSpan(e.members);
    const l = Math.max(16, sp[0] - 18);
    return [l, l + Math.max(180, sp[2] - sp[0] + 36)] as const;
  });
  if (
    doc.direction !== 'TD' &&
    !doc.nodes.some((n) => !grouped.has(n.id) && spans.some((b) => n.x < b[1] + 8 && n.x + n.width > b[0] - 8)) &&
    !spans.some((a, i) => spans.some((b, j) => i < j && a[0] < b[1] + 8 && b[0] < a[1] + 8))
  ) return;

  const nodeDecl = new Map(doc.nodes.map((n, i) => [n.id, i]));
  const macroOf = new Map<string, string>();
  const entries = new Map<string, [DiagramNode[], 'LR' | 'TD', number, boolean]>();
  for (const e of topLevel) {
    const uniq = e.members.filter((m) => !macroOf.has(m.id));
    if (!uniq.length) continue;
    const k = `__lane_${e.sg.id}`;
    for (const m of uniq) macroOf.set(m.id, k);
    entries.set(k, [uniq, e.sg.direction ?? doc.direction ?? 'LR', e.idx, true]);
  }
  for (const n of doc.nodes) {
    if (macroOf.has(n.id)) continue;
    macroOf.set(n.id, n.id);
    entries.set(n.id, [[n], doc.direction ?? 'LR', 1000 + nodeDecl.get(n.id)!, false]);
  }

  const packLane = (ms: DiagramNode[], sgDir: 'LR' | 'TD', useExt: boolean): [number, number] => {
    if (ms.length === 1) { ms[0].x = 18; ms[0].y = 0; return [Math.max(180, ms[0].width + 36), ms[0].height]; }
    const [internal, extSum] = groupEdges(doc.edges, new Set(ms.map((m) => m.id)), byId, sgDir, useExt ? 'both' : 'none');
    const [w, h] = layoutGraph(
      ms.map((m) => { const ex = extSum.get(m.id); return { k: m.id, w: m.width, h: m.height, d: nodeDecl.get(m.id)!, kind: m.kind, ext: ex ? ex[0] / ex[1] : undefined, mv: (x, y) => { m.x = x; m.y = y; } }; }),
      internal, sgDir, 72, 44, [18, 0, 18, 0], undefined, undefined, false, true,
    );
    return [Math.max(180, w), h];
  };

  const mItems = new Map<string, Item>();
  const initW = new Map<string, number>();
  for (const [k, [ms, sgDir, decl]] of entries) {
    const [w, h] = packLane(ms, sgDir, false);
    initW.set(k, w);
    mItems.set(k, { k, w, h, d: decl, mv: () => {} });
  }
  const mEdges: Edge[] = [];
  for (const e of doc.edges) { const mf = macroOf.get(e.from), mt = macroOf.get(e.to); if (mf && mt && mf !== mt) mEdges.push({ from: mf, to: mt, label: e.label, tone: e.tone, route: e.route }); }
  const mKeys = [...entries.keys()];
  const [, dagOut, dagIn] = buildDag(mKeys, mEdges, mItems);
  const [order] = topoRank(mKeys, dagOut, dagIn);

  for (const useExt of [false, true]) {
    let curX = 72;
    for (const k of order) {
      const [ms, sgDir, , isLane] = entries.get(k)!;
      const boxW = useExt ? packLane(ms, sgDir, true)[0] : initW.get(k)!;
      const [x0, y0, x1, y1] = boxSpan(ms);
      const cW = x1 - x0;
      const zW = isLane ? Math.max(180, cW + 36, boxW) : cW;
      const dx = snap((isLane ? curX + 18 + Math.round((zW - 36 - cW) / 2) : curX) - x0);
      const dy = Math.max(196, snap(352 - (y1 - y0) / 2)) - y0;
      for (const m of ms) { m.x += dx; m.y += dy; }
      const p = boxSpan(ms);
      curX = Math.ceil(((isLane ? Math.max(p[0] - 18 + 180, p[2] + 18) : p[2]) + 56) / 16) * 16;
    }
  }
  expandStageToFit(doc);
}

export function mirrorReversedLayout(doc: DiagramDocument): void {
  if (!doc.nodes.length) return;
  const [x0, y0, x1, y1] = boxSpan(doc.nodes);
  for (const n of doc.nodes) {
    if (doc.direction === 'LR') n.x = Math.max(72, snap(x0 + x1 - (n.x + n.width)));
    else n.y = Math.max(96, snap(y0 + y1 - (n.y + n.height)));
  }
}

const GAPS: Record<LayoutDirection, Record<LayoutSpacing, { layer: number; node: number; cLayer: number; cNode: number; rLayer: number; rNode: number; laneGap: number }>> = {
  LR: {
    compact: { layer: 64, node: 32, cLayer: 48, cNode: 24, rLayer: 64, rNode: 36, laneGap: 40 },
    comfortable: { layer: 104, node: 56, cLayer: 72, cNode: 40, rLayer: 96, rNode: 56, laneGap: 56 },
    spacious: { layer: 160, node: 88, cLayer: 104, cNode: 64, rLayer: 136, rNode: 80, laneGap: 80 },
  },
  TD: {
    compact: { layer: 64, node: 32, cLayer: 48, cNode: 24, rLayer: 64, rNode: 36, laneGap: 40 },
    comfortable: { layer: 96, node: 56, cLayer: 72, cNode: 40, rLayer: 96, rNode: 56, laneGap: 56 },
    spacious: { layer: 152, node: 88, cLayer: 104, cNode: 64, rLayer: 136, rNode: 80, laneGap: 80 },
  },
};

type Rect = { x: number; y: number; width: number; height: number };
const overlapRect = (a: Rect, b: Rect, pad = 16) =>
  a.x < b.x + b.width + pad && a.x + a.width + pad > b.x && a.y < b.y + b.height + pad && a.y + a.height + pad > b.y;

function resolveLockedOverlaps(
  units: { rect: () => Rect; shift: (dx: number, dy: number) => void }[],
  fixedRects: Rect[],
  dir: LayoutDirection,
): void {
  if (!fixedRects.length || !units.length) return;
  for (let pass = 0; pass < units.length * 4; pass++) {
    let moved = false;
    for (let i = 0; i < units.length; i++) {
      const blockers = [...fixedRects, ...units.slice(0, i).map((u) => u.rect())];
      const cur = units[i].rect();
      const hit = blockers.find((b) => overlapRect(cur, b));
      if (!hit) continue;
      if (dir === 'LR') {
        const dy = Math.max(24, snap(hit.y + hit.height + 24) - cur.y);
        units[i].shift(0, dy);
      } else {
        const dx = Math.max(24, snap(hit.x + hit.width + 24) - cur.x);
        units[i].shift(dx, 0);
      }
      moved = true;
    }
    if (!moved) break;
  }
}

function refitUnlockedFrames(doc: DiagramDocument, frames: DiagramFrame[], lockedIds: Set<string>): void {
  const byParent = new Map<string | undefined, DiagramFrame[]>();
  for (const f of frames) (byParent.get(f.parentId) ?? byParent.set(f.parentId, []).get(f.parentId)!).push(f);
  const nonEmpty = new Set<string>();
  const refit = (f: DiagramFrame): boolean => {
    const kids = byParent.get(f.id) ?? [];
    const nonemptyKids = kids.filter((c) => refit(c));
    const direct = doc.nodes.filter((n) => n.frameId === f.id);
    if (!direct.length && !nonemptyKids.length) return false;
    nonEmpty.add(f.id);
    if (!lockedIds.has(f.id)) {
      const r = frameAround([...direct, ...nonemptyKids]);
      f.x = Math.round(r.x);
      f.y = Math.round(r.y);
      f.width = Math.max(96, Math.round(r.width));
      f.height = Math.max(72, Math.round(r.height));
    }
    return true;
  };
  for (const f of byParent.get(undefined) ?? []) refit(f);
}

function adoptMissingFrameOwnership(doc: DiagramDocument): void {
  const frames = doc.frames ?? [];
  if (!frames.length) return;
  const frameIds = new Set(frames.map((f) => f.id));
  for (const node of doc.nodes) {
    if (node.frameId && frameIds.has(node.frameId)) continue;
    const owner = frameAtCentre(frames, node)?.id;
    if (owner) node.frameId = owner;
    else delete node.frameId;
  }
  for (const frame of frames) {
    if (frame.parentId && frameIds.has(frame.parentId)) continue;
    const inside = frameAndDescendantIds(frames, frame.id);
    const area = frame.width * frame.height;
    let parent: DiagramFrame | undefined;
    for (const other of frames) {
      const oArea = other.width * other.height;
      if (inside.has(other.id) || oArea <= area) continue;
      if (frame.x >= other.x && frame.y >= other.y && frame.x + frame.width <= other.x + other.width && frame.y + frame.height <= other.y + other.height) {
        if (!parent || oArea < parent.width * parent.height) parent = other;
      }
    }
    if (parent) frame.parentId = parent.id;
    else delete frame.parentId;
  }
}

function buildFrameLocks(doc: DiagramDocument): {
  frames: DiagramFrame[];
  lockedFrames: Set<string>;
  anchoredFrames: Set<string>;
} {
  const frames = doc.frames ?? [];
  const lockedFrames = new Set(frames.filter((f) => f.locked).map((f) => f.id));
  for (let grew = true; grew; ) {
    grew = false;
    for (const f of frames) {
      if (f.parentId && lockedFrames.has(f.parentId) && !lockedFrames.has(f.id)) {
        lockedFrames.add(f.id);
        grew = true;
      }
    }
  }
  const anchoredFrames = new Set(lockedFrames);
  const byId = new Map(frames.map((f) => [f.id, f]));
  for (const n of doc.nodes) {
    if (!n.locked || !n.frameId) continue;
    for (let cur = byId.get(n.frameId); cur && !anchoredFrames.has(cur.id); cur = cur.parentId ? byId.get(cur.parentId) : undefined) {
      anchoredFrames.add(cur.id);
    }
  }
  return { frames, lockedFrames, anchoredFrames };
}

function captureUnlockedFrameNotes(doc: DiagramDocument, unlockedFrames: DiagramFrame[]) {
  const before = new Map(unlockedFrames.map((f) => [f.id, { x: f.x, y: f.y }]));
  const sorted = [...unlockedFrames].sort((a, b) => a.width * a.height - b.width * b.height);
  const tracked = new Map<string, string>();
  const cards = new Map<string, DiagramDocument['notesCards'][number]>();
  for (const f of sorted) {
    for (const c of notesInFrames(doc, new Set([f.id]))) {
      if (c.variant === 'callout' || tracked.has(c.id)) continue;
      tracked.set(c.id, f.id);
      cards.set(c.id, c);
    }
  }
  return () => {
    const fMap = new Map(unlockedFrames.map((f) => [f.id, f]));
    for (const [cid, fid] of tracked) {
      const f = fMap.get(fid);
      const b = before.get(fid);
      const c = cards.get(cid);
      if (!f || !b || !c) continue;
      c.x += f.x - b.x;
      c.y += f.y - b.y;
    }
  };
}

export function smartAutoLayout(doc: DiagramDocument, options?: AutoLayoutOptions): SmartLayoutResult {
  if (!doc.nodes.length) return { components: 0, frames: 0, zones: 0 };
  const prevNodes = new Map(doc.nodes.map((n) => [n.id, { x: n.x, y: n.y, w: n.width, h: n.height }]));
  const prevFrames = new Map((doc.frames ?? []).map((f) => [f.id, { x: f.x, y: f.y, w: f.width, h: f.height }]));
  const prevZones = new Map(doc.zones.map((z) => [z.id, { x: z.x, w: z.width }]));

  adoptMissingFrameOwnership(doc);
  const { frames, lockedFrames, anchoredFrames } = buildFrameLocks(doc);
  const entries = computeNodeEntries(doc);

  const direction: LayoutDirection = options?.direction ?? doc.direction ?? 'LR';
  const spacing: LayoutSpacing = options?.spacing ?? 'comfortable';
  const gaps = GAPS[direction][spacing];
  const isSel = Boolean(options?.selectionOnly && options.selectedNodeIds && options.selectedNodeIds.length >= 2);
  const byId = new Map(doc.nodes.map((n) => [n.id, n]));
  const decl = new Map(doc.nodes.map((n, i) => [n.id, i]));

  if (isSel) {
    const selSet = new Set(options!.selectedNodeIds);
    const sel = doc.nodes.filter((n) => selSet.has(n.id) && !n.locked && !(n.frameId && lockedFrames.has(n.frameId)));
    if (sel.length < 2) return { components: 0, frames: 0, zones: 0 };
    const unlocked = frames.filter((f) => !lockedFrames.has(f.id));
    const syncNotes = unlocked.length ? captureUnlockedFrameNotes(doc, unlocked) : null;
    const [ix0, iy0, ix1, iy1] = boxSpan(sel);
    const initCX = (ix0 + ix1) / 2, initCY = (iy0 + iy1) / 2;
    for (const n of sel) Object.assign(n, placedNodeSize(n, doc.diagramKind));
    const unlockedSet = new Set(unlocked.map((f) => f.id));
    const selFrames = new Set(sel.map((n) => n.frameId).filter((fid): fid is string => Boolean(fid && unlockedSet.has(fid))));
    if (selFrames.size <= 1 && (selFrames.size === 0 || sel.every((n) => n.frameId && selFrames.has(n.frameId)))) {
      const selActive = new Set(sel.map((n) => n.id));
      const [internal, extSum] = groupEdges(doc.edges, selActive, byId, direction, 'both');
      layoutGraph(
        sel.map((n) => {
          const ex = extSum.get(n.id);
          return { k: n.id, w: n.width, h: n.height, d: decl.get(n.id)!, kind: n.kind, entry: entries.get(n.id) ?? 2, ext: ex ? ex[0] / ex[1] : undefined, mv: (x, y) => { n.x = x; n.y = y; } };
        }),
        internal, direction, gaps.layer, gaps.node, direction === 'LR' ? [72, 196, 72, 72] : [64, 96, 64, 72],
        undefined, undefined, false, true,
      );
      const [nx0, ny0, nx1, ny1] = boxSpan(sel);
      const dx = snap(initCX - (nx0 + nx1) / 2), dy = snap(initCY - (ny0 + ny1) / 2);
      for (const n of sel) { n.x = Math.max(32, n.x + dx); n.y = Math.max(selFrames.size ? 60 : 32, n.y + dy); }
    } else {
      const sgMap = new Map<string, LayoutSubgraph>();
      const sgs: LayoutSubgraph[] = unlocked.map((f) => {
        const sg: LayoutSubgraph = { id: f.id, title: f.title, nodeIds: [] };
        sgMap.set(f.id, sg);
        return sg;
      });
      for (const f of unlocked) if (f.parentId && sgMap.has(f.parentId)) sgMap.get(f.id)!.parent = sgMap.get(f.parentId);
      const nodeSg = new Map<string, LayoutSubgraph | undefined>();
      for (const n of sel) {
        const sg = n.frameId ? sgMap.get(n.frameId) : undefined;
        nodeSg.set(n.id, sg);
        for (let cur = sg; cur; cur = cur.parent) cur.nodeIds.push(n.id);
      }
      layoutSubgraphClusters({ ...doc, nodes: sel }, sgs, nodeSg, {
        clusterLayer: gaps.cLayer, clusterNode: gaps.cNode, rootLayer: gaps.rLayer, rootNode: gaps.rNode,
      });
      const [nx0, ny0, nx1, ny1] = boxSpan(sel);
      const dx = snap(initCX - (nx0 + nx1) / 2), dy = snap(initCY - (ny0 + ny1) / 2);
      for (const n of sel) { n.x = Math.max(32, n.x + dx); n.y = Math.max(60, n.y + dy); }
    }
    if (selFrames.size) refitUnlockedFrames(doc, frames, lockedFrames);
    syncNotes?.();
  } else {
    const fixedIds = new Set(doc.nodes.filter((n) => n.locked || (n.frameId !== undefined && anchoredFrames.has(n.frameId))).map((n) => n.id));
    const movable = doc.nodes.filter((n) => !fixedIds.has(n.id));
    if (!movable.length) return { components: 0, frames: 0, zones: 0 };

    doc.direction = direction;
    const fixedRects: Rect[] = [
      ...doc.nodes.filter((n) => fixedIds.has(n.id)),
      ...frames.filter((f) => anchoredFrames.has(f.id)),
    ];

    const unlockedFrames = frames.filter((f) => !anchoredFrames.has(f.id));
    const unlockedFrameMap = new Map(unlockedFrames.map((f) => [f.id, f]));
    const syncNotes = unlockedFrames.length ? captureUnlockedFrameNotes(doc, unlockedFrames) : null;
    const hasZonedMovable = doc.zones.length > 0 && movable.some((n) => doc.zones.some((z) => { const cx = n.x + n.width / 2; return cx >= z.x && cx < z.x + z.width; }));
    const movableInFrames = movable.some((n) => n.frameId && unlockedFrameMap.has(n.frameId));

    if (hasZonedMovable) {
      const nonEmptyZFrames = new Set<string>();
      for (const n of movable) {
        for (let cur = n.frameId ? unlockedFrameMap.get(n.frameId) : undefined; cur && !nonEmptyZFrames.has(cur.id); cur = cur.parentId ? unlockedFrameMap.get(cur.parentId) : undefined) {
          nonEmptyZFrames.add(cur.id);
        }
      }
      for (const f of unlockedFrames) {
        if (!nonEmptyZFrames.has(f.id) && (!f.parentId || anchoredFrames.has(f.parentId))) fixedRects.push(f);
      }
      const sortedZones = [...doc.zones].sort((a, b) => a.x - b.x);
      const zMembers = sortedZones.map(() => [] as DiagramNode[]);
      const ungrouped: DiagramNode[] = [];
      const zoneOf = new Map<string, number>();
      for (const n of movable) {
        const cx = n.x + n.width / 2;
        const idx = sortedZones.findIndex((z) => cx >= z.x && cx < z.x + z.width);
        if (idx >= 0) { zMembers[idx].push(n); zoneOf.set(n.id, idx); }
        else ungrouped.push(n);
      }
      for (const n of movable) Object.assign(n, placedNodeSize(n, doc.diagramKind));

      const pre: DiagramNode[] = [], post: DiagramNode[] = [];
      for (const n of ungrouped) {
        const toZoned = doc.edges.some((e) => e.from === n.id && zoneOf.has(e.to));
        const fromZoned = doc.edges.some((e) => e.to === n.id && zoneOf.has(e.from));
        if (toZoned && !fromZoned) pre.push(n);
        else post.push(n);
      }

      type Macro = { nodes: DiagramNode[]; zone?: DiagramZone; fixed?: DiagramNode[] };
      const zFixed = sortedZones.map((z) =>
        doc.nodes.filter((n) => fixedIds.has(n.id) && n.x + n.width / 2 >= z.x && n.x + n.width / 2 < z.x + z.width),
      );
      const macros: Macro[] = [
        ...(pre.length ? [{ nodes: pre }] : []),
        ...sortedZones.map((zone, i) => ({ nodes: zMembers[i], zone, fixed: zFixed[i] })),
        ...(post.length ? [{ nodes: post }] : []),
      ];

      const packMacro = (ms: DiagramNode[], useExt: boolean): [number, number] => {
        if (!ms.length) return [180, 0];
        if (ms.length === 1) { ms[0].x = 18; ms[0].y = 0; return [Math.max(180, ms[0].width + 36), ms[0].height]; }
        const [internal, extSum] = groupEdges(doc.edges, new Set(ms.map((m) => m.id)), byId, direction, useExt ? 'both' : 'none');
        const [w, h] = layoutGraph(
          ms.map((m) => {
            const ex = extSum.get(m.id);
            return { k: m.id, w: m.width, h: m.height, d: decl.get(m.id)!, kind: m.kind, entry: entries.get(m.id) ?? 2, ext: ex ? ex[0] / ex[1] : undefined, mv: (x, y) => { m.x = x; m.y = y; } };
          }),
          internal, direction, gaps.cLayer, gaps.cNode, [18, 0, 18, 0], undefined, undefined, false, true,
        );
        return [Math.max(180, w), h];
      };

      const initW = macros.map((mc) => packMacro(mc.nodes, false)[0]);
      for (const useExt of [false, true]) {
        let curX = 72;
        macros.forEach((mc, idx) => {
          const z = mc.zone;
          const keepZ = Boolean(z?.locked || mc.fixed?.length);
          if (!mc.nodes.length) {
            if (z) {
              if (!keepZ) z.x = snap(curX);
              curX = Math.max(curX, z.x + z.width + gaps.laneGap);
            }
            return;
          }
          const boxW = useExt ? packMacro(mc.nodes, true)[0] : initW[idx];
          const [x0, y0, x1, y1] = boxSpan(mc.nodes);
          const cW = x1 - x0;
          let targetLeft = snap(curX);
          if (z) {
            if (keepZ) {
              targetLeft = z.x + Math.round((z.width - cW) / 2);
            } else {
              const zW = Math.ceil(Math.max(180, cW + 36, boxW) / 16) * 16;
              z.x = snap(curX);
              z.width = zW;
              targetLeft = z.x + Math.round((zW - cW) / 2);
            }
          }
          const dx = snap(targetLeft - x0);
          const minY = direction === 'LR' ? 196 : 160;
          const dy = Math.max(minY, snap(352 - (y1 - y0) / 2)) - y0;
          for (const m of mc.nodes) {
            m.x += dx;
            m.y += dy;
            if (z) {
              const clamped = Math.max(z.x, Math.min(z.x + z.width - m.width, m.x));
              m.x = z.width >= m.width ? clamped : Math.round(z.x + (z.width - m.width) / 2);
            }
          }
          curX = z ? z.x + z.width + gaps.laneGap : snap(x1 + dx + gaps.laneGap);
        });
      }
      if (fixedRects.length) {
        resolveLockedOverlaps(
          movable.map((n) => ({ rect: () => n, shift: (dx, dy) => { n.x += dx; n.y += dy; } })),
          fixedRects, direction,
        );
      }
      if (unlockedFrames.length && movableInFrames) {
        refitUnlockedFrames(doc, frames, anchoredFrames);
        syncNotes?.();
      }
    } else if (unlockedFrames.length && movableInFrames) {
      const sgMap = new Map<string, LayoutSubgraph>();
      const sgs: LayoutSubgraph[] = unlockedFrames.map((f) => {
        const sg: LayoutSubgraph = { id: f.id, title: f.title, nodeIds: [] };
        sgMap.set(f.id, sg);
        return sg;
      });
      for (const f of unlockedFrames) if (f.parentId && sgMap.has(f.parentId)) sgMap.get(f.id)!.parent = sgMap.get(f.parentId);
      const nodeSg = new Map<string, LayoutSubgraph | undefined>();
      for (const n of movable) {
        const sg = n.frameId ? sgMap.get(n.frameId) : undefined;
        nodeSg.set(n.id, sg);
        for (let cur = sg; cur; cur = cur.parent) cur.nodeIds.push(n.id);
      }
      for (const f of unlockedFrames) {
        if (!sgMap.get(f.id)!.nodeIds.length && (!f.parentId || anchoredFrames.has(f.parentId))) fixedRects.push(f);
      }
      layoutSubgraphClusters({ ...doc, nodes: movable }, sgs, nodeSg, {
        clusterLayer: gaps.cLayer, clusterNode: gaps.cNode, rootLayer: gaps.rLayer, rootNode: gaps.rNode,
      });
      refitUnlockedFrames(doc, frames, anchoredFrames);
      if (fixedRects.length) {
        const descIds = (rootId: string) => {
          const out = new Set([rootId]);
          for (let ch = true; ch; ) {
            ch = false;
            for (const f of unlockedFrames) if (f.parentId && out.has(f.parentId) && !out.has(f.id)) { out.add(f.id); ch = true; }
          }
          return out;
        };
        const units: { rect: () => Rect; shift: (dx: number, dy: number) => void }[] = [];
        for (const f of unlockedFrames) {
          if (f.parentId && unlockedFrameMap.has(f.parentId)) continue;
          if (!sgMap.get(f.id)!.nodeIds.length) continue;
          const fIds = descIds(f.id);
          const fList = unlockedFrames.filter((uf) => fIds.has(uf.id));
          const mList = movable.filter((n) => n.frameId && fIds.has(n.frameId));
          units.push({
            rect: () => ({ x: f.x, y: f.y, width: f.width, height: f.height }),
            shift: (dx, dy) => {
              for (const uf of fList) { uf.x += dx; uf.y += dy; }
              for (const mn of mList) { mn.x += dx; mn.y += dy; }
            },
          });
        }
        for (const n of movable) {
          if (n.frameId && unlockedFrameMap.has(n.frameId)) continue;
          units.push({ rect: () => n, shift: (dx, dy) => { n.x += dx; n.y += dy; } });
        }
        resolveLockedOverlaps(units, fixedRects, direction);
      }
      syncNotes?.();
    } else {
      fixedRects.push(...unlockedFrames);
      for (const n of movable) Object.assign(n, placedNodeSize(n, doc.diagramKind));
      const mSet = new Set(movable.map((n) => n.id));
      const [internal, extSum] = fixedRects.length
        ? groupEdges(doc.edges, mSet, byId, direction, 'both')
        : [doc.edges.filter((e) => mSet.has(e.from) && mSet.has(e.to)), new Map<string, [number, number]>()];
      layoutGraph(
        movable.map((n) => {
          const ex = extSum.get(n.id);
          return { k: n.id, w: n.width, h: n.height, d: decl.get(n.id)!, kind: n.kind, entry: entries.get(n.id) ?? 2, ext: ex ? ex[0] / ex[1] : undefined, mv: (x, y) => { n.x = x; n.y = y; } };
        }),
        internal, direction, gaps.layer, gaps.node, direction === 'LR' ? [72, 196, 72, 72] : [64, 96, 64, 72],
        direction === 'LR' ? 352 : 840, direction === 'LR' ? 196 : 64, true, true,
      );
      if (fixedRects.length) {
        resolveLockedOverlaps(
          movable.map((n) => ({ rect: () => n, shift: (dx, dy) => { n.x += dx; n.y += dy; } })),
          fixedRects, direction,
        );
      }
    }
  }

  let components = 0, framesChanged = 0, zonesChanged = 0;
  for (const n of doc.nodes) {
    const p = prevNodes.get(n.id)!;
    if (p.x !== n.x || p.y !== n.y || p.w !== n.width || p.h !== n.height) components++;
  }
  for (const f of doc.frames ?? []) {
    const p = prevFrames.get(f.id);
    if (p && (p.x !== f.x || p.y !== f.y || p.w !== f.width || p.h !== f.height)) framesChanged++;
  }
  for (const z of doc.zones) {
    const p = prevZones.get(z.id)!;
    if (p.x !== z.x || p.w !== z.width) zonesChanged++;
  }
  if (components || framesChanged || zonesChanged) expandStageToFit(doc);
  return { components, frames: framesChanged, zones: zonesChanged };
}
