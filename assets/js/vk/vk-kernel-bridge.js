/**
 * VideoKit Native Kernel Bridge (`vk-kernel-bridge.js`)
 * Mounts VideoKit's unmodified `ReelsCanvasRenderer`, `ReelsSubtitleProcessor`,
 * `ReelsScrollTiming`, and `ReelsOverlay` for 100% lossless Web Preview.
 */
import {
  FONT_ZH_NAMES,
  formatFontLabelZh,
  formatFontShortZh,
  ensureFontLoaded,
  onAnyFontLoaded,
  mergeStyleWithOverrides,
  drawVnSubtitleFrame,
} from './vn-subtitle-renderer.js';
import {
  OVERLAY_ANIM_OPTIONS,
  OVERLAY_SCROLL_ANIM_OPTIONS,
  OVERLAY_CARD_ANIM_OPTIONS,
  OVERLAY_DECOR_ANIM_OPTIONS,
  extractOverlayDefaults,
  mergeOverlayWithOverrides,
  drawVnOverlayFrame,
  ensureOverlayFontsLoaded,
} from './vn-overlay-renderer.js';
import {
  computeOverlayCycleDur,
  prepareOverlayLayersForRender,
} from './vn-style-merge.js';

export {
  FONT_ZH_NAMES,
  formatFontLabelZh,
  formatFontShortZh,
  ensureFontLoaded,
  onAnyFontLoaded,
  OVERLAY_ANIM_OPTIONS,
  OVERLAY_SCROLL_ANIM_OPTIONS,
  OVERLAY_CARD_ANIM_OPTIONS,
  OVERLAY_DECOR_ANIM_OPTIONS,
  extractOverlayDefaults,
  mergeOverlayWithOverrides,
  ensureOverlayFontsLoaded,
};

const DESIGN_W = 1080;
const DESIGN_H = 1920;
const VN_WORDS_PER_SEC = 180 / 60;      // 3.0 words/sec
const KM_CHARS_PER_SEC = 105 / 8;       // 13.125 chars/sec
const DEFAULT_OV_PREVIEW_CYCLE = 7.5;

const SAMPLE_SRT_STANDARD_VI = [
  { start: 0.0, end: 1.67, text: 'Господи, храни', _timeUnit: 'sec' },
  { start: 1.67, end: 3.33, text: 'мою семью,', _timeUnit: 'sec' },
  { start: 3.33, end: 5.0, text: 'даруй ей мир. Аминь!', _timeUnit: 'sec' },
];

const SAMPLE_SRT_MULTI_VI = [
  { start: 0.0, end: 1.67, text: 'Господи, храни', _timeUnit: 'sec' },
  { start: 1.67, end: 3.33, text: 'мою семью,', _timeUnit: 'sec' },
  { start: 3.33, end: 5.0, text: 'даруй ей мир.', _timeUnit: 'sec' },
  { start: 5.0, end: 6.67, text: 'Аминь! Аминь!', _timeUnit: 'sec' },
];

let activePreviewLocale = 'vi';
let SAMPLE_SRT_STANDARD = SAMPLE_SRT_STANDARD_VI;
let SAMPLE_SRT_MULTI = SAMPLE_SRT_MULTI_VI;

export function setPreviewLocale(locale, sampleTexts = null) {
  activePreviewLocale = ['km','ru','uk'].includes(locale) ? locale : 'vi';
  if (activePreviewLocale !== 'vi' && sampleTexts) {
    if (Array.isArray(sampleTexts.subtitle_standard) && sampleTexts.subtitle_standard.length) {
      SAMPLE_SRT_STANDARD = sampleTexts.subtitle_standard;
    }
    if (Array.isArray(sampleTexts.subtitle_multi) && sampleTexts.subtitle_multi.length) {
      SAMPLE_SRT_MULTI = sampleTexts.subtitle_multi;
    }
  } else {
    SAMPLE_SRT_STANDARD = SAMPLE_SRT_STANDARD_VI;
    SAMPLE_SRT_MULTI = SAMPLE_SRT_MULTI_VI;
  }
  segCache.clear();
  ovPreparedCache.clear();
}

const rendererMap = new WeakMap();
const baseStyleCache = new WeakMap();
const segCache = new Map();
const ovPreparedCache = new Map();
const styleObjUidMap = new WeakMap();
let nextStyleObjUid = 1;

export function invalidatePreviewCaches(fontFamily = '') {
  const fam = String(fontFamily || '').trim();
  if (!fam) {
    segCache.clear();
    ovPreparedCache.clear();
    return;
  }
  const needle = `|${fam}|`;
  for (const key of Array.from(segCache.keys())) {
    if (key.includes(needle)) segCache.delete(key);
  }
  ovPreparedCache.clear();
}

function getStyleObjUid(obj) {
  if (!obj || typeof obj !== 'object') return '0';
  let uid = styleObjUidMap.get(obj);
  if (!uid) {
    uid = String(nextStyleObjUid++);
    styleObjUidMap.set(obj, uid);
  }
  return uid;
}

function getCanvasRenderer(canvas) {
  let inst = rendererMap.get(canvas);
  if (!inst && typeof window.ReelsCanvasRenderer === 'function') {
    inst = new window.ReelsCanvasRenderer(canvas);
    rendererMap.set(canvas, inst);
  }
  return inst;
}

export function buildVkSubtitleStyle(baseRaw = {}, adj = null) {
  if (!adj && baseRaw && typeof baseRaw === 'object') {
    const cached = baseStyleCache.get(baseRaw);
    if (cached) return cached;
  }
  const defStyle = window.ReelsStyleEngine?.DEFAULT_SUBTITLE_STYLE || {};
  const merged = mergeStyleWithOverrides(baseRaw, adj, defStyle);
  if (!adj && baseRaw && typeof baseRaw === 'object') {
    baseStyleCache.set(baseRaw, merged);
  }
  return merged;
}

function getPreviewSegments(style, customText = '') {
  const proc = window.ReelsSubtitleProcessor;
  if (!proc?.srtToSegmentsWithWords || !proc?.smartSegmentation) return null;

  const isMulti = Boolean(
    style.scrolling_mode ||
    style.fullpage_typewriter ||
    String(style.anim_in_type || '').startsWith('rolling_')
  );
  const customCopy = typeof customText === 'string' ? customText.trim() : '';
  const key = [
    isMulti ? 'M' : 'S',
    customCopy,
    style.font_family || '',
    style.fontsize || 84,
    style.font_weight || 700,
    style.bold ? 1 : 0,
    style.italic ? 1 : 0,
    style.letter_spacing || 0,
    style.wrap_width_percent || 85,
    style.wrap_lines || 2,
    style.max_words_per_segment || 0,
    style.max_words_per_line || 0,
    style.anim_in_type || '',
    style.letter_jump_scale || '',
    style.word_pop_random_max_scale || '',
    style.word_pop_random_pulse_max_scale || '',
    style.box_padding_x ?? '',
    style.border_width ?? '',
    style.balanced_two_line_wrap ? 1 : 0,
    style.use_box ? 1 : 0,
    style.use_stroke !== false ? 1 : 0,
  ].join('|');

  if (segCache.has(key)) return segCache.get(key);

  let rawCues;
  if (customCopy) {
    const lines = customCopy.split(/\r?\n+/).map((l) => l.trim()).filter(Boolean);
    if (lines.length <= 1) {
      rawCues = [{ start: 0.0, end: 5.0, text: lines[0] || customCopy, _timeUnit: 'sec' }];
    } else {
      const totalDur = Math.max(5.0, +(lines.length * 1.67).toFixed(2));
      const step = totalDur / lines.length;
      rawCues = lines.map((line, idx) => ({
        start: +(idx * step).toFixed(3),
        end: +((idx + 1) * step).toFixed(3),
        text: line,
        _timeUnit: 'sec',
      }));
    }
  } else {
    rawCues = isMulti ? SAMPLE_SRT_MULTI : SAMPLE_SRT_STANDARD;
  }
  const cycleDur = Math.max(1.0, Number(rawCues[rawCues.length - 1]?.end) || 5.0);
  const withWords = proc.srtToSegmentsWithWords(rawCues);
  // 滚动/多行模式：保留逐行 cue 作为段落。smartSegmentation 会把短行合并成
  // 一段并折行成一个大连通底框（如俄/乌示例每行 1-3 词时），与原站逐行胶囊不符；
  // 原站示例每行恰为 max_words_per_segment 词才未被合并。逐行成段后每行独立胶囊。
  const segmented = isMulti
    ? withWords
    : proc.smartSegmentation(withWords, style, DESIGN_W, cycleDur);
  const lt = window.ReelsLocaleText;
  const fullJoined = rawCues.map((c) => c.text).join('');
  const joiner = lt && typeof lt.getJoiner === 'function' ? lt.getJoiner(fullJoined) : ' ';
  const script = rawCues.map((c) => c.text).join(joiner);
  const entry = { segments: segmented, script, cycleDur };

  if (segCache.size > 400) segCache.clear();
  segCache.set(key, entry);
  return entry;
}

export function drawVkSubtitlePreviewFrame(canvas, baseRaw, adj, elapsedSec, isStaticThumb = false) {
  const ctx = canvas.getContext('2d');
  const W = canvas.width;
  const H = canvas.height;
  const merged = buildVkSubtitleStyle(baseRaw, adj);
  const customText = typeof adj?.text === 'string' ? adj.text.trim() : '';

  const renderer = getCanvasRenderer(canvas);
  const segBundle = getPreviewSegments(merged, customText);
  if (!renderer || !segBundle || !segBundle.segments?.length) {
    drawVnSubtitleFrame(ctx, W, H, customText ? { ...merged, text: customText } : merged, elapsedSec);
    return;
  }

  const isStaticMode = merged.anim_in_type === 'none';
  const renderStyle = isStaticMode
    ? { ...merged, anim_in_type: 'none', anim_in_duration: 0, anim_out_type: 'none', anim_out_duration: 0 }
    : merged;
  const vStyle = typeof window.getWritingVisualStyle === 'function'
    ? window.getWritingVisualStyle(renderStyle)
    : renderStyle;

  const cycleDur = Math.max(1.0, Number(segBundle.cycleDur) || 5.0);
  const loopT = isStaticThumb
    ? Math.min(cycleDur * 0.55, 2.8)
    : (Math.max(0, Number(elapsedSec) || 0) % cycleDur);

  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.globalAlpha = 1;
  ctx.globalCompositeOperation = 'source-over';
  ctx.filter = 'none';
  ctx.shadowBlur = 0;
  ctx.shadowColor = 'transparent';
  ctx.clearRect(0, 0, W, H);
  ctx.save();
  try {
    if (W !== DESIGN_W || H !== DESIGN_H) {
      ctx.scale(W / DESIGN_W, H / DESIGN_H);
    }

    if (vStyle.global_mask_enabled && Number(vStyle.global_mask_opacity ?? 0.5) > 0) {
      ctx.save();
      ctx.globalAlpha = Math.max(0, Math.min(1, Number(vStyle.global_mask_opacity ?? 0.5)));
      ctx.fillStyle = vStyle.global_mask_color || '#000000';
      ctx.fillRect(0, 0, DESIGN_W, DESIGN_H);
      ctx.restore();
    }

    renderer.renderAmbientLightingBase?.(vStyle, DESIGN_W, DESIGN_H);

    const hasKinetic = vStyle.anim_in_type === 'kinetic_glow_stack'
      && typeof renderer.renderKineticGlowBackdrop === 'function';
    if (hasKinetic) {
      renderer.renderKineticGlowBackdrop(vStyle, DESIGN_W, DESIGN_H);
    }

    const segments = segBundle.segments;
    renderer.setContextSegments(segments, segBundle.script);

    let activeSeg = segments.find((seg) => loopT >= (seg.start || 0) && loopT <= (seg.end || 0));
    if (!activeSeg && segments.length > 0) {
      let best = segments[0];
      for (const seg of segments) {
        if ((seg.start || 0) <= loopT) best = seg;
      }
      activeSeg = best;
    }

    if (activeSeg) {
      renderer.renderSubtitle(vStyle, activeSeg, loopT, DESIGN_W, DESIGN_H, false, hasKinetic);
    }
  } finally {
    ctx.restore();
  }
}

function getPreparedOverlayLayers(mergedStyleObj, adjKey, customText = '') {
  if (ovPreparedCache.has(adjKey)) return ovPreparedCache.get(adjKey);
  const { layers: basePrepared, cycleDur: ovCycle } = prepareOverlayLayersForRender(mergedStyleObj, {
    customText,
    defaultCycle: DEFAULT_OV_PREVIEW_CYCLE,
  });
  let prepared = basePrepared;

  if (window.ReelsScrollTiming?.renderingOverlay) {
    prepared = prepared.map((ov) =>
      window.ReelsScrollTiming.renderingOverlay(ov, null, { bodyDuration: ovCycle })
    );
  }

  const bundle = { layers: prepared, cycleDur: ovCycle };
  if (ovPreparedCache.size > 320) ovPreparedCache.clear();
  ovPreparedCache.set(adjKey, bundle);
  return bundle;
}

export function drawVkOverlayPreviewFrame(canvas, baseStyleObj, adj, elapsedSec, fontsMap = null) {
  const ctx = canvas.getContext('2d');
  const W = canvas.width;
  const H = canvas.height;
  if (fontsMap) ensureOverlayFontsLoaded(baseStyleObj, fontsMap);

  if (!window.ReelsOverlay?.drawOverlay) {
    const merged = mergeOverlayWithOverrides(baseStyleObj, adj);
    drawVnOverlayFrame(ctx, W, H, merged, elapsedSec, fontsMap);
    return;
  }

  const cacheKey = adj
    ? `${baseStyleObj?.id || baseStyleObj?.name || getStyleObjUid(baseStyleObj)}|${JSON.stringify(adj)}`
    : `${baseStyleObj?.id || baseStyleObj?.name || getStyleObjUid(baseStyleObj)}|{}`;
  const customText = typeof adj?.text === 'string' ? adj.text.trim() : '';
  let ovBundle = ovPreparedCache.get(cacheKey);
  if (!ovBundle) {
    const merged = adj ? mergeOverlayWithOverrides(baseStyleObj, adj) : baseStyleObj;
    ovBundle = getPreparedOverlayLayers(merged, cacheKey, customText);
  }
  const taskOverlays = ovBundle.layers || [];
  const ovCycle = Math.max(2.0, Number(ovBundle.cycleDur) || DEFAULT_OV_PREVIEW_CYCLE);

  const isStatic = adj?.anim === 'none';
  const loopT = isStatic ? Math.min(2.4, ovCycle * 0.45) : (Math.max(0, Number(elapsedSec) || 0) % ovCycle);

  const sorted = taskOverlays
    .filter((ov) => ov && !ov.disabled)
    .slice()
    .sort((a, b) => (Number(a.z_index) || 0) - (Number(b.z_index) || 0));
  const middleOvs = sorted.filter((ov) => ov.type === 'decor');
  const regularOvs = sorted.filter((ov) => ov.type !== 'decor');

  ctx.clearRect(0, 0, W, H);
  ctx.save();
  if (W !== DESIGN_W || H !== DESIGN_H) {
    ctx.scale(W / DESIGN_W, H / DESIGN_H);
  }

  for (const group of [middleOvs, regularOvs]) {
    for (const ov of group) {
      ov._allOverlays = taskOverlays;
      const ovStart = parseFloat(ov.start || 0);
      const ovEnd = parseFloat(ov.end || 9999);
      if (loopT >= ovStart && (ov.type === 'scroll' || loopT <= ovEnd)) {
        ov._selected = false;
        ov._exporting = true;
        ov._exportDuration = ovCycle;
        window.ReelsOverlay.drawOverlay(ctx, ov, loopT, DESIGN_W, DESIGN_H);
      }
    }
  }

  ctx.restore();
}
