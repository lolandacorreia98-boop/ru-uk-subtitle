"use strict";
/* 俄乌字幕站前端（自写，无框架、无构建）
   媒体路径：索引里存的是相对资源库的路径（media/...），
   本地预览时站点与 resource-library 同在 workspace 下，故前缀 ../resource-library/。
   部署时把 media/ 放到站点根目录，并把 MEDIA_BASE 改为 "./"（见 README）。

   语言口径（实查数据后定）：
   - 语言类 = 动态字幕 / 滚动字幕覆层，按条目 languages 判断（vi/my/tl/ru/uk）。
   - 通用类 = 粒子特效 / 动画小元素 / 动态边框 / 音乐 / 节奏特效 / 写词母版。
     这类条目现数据里 languages 带 vi/my（来源站标记），但内容不分语言，
     一律视为通用；languages 为空的条目也视为通用。
   - 筛选「俄乌版/俄语/乌克兰语/vi/my/tl」= 该语言的语言类条目 + 全部通用类
     （拼组合时元素音乐始终可用）；「通用元素」只看通用类；「全部语言」不筛。 */
const MEDIA_BASE = "./";
const GITHUB_REPO = window.GITHUB_REPO || "OWNER/REPO";
const PAGE_SIZE = 60;
const ELEMENT_CATS = ["粒子特效", "动画小元素", "动态边框"];
const LANGUAGE_CATS = ["动态字幕", "滚动字幕覆层"];
const GENERIC_CATS = ["粒子特效", "动画小元素", "动态边框", "音乐", "节奏特效", "写词母版"];
const SAMPLES = {
  ru: ["Господи, храни", "мою семью,", "даруй ей мир.", "Аминь!"],
  uk: ["Господи, бережи", "мою сім’ю,", "даруй їй мир.", "Амінь!"],
};
/* 滚动字幕示例：每行 5 词，与原站多行示例同长，逐行胶囊铺满宽度 */
const SAMPLES_SCROLL = {
  ru: ["Господи, храни мою семью", "даруй ей мир и покой",
       "услышь, Господи, молитву", "храни нас в любви Твоей"],
  uk: ["Господи, бережи мою сім’ю", "даруй їй мир і спокій",
       "почуй, Господи, молитву", "бережи нас у любові Твоїй"],
};
const LANG_LABEL = {
  vi: "vi 越南语", my: "my 缅甸语", tl: "tl 菲律宾语",
  ru: "ru 俄语", uk: "uk 乌克兰语", generic: "通用",
};
const LANG_MODE_LABEL = {
  ruuk: "俄乌版（含通用元素）", ru: "俄语（含通用元素）", uk: "乌克兰语（含通用元素）",
  generic: "通用元素", all: "全部语言",
  vi: "越南语 vi（含通用元素）", my: "缅甸语 my（含通用元素）", tl: "菲律宾语 tl（含通用元素）",
};
const SITE_LABEL = { vn: "越南站", mm: "缅甸站", ph: "菲律宾站", ru: "俄语版", uk: "乌克兰语版" };
const CAT_ICON = { "音乐": "♪", "节奏特效": "◉", "写词母版": "✎" };
const CAT_KIND = {
  "动态字幕": "subtitle", "滚动字幕覆层": "overlay", "粒子特效": "particle",
  "动画小元素": "element", "动态边框": "border", "音乐": "music",
  "节奏特效": "rhythm", "写词母版": "prompt",
};

/* ---------- 组合单槽位 ----------
   单选槽位（字幕/覆层/边框/音乐/节奏/写词母版）：新选替换旧选；
   多选槽位（粒子/元素）：可叠加多个，上限 20 条。 */
const SLOT_DEFS = [
  { key: "subtitle", label: "字幕", mode: "single", cats: ["动态字幕"] },
  { key: "overlay", label: "覆层", mode: "single", cats: ["滚动字幕覆层"] },
  { key: "elements", label: "粒子/元素", mode: "multi", max: 20, cats: ["粒子特效", "动画小元素"] },
  { key: "border", label: "边框", mode: "single", cats: ["动态边框"] },
  { key: "music", label: "音乐", mode: "single", cats: ["音乐"] },
  { key: "rhythm", label: "节奏", mode: "single", cats: ["节奏特效"] },
  { key: "prompt", label: "写词母版", mode: "single", cats: ["写词母版"] },
];
const COMBO_STORAGE_KEY = "ru-uk-combo-v1";

function entryLangs(entry) {
  const raw = entry.lang || entry.languages || [];
  return (Array.isArray(raw) ? raw : [raw]).map((l) => String(l).toLowerCase()).filter(Boolean);
}
function isGeneric(entry) {
  return GENERIC_CATS.includes(entry.c || entry.category) || entryLangs(entry).length === 0;
}
function langMatch(entry, mode) {
  if (!mode || mode === "all") return true;
  if (mode === "generic") return isGeneric(entry);
  if (isGeneric(entry)) return true;
  const langs = entryLangs(entry);
  if (mode === "ruuk") return langs.includes("ru") || langs.includes("uk");
  return langs.includes(mode);
}
function primaryLanguage(entry) {
  if (GENERIC_CATS.includes(entry.c || entry.category)) return "generic";
  const langs = entryLangs(entry);
  for (const l of ["ru", "uk", "tl", "vi", "my"]) if (langs.includes(l)) return l;
  return langs[0] || "generic";
}
function slotForEntry(entry) {
  const cat = entry.c || entry.category || "";
  return SLOT_DEFS.find((s) => s.cats.includes(cat)) || SLOT_DEFS[2]; // 未知分类归粒子/元素
}
function snapshotFromEntry(entry) {
  const snap = {
    id: entry.id,
    title: entry.t || entry.title || entry.id,
    category: entry.c || entry.category || "",
    language: primaryLanguage(entry),
    languages: entryLangs(entry),
    kind: entry.k || entry.kind || CAT_KIND[entry.c || entry.category] || "other",
  };
  if (entry.poster) snap.poster = entry.poster;
  return snap;
}
function createEmptyCombo() {
  const slots = {};
  for (const s of SLOT_DEFS) slots[s.key] = [];
  return { version: 1, slots, updated_at: null };
}
function normalizeCombo(raw) {
  const combo = createEmptyCombo();
  if (!raw || typeof raw !== "object" || !raw.slots) return combo;
  for (const def of SLOT_DEFS) {
    const list = Array.isArray(raw.slots[def.key]) ? raw.slots[def.key] : [];
    const seen = new Set();
    for (const it of list) {
      if (!it || !it.id || seen.has(it.id)) continue;
      seen.add(it.id);
      combo.slots[def.key].push({
        id: String(it.id), title: String(it.title || it.id),
        category: String(it.category || ""), language: String(it.language || "generic"),
        languages: Array.isArray(it.languages) ? it.languages.map(String) : [],
        kind: String(it.kind || "other"),
        ...(it.poster ? { poster: String(it.poster) } : {}),
      });
      if (def.mode === "single") break;
      if (def.max && combo.slots[def.key].length >= def.max) break;
    }
  }
  combo.updated_at = raw.updated_at || null;
  return combo;
}
function comboTotal(combo) {
  return SLOT_DEFS.reduce((n, s) => n + (combo.slots[s.key] || []).length, 0);
}
function comboFind(combo, id) {
  for (const def of SLOT_DEFS) {
    const idx = (combo.slots[def.key] || []).findIndex((it) => it.id === id);
    if (idx >= 0) return { def, idx, item: combo.slots[def.key][idx] };
  }
  return null;
}
/* 加入组合：单选槽位替换旧选，多选叠加。返回 {status, slot, replaced?} */
function addToCombo(combo, entry) {
  const snap = entry.title && entry.category ? { ...entry } : snapshotFromEntry(entry);
  const def = slotForEntry({ c: snap.category });
  const list = combo.slots[def.key];
  if (list.some((it) => it.id === snap.id)) return { status: "exists", slot: def };
  let replaced = null;
  if (def.mode === "single" && list.length) replaced = list[0];
  if (def.mode === "multi" && def.max && list.length >= def.max) return { status: "full", slot: def };
  combo.slots[def.key] = def.mode === "single" ? [snap] : [...list, snap];
  combo.updated_at = new Date().toISOString();
  return { status: replaced ? "replaced" : "added", slot: def, replaced };
}
function removeFromCombo(combo, id) {
  const found = comboFind(combo, id);
  if (!found) return null;
  combo.slots[found.def.key].splice(found.idx, 1);
  combo.updated_at = new Date().toISOString();
  return found;
}
function comboChainText(combo) {
  const parts = [];
  for (const def of SLOT_DEFS) {
    const list = combo.slots[def.key] || [];
    if (!list.length) continue;
    parts.push(`${def.label} ` + list.map((it) => `${it.id}《${it.title}》`).join("、"));
  }
  return parts.join(" + ");
}
function comboCopyText(combo) {
  if (!comboTotal(combo)) return "";
  const lines = ["组合单（俄乌字幕站）", comboChainText(combo), "", "明细："];
  for (const def of SLOT_DEFS) {
    for (const it of combo.slots[def.key] || []) {
      lines.push(`- ${def.label}：${it.id}《${it.title}》`
        + `（${it.category} · ${LANG_LABEL[it.language] || it.language}）`);
    }
  }
  return lines.join("\n");
}
function buildComboExport(combo, now) {
  const slots = {};
  for (const def of SLOT_DEFS) {
    slots[def.key] = {
      label: def.label,
      mode: def.mode,
      items: (combo.slots[def.key] || []).map((it) => ({
        id: it.id, title: it.title, category: it.category,
        language: it.language, languages: it.languages || [], kind: it.kind || "other",
      })),
    };
  }
  return {
    schema: "ru-uk-combo/v1",
    site: "俄乌字幕站",
    generated_at: (now instanceof Date ? now : new Date()).toISOString(),
    total: comboTotal(combo),
    summary: comboChainText(combo),
    slots,
  };
}

/* ---------- 页面状态 ---------- */
const state = {
  items: [], byId: new Map(), categories: [], catOrder: new Map(),
  cat: "", query: "", lang: "ruuk", sort: "default", sample: "ru",
  filtered: [], shown: 0, combo: createEmptyCombo(),
};
const shardCache = new Map();
const $ = (s) => document.querySelector(s);

function mediaUrl(path) {
  if (path && path.includes("media/webm/")) {
    const name = path.split("/").pop();
    const tag = (window.WEBM_RELEASE || {})[name] || "media-webm-1";
    return `https://github.com/${GITHUB_REPO}/releases/download/${tag}/${encodeURIComponent(name)}`;
  }
  return MEDIA_BASE + path;
}
function esc(s) {
  return String(s ?? "").replace(/[&<>"']/g, (c) =>
    ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
}
function toast(msg) {
  const el = document.createElement("div");
  el.className = "toast"; el.textContent = msg;
  document.body.appendChild(el);
  setTimeout(() => el.remove(), 2400);
}
async function copyText(text) {
  try { await navigator.clipboard.writeText(text); return true; } catch { /* 非安全上下文走兜底 */ }
  const ta = document.createElement("textarea");
  ta.value = text; ta.style.position = "fixed"; ta.style.opacity = "0";
  document.body.appendChild(ta); ta.select();
  let ok = false;
  try { ok = document.execCommand("copy"); } catch { ok = false; }
  ta.remove();
  return ok;
}
function downloadBlob(blob, filename) {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = filename;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}

/* ---------- canvas 字幕预览（懒绘制，滚到附近才画） ---------- */
function hashHue(str) {
  let h = 0;
  for (let i = 0; i < str.length; i++) h = (h * 31 + str.charCodeAt(i)) >>> 0;
  return h % 360;
}
function sampleLangFor(entry) {
  const langs = entryLangs(entry);
  if (langs.includes("uk") && !langs.includes("ru")) return "uk";
  if (langs.includes("ru") && !langs.includes("uk")) return "ru";
  return state.sample;
}
const REDUCED_MOTION = typeof matchMedia !== "undefined"
  && matchMedia("(prefers-reduced-motion: reduce)").matches;

/* ---------- 舞台底图（原站实拍照片） ----------
   参数 stage_bg 已补进索引 pv.stage（photo/photo-dark/photo-light）；
   无参数的条目按编号哈希轮换三张，并按文字明暗避开撞色底。 */
const STAGE_DEFS = {
  "photo": { file: "media/stage/stage-photo.jpg", label: "中调实景", color: "#363636" },
  "photo-dark": { file: "media/stage/stage-photo-dark.jpg", label: "暖色夜景", color: "#131828" },
  "photo-light": { file: "media/stage/stage-photo-light.jpg", label: "亮景实拍", color: "#d8d8d8" },
};
const stageImages = {};
for (const [key, def] of Object.entries(STAGE_DEFS)) {
  const img = new Image();
  img.onload = () => redrawDrawnCanvases();
  img.src = MEDIA_BASE + def.file;
  stageImages[key] = img;
}
function colorLuminance(hex) {
  const m = /^#?([0-9a-f]{6})$/i.exec(String(hex || ""));
  if (!m) return 1;
  const n = parseInt(m[1], 16);
  return (0.299 * (n >> 16) + 0.587 * ((n >> 8) & 255) + 0.114 * (n & 255)) / 255;
}
function stageFor(entry) {
  const pv = entry.pv || {};
  if (pv.stage && STAGE_DEFS[pv.stage]) return pv.stage;
  const h = hashHue(entry.id) % 10;
  let stage = h < 5 ? "photo" : h < 8 ? "photo-dark" : "photo-light";
  const lum = colorLuminance(pv.color);
  if (lum < 0.35 && stage === "photo-dark") stage = "photo-light";
  if (lum > 0.8 && stage === "photo-light" && !pv.box) stage = "photo";
  return stage;
}
const bgCache = new WeakMap(); // canvas -> {id, bg} 背景离屏缓存，动画帧只重画文字
function previewBackground(canvas, entry) {
  const stage = stageFor(entry);
  const img = stageImages[stage];
  const ready = img && img.complete && img.naturalWidth > 0;
  const cached = bgCache.get(canvas);
  if (cached && cached.id === entry.id && cached.stage === stage && cached.ready === ready) return cached.bg;
  const W = 360, H = 640;
  const bg = document.createElement("canvas");
  bg.width = W; bg.height = H;
  const ctx = bg.getContext("2d");
  if (ready) {
    // 实拍舞台照片 cover 裁切铺满
    const s = Math.max(W / img.naturalWidth, H / img.naturalHeight);
    const dw = img.naturalWidth * s, dh = img.naturalHeight * s;
    ctx.drawImage(img, (W - dw) / 2, (H - dh) / 2, dw, dh);
  } else {
    ctx.fillStyle = STAGE_DEFS[stage].color;
    ctx.fillRect(0, 0, W, H);
  }
  bgCache.set(canvas, { id: entry.id, stage, ready, bg });
  return bg;
}
function previewFont(pv) {
  const fontSize = Math.max(21, Math.min(52, (pv.size || 84) * 0.36));
  const family = pv.cyr && pv.font
    ? `'${pv.font}', 'Segoe UI', sans-serif`
    : "'Segoe UI', 'Noto Sans', sans-serif";
  return { fontSize, css: `${pv.italic ? "italic " : ""}${pv.bold ? "700" : "400"} ${fontSize}px ${family}` };
}
function strokeFill(ctx, pv, text, x, y, fill) {
  if (pv.outline && pv.ow) {
    ctx.lineWidth = Math.max(2, pv.ow * 0.9);
    ctx.strokeStyle = pv.outline; ctx.lineJoin = "round";
    ctx.strokeText(text, x, y);
  }
  ctx.fillStyle = fill;
  ctx.fillText(text, x, y);
}
const easeOut = (t) => 1 - Math.pow(1 - t, 3);
const clamp01 = (t) => Math.min(1, Math.max(0, t));

function hexA(hex, alpha) {
  const m = /^#?([0-9a-f]{6})$/i.exec(String(hex || ""));
  if (!m) return hex;
  const n = parseInt(m[1], 16);
  return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${alpha})`;
}
function shade(hex, f) { // f>1 提亮 <1 压暗
  const m = /^#?([0-9a-f]{6})$/i.exec(String(hex || ""));
  if (!m) return hex;
  const n = parseInt(m[1], 16);
  const c = (v) => Math.min(255, Math.round(v * f));
  return `rgb(${c((n >> 16) & 255)},${c((n >> 8) & 255)},${c(n & 255)})`;
}
function rr(ctx, x, y, w, h, r) {
  r = Math.max(0, Math.min(r, w / 2, h / 2));
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}
/* 背景框/条带：按 box 色+透明度+圆角+brush 样式画，明显可见 */
function drawBox(ctx, pv, x, y, w, h, alpha) {
  const brush = pv.brush || "";
  const op = pv.boxop != null ? Math.max(0.55, pv.boxop / 255) : 0.92;
  let radius = pv.radius != null ? pv.radius * 0.36 : 14;
  if (/pill|capsule/.test(brush)) radius = h / 2;
  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.shadowColor = "rgba(0,0,0,.45)"; ctx.shadowBlur = 18; ctx.shadowOffsetY = 6;
  if (/parchment|paper|vellum|stationery|letter|kraft|ivory|cream|linen|blush|sage|slate|bookmark/.test(brush)) {
    const g = ctx.createLinearGradient(x, y, x, y + h);
    g.addColorStop(0, shade(pv.box, 1.18)); g.addColorStop(1, shade(pv.box, 0.92));
    ctx.globalAlpha = alpha * Math.max(op, 0.9);
    ctx.fillStyle = g;
  } else if (/velvet|silk|cathedral/.test(brush)) {
    const g = ctx.createLinearGradient(x, y, x + w, y + h);
    g.addColorStop(0, shade(pv.box, 1.25)); g.addColorStop(0.5, pv.box); g.addColorStop(1, shade(pv.box, 0.7));
    ctx.globalAlpha = alpha * op;
    ctx.fillStyle = g;
  } else {
    ctx.globalAlpha = alpha * op;
    ctx.fillStyle = pv.box;
  }
  rr(ctx, x, y, w, h, radius); ctx.fill();
  ctx.shadowBlur = 0; ctx.shadowOffsetY = 0;
  if (/gold|parchment|velvet|cathedral|bookmark|silk/.test(brush)) {
    ctx.globalAlpha = alpha * 0.9;
    ctx.lineWidth = 2; ctx.strokeStyle = pv.hl || "#d4af37";
    rr(ctx, x + 3, y + 3, w - 6, h - 6, Math.max(4, radius - 3)); ctx.stroke();
  }
  if (/bottom_/.test(brush)) {
    ctx.globalAlpha = alpha;
    ctx.fillStyle = pv.hl || "#d4af37";
    ctx.fillRect(x + 14, y + h - 7, w - 28, 4);
  }
  ctx.restore();
}
function textShadow(ctx, pv, glowPulse) {
  if (pv.glow) {
    ctx.shadowColor = pv.hl || "#ffd400";
    ctx.shadowBlur = 20 + 10 * (glowPulse || 0);
    ctx.shadowOffsetY = 0;
  } else if (pv.shadow) {
    ctx.shadowColor = hexA(pv.shadow, 0.85);
    ctx.shadowBlur = Math.min(22, (pv.shb || 8) * 1.1);
    ctx.shadowOffsetY = 3;
  } else {
    ctx.shadowColor = "rgba(0,0,0,.55)"; ctx.shadowBlur = 8; ctx.shadowOffsetY = 2;
  }
}
function fillFor(ctx, pv, base, y, fontSize) {
  if (pv.grad && pv.grad.length > 1) {
    const g = ctx.createLinearGradient(0, y - fontSize / 2, 0, y + fontSize / 2);
    pv.grad.forEach((c, i) => g.addColorStop(i / (pv.grad.length - 1), c));
    return g;
  }
  return base;
}

/* 动态字幕 v3：按 animation 类型入场 + 卡拉OK逐词高亮推进 + 光标跟随。
   已念词用 hl 高亮色，当前词 hlbg 胶囊底+放大跳动，光标下划线平滑跟随；
   背景框按 box/brush 参数，阴影/发光/渐变/描边按参数。 */
function drawSubtitleFrame(ctx, entry, now) {
  const pv = entry.pv || {};
  const W = 360, H = 640;
  const lines = SAMPLES[sampleLangFor(entry)].map((s) => (pv.upper ? s.toUpperCase() : s));
  let { fontSize, css } = previewFont(pv);
  ctx.textAlign = "left"; ctx.textBaseline = "middle";
  // 自动缩字号：最长行（含放大动画峰值约 1.16 倍）不超出卡片宽
  ctx.font = css;
  const rawMaxW = Math.max(...lines.map((l) => ctx.measureText(l).width));
  if (rawMaxW > 272) {
    fontSize = Math.max(15, fontSize * 272 / rawMaxW);
    css = css.replace(/[\d.]+px/, fontSize + "px");
    ctx.font = css;
  }
  const lineH = fontSize * 1.34;
  const cy = H * Math.min(0.82, Math.max(0.3, pv.posy || 0.62));
  const totalH = lineH * lines.length;
  const spaceW = ctx.measureText(" ").width;
  // 词布局
  let wordTotal = 0;
  const layout = lines.map((line, li) => {
    const words = line.split(" ").filter(Boolean).map((w) => ({ w, width: ctx.measureText(w).width, li }));
    const lw = words.reduce((a, b) => a + b.width, 0) + spaceW * (words.length - 1);
    let x = W / 2 - lw / 2;
    words.forEach((o) => { o.x = x; o.y = cy - totalH / 2 + lineH * (li + 0.5); o.idx = wordTotal++; x += o.width + spaceW; });
    return { words, lw };
  });
  const maxW = Math.max(...layout.map((l) => l.lw));

  const anim = pv.anim || "";
  const CYCLE = 3600;
  const phase = now == null ? 0.55
    : (((now + hashHue(entry.id) * 37) % CYCLE) + CYCLE) % CYCLE / CYCLE;
  const enter = clamp01(phase / 0.22);
  const exit = clamp01((phase - 0.88) / 0.12);
  const alpha = Math.min(easeOut(enter), 1 - exit);
  const sweep = clamp01((phase - 0.12) / 0.66);        // 卡拉OK推进 0..1
  const activeFloat = sweep * wordTotal;               // 当前词（浮点，光标平滑跟随）
  const glowPulse = 0.5 + 0.5 * Math.sin(phase * Math.PI * 4);

  let dx = 0, dy = 0, scale = 1;
  if (/slide_up|char_float/.test(anim)) dy = (1 - easeOut(enter)) * 34 - exit * 16;
  else if (/slide_down/.test(anim)) dy = -(1 - easeOut(enter)) * 34 + exit * 16;
  else if (/slide_left|stagger/.test(anim)) dx = (1 - easeOut(enter)) * 60;
  else if (/slide_right/.test(anim)) dx = -(1 - easeOut(enter)) * 60;
  else if (/pop|zoom|bounce|elastic|squash|spread|slam/.test(anim)) scale = 0.9 + 0.1 * easeOut(enter);
  else dy = (1 - easeOut(enter)) * 18 - exit * 12;
  if (/floating|wave/.test(anim)) dy += Math.sin(phase * Math.PI * 2) * 5;

  ctx.save();
  ctx.translate(W / 2 + dx, cy + dy);
  ctx.scale(scale, scale);
  ctx.translate(-W / 2, -cy);
  const wipe = /wipe/.test(anim) ? easeOut(enter) : 1;
  if (wipe < 1) { ctx.beginPath(); ctx.rect(0, 0, W * wipe, H); ctx.clip(); }

  if (pv.box) {
    const padX = 24, padY = 18;
    let bw = Math.min(W - 20, maxW + padX * 2);
    if (pv.dyn) bw = Math.min(W - 20, 60 + (maxW + padX * 2 - 60) * easeOut(enter));
    drawBox(ctx, pv, (W - bw) / 2, cy - totalH / 2 - padY, bw, totalH + padY * 2, alpha);
  }

  const typewriter = /typewriter/.test(anim);
  const totalChars = lines.join(" ").length;
  const revealed = typewriter ? Math.floor(clamp01((phase - 0.05) / 0.6) * totalChars) : totalChars;
  let charSeen = 0, cursorPos = null;

  for (const { words } of layout) {
    for (const o of words) {
      const isActive = activeFloat >= o.idx && activeFloat < o.idx + 1;
      const spoken = activeFloat >= o.idx + 1;
      const wordEnter = /pop|zoom|bounce|elastic|jump|random|focus|stack|kinetic|magnetic|sticker/.test(anim)
        ? clamp01((sweep * (wordTotal + 1) - o.idx) / 0.7)
        : clamp01((enter * (wordTotal + 6) - o.idx) / 4);
      let wa = alpha * (typewriter ? 1 : Math.max(0.25, wordEnter));
      if (/fade|blur|mist|dissolve/.test(anim)) wa = alpha;
      const popScale = isActive && pv.karaoke ? 1 + 0.16 * Math.sin(clamp01(activeFloat - o.idx) * Math.PI) : 1;
      const bob = /wave|floating|bounce|jump/.test(anim) ? Math.sin(phase * Math.PI * 4 + o.idx) * 3 : 0;

      ctx.save();
      ctx.translate(o.x + o.width / 2, o.y + bob + (1 - easeOut(wordEnter)) * 10);
      ctx.scale(popScale, popScale);
      ctx.translate(-(o.x + o.width / 2), -(o.y + bob));
      // 当前词高亮胶囊底（highlight_bg）
      if (isActive && pv.hlbg) {
        ctx.save();
        ctx.globalAlpha = alpha;
        ctx.fillStyle = pv.hlbg;
        rr(ctx, o.x - 7, o.y - fontSize * 0.62, o.width + 14, fontSize * 1.24, fontSize * 0.32);
        ctx.fill(); ctx.restore();
      }
      textShadow(ctx, pv, glowPulse);
      ctx.globalAlpha = wa;
      const base = pv.color || "#fff";
      // pv.hl 常为深色（压 hlbg 高亮底用）；无 hlbg 且与底框撞色时不用，避免深字压深底
      const hlUsable = pv.hl && (!pv.box || Math.abs(colorLuminance(pv.hl) - colorLuminance(pv.box)) > 0.3);
      let fill = (spoken || isActive) && hlUsable ? pv.hl : base;
      if (isActive && pv.hlbg) fill = base; // 胶囊底上用原文字色，保证对比
      if (typewriter) {
        let x = o.x;
        for (const ch of o.w) {
          if (charSeen < revealed) strokeFill(ctx, pv, ch, x, o.y, fillFor(ctx, pv, fill, o.y, fontSize));
          else if (charSeen === revealed) cursorPos = { x, y: o.y };
          x += ctx.measureText(ch).width;
          charSeen++;
        }
        charSeen++; // 空格
      } else {
        if (pv.extr) {
          ctx.save(); ctx.shadowBlur = 0;
          for (let d = 4; d >= 1; d--) strokeFill(ctx, pv, o.w, o.x + d, o.y + d, shade(base, 0.45));
          ctx.restore(); textShadow(ctx, pv, glowPulse); ctx.globalAlpha = wa;
        }
        strokeFill(ctx, pv, o.w, o.x, o.y, fillFor(ctx, pv, fill, o.y, fontSize));
      }
      ctx.restore();
    }
  }

  // 光标跟随：下划线平滑滑到当前词下方（卡拉OK/下划线类效果）
  if (!typewriter && (pv.karaoke || pv.und || /underline|karaoke|quill|laser/.test(anim))) {
    const flat = layout.flatMap((l) => l.words);
    const i0 = Math.min(flat.length - 1, Math.floor(activeFloat));
    const i1 = Math.min(flat.length - 1, i0 + 1);
    const f = clamp01(activeFloat - i0);
    const a = flat[i0], b = flat[i1];
    const cx = a.x + (b.x - a.x) * f, cw = a.width + (b.width - a.width) * f;
    const cyy = a.y + (b.y - a.y) * f + fontSize * 0.72;
    ctx.save();
    ctx.globalAlpha = alpha * (phase > 0.12 && phase < 0.86 ? 1 : 0.35);
    ctx.fillStyle = pv.hlbg || pv.hl || "#ffd400";
    ctx.shadowColor = ctx.fillStyle; ctx.shadowBlur = 10;
    rr(ctx, cx - 3, cyy, cw + 6, 5, 2.5); ctx.fill();
    ctx.restore();
  }
  // 打字机光标块闪烁
  if (typewriter && cursorPos && Math.floor(phase * 10) % 2 === 0) {
    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.fillStyle = pv.hl || "#ffd400";
    ctx.fillRect(cursorPos.x + 2, cursorPos.y - fontSize * 0.55, Math.max(3, fontSize * 0.14), fontSize * 1.1);
    ctx.restore();
  }
  ctx.restore();
}

/* 滚动字幕/覆层兜底 v4：逐行胶囊（原站形态）——当前行实色胶囊+原文字色，
   上下行半透明灰胶囊+淡字，逐行滚动推进，无大块底框。
   注意 pv.hl 是卡拉OK当前词色（常为深色、压在 hlbg 高亮底上），
   不能拿来当当前行文字色，否则深字压深底看不见。 */
function drawScrollFrame(ctx, entry, now) {
  const pv = entry.pv || {};
  const W = 360, H = 640;
  const lang = sampleLangFor(entry);
  const isSubtitle = entry.k === "subtitle";
  const baseLines = (isSubtitle ? SAMPLES_SCROLL[lang] : SAMPLES[lang])
    .map((s) => (pv.upper ? s.toUpperCase() : s));
  const { fontSize, css } = previewFont(pv);
  let fs = Math.min(fontSize, isSubtitle ? 27 : 34);
  ctx.font = css.replace(`${fontSize}px`, `${fs}px`);
  const scrollMaxW = Math.max(...baseLines.map((l) => ctx.measureText(l).width));
  if (scrollMaxW > 292) {
    fs = Math.max(13, fs * 292 / scrollMaxW);
    ctx.font = css.replace(`${fontSize}px`, `${fs}px`);
  }
  ctx.textAlign = "left"; ctx.textBaseline = "middle";
  const cy = H * Math.min(0.8, Math.max(0.34, pv.posy || 0.6));
  const lines = [...baseLines, ...baseLines, ...baseLines];
  const lineH = fs * 1.95;
  const totalH = lineH * baseLines.length;
  const speed = 22; // px/s 竖向滚动
  const offset = now == null ? totalH * 0.5
    : ((now / 1000 * speed + hashHue(entry.id) * 2) % totalH + totalH) % totalH;
  const arch = pv.arch || "";
  const boxColor = pv.box || "#0f172a";
  const boxLum = colorLuminance(boxColor);
  const activeText = pv.color && Math.abs(colorLuminance(pv.color) - boxLum) > 0.35
    ? pv.color : (boxLum > 0.5 ? "#141414" : "#ffffff");
  const viewH = lineH * 3.4;
  for (let rep = -1; rep <= 1; rep++) {
    lines.forEach((line, i) => {
      const y = cy + (i * lineH - offset) + rep * totalH * 3 - totalH;
      if (y < cy - viewH / 2 - lineH || y > cy + viewH / 2 + lineH) return;
      const dist = Math.abs(y - cy) / (viewH / 2);
      const edgeFade = clamp01(1.12 - dist * 1.12);
      const isActive = Math.abs(y - cy) < lineH / 2;
      const lw = ctx.measureText(line).width;
      const x = pv.align === "left" || /left_apple/.test(arch) ? 34 : W / 2 - lw / 2;
      const padX = Math.max(12, fs * 0.55), capH = fs * 1.5;
      const capX = Math.max(6, x - padX), capW = Math.min(W - 12, lw + padX * 2);
      const radius = Math.min(capH / 2, pv.radius != null ? pv.radius * 0.36 : capH / 2);
      ctx.save();
      ctx.globalAlpha = Math.max(0.1, edgeFade);
      // 逐行胶囊：当前行实色（box 色+不透明度），非当前行半透明灰
      if (isActive && pv.box) {
        drawBox(ctx, pv, capX, y - capH / 2, capW, capH, 1);
      } else if (isActive) {
        ctx.fillStyle = hexA(boxColor, 0.93);
        rr(ctx, capX, y - capH / 2, capW, capH, radius); ctx.fill();
      } else {
        ctx.fillStyle = "rgba(125,130,140,.42)";
        rr(ctx, capX, y - capH / 2, capW, capH, radius); ctx.fill();
      }
      if (isActive && (/laser|underline/.test(arch) || pv.und)) {
        ctx.fillStyle = pv.twact || pv.hlbg || "#ffd400";
        rr(ctx, x - 4, y + fs * 0.72, lw + 8, 4, 2); ctx.fill();
      }
      textShadow(ctx, pv, 0.5);
      const fill = isActive ? activeText : hexA(activeText, 0.62);
      if (pv.tw && isActive) {
        // 打字机：当前行逐字显现 + 闪烁光标
        const prog = ((now == null ? 0.6 : (now / 2400) % 1) + 1) % 1;
        const chars = [...line];
        const shownN = Math.floor(prog * (chars.length + 4));
        let cx2 = x;
        chars.forEach((ch, j) => {
          ctx.globalAlpha = Math.max(0.1, edgeFade) * (j < shownN ? 1 : 0.28);
          strokeFill(ctx, pv, ch, cx2, y, fill);
          cx2 += ctx.measureText(ch).width;
          if (j === shownN - 1 && pv.twcur && Math.floor((now || 0) / 450) % 2 === 0) {
            ctx.save(); ctx.globalAlpha = 1; ctx.shadowBlur = 0;
            ctx.fillStyle = pv.twact || pv.hlbg || "#ffd400";
            ctx.fillRect(cx2 + 2, y - fs * 0.55, 3.5, fs * 1.1);
            ctx.restore();
          }
        });
      } else {
        strokeFill(ctx, pv, line, x, y, fillFor(ctx, pv, fill, y, fs));
      }
      ctx.restore();
    });
  }
}


/* ---------- 原站 VideoKit 渲染内核（朋友原站脚本，本地整合） ----------
   字幕/覆层预览改用原站 canvas 渲染：bundle + AE 排版 + bridge + advent。
   脚本按需懒加载（首张字幕/覆层卡片可见时），加载/详情未就绪时先用近似渲染兜底。
   示例文案经 adj.text 传入俄/乌祈祷短句；字体走本站 fonts.css，不向外发请求。 */
const vkState = { loading: null, bridge: null, failed: false };
function loadScriptOnce(src) {
  return new Promise((resolve, reject) => {
    const el = document.createElement("script");
    el.src = src; el.async = false;
    el.onload = resolve; el.onerror = () => reject(new Error("脚本加载失败: " + src));
    document.head.appendChild(el);
  });
}
function ensureVk() {
  if (vkState.bridge || vkState.failed) return vkState.loading || Promise.resolve();
  if (!vkState.loading) {
    vkState.loading = (async () => {
      await loadScriptOnce("assets/js/vk/vk-kernel.bundle.min.js");
      await loadScriptOnce("assets/js/vk/reels-ae-typography.js");
      await loadScriptOnce("assets/js/vk/advent-player.js");
      vkState.bridge = await import("./vk/vk-kernel-bridge.js?v=8");
      if (document.fonts?.load) {
        for (const fam of ["Nunito", "BeVietnamPro-Bold", "Merriweather", "Bad Script", "Lobster", "Roboto Condensed", "Montserrat"]) {
          document.fonts.load(`700 40px '${fam}'`).then(() => redrawDrawnCanvases()).catch(() => {});
        }
      }
      redrawDrawnCanvases();
    })().catch((e) => {
      vkState.failed = true;
      console.warn("VideoKit 内核加载失败，预览暂回退近似渲染，稍后重试", e);
      setTimeout(() => { vkState.failed = false; vkState.loading = null; ensureVk(); }, 5000);
    });
  }
  return vkState.loading;
}
function ensureVkStyle(entry) {
  if (entry._vkStyle !== undefined) return;
  entry._vkStyle = null; // 加载中
  loadDetail(entry).then((detail) => {
    entry._vkDetail = detail || null;
    entry._vkStyle = detail?.style || false;
    const fam = entry.pv?.font;
    if (fam && document.fonts?.load) {
      document.fonts.load(`700 40px '${fam}'`).then(() => redrawDrawnCanvases()).catch(() => {});
    }
    redrawDrawnCanvases();
  }).catch(() => { entry._vkStyle = false; });
}
function getRawStyleParams(item) {
  const s = item.style || {};
  if (s.raw_style_params) return s.raw_style_params;
  const cols = s.colors || {}, typo = s.typography || {}, lay = s.layout || {}, eff = s.effects || {};
  return {
    font_family: typo.font_family || item.font_family || "Montserrat",
    fontsize: Number(typo.fontsize_1080p) || 88,
    bold: typo.bold !== false, italic: Boolean(typo.italic), uppercase: Boolean(typo.uppercase),
    color_text: cols.text || "#FFFFFF", color_high: cols.highlight || "#FFD400",
    color_high_bg: cols.highlight_bg || null,
    use_stroke: Number(cols.outline_width_px) > 0,
    border_width: Number(cols.outline_width_px) || 0,
    color_outline: cols.outline || "#000000",
    use_box: Boolean(cols.box_bg), color_bg: cols.box_bg || "#181818",
    opacity_bg: Number(cols.box_opacity_0_255) || 225,
    box_radius: Number(cols.box_radius_px ?? 14),
    box_brush_style: cols.box_brush_style || "rect",
    pos_x: Number(lay.pos_x_norm ?? 0.5), pos_y: Number(lay.pos_y_norm ?? 0.7),
    anim_in_type: eff.animation || "pop",
    dynamic_box: Boolean(eff.dynamic_box),
    extrude_3d_enabled: Boolean(eff.extrude_3d),
    stroke_expand_enabled: Boolean(eff.stroke_expand),
    scrolling_mode: Boolean(eff.scrolling_mode),
    fullpage_typewriter: Boolean(eff.fullpage_typewriter),
  };
}
function drawVkPreview(canvas, entry, now) {
  const style = entry._vkStyle;
  if (!vkState.bridge || !style) return false;
  const lang = sampleLangFor(entry);
  const isScrollSubtitle = entry.k === "subtitle" && entry.pv && entry.pv.scroll;
  const text = (isScrollSubtitle ? SAMPLES_SCROLL[lang] : SAMPLES[lang]).join("\n");
  const sec = REDUCED_MOTION ? 1.62 : now / 1000 + (hashHue(entry.id) % 11) * 0.23;
  try {
    if (style.engine === "advent-1") {
      if (!window.Advent?.draw) return false;
      window.Advent.draw(canvas, style, sec, lang, { text, scale: 0.92 });
    } else if (entry.k === "overlay" || entry.c === "滚动字幕覆层") {
      vkState.bridge.drawVkOverlayPreviewFrame(canvas, style, { text }, REDUCED_MOTION ? 2.6 : sec, null);
    } else {
      const item = { style, font_family: entry._vkDetail?.font_family || entry.pv?.font };
      const raw = { ...getRawStyleParams(item) };
      // 字号封顶：俄/乌示例最长行在设计宽 1080 内不溢出（含放大动画余量）
      if (Number(raw.fontsize) > 112) raw.fontsize = 112;
      vkState.bridge.drawVkSubtitlePreviewFrame(canvas, raw, { text }, sec, REDUCED_MOTION);
    }
    return true;
  } catch (e) {
    if (!entry._vkErr) { entry._vkErr = true; console.warn("VideoKit 预览绘制失败，回退近似渲染", entry.id, e); }
    return false;
  }
}
function setCanvasStageBg(canvas, entry) {
  const stage = stageFor(entry);
  if (canvas.dataset.stageFor === entry.id + "|" + stage) return;
  canvas.dataset.stageFor = entry.id + "|" + stage;
  const def = STAGE_DEFS[stage];
  canvas.style.backgroundColor = def.color;
  canvas.style.backgroundImage = `url("${MEDIA_BASE}${def.file}")`;
  canvas.style.backgroundSize = "cover";
  canvas.style.backgroundPosition = "center";
}

function drawPreview(canvas, entry, now) {
  const W = canvas.dataset.detail ? 540 : 360, H = canvas.dataset.detail ? 960 : 640;
  if (canvas.width !== W || canvas.height !== H) { canvas.width = W; canvas.height = H; }
  ensureVk();
  ensureVkStyle(entry);
  setCanvasStageBg(canvas, entry);
  if (drawVkPreview(canvas, entry, now)) { canvas.dataset.drawn = "1"; return; }
  const ctx = canvas.getContext("2d");
  ctx.save();
  ctx.scale(W / 360, H / 640);
  ctx.drawImage(previewBackground(canvas, entry), 0, 0);
  const t = REDUCED_MOTION ? null : now;
  if (entry.pv && entry.pv.scroll) drawScrollFrame(ctx, entry, t);
  else drawSubtitleFrame(ctx, entry, t);
  ctx.restore();
  canvas.dataset.drawn = "1";
}

/* ---------- 动画调度：单 rAF 循环，只画视口内卡片 + 详情大预览 ---------- */
const animCanvases = new Map(); // canvas -> {entry, visible, detail}
let rafId = null, lastFrameAt = 0;
function ensureAnimLoop() {
  if (!rafId && !REDUCED_MOTION) rafId = requestAnimationFrame(animTick);
}
function animTick(now) {
  rafId = null;
  if (now - lastFrameAt >= 33) { // 约 30fps，够顺滑且省电
    lastFrameAt = now;
    let anyVisible = false;
    for (const [cv, st] of animCanvases) {
      if (!cv.isConnected) { animCanvases.delete(cv); continue; }
      if (st.visible || st.detail) { drawPreview(cv, st.entry, now); anyVisible = true; }
    }
    if (!anyVisible) return; // 全部离屏则停循环，观察器会再唤醒
  }
  ensureAnimLoop();
}
function registerAnimCanvas(canvas, entry, detail) {
  const st = animCanvases.get(canvas) || { entry, visible: false, detail: false };
  st.entry = entry;
  if (detail) st.detail = true;
  animCanvases.set(canvas, st);
  drawPreview(canvas, entry, performance.now());
  ensureAnimLoop();
  return st;
}
const canvasObserver = typeof IntersectionObserver !== "undefined"
  ? new IntersectionObserver((entries) => {
      for (const en of entries) {
        const entry = state.byId.get(en.target.dataset.preview);
        if (!entry) continue;
        const st = registerAnimCanvas(en.target, entry, false);
        st.visible = en.isIntersecting;
        if (en.isIntersecting) ensureAnimLoop();
      }
    }, { rootMargin: "120px" })
  : null;
function observeCanvases(root) {
  root.querySelectorAll("canvas[data-preview]").forEach((cv) => {
    if (cv.dataset.observed) return;
    cv.dataset.observed = "1";
    if (canvasObserver) canvasObserver.observe(cv);
    else { const e = state.byId.get(cv.dataset.preview); if (e) registerAnimCanvas(cv, e, false).visible = true; }
  });
}
function redrawDrawnCanvases() {
  for (const [cv, st] of animCanvases) {
    if (cv.isConnected) drawPreview(cv, st.entry, performance.now());
  }
  ensureAnimLoop();
}

/* ---------- 列表 ---------- */
function langScore(it) { // 默认排序：同分类内俄乌版优先，其次通用，其余语言靠后
  const langs = entryLangs(it);
  if (!isGeneric(it) && (langs.includes("ru") || langs.includes("uk"))) return 0;
  if (isGeneric(it)) return 1;
  return 2;
}
function compareId(a, b) {
  return a._prefix.localeCompare(b._prefix) || a._n - b._n
    || a._suffix.localeCompare(b._suffix) || a.id.localeCompare(b.id);
}
function applyFilters() {
  const q = state.query.trim().toLowerCase();
  const base = state.items.filter((it) =>
    langMatch(it, state.lang) && (!q || it._q.includes(q)));
  // 分类条数随语言/搜索筛选更新（不含当前分类本身，便于横向比较）
  const counts = new Map();
  for (const it of base) counts.set(it.c, (counts.get(it.c) || 0) + 1);
  renderCatNav(base.length, counts);

  let list = state.cat ? base.filter((it) => it.c === state.cat) : [...base];
  if (state.sort === "latest") list.sort((a, b) => b._n - a._n || compareId(a, b));
  else if (state.sort === "id") list.sort(compareId);
  else if (state.sort === "hot") list.sort((a, b) => (b.dl || 0) - (a.dl || 0) || a._i - b._i);
  else list.sort((a, b) =>
    (state.catOrder.get(a.c) ?? 99) - (state.catOrder.get(b.c) ?? 99)
    || langScore(a) - langScore(b) || a._i - b._i);
  state.filtered = list;
  state.shown = 0;
  $("#grid").innerHTML = "";
  renderMore();
  $("#result-line").innerHTML =
    `${esc(state.cat || "全部")} · ${esc(LANG_MODE_LABEL[state.lang] || state.lang)}`
    + ` · 共 <strong>${list.length.toLocaleString()}</strong> 条`
    + (q ? ` · 搜索「${esc(state.query.trim())}」` : "");
}
function renderCatNav(total, counts) {
  const nav = $("#cat-nav");
  nav.innerHTML =
    `<button type="button" data-cat="" class="${state.cat ? "" : "on"}">全部`
    + `<span class="cnt">${total.toLocaleString()}</span></button>`
    + state.categories.map((c) =>
      `<button type="button" data-cat="${esc(c.name)}" class="${state.cat === c.name ? "on" : ""}">`
      + `${esc(c.name)}<span class="cnt">${(counts.get(c.name) || 0).toLocaleString()}</span></button>`).join("");
}
function renderLangCounts() {
  document.querySelectorAll("#lang-filter button[data-lang]").forEach((btn) => {
    const n = state.items.reduce((acc, it) => acc + (langMatch(it, btn.dataset.lang) ? 1 : 0), 0);
    btn.querySelector(".cnt")?.remove();
    const span = document.createElement("span");
    span.className = "cnt"; span.textContent = n.toLocaleString();
    btn.appendChild(span);
  });
}

function cardHtml(it) {
  const isElement = ELEMENT_CATS.includes(it.c);
  let thumb;
  if (it.poster) {
    thumb = `<div class="thumb${isElement ? " checker" : ""}">
      <span class="badge">${esc(it.c)}</span>
      <img loading="lazy" src="${esc(mediaUrl(it.poster))}" alt="${esc(it.t)}">
      ${it.webm ? `<video muted loop playsinline preload="none" data-src="${esc(mediaUrl(it.webm))}"></video>
      <button class="play-btn" type="button" title="播放/暂停预览" aria-label="播放预览">▶</button>` : ""}
    </div>`;
  } else if (it.pv) {
    thumb = `<div class="thumb">
      <span class="badge badge-r">${esc(STAGE_DEFS[stageFor(it)].label)}</span>
      <canvas data-preview="${esc(it.id)}"></canvas></div>`;
  } else {
    thumb = `<div class="thumb"><span class="badge">${esc(it.c)}</span>
      <div class="text-thumb"><div class="icon">${CAT_ICON[it.c] || "✦"}</div>
      <div class="desc">${esc(it.desc || it.t)}</div></div></div>`;
  }
  const langTags = isGeneric(it)
    ? `<span class="tag-generic">通用</span>`
    : entryLangs(it).map((l) =>
        `<span class="${l === "ru" || l === "uk" ? "tag-ruuk" : ""}">${esc(LANG_LABEL[l] || l)}</span>`).join("");
  const srcTags = (it.src || []).map((s) => `<span>${esc(SITE_LABEL[s] || s)}</span>`).join("");
  const inCombo = !!comboFind(state.combo, it.id);
  return `<article class="card" data-id="${esc(it.id)}" tabindex="0" role="button"
      aria-label="${esc(it.id)} ${esc(it.t)}">
    ${thumb}
    <div class="card-meta">
      <div class="id">${esc(it.id)}</div>
      <div class="title">${esc(it.t)}</div>
      <div class="tags">${langTags}${srcTags}</div>
      <button type="button" class="add-combo-btn${inCombo ? " in-combo" : ""}" data-add="${esc(it.id)}">
        ${inCombo ? "✓ 已加入组合" : "＋ 加入组合"}</button>
    </div></article>`;
}

function renderMore() {
  const grid = $("#grid");
  if (!state.filtered.length) {
    let hint = "换个关键词或分类试试。";
    if ((state.lang === "ru" || state.lang === "uk" || state.lang === "ruuk")
        && LANGUAGE_CATS.includes(state.cat)) {
      hint = "该分类暂无俄乌版预设（ru/uk 正在补充），可切到「全部语言」看 vi/my/tl 原版样式，预览文案已是俄乌示例。";
    } else if (state.lang === "generic" && LANGUAGE_CATS.includes(state.cat)) {
      hint = "字幕/覆层是语言类，不在「通用元素」里；通用类为粒子、小元素、边框、音乐、节奏、写词母版。";
    } else if (state.lang === "tl" && LANGUAGE_CATS.includes(state.cat)) {
      hint = "该分类暂无菲律宾语（tl）预设，可切到「全部语言」看看。";
    }
    grid.innerHTML = `<div class="empty">没有符合条件的预设。<br>${hint}</div>`;
    $("#load-more").hidden = true; $("#end-line").hidden = true;
    return;
  }
  const next = state.filtered.slice(state.shown, state.shown + PAGE_SIZE);
  grid.insertAdjacentHTML("beforeend", next.map(cardHtml).join(""));
  observeCanvases(grid);
  state.shown += next.length;
  $("#load-more").hidden = state.shown >= state.filtered.length;
  $("#end-line").hidden = state.shown < state.filtered.length;
}

/* ---------- 组合单 UI ---------- */
function loadCombo() {
  try {
    const raw = localStorage.getItem(COMBO_STORAGE_KEY);
    state.combo = normalizeCombo(raw ? JSON.parse(raw) : null);
  } catch { state.combo = createEmptyCombo(); }
}
function saveCombo() {
  try { localStorage.setItem(COMBO_STORAGE_KEY, JSON.stringify(state.combo)); } catch { /* 忽略 */ }
}
function syncComboButtons() {
  document.querySelectorAll("[data-add]").forEach((btn) => {
    const inCombo = !!comboFind(state.combo, btn.dataset.add);
    btn.classList.toggle("in-combo", inCombo);
    btn.textContent = inCombo ? "✓ 已加入组合" : "＋ 加入组合";
  });
  const detailBtn = $("#detail-add-combo");
  if (detailBtn) {
    const inCombo = !!comboFind(state.combo, detailBtn.dataset.add);
    detailBtn.classList.toggle("in-combo", inCombo);
    detailBtn.textContent = inCombo ? "✓ 已加入组合（点击移出）" : "＋ 加入组合";
  }
}
function renderCombo() {
  const total = comboTotal(state.combo);
  $("#combo-count").textContent = total;
  $("#combo-slots").innerHTML = SLOT_DEFS.map((def) => {
    const list = state.combo.slots[def.key] || [];
    const items = list.length ? list.map((it) => `
      <div class="combo-item" data-open="${esc(it.id)}" title="点击查看详情">
        ${it.poster
          ? `<img loading="lazy" src="${esc(mediaUrl(it.poster))}" alt="">`
          : `<div class="combo-thumb-icon">${CAT_ICON[it.category] || "✦"}</div>`}
        <div class="combo-item-meta">
          <div class="id">${esc(it.id)}</div>
          <div class="title">${esc(it.title)}</div>
          <div class="sub">${esc(it.category)} · ${esc(LANG_LABEL[it.language] || it.language)}</div>
        </div>
        <button type="button" class="combo-remove" data-remove="${esc(it.id)}"
          aria-label="移出 ${esc(it.id)}">×</button>
      </div>`).join("")
      : `<p class="combo-empty">未选</p>`;
    return `<section class="combo-slot">
      <h3>${esc(def.label)}<span class="slot-mode">${def.mode === "multi" ? `可多选（${list.length}/${def.max}）` : "单选"}</span></h3>
      ${items}</section>`;
  }).join("");
  $("#combo-summary").textContent = total ? comboCopyText(state.combo) : "尚未选择任何预设。";
  syncComboButtons();
}
function toggleCombo(entry) {
  const existing = comboFind(state.combo, entry.id);
  if (existing) {
    removeFromCombo(state.combo, entry.id);
    saveCombo(); renderCombo();
    toast(`已移出组合：${entry.id}`);
    return;
  }
  const res = addToCombo(state.combo, entry);
  if (res.status === "full") { toast(`「${res.slot.label}」最多选 ${res.slot.max} 条`); return; }
  saveCombo(); renderCombo();
  toast(res.status === "replaced"
    ? `${res.slot.label}已替换：${res.replaced.id} → ${entry.id}（组合共 ${comboTotal(state.combo)} 条）`
    : `已加入组合：${res.slot.label} ${entry.id}（共 ${comboTotal(state.combo)} 条）`);
}
function openCombo() {
  $("#combo-backdrop").hidden = false;
  $("#combo-drawer").hidden = false;
  document.body.style.overflow = "hidden";
  $("#combo-close").focus();
}
function closeCombo() {
  $("#combo-backdrop").hidden = true;
  $("#combo-drawer").hidden = true;
  if ($("#modal").hidden) document.body.style.overflow = "";
}

/* ---------- 详情 ---------- */
async function loadDetail(entry) {
  if (!shardCache.has(entry.shard)) {
    const res = await fetch(`data/details/${entry.shard}`);
    if (!res.ok) throw new Error("详情分片加载失败: " + entry.shard);
    shardCache.set(entry.shard, await res.json());
  }
  return shardCache.get(entry.shard)[entry.id];
}
function flatten(obj, prefix, rows) {
  if (rows.length >= 140) return;
  if (obj && typeof obj === "object") {
    if (Array.isArray(obj)) {
      if (obj.length && typeof obj[0] !== "object") {
        rows.push([prefix, obj.join(", ")]);
      } else {
        obj.slice(0, 6).forEach((v, i) => flatten(v, `${prefix}[${i}]`, rows));
        if (obj.length > 6) rows.push([prefix, `… 共 ${obj.length} 项，见完整 JSON`]);
      }
    } else {
      for (const [k, v] of Object.entries(obj)) {
        flatten(v, prefix ? `${prefix}.${k}` : k, rows);
        if (rows.length >= 140) return;
      }
    }
  } else if (obj !== null && obj !== undefined && obj !== "") {
    rows.push([prefix, String(obj)]);
  }
}
async function openDetail(entry) {
  const modal = $("#modal"), body = $("#modal-body");
  modal.hidden = false;
  document.body.style.overflow = "hidden";
  body.innerHTML = `<p style="color:var(--muted)">加载 ${esc(entry.id)} 参数中…</p>`;
  let detail;
  try { detail = await loadDetail(entry); }
  catch (e) { body.innerHTML = `<p>${esc(e.message)}</p>`; return; }
  if (!detail) { body.innerHTML = "<p>未找到该预设详情。</p>"; return; }

  const media = detail.media || {};
  const isElement = ELEMENT_CATS.includes(entry.c);
  let preview;
  if (media.webm) {
    preview = `<div class="detail-preview${isElement ? " checker" : ""}">
      <video src="${esc(mediaUrl(media.webm))}" autoplay muted loop playsinline controls></video></div>`;
  } else if (media.poster) {
    preview = `<div class="detail-preview"><img src="${esc(mediaUrl(media.poster))}" alt="${esc(entry.t)}"></div>`;
  } else if (entry.pv) {
    preview = `<div class="detail-preview"><span class="badge badge-r">${esc(STAGE_DEFS[stageFor(entry)].label)}</span><canvas id="detail-canvas" data-detail="1" data-id="${esc(entry.id)}"></canvas></div>`;
  } else {
    preview = `<div class="detail-preview"><div class="text-thumb">
      <div class="icon">${CAT_ICON[entry.c] || "✦"}</div>
      <div class="desc">${esc(entry.desc || entry.t)}</div></div></div>`;
  }
  const sources = (detail.sources || []).map((s) =>
    `${SITE_LABEL[s.site] || s.site} ${s.id}`).join(" · ");
  const rows = [];
  flatten(detail.style || detail.params || {}, "", rows);
  const table = rows.map(([k, v]) =>
    `<tr><th>${esc(k)}</th><td>${esc(v.length > 220 ? v.slice(0, 220) + "…" : v)}</td></tr>`).join("");
  const jsonText = JSON.stringify(detail, null, 2);
  const fontNote = entry.pv
    ? (entry.pv.cyr ? `字体 ${entry.pv.font} 支持西里尔，预览为原字体`
                    : `原字体 ${entry.pv.font || "—"} 不支持西里尔，预览回退系统字体，正式渲染请换西里尔字体`)
    : "";
  const langText = isGeneric(entry)
    ? "通用（不分语言）"
    : (entryLangs(entry).map((l) => LANG_LABEL[l] || l).join("、") || "未标注");
  const slot = slotForEntry(entry);

  body.innerHTML = `
    ${preview}
    <div class="detail-info">
      <h2 id="modal-title">${esc(entry.id)} · ${esc(entry.t)}</h2>
      <p class="sub">分类：${esc(entry.c)}（组合槽位：${esc(slot.label)}${slot.mode === "multi" ? "，可多选" : "，单选"}）　语言：${esc(langText)}<br>
      来源：${esc(sources)}${fontNote ? "<br>" + esc(fontNote) : ""}</p>
      <div class="detail-actions">
        <button type="button" class="primary" id="detail-add-combo" data-add="${esc(entry.id)}">＋ 加入组合</button>
        <button type="button" id="copy-json">复制参数 JSON</button>
        <button type="button" id="dl-json">下载预设 JSON</button>
        ${media.webm ? `<a href="${esc(mediaUrl(media.webm))}" download>下载 WebM</a>` : ""}
        ${media.poster ? `<a href="${esc(mediaUrl(media.poster))}" download>下载海报</a>` : ""}
      </div>
      <table class="param-table">${table}</table>
      <details class="json-view"><summary>完整 JSON</summary><pre>${esc(jsonText)}</pre></details>
    </div>`;
  const cv = $("#detail-canvas");
  if (cv) registerAnimCanvas(cv, entry, true);
  syncComboButtons();
  $("#detail-add-combo").addEventListener("click", () => toggleCombo(entry));
  $("#copy-json").addEventListener("click", async () => {
    toast(await copyText(jsonText) ? "参数 JSON 已复制" : "复制失败，请展开完整 JSON 手动复制");
  });
  $("#dl-json").addEventListener("click", () => {
    downloadBlob(new Blob([jsonText], { type: "application/json" }), `${entry.id}.json`);
  });
}
function closeDetail() {
  $("#modal").hidden = true;
  if ($("#combo-drawer").hidden) document.body.style.overflow = "";
  $("#modal-body").innerHTML = "";
}

/* ---------- 事件 ---------- */
function bindEvents() {
  const grid = $("#grid");
  grid.addEventListener("click", (e) => {
    const addBtn = e.target.closest("[data-add]");
    if (addBtn) {
      e.stopPropagation();
      const entry = state.byId.get(addBtn.dataset.add);
      if (entry) toggleCombo(entry);
      return;
    }
    const playBtn = e.target.closest(".play-btn");
    if (playBtn) {
      e.stopPropagation();
      const thumb = playBtn.closest(".thumb");
      const video = thumb.querySelector("video");
      if (video) toggleVideo(thumb, video, playBtn);
      return;
    }
    const card = e.target.closest(".card");
    if (card) {
      const entry = state.byId.get(card.dataset.id);
      if (entry) openDetail(entry);
    }
  });
  grid.addEventListener("keydown", (e) => {
    if (e.key !== "Enter" || e.target.closest("button, a")) return;
    const card = e.target.closest(".card");
    if (card) {
      const entry = state.byId.get(card.dataset.id);
      if (entry) openDetail(entry);
    }
  });
  grid.addEventListener("mouseover", (e) => {
    const thumb = e.target.closest(".thumb");
    if (!thumb || thumb.dataset.hoverPlay) return;
    const video = thumb.querySelector("video");
    if (!video) return;
    thumb.dataset.hoverPlay = "1";
    if (!video.src) video.src = video.dataset.src;
    thumb.classList.add("playing");
    video.play().catch(() => {});
  });
  grid.addEventListener("mouseout", (e) => {
    const thumb = e.target.closest(".thumb");
    if (!thumb || thumb.contains(e.relatedTarget)) return;
    const video = thumb.querySelector("video");
    if (video && !thumb.dataset.pinned) {
      video.pause(); thumb.classList.remove("playing");
      delete thumb.dataset.hoverPlay;
    }
  });

  let searchTimer;
  $("#search").addEventListener("input", (e) => {
    clearTimeout(searchTimer);
    searchTimer = setTimeout(() => { state.query = e.target.value; applyFilters(); }, 150);
  });
  $("#lang-filter").addEventListener("click", (e) => {
    const btn = e.target.closest("button[data-lang]");
    if (!btn) return;
    state.lang = btn.dataset.lang;
    document.querySelectorAll("#lang-filter button").forEach((b) =>
      b.classList.toggle("on", b === btn));
    applyFilters();
  });
  $("#sort").addEventListener("change", (e) => { state.sort = e.target.value; applyFilters(); });
  $("#load-more").addEventListener("click", renderMore);
  new IntersectionObserver((entries) => {
    if (entries[0].isIntersecting && state.shown < state.filtered.length) renderMore();
  }, { rootMargin: "600px" }).observe($("#load-more"));

  for (const lang of ["ru", "uk"]) {
    $(`#sample-${lang}`).addEventListener("click", () => {
      state.sample = lang;
      $("#sample-ru").classList.toggle("on", lang === "ru");
      $("#sample-uk").classList.toggle("on", lang === "uk");
      redrawDrawnCanvases();
    });
  }
  $("#modal-close").addEventListener("click", closeDetail);
  $("#modal").addEventListener("click", (e) => { if (e.target.id === "modal") closeDetail(); });

  /* 组合单 */
  $("#combo-open").addEventListener("click", openCombo);
  $("#combo-close").addEventListener("click", closeCombo);
  $("#combo-backdrop").addEventListener("click", closeCombo);
  $("#combo-slots").addEventListener("click", (e) => {
    const removeBtn = e.target.closest("[data-remove]");
    if (removeBtn) {
      const removed = removeFromCombo(state.combo, removeBtn.dataset.remove);
      saveCombo(); renderCombo();
      if (removed) toast(`已移出组合：${removed.item.id}`);
      return;
    }
    const item = e.target.closest("[data-open]");
    if (item) {
      const entry = state.byId.get(item.dataset.open);
      if (entry) { closeCombo(); openDetail(entry); }
      else toast("该条目不在当前索引中（数据可能已更新）");
    }
  });
  $("#combo-copy").addEventListener("click", async () => {
    if (!comboTotal(state.combo)) { toast("组合单是空的，先加入几条预设"); return; }
    toast(await copyText(comboCopyText(state.combo))
      ? "组合清单已复制，可直接发给 Muse" : "复制失败，请手动复制下方清单");
  });
  $("#combo-export").addEventListener("click", () => {
    if (!comboTotal(state.combo)) { toast("组合单是空的，先加入几条预设"); return; }
    const now = new Date();
    const stamp = now.toISOString().slice(0, 19).replace(/[-:T]/g, "");
    downloadBlob(
      new Blob([JSON.stringify(buildComboExport(state.combo, now), null, 2)],
        { type: "application/json" }),
      `组合单-${stamp}.json`);
    toast("组合 JSON 已导出");
  });
  $("#combo-clear").addEventListener("click", () => {
    if (!comboTotal(state.combo)) { toast("组合单已经是空的"); return; }
    if (!confirm("确定清空组合单吗？")) return;
    state.combo = createEmptyCombo();
    saveCombo(); renderCombo();
    toast("组合单已清空");
  });
  document.addEventListener("keydown", (e) => {
    if (e.key !== "Escape") return;
    if (!$("#combo-drawer").hidden) closeCombo();
    else if (!$("#modal").hidden) closeDetail();
  });
}
function toggleVideo(thumb, video, btn) {
  if (!video.src) video.src = video.dataset.src;
  if (video.paused) {
    thumb.classList.add("playing"); thumb.dataset.pinned = "1";
    video.play().catch(() => {}); btn.textContent = "❚❚";
  } else {
    video.pause(); thumb.classList.remove("playing");
    delete thumb.dataset.pinned; btn.textContent = "▶";
  }
}

/* ---------- 启动 ---------- */
async function init() {
  loadCombo();
  bindEvents();
  renderCombo();
  const res = await fetch("data/index.json");
  if (!res.ok) throw new Error("索引加载失败");
  const data = await res.json();
  state.items = data.items || [];
  state.categories = data.categories || [];
  state.catOrder = new Map(state.categories.map((c, i) => [c.name, i]));
  state.items.forEach((it, i) => {
    it.lang = entryLangs(it);
    it.src = Array.isArray(it.src) ? it.src : [];
    it._i = i;
    const m = String(it.id).match(/^([A-Za-z]+-?)(\d+)(.*)$/);
    it._prefix = m ? m[1] : String(it.id);
    it._n = m ? parseInt(m[2], 10) : 0;
    it._suffix = m ? m[3] : "";
    it._q = `${it.id} ${it.t} ${it.desc || ""} ${it.c} ${it.lang.join(" ")}`.toLowerCase();
    state.byId.set(it.id, it);
  });
  // 组合快照与最新索引对齐（标题/海报可能已更新）；索引里没有的保留原快照
  for (const def of SLOT_DEFS) {
    state.combo.slots[def.key] = state.combo.slots[def.key].map((snap) => {
      const entry = state.byId.get(snap.id);
      return entry ? snapshotFromEntry(entry) : snap;
    });
  }
  saveCombo();
  $("#total-count").textContent = (data.total ?? state.items.length).toLocaleString();
  $("#cat-nav").addEventListener("click", (e) => {
    const btn = e.target.closest("button[data-cat]");
    if (!btn) return;
    state.cat = btn.dataset.cat;
    applyFilters();
    window.scrollTo({ top: 0, behavior: "smooth" });
  });
  renderLangCounts();
  renderCombo();
  applyFilters();
  if (document.fonts && document.fonts.ready) document.fonts.ready.then(redrawDrawnCanvases);
}

if (typeof module !== "undefined" && module.exports) {
  module.exports = {
    SLOT_DEFS, isGeneric, langMatch, primaryLanguage, slotForEntry,
    snapshotFromEntry, createEmptyCombo, normalizeCombo, comboTotal, comboFind,
    addToCombo, removeFromCombo, comboChainText, comboCopyText, buildComboExport,
  };
}
if (typeof document !== "undefined") {
  init().catch((e) => {
    $("#result-line").textContent = "加载失败：" + e.message + "（请通过 start.sh 启动本地服务，不要直接双击打开文件）";
  });
}
