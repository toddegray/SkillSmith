// skillsmith graph — emit a self-contained interactive HTML graph of the skill
// dispatcher topology. Nodes = skills. Edges = declared chain_with relationships
// (solid) and inline mentions (dashed).
//
// Output is a single HTML file with embedded data + a tiny vanilla force-layout
// renderer. No CDN fetches, no npm deps at runtime.

import { parseSkillsRoot, type ParsedSkill } from "./parser.ts";
import { resolve } from "node:path";

interface GraphNode {
  id: string;
  label: string;
  description: string;
  mutating: boolean;
  triggers: number;
}

interface GraphEdge {
  source: string;
  target: string;
  kind: "declared" | "inline";
}

export function buildGraph(rootPath: string): {
  nodes: GraphNode[];
  edges: GraphEdge[];
  root: string;
} {
  const absRoot = resolve(rootPath);
  const skills = parseSkillsRoot(absRoot);
  const names = new Set(skills.map((s) => s.dirName));

  const nodes: GraphNode[] = skills.map((s) => ({
    id: s.dirName,
    label: s.dirName,
    description:
      typeof s.frontmatter.description === "string"
        ? truncate(s.frontmatter.description, 240)
        : "",
    mutating: s.frontmatter.mutating === true,
    triggers: Array.isArray(s.frontmatter.triggers)
      ? s.frontmatter.triggers.length
      : 0,
  }));

  const edges: GraphEdge[] = [];
  const seen = new Set<string>();

  for (const skill of skills) {
    const declared = Array.isArray(skill.frontmatter.chain_with)
      ? skill.frontmatter.chain_with
      : [];
    for (const target of declared) {
      if (!names.has(target) || target === skill.dirName) continue;
      const key = `${skill.dirName}→${target}:declared`;
      if (seen.has(key)) continue;
      seen.add(key);
      edges.push({ source: skill.dirName, target, kind: "declared" });
    }

    for (const other of names) {
      if (other === skill.dirName) continue;
      if (declared.includes(other)) continue;
      const re = new RegExp(`\\b${escapeRegex(other)}\\b`);
      if (re.test(skill.body)) {
        const key = `${skill.dirName}→${other}:inline`;
        if (seen.has(key)) continue;
        seen.add(key);
        edges.push({ source: skill.dirName, target: other, kind: "inline" });
      }
    }
  }

  return { nodes, edges, root: absRoot };
}

export function renderGraphHtml(
  data: ReturnType<typeof buildGraph>,
  title = "Skill Graph",
): string {
  const payload = JSON.stringify({ nodes: data.nodes, edges: data.edges });
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<title>${escapeHtml(title)} — skillsmith</title>
<style>
  :root { color-scheme: light dark; }
  body {
    margin: 0;
    font: 14px -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif;
    background: #0b0e14;
    color: #e6e6e6;
    overflow: hidden;
  }
  #header {
    position: absolute; top: 0; left: 0; right: 0;
    padding: 12px 16px;
    background: linear-gradient(180deg, rgba(11,14,20,0.95), rgba(11,14,20,0));
    z-index: 10;
    pointer-events: none;
  }
  #header h1 { margin: 0; font-size: 14px; font-weight: 600; letter-spacing: 0.2px; }
  #header .meta { opacity: 0.6; font-size: 12px; margin-top: 2px; }
  #legend {
    position: absolute; bottom: 12px; left: 16px;
    background: rgba(20,25,35,0.8);
    padding: 8px 12px;
    border-radius: 6px;
    font-size: 12px;
    line-height: 1.8;
  }
  #legend .swatch {
    display: inline-block; width: 20px; height: 2px;
    vertical-align: middle; margin-right: 6px;
  }
  #detail {
    position: absolute; top: 48px; right: 16px;
    width: 280px; max-height: 70vh; overflow: auto;
    background: rgba(20,25,35,0.92);
    padding: 12px 14px;
    border-radius: 8px;
    display: none;
  }
  #detail h2 { margin: 0 0 6px 0; font-size: 14px; }
  #detail .desc { font-size: 12px; opacity: 0.8; line-height: 1.45; }
  #detail .tag {
    display: inline-block; font-size: 11px;
    padding: 2px 6px; border-radius: 3px;
    background: #2a3246; margin: 2px 4px 2px 0;
  }
  canvas { display: block; }
</style>
</head>
<body>
<div id="header">
  <h1>${escapeHtml(title)}</h1>
  <div class="meta">${data.nodes.length} skills · ${data.edges.length} edges — drag to rearrange · click a node for detail</div>
</div>
<div id="legend">
  <div><span class="swatch" style="background:#7aa2f7"></span>declared chain_with</div>
  <div><span class="swatch" style="background:#565f89;border-top:1px dashed #565f89"></span>inline reference</div>
  <div><span class="swatch" style="background:#f7768e"></span>mutating skill</div>
</div>
<div id="detail"></div>
<canvas id="c"></canvas>
<script>
const data = ${payload};
const canvas = document.getElementById('c');
const ctx = canvas.getContext('2d');
const detail = document.getElementById('detail');

function resize() {
  canvas.width = window.innerWidth;
  canvas.height = window.innerHeight;
}
resize();
window.addEventListener('resize', resize);

// Simple force layout.
const nodeMap = new Map();
for (const n of data.nodes) {
  nodeMap.set(n.id, {
    ...n,
    x: canvas.width / 2 + (Math.random() - 0.5) * 400,
    y: canvas.height / 2 + (Math.random() - 0.5) * 400,
    vx: 0, vy: 0,
  });
}
const edges = data.edges
  .map(e => ({ ...e, s: nodeMap.get(e.source), t: nodeMap.get(e.target) }))
  .filter(e => e.s && e.t);

let selected = null;
let dragNode = null;
let dragOffset = { x: 0, y: 0 };

function tick() {
  // Repulsion (O(n^2) — fine for <200 nodes).
  const nodes = [...nodeMap.values()];
  for (let i = 0; i < nodes.length; i++) {
    for (let j = i + 1; j < nodes.length; j++) {
      const a = nodes[i], b = nodes[j];
      const dx = b.x - a.x, dy = b.y - a.y;
      const dist2 = dx * dx + dy * dy + 0.01;
      const force = 4000 / dist2;
      const dist = Math.sqrt(dist2);
      const fx = (dx / dist) * force;
      const fy = (dy / dist) * force;
      a.vx -= fx; a.vy -= fy;
      b.vx += fx; b.vy += fy;
    }
  }
  // Spring attraction along edges.
  for (const e of edges) {
    const dx = e.t.x - e.s.x, dy = e.t.y - e.s.y;
    const dist = Math.sqrt(dx * dx + dy * dy) + 0.01;
    const target = 140;
    const k = 0.015 * (dist - target);
    const fx = (dx / dist) * k;
    const fy = (dy / dist) * k;
    e.s.vx += fx; e.s.vy += fy;
    e.t.vx -= fx; e.t.vy -= fy;
  }
  // Center pull.
  const cx = canvas.width / 2, cy = canvas.height / 2;
  for (const n of nodes) {
    n.vx += (cx - n.x) * 0.0008;
    n.vy += (cy - n.y) * 0.0008;
    n.vx *= 0.85; n.vy *= 0.85;
    if (n !== dragNode) {
      n.x += n.vx; n.y += n.vy;
    }
  }
  draw();
  requestAnimationFrame(tick);
}

function draw() {
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  // Edges.
  for (const e of edges) {
    ctx.beginPath();
    ctx.moveTo(e.s.x, e.s.y);
    ctx.lineTo(e.t.x, e.t.y);
    if (e.kind === 'declared') {
      ctx.strokeStyle = '#7aa2f7';
      ctx.setLineDash([]);
      ctx.lineWidth = 1.6;
    } else {
      ctx.strokeStyle = 'rgba(86,95,137,0.45)';
      ctx.setLineDash([4, 4]);
      ctx.lineWidth = 1;
    }
    ctx.stroke();
    ctx.setLineDash([]);
    // Arrowhead.
    const dx = e.t.x - e.s.x, dy = e.t.y - e.s.y;
    const len = Math.sqrt(dx * dx + dy * dy) || 1;
    const ux = dx / len, uy = dy / len;
    const ax = e.t.x - ux * 12;
    const ay = e.t.y - uy * 12;
    ctx.beginPath();
    ctx.moveTo(ax, ay);
    ctx.lineTo(ax - uy * 4, ay + ux * 4);
    ctx.lineTo(ax + uy * 4, ay - ux * 4);
    ctx.closePath();
    ctx.fillStyle = e.kind === 'declared' ? '#7aa2f7' : 'rgba(86,95,137,0.6)';
    ctx.fill();
  }
  // Nodes.
  for (const n of nodeMap.values()) {
    const r = Math.min(30, 10 + Math.sqrt(n.triggers) * 4);
    ctx.beginPath();
    ctx.arc(n.x, n.y, r, 0, Math.PI * 2);
    ctx.fillStyle = n === selected
      ? '#e0af68'
      : (n.mutating ? '#f7768e' : '#7aa2f7');
    ctx.fill();
    ctx.strokeStyle = '#0b0e14';
    ctx.lineWidth = 2;
    ctx.stroke();
    ctx.fillStyle = '#e6e6e6';
    ctx.font = '12px -apple-system, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(n.label, n.x, n.y + r + 14);
  }
}

function nodeAt(x, y) {
  for (const n of nodeMap.values()) {
    const r = Math.min(30, 10 + Math.sqrt(n.triggers) * 4);
    const dx = x - n.x, dy = y - n.y;
    if (dx * dx + dy * dy <= r * r) return n;
  }
  return null;
}

canvas.addEventListener('mousedown', (e) => {
  const n = nodeAt(e.clientX, e.clientY);
  if (n) {
    dragNode = n;
    dragOffset = { x: e.clientX - n.x, y: e.clientY - n.y };
    selected = n;
    showDetail(n);
  } else {
    selected = null;
    detail.style.display = 'none';
  }
});
canvas.addEventListener('mousemove', (e) => {
  if (dragNode) {
    dragNode.x = e.clientX - dragOffset.x;
    dragNode.y = e.clientY - dragOffset.y;
    dragNode.vx = 0; dragNode.vy = 0;
  }
});
canvas.addEventListener('mouseup', () => { dragNode = null; });
canvas.addEventListener('mouseleave', () => { dragNode = null; });

function showDetail(n) {
  const incoming = edges.filter(e => e.t === n).map(e => e.s.id);
  const outgoing = edges.filter(e => e.s === n).map(e => e.t.id);
  detail.innerHTML =
    '<h2>' + escapeHtml(n.label) + '</h2>' +
    '<div class="desc">' + escapeHtml(n.description || '(no description)') + '</div>' +
    '<div style="margin-top:10px;">' +
      (n.mutating ? '<span class="tag">mutating</span>' : '<span class="tag">read-only</span>') +
      '<span class="tag">' + n.triggers + ' triggers</span>' +
    '</div>' +
    (outgoing.length ? '<div style="margin-top:10px;font-size:11px;opacity:0.7;">chains to</div>' +
      outgoing.map(s => '<span class="tag">' + escapeHtml(s) + '</span>').join('') : '') +
    (incoming.length ? '<div style="margin-top:8px;font-size:11px;opacity:0.7;">chained from</div>' +
      incoming.map(s => '<span class="tag">' + escapeHtml(s) + '</span>').join('') : '');
  detail.style.display = 'block';
}
function escapeHtml(s) {
  return String(s).replace(/[&<>"']/g, (c) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
  })[c]);
}
tick();
</script>
</body>
</html>`;
}

function truncate(s: string, n: number): string {
  if (s.length <= n) return s;
  return s.slice(0, n - 1) + "…";
}
function escapeRegex(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}
function escapeHtml(s: string): string {
  return String(s).replace(/[&<>"']/g, (c) =>
    ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!,
  );
}
