import katex from 'katex';
import { SimpleMp4Muxer } from './mp4Muxer';
import { resolveVisualStateAtTime } from './timelineHelper';

const LATEX_COMMAND_REGEX =
  /\\(?:frac|dfrac|tfrac|sqrt|widehat|hat|angle|triangle|perp|parallel|cong|sim|circ|degree|cdot|times|div|pm|mp|leq|geq|neq|approx|equiv|in|notin|subset|cup|cap|overrightarrow|vec|overline|bar|underline|alpha|beta|gamma|delta|Delta|theta|lambda|mu|pi|sigma|omega|Omega|sin|cos|tan|cot|log|ln|lim|sum|int|left|right|text|mathrm|mathbf|mathbb)\b/;

function normalizeMathSegment(raw) {
  let s = String(raw ?? '').trim();
  if (!s) return '';
  s = s.replace(/\\degree\b/g, '^\\circ');
  s = s.replace(/°/g, '^\\circ');
  return s;
}

function renderTextWithMathHtml(rawText) {
  if (rawText === null || rawText === undefined) return '';
  const str = String(rawText);
  if (!str) return '';

  const tokenRegex = /(\$\$[\s\S]+?\$\$|\$[^$\n]+?\$|\\\([\s\S]+?\\\)|\\\[[\s\S]+?\\\])/g;
  const parts = str.split(tokenRegex);

  return parts
    .map((part) => {
      if (!part) return '';
      const isDollar =
        (part.startsWith('$') && part.endsWith('$') && part.length >= 2) ||
        (part.startsWith('\\(') && part.endsWith('\\)')) ||
        (part.startsWith('\\[') && part.endsWith('\\]'));

      if (isDollar) {
        let tex = part;
        let displayMode = false;
        if (tex.startsWith('$$') && tex.endsWith('$$')) {
          tex = tex.slice(2, -2);
          displayMode = true;
        } else if (tex.startsWith('\\[') && tex.endsWith('\\]')) {
          tex = tex.slice(2, -2);
          displayMode = true;
        } else if (tex.startsWith('\\(') && tex.endsWith('\\)')) {
          tex = tex.slice(2, -2);
        } else if (tex.startsWith('$') && tex.endsWith('$')) {
          tex = tex.slice(1, -1);
        }

        const cleanTex = normalizeMathSegment(tex);
        try {
          return katex.renderToString(cleanTex, {
            throwOnError: false,
            displayMode,
            strict: 'ignore'
          });
        } catch {
          return escapeHtml(part);
        }
      }

      if (LATEX_COMMAND_REGEX.test(part)) {
        try {
          return katex.renderToString(normalizeMathSegment(part), {
            throwOnError: false,
            displayMode: false,
            strict: 'ignore'
          });
        } catch {
          return escapeHtml(part);
        }
      }

      return escapeHtml(part).replace(/\n/g, '<br/>');
    })
    .join('');
}

function escapeHtml(s) {
  return String(s)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function buildKatexCssText() {
  const rules = [];
  for (const sheet of Array.from(document.styleSheets)) {
    try {
      const href = sheet.href || '';
      const cssRules = sheet.cssRules;
      if (!cssRules) continue;
      for (const rule of Array.from(cssRules)) {
        const text = rule.cssText || '';
        if (href.includes('katex') || text.includes('.katex')) {
          rules.push(text);
        }
      }
    } catch {
      // Bỏ qua stylesheet ngoài origin nếu có
    }
  }
  return rules.join('\n');
}

function renderHtmlBlockToImage({
  html,
  width,
  height,
  fontSize = 15,
  lineHeight = 1.48,
  color = '#f1f5f9',
  katexCss = ''
}) {
  return new Promise((resolve) => {
    const safeW = Math.max(40, Math.round(width));
    const safeH = Math.max(24, Math.round(height));

    const svg = `
      <svg xmlns="http://www.w3.org/2000/svg" width="${safeW}" height="${safeH}">
        <foreignObject width="100%" height="100%">
          <div xmlns="http://www.w3.org/1999/xhtml" style="
            width:${safeW}px;
            height:${safeH}px;
            box-sizing:border-box;
            font-family:'Times New Roman', Georgia, serif;
            font-size:${fontSize}px;
            line-height:${lineHeight};
            color:${color};
            word-wrap:break-word;
            overflow-wrap:break-word;
            overflow:hidden;
            margin:0;
            padding:0;
          ">
            <style>
              ${katexCss}
              .katex { font-size: 1.05em !important; color: inherit !important; }
              .katex-display { margin: 0.25em 0 !important; }
            </style>
            ${html}
          </div>
        </foreignObject>
      </svg>
    `;

    const encoded = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg);
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = encoded;
  });
}

function clampPct(val, min, max, fallback) {
  const num = Number(val);
  if (!Number.isFinite(num)) return fallback;
  return Math.max(min, Math.min(max, num));
}

function computePanelLayout({
  W,
  H,
  headerH,
  footerH,
  layoutSplits,
  visiblePanels,
  maximizedPanel
}) {
  const pad = 12;
  const gap = 10;
  const bodyX = pad;
  const bodyY = headerH + 8;
  const bodyW = W - pad * 2;
  const bodyH = H - headerH - footerH - 16;

  if (maximizedPanel && ['problem', 'gtkl', 'canvas', 'solution'].includes(maximizedPanel)) {
    return {
      problem: maximizedPanel === 'problem' ? { x: bodyX, y: bodyY, w: bodyW, h: bodyH } : null,
      gtkl: maximizedPanel === 'gtkl' ? { x: bodyX, y: bodyY, w: bodyW, h: bodyH } : null,
      canvas: maximizedPanel === 'canvas' ? { x: bodyX, y: bodyY, w: bodyW, h: bodyH } : null,
      solution: maximizedPanel === 'solution' ? { x: bodyX, y: bodyY, w: bodyW, h: bodyH } : null
    };
  }

  const vis = {
    problem: visiblePanels?.problem !== false,
    gtkl: visiblePanels?.gtkl !== false,
    canvas: visiblePanels?.canvas !== false,
    solution: visiblePanels?.solution !== false
  };

  if (!vis.problem && !vis.gtkl && !vis.canvas && !vis.solution) {
    vis.problem = true;
    vis.gtkl = true;
    vis.canvas = true;
    vis.solution = true;
  }

  const hasLeft = vis.problem || vis.canvas;
  const hasRight = vis.gtkl || vis.solution;

  const centerPct = clampPct(layoutSplits?.centerColPct, 20, 80, 50) / 100;
  const leftPct = clampPct(layoutSplits?.leftRowPct, 12, 85, 31) / 100;
  const rightPct = clampPct(layoutSplits?.rightRowPct, 12, 85, 31) / 100;

  let leftCol = null;
  let rightCol = null;

  if (hasLeft && hasRight) {
    const leftW = Math.round((bodyW - gap) * centerPct);
    const rightW = bodyW - gap - leftW;
    leftCol = { x: bodyX, w: leftW };
    rightCol = { x: bodyX + leftW + gap, w: rightW };
  } else if (hasLeft) {
    leftCol = { x: bodyX, w: bodyW };
  } else if (hasRight) {
    rightCol = { x: bodyX, w: bodyW };
  }

  const rects = { problem: null, canvas: null, gtkl: null, solution: null };

  if (leftCol) {
    if (vis.problem && vis.canvas) {
      const probH = Math.round((bodyH - gap) * leftPct);
      const canvasH = bodyH - gap - probH;
      rects.problem = { x: leftCol.x, y: bodyY, w: leftCol.w, h: probH };
      rects.canvas = { x: leftCol.x, y: bodyY + probH + gap, w: leftCol.w, h: canvasH };
    } else if (vis.problem) {
      rects.problem = { x: leftCol.x, y: bodyY, w: leftCol.w, h: bodyH };
    } else if (vis.canvas) {
      rects.canvas = { x: leftCol.x, y: bodyY, w: leftCol.w, h: bodyH };
    }
  }

  if (rightCol) {
    if (vis.gtkl && vis.solution) {
      const gtklH = Math.round((bodyH - gap) * rightPct);
      const solH = bodyH - gap - gtklH;
      rects.gtkl = { x: rightCol.x, y: bodyY, w: rightCol.w, h: gtklH };
      rects.solution = { x: rightCol.x, y: bodyY + gtklH + gap, w: rightCol.w, h: solH };
    } else if (vis.gtkl) {
      rects.gtkl = { x: rightCol.x, y: bodyY, w: rightCol.w, h: bodyH };
    } else if (vis.solution) {
      rects.solution = { x: rightCol.x, y: bodyY, w: rightCol.w, h: bodyH };
    }
  }

  return rects;
}

async function preRenderLectureTypography(lesson, layout, panelFontSizes) {
  const katexCss = buildKatexCssText();
  const probFont = Math.max(12, Math.min(28, Number(panelFontSizes?.problem) || 15));
  const gtklFont = Math.max(12, Math.min(28, Number(panelFontSizes?.gtkl) || 14));
  const solFont = Math.max(12, Math.min(28, Number(panelFontSizes?.solution) || 15));

  const probBox = layout.problem || { w: 600, h: 165 };
  const gtklBox = layout.gtkl || { w: 600, h: 165 };
  const solBox = layout.solution || { w: 600, h: 365 };

  const probContentW = Math.max(120, probBox.w - 28);
  const probContentH = Math.max(40, probBox.h - 40);
  const problemHtml = `<div style="text-align:justify;">${renderTextWithMathHtml(lesson.problemText || '')}</div>`;
  const problemImg = layout.problem
    ? await renderHtmlBlockToImage({
        html: problemHtml,
        width: probContentW,
        height: probContentH,
        fontSize: probFont,
        lineHeight: 1.44,
        color: '#f1f5f9',
        katexCss
      })
    : null;

  const gtList = Array.isArray(lesson.gt) ? lesson.gt : [];
  const klList = Array.isArray(lesson.kl) ? lesson.kl : [];
  const gtContentW = Math.max(80, Math.floor((gtklBox.w - 36) / 2));
  const gtContentH = Math.max(40, gtklBox.h - 40);

  const gtHtml = gtList
    .map(
      (item) =>
        `<div style="margin-bottom:4px;"><span style="color:#6ee7b7;font-weight:bold;">• </span>${renderTextWithMathHtml(item)}</div>`
    )
    .join('');
  const klHtml = klList
    .map(
      (item) =>
        `<div style="margin-bottom:4px;"><span style="color:#fcd34d;font-weight:bold;">• </span>${renderTextWithMathHtml(item)}</div>`
    )
    .join('');

  const gtImg = layout.gtkl
    ? await renderHtmlBlockToImage({
        html: gtHtml || '<span style="color:#94a3b8;font-style:italic;">Chưa có GT</span>',
        width: gtContentW,
        height: gtContentH,
        fontSize: gtklFont,
        lineHeight: 1.42,
        color: '#f1f5f9',
        katexCss
      })
    : null;

  const klImg = layout.gtkl
    ? await renderHtmlBlockToImage({
        html: klHtml || '<span style="color:#94a3b8;font-style:italic;">Chưa có KL</span>',
        width: gtContentW,
        height: gtContentH,
        fontSize: gtklFont,
        lineHeight: 1.42,
        color: '#f1f5f9',
        katexCss
      })
    : null;

  const solutionSteps = Array.isArray(lesson.solutionSteps) ? lesson.solutionSteps : [];
  const solItemW = Math.max(120, solBox.w - 44);
  const solItemH = Math.max(44, Math.round(solFont * 3.8));
  const solStepImages = [];

  for (let i = 0; i < solutionSteps.length; i++) {
    const step = solutionSteps[i];
    const lineHtml = renderTextWithMathHtml(step.lineText || '');
    const imgNormal = await renderHtmlBlockToImage({
      html: lineHtml,
      width: solItemW,
      height: solItemH,
      fontSize: solFont,
      lineHeight: 1.44,
      color: '#e2e8f0',
      katexCss
    });
    const imgActive = await renderHtmlBlockToImage({
      html: lineHtml,
      width: solItemW,
      height: solItemH,
      fontSize: solFont,
      lineHeight: 1.44,
      color: '#ecfdf5',
      katexCss
    });
    solStepImages.push({ imgNormal, imgActive, height: solItemH });
  }

  return {
    problemImg,
    gtImg,
    klImg,
    solStepImages,
    solFont
  };
}

function getBounds(geometry) {
  const pts = Object.values(geometry?.points || {});
  if (!pts.length) return { minX: -5, maxX: 5, minY: -5, maxY: 5 };
  let minX = Infinity;
  let maxX = -Infinity;
  let minY = Infinity;
  let maxY = -Infinity;
  pts.forEach((p) => {
    if (p.x < minX) minX = p.x;
    if (p.x > maxX) maxX = p.x;
    if (p.y < minY) minY = p.y;
    if (p.y > maxY) maxY = p.y;
  });
  if (geometry?.circles) {
    geometry.circles.forEach((c) => {
      const center = geometry.points?.[c.center];
      if (center && typeof c.radius === 'number') {
        minX = Math.min(minX, center.x - c.radius);
        maxX = Math.max(maxX, center.x + c.radius);
        minY = Math.min(minY, center.y - c.radius);
        maxY = Math.max(maxY, center.y + c.radius);
      }
    });
  }
  return { minX, maxX, minY, maxY };
}

function drawRoundedRect(ctx, x, y, w, h, r) {
  const radius = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.arcTo(x + w, y, x + w, y + h, radius);
  ctx.arcTo(x + w, y + h, x, y + h, radius);
  ctx.arcTo(x, y + h, x, y, radius);
  ctx.arcTo(x, y, x + w, y, radius);
  ctx.closePath();
}

function drawGeometryScene(
  ctx,
  box,
  geometry,
  mode,
  activeDrawStep,
  activeSolveStep,
  activeStepConfig,
  drawProgress,
  canvasOptions = {}
) {
  if (!box) return;
  const { x: bx, y: by, w: bw, h: bh } = box;
  const {
    zoom = 1,
    pan = { x: 0, y: 0 },
    showGrid = true,
    showLabels = true,
    labelFontScale = 1
  } = canvasOptions;

  ctx.save();
  drawRoundedRect(ctx, bx, by, bw, bh, 12);
  ctx.fillStyle = '#0f172a';
  ctx.fill();
  ctx.strokeStyle = '#1e293b';
  ctx.lineWidth = 1.5;
  ctx.stroke();

  const headerH = 30;
  ctx.fillStyle = '#111c33';
  ctx.beginPath();
  ctx.moveTo(bx + 12, by);
  ctx.arcTo(bx + bw, by, bx + bw, by + headerH, 12);
  ctx.lineTo(bx + bw, by + headerH);
  ctx.lineTo(bx, by + headerH);
  ctx.arcTo(bx, by, bx + 12, by, 12);
  ctx.closePath();
  ctx.fill();

  ctx.fillStyle = '#38bdf8';
  ctx.font = 'bold 12px "Segoe UI", Arial, sans-serif';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.fillText('HÌNH VẼ MINH HỌA', bx + 14, by + headerH / 2);

  if (activeStepConfig?.caption) {
    ctx.fillStyle = '#fde68a';
    ctx.font = '11px "Segoe UI", Arial, sans-serif';
    ctx.textAlign = 'right';
    const cap =
      activeStepConfig.caption.length > 48
        ? activeStepConfig.caption.slice(0, 46) + '…'
        : activeStepConfig.caption;
    ctx.fillText(cap, bx + bw - 14, by + headerH / 2);
  }

  const cx0 = bx;
  const cy0 = by + headerH;
  const cw = bw;
  const ch = bh - headerH;

  ctx.save();
  ctx.beginPath();
  ctx.rect(cx0, cy0, cw, ch);
  ctx.clip();

  const safeZoom = Math.max(0.35, Math.min(3.5, Number(zoom) || 1));
  const panX = Number(pan?.x) || 0;
  const panY = Number(pan?.y) || 0;
  const fontScale = Math.max(0.7, Math.min(1.8, Number(labelFontScale) || 1));

  if (showGrid) {
    ctx.strokeStyle = 'rgba(148, 163, 184, 0.08)';
    ctx.lineWidth = 1;
    const gridSize = 24 * safeZoom;
    const offsetX = ((panX % gridSize) + gridSize) % gridSize;
    const offsetY = ((panY % gridSize) + gridSize) % gridSize;
    for (let gx = cx0 + offsetX; gx < cx0 + cw; gx += gridSize) {
      ctx.beginPath();
      ctx.moveTo(gx, cy0);
      ctx.lineTo(gx, cy0 + ch);
      ctx.stroke();
    }
    for (let gy = cy0 + offsetY; gy < cy0 + ch; gy += gridSize) {
      ctx.beginPath();
      ctx.moveTo(cx0, gy);
      ctx.lineTo(cx0 + cw, gy);
      ctx.stroke();
    }
  }

  if (!geometry || !geometry.points) {
    ctx.restore();
    ctx.restore();
    return;
  }

  const bounds = getBounds(geometry);
  const spanX = Math.max(bounds.maxX - bounds.minX, 2);
  const spanY = Math.max(bounds.maxY - bounds.minY, 2);
  const padX = Math.max(46, cw * 0.14);
  const padY = Math.max(44, ch * 0.16);
  const availW = Math.max(cw - padX * 2, 60);
  const availH = Math.max(ch - padY * 2, 60);
  const baseScale = Math.min(availW / spanX, availH / spanY);
  const scale = baseScale * safeZoom;
  const centerX = (bounds.minX + bounds.maxX) / 2;
  const centerY = (bounds.minY + bounds.maxY) / 2;

  const toCanvas = (pt) => ({
    x: cx0 + cw / 2 + (pt.x - centerX) * scale + panX,
    y: cy0 + ch / 2 - (pt.y - centerY) * scale + panY
  });

  const visiblePoints = new Set();
  const visibleSegments = new Map();
  const visibleRays = new Map();
  const visibleLines = new Map();
  const visibleCircles = new Map();
  const visibleArcs = new Map();
  const visibleRightAngles = new Set();
  const visibleAngleArcs = new Set();
  const visibleTickMarks = new Set();

  const totalDrawSteps = geometry.drawOrder?.length || 0;
  const effectiveDrawIdx = mode === 'solve' ? totalDrawSteps - 1 : activeDrawStep;

  for (let s = 0; s <= effectiveDrawIdx && s < totalDrawSteps; s++) {
    const stepCfg = geometry.drawOrder[s];
    if (!stepCfg) continue;
    const isCurrentStep = mode === 'draw' && s === activeDrawStep;
    const prog = isCurrentStep ? drawProgress : 1;

    (stepCfg.showPoints || []).forEach((p) => visiblePoints.add(p));
    (stepCfg.drawSegments || []).forEach((segId) => visibleSegments.set(segId, prog));
    (stepCfg.drawRays || []).forEach((rayId) => visibleRays.set(rayId, prog));
    (stepCfg.drawLines || []).forEach((lineId) => visibleLines.set(lineId, prog));
    (stepCfg.drawCircles || []).forEach((cId) => visibleCircles.set(cId, prog));
    (stepCfg.drawArcs || []).forEach((aId) => visibleArcs.set(aId, prog));
    (stepCfg.showRightAngles || []).forEach((raIdx) => visibleRightAngles.add(raIdx));
    (stepCfg.showAngleArcs || []).forEach((aaIdx) => visibleAngleArcs.add(aaIdx));
    (stepCfg.showTickMarks || []).forEach((tmIdx) => visibleTickMarks.add(tmIdx));
  }

  let highlightPoints = new Set();
  let highlightSegments = new Set();
  if (mode === 'solve' && activeStepConfig) {
    (activeStepConfig.highlightPoints || []).forEach((p) => highlightPoints.add(p));
    (activeStepConfig.highlightSegments || []).forEach((s) => highlightSegments.add(s));
  } else if (mode === 'draw' && activeStepConfig) {
    (activeStepConfig.showPoints || []).forEach((p) => highlightPoints.add(p));
    (activeStepConfig.drawSegments || []).forEach((s) => highlightSegments.add(s));
  }

  // Tô vùng tô bóng (shadedRegions / shadedSectors) nếu có trong geometry
  (geometry.shadedRegions || []).forEach((reg) => {
    if (reg.showAtStep !== undefined && effectiveDrawIdx < reg.showAtStep) return;
    const pts = (reg.points || [])
      .map((pid) => geometry.points[pid])
      .filter(Boolean)
      .map(toCanvas);
    if (pts.length >= 3) {
      ctx.save();
      ctx.beginPath();
      ctx.moveTo(pts[0].x, pts[0].y);
      for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i].x, pts[i].y);
      ctx.closePath();
      ctx.fillStyle = reg.fill || 'rgba(56, 189, 248, 0.14)';
      ctx.fill();
      ctx.restore();
    }
  });

  // 1. Vẽ đường tròn
  (geometry.circles || []).forEach((circle) => {
    if (!visibleCircles.has(circle.id)) return;
    const prog = visibleCircles.get(circle.id);
    const cPt = geometry.points[circle.center];
    if (!cPt) return;
    const center = toCanvas(cPt);
    const rPx = circle.radius * scale;
    const startAng = circle.startAngle ?? 0;
    const endAng = circle.endAngle ?? Math.PI * 2;
    const curEnd = startAng + (endAng - startAng) * prog;

    ctx.save();
    ctx.beginPath();
    ctx.arc(center.x, center.y, rPx, -startAng, -curEnd, true);
    ctx.strokeStyle = circle.color || '#38bdf8';
    ctx.lineWidth = circle.width || 2;
    if (circle.dashed) ctx.setLineDash([6, 4]);
    ctx.stroke();
    ctx.restore();
  });

  // 2. Vẽ cung tròn phụ
  (geometry.arcs || []).forEach((arc) => {
    if (!visibleArcs.has(arc.id)) return;
    const prog = visibleArcs.get(arc.id);
    const cPt = geometry.points[arc.center];
    if (!cPt) return;
    const center = toCanvas(cPt);
    const rPx = arc.radius * scale;
    const startAng = arc.startAngle ?? 0;
    const endAng = arc.endAngle ?? Math.PI;
    const curEnd = startAng + (endAng - startAng) * prog;

    ctx.save();
    ctx.beginPath();
    ctx.arc(center.x, center.y, rPx, -startAng, -curEnd, true);
    ctx.strokeStyle = arc.color || '#f59e0b';
    ctx.lineWidth = arc.width || 1.6;
    ctx.setLineDash([4, 3]);
    ctx.stroke();
    ctx.restore();
  });

  // 3. Vẽ đường thẳng vô hạn
  (geometry.lines || []).forEach((line) => {
    if (!visibleLines.has(line.id)) return;
    const prog = visibleLines.get(line.id);
    const p1 = geometry.points[line.p1];
    const p2 = geometry.points[line.p2];
    if (!p1 || !p2) return;
    const c1 = toCanvas(p1);
    const c2 = toCanvas(p2);
    const dx = c2.x - c1.x;
    const dy = c2.y - c1.y;
    const len = Math.hypot(dx, dy);
    if (len < 1e-3) return;
    const ux = dx / len;
    const uy = dy / len;
    const extend = Math.max(cw, ch) * 1.4;
    const start = { x: c1.x - ux * extend, y: c1.y - uy * extend };
    const fullEnd = { x: c2.x + ux * extend, y: c2.y + uy * extend };
    const curEnd = {
      x: start.x + (fullEnd.x - start.x) * prog,
      y: start.y + (fullEnd.y - start.y) * prog
    };

    ctx.save();
    ctx.beginPath();
    ctx.moveTo(start.x, start.y);
    ctx.lineTo(curEnd.x, curEnd.y);
    ctx.strokeStyle = line.color || '#94a3b8';
    ctx.lineWidth = line.width || 1.8;
    if (line.dashed) ctx.setLineDash([6, 4]);
    ctx.stroke();
    ctx.restore();
  });

  // 4. Vẽ tia
  (geometry.rays || []).forEach((ray) => {
    if (!visibleRays.has(ray.id)) return;
    const prog = visibleRays.get(ray.id);
    const pFrom = geometry.points[ray.from];
    const pThrough = geometry.points[ray.through];
    if (!pFrom || !pThrough) return;
    const c1 = toCanvas(pFrom);
    const c2 = toCanvas(pThrough);
    const dx = c2.x - c1.x;
    const dy = c2.y - c1.y;
    const len = Math.hypot(dx, dy);
    if (len < 1e-3) return;
    const ux = dx / len;
    const uy = dy / len;
    const extend = Math.max(cw, ch) * 1.3;
    const fullEnd = { x: c1.x + ux * extend, y: c1.y + uy * extend };
    const curEnd = {
      x: c1.x + (fullEnd.x - c1.x) * prog,
      y: c1.y + (fullEnd.y - c1.y) * prog
    };

    ctx.save();
    ctx.beginPath();
    ctx.moveTo(c1.x, c1.y);
    ctx.lineTo(curEnd.x, curEnd.y);
    ctx.strokeStyle = ray.color || '#38bdf8';
    ctx.lineWidth = ray.width || 2;
    if (ray.dashed) ctx.setLineDash([6, 4]);
    ctx.stroke();
    ctx.restore();
  });

  // 5. Vẽ đoạn thẳng
  (geometry.segments || []).forEach((seg) => {
    if (!visibleSegments.has(seg.id)) return;
    const prog = visibleSegments.get(seg.id);
    const p1 = geometry.points[seg.from];
    const p2 = geometry.points[seg.to];
    if (!p1 || !p2) return;
    const c1 = toCanvas(p1);
    const c2 = toCanvas(p2);
    const curX = c1.x + (c2.x - c1.x) * prog;
    const curY = c1.y + (c2.y - c1.y) * prog;
    const isHl = highlightSegments.has(seg.id);

    ctx.save();
    ctx.beginPath();
    ctx.moveTo(c1.x, c1.y);
    ctx.lineTo(curX, curY);
    ctx.strokeStyle = isHl ? '#fbbf24' : seg.color || '#e2e8f0';
    ctx.lineWidth = isHl ? 3.4 : seg.width || 2.2;
    if (seg.dashed) ctx.setLineDash([6, 5]);
    ctx.stroke();
    ctx.restore();

    if (showLabels && seg.label && prog >= 0.85) {
      const mx = (c1.x + c2.x) / 2;
      const my = (c1.y + c2.y) / 2;
      ctx.save();
      ctx.fillStyle = '#fde68a';
      ctx.font = `italic ${Math.round(13 * fontScale)}px "Times New Roman", serif`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'bottom';
      ctx.fillText(seg.label, mx + (seg.labelOffsetX || 0), my - 4 + (seg.labelOffsetY || 0));
      ctx.restore();
    }
  });

  // 6. Ký hiệu góc vuông
  (geometry.rightAngles || []).forEach((ra, idx) => {
    if (!visibleRightAngles.has(idx)) return;
    const v = geometry.points[ra.vertex];
    const p1 = geometry.points[ra.p1];
    const p2 = geometry.points[ra.p2];
    if (!v || !p1 || !p2) return;
    const cv = toCanvas(v);
    const c1 = toCanvas(p1);
    const c2 = toCanvas(p2);
    const d1x = c1.x - cv.x;
    const d1y = c1.y - cv.y;
    const d2x = c2.x - cv.x;
    const d2y = c2.y - cv.y;
    const l1 = Math.hypot(d1x, d1y);
    const l2 = Math.hypot(d2x, d2y);
    if (l1 < 1e-3 || l2 < 1e-3) return;
    const sz = Math.min(13, l1 * 0.25, l2 * 0.25);
    const u1 = { x: (d1x / l1) * sz, y: (d1y / l1) * sz };
    const u2 = { x: (d2x / l2) * sz, y: (d2y / l2) * sz };

    ctx.save();
    ctx.beginPath();
    ctx.moveTo(cv.x + u1.x, cv.y + u1.y);
    ctx.lineTo(cv.x + u1.x + u2.x, cv.y + u1.y + u2.y);
    ctx.lineTo(cv.x + u2.x, cv.y + u2.y);
    ctx.strokeStyle = '#34d399';
    ctx.lineWidth = 1.6;
    ctx.stroke();
    ctx.restore();
  });

  // 7. Vòng cung đánh dấu góc
  (geometry.angleArcs || []).forEach((aa, idx) => {
    if (!visibleAngleArcs.has(idx)) return;
    const v = geometry.points[aa.vertex];
    const p1 = geometry.points[aa.p1];
    const p2 = geometry.points[aa.p2];
    if (!v || !p1 || !p2) return;
    const cv = toCanvas(v);
    const c1 = toCanvas(p1);
    const c2 = toCanvas(p2);
    const a1 = Math.atan2(c1.y - cv.y, c1.x - cv.x);
    const a2 = Math.atan2(c2.y - cv.y, c2.x - cv.x);
    let diff = a2 - a1;
    while (diff <= -Math.PI) diff += Math.PI * 2;
    while (diff > Math.PI) diff -= Math.PI * 2;
    const r = aa.radius || 20;

    ctx.save();
    ctx.beginPath();
    ctx.arc(cv.x, cv.y, r, a1, a1 + diff, diff < 0);
    ctx.strokeStyle = aa.color || '#f472b6';
    ctx.lineWidth = 1.6;
    ctx.stroke();

    if (showLabels && aa.label) {
      const midA = a1 + diff / 2;
      ctx.fillStyle = aa.color || '#fbcfe8';
      ctx.font = `${Math.round(12 * fontScale)}px "Times New Roman", serif`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(aa.label, cv.x + Math.cos(midA) * (r + 12), cv.y + Math.sin(midA) * (r + 12));
    }
    ctx.restore();
  });

  // 8. Vạch đánh dấu đoạn bằng nhau
  (geometry.tickMarks || []).forEach((tm, idx) => {
    if (!visibleTickMarks.has(idx)) return;
    const seg = (geometry.segments || []).find((s) => s.id === tm.segment);
    if (!seg) return;
    const p1 = geometry.points[seg.from];
    const p2 = geometry.points[seg.to];
    if (!p1 || !p2) return;
    const c1 = toCanvas(p1);
    const c2 = toCanvas(p2);
    const mx = (c1.x + c2.x) / 2;
    const my = (c1.y + c2.y) / 2;
    const dx = c2.x - c1.x;
    const dy = c2.y - c1.y;
    const len = Math.hypot(dx, dy);
    if (len < 1e-3) return;
    const nx = -dy / len;
    const ny = dx / len;
    const ux = dx / len;
    const uy = dy / len;
    const count = tm.count || 1;
    const spacing = 4;
    const halfTick = 5;

    ctx.save();
    ctx.strokeStyle = '#38bdf8';
    ctx.lineWidth = 1.6;
    for (let k = 0; k < count; k++) {
      const shift = (k - (count - 1) / 2) * spacing;
      const px = mx + ux * shift;
      const py = my + uy * shift;
      ctx.beginPath();
      ctx.moveTo(px - nx * halfTick, py - ny * halfTick);
      ctx.lineTo(px + nx * halfTick, py + ny * halfTick);
      ctx.stroke();
    }
    ctx.restore();
  });

  // 9. Vẽ các điểm & nhãn tên điểm
  Object.entries(geometry.points).forEach(([id, pt]) => {
    if (!visiblePoints.has(id)) return;
    const c = toCanvas(pt);
    const isHl = highlightPoints.has(id);

    ctx.save();
    ctx.beginPath();
    ctx.arc(c.x, c.y, isHl ? 5 : 3.5, 0, Math.PI * 2);
    ctx.fillStyle = isHl ? '#fbbf24' : '#f8fafc';
    ctx.fill();
    ctx.strokeStyle = '#0f172a';
    ctx.lineWidth = 1.2;
    ctx.stroke();

    if (showLabels) {
      const ox = pt.labelOffsetX ?? 8;
      const oy = pt.labelOffsetY ?? -8;
      ctx.fillStyle = isHl ? '#fde047' : '#f8fafc';
      ctx.font = `bold ${Math.round(14 * fontScale)}px "Times New Roman", serif`;
      ctx.textAlign = 'left';
      ctx.textBaseline = 'middle';
      ctx.fillText(pt.label || id, c.x + ox, c.y + oy);
    }
    ctx.restore();
  });

  ctx.restore();
  ctx.restore();
}

function createFrameRenderer({
  ctx,
  W,
  H,
  lesson,
  hasAudio,
  totalDurationSec,
  preRendered,
  layout,
  canvasOptions,
  showAllSolution
}) {
  const drawingSteps = Array.isArray(lesson.drawingSteps) ? lesson.drawingSteps : [];
  const solutionSteps = Array.isArray(lesson.solutionSteps) ? lesson.solutionSteps : [];

  const headerH = 44;
  const footerH = 26;

  return function drawFrameAtTime(elapsedSec) {
    ctx.fillStyle = '#020617';
    ctx.fillRect(0, 0, W, H);

    // Thanh tiêu đề trên cùng
    ctx.fillStyle = '#0f172a';
    ctx.fillRect(0, 0, W, headerH);
    ctx.strokeStyle = '#1e293b';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(0, headerH);
    ctx.lineTo(W, headerH);
    ctx.stroke();

    ctx.fillStyle = '#38bdf8';
    ctx.font = 'bold 14px "Segoe UI", Arial, sans-serif';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    const gradeTag = lesson.grade ? `[Toán ${lesson.grade}] ` : '';
    const titleStr = `${gradeTag}${lesson.title || 'Bài giảng Hình học THCS'}`;
    ctx.fillText(titleStr, 16, headerH / 2);

    // Sử dụng ĐÚNG hàm đồng bộ thời gian với trình phát web (timelineHelper.js)
    const visualState = resolveVisualStateAtTime(lesson, elapsedSec, totalDurationSec);
    const mode = visualState.mode;
    const drawStepIdx = visualState.drawStepIdx;
    const solveStepIdx = visualState.solveStepIdx;
    const drawProgress = visualState.drawProgress;

    const activeStepConfig =
      mode === 'draw' ? drawingSteps[drawStepIdx] || null : solutionSteps[solveStepIdx] || null;

    ctx.fillStyle = mode === 'draw' ? '#38bdf8' : '#34d399';
    ctx.font = 'bold 12px "Segoe UI", Arial, sans-serif';
    ctx.textAlign = 'right';
    const statusLabel =
      mode === 'draw'
        ? `Bước dựng hình ${Math.min(drawStepIdx + 1, Math.max(1, drawingSteps.length))}/${Math.max(1, drawingSteps.length)}`
        : `Bước giải ${Math.min(solveStepIdx + 1, Math.max(1, solutionSteps.length))}/${Math.max(1, solutionSteps.length)}`;
    ctx.fillText(statusLabel, W - 16, headerH / 2);

    // Ô 1: ĐỀ BÀI
    if (layout.problem) {
      const { x: px, y: py, w: pw, h: ph } = layout.problem;
      ctx.save();
      drawRoundedRect(ctx, px, py, pw, ph, 12);
      ctx.fillStyle = '#0f172a';
      ctx.fill();
      ctx.strokeStyle = '#1e293b';
      ctx.lineWidth = 1.5;
      ctx.stroke();

      ctx.fillStyle = '#93c5fd';
      ctx.font = 'bold 12px "Segoe UI", Arial, sans-serif';
      ctx.textAlign = 'left';
      ctx.textBaseline = 'top';
      ctx.fillText('ĐỀ BÀI', px + 14, py + 10);

      if (preRendered.problemImg) {
        ctx.drawImage(preRendered.problemImg, px + 14, py + 30);
      }
      ctx.restore();
    }

    // Ô 2: HÌNH VẼ MINH HỌA (giữ nguyên góc zoom, pan, lưới, nhãn như trên web)
    if (layout.canvas) {
      drawGeometryScene(
        ctx,
        layout.canvas,
        lesson.geometry,
        mode,
        drawStepIdx,
        solveStepIdx,
        activeStepConfig,
        drawProgress,
        canvasOptions
      );
    }

    // Ô 3: GIẢ THIẾT - KẾT LUẬN
    if (layout.gtkl) {
      const { x: gx, y: gy, w: gw, h: gh } = layout.gtkl;
      ctx.save();
      drawRoundedRect(ctx, gx, gy, gw, gh, 12);
      ctx.fillStyle = '#0f172a';
      ctx.fill();
      ctx.strokeStyle = '#1e293b';
      ctx.lineWidth = 1.5;
      ctx.stroke();

      const halfW = gw / 2;
      ctx.strokeStyle = '#1e293b';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(gx + halfW, gy + 8);
      ctx.lineTo(gx + halfW, gy + gh - 8);
      ctx.stroke();

      ctx.fillStyle = '#6ee7b7';
      ctx.font = 'bold 12px "Segoe UI", Arial, sans-serif';
      ctx.textAlign = 'left';
      ctx.textBaseline = 'top';
      ctx.fillText('GIẢ THIẾT (GT)', gx + 12, gy + 10);

      ctx.fillStyle = '#fcd34d';
      ctx.fillText('KẾT LUẬN (KL)', gx + halfW + 12, gy + 10);

      if (preRendered.gtImg) {
        ctx.drawImage(preRendered.gtImg, gx + 12, gy + 30);
      }
      if (preRendered.klImg) {
        ctx.drawImage(preRendered.klImg, gx + halfW + 12, gy + 30);
      }
      ctx.restore();
    }

    // Ô 4: LỜI GIẢI CHI TIẾT
    if (layout.solution) {
      const { x: sx, y: sy, w: sw, h: sh } = layout.solution;
      ctx.save();
      drawRoundedRect(ctx, sx, sy, sw, sh, 12);
      ctx.fillStyle = '#0f172a';
      ctx.fill();
      ctx.strokeStyle = '#1e293b';
      ctx.lineWidth = 1.5;
      ctx.stroke();

      ctx.fillStyle = '#34d399';
      ctx.font = 'bold 12px "Segoe UI", Arial, sans-serif';
      ctx.textAlign = 'left';
      ctx.textBaseline = 'top';
      ctx.fillText('LỜI GIẢI CHI TIẾT', sx + 14, sy + 10);

      ctx.save();
      ctx.beginPath();
      ctx.rect(sx + 8, sy + 30, sw - 16, sh - 36);
      ctx.clip();

      const visibleSolCount = showAllSolution
        ? solutionSteps.length
        : mode === 'solve'
          ? solveStepIdx + 1
          : 0;

      if (visibleSolCount === 0) {
        ctx.fillStyle = '#64748b';
        ctx.font = 'italic 13px "Segoe UI", Arial, sans-serif';
        ctx.fillText('Đang dựng hình minh họa... Lời giải sẽ hiển thị ngay sau khi dựng xong.', sx + 14, sy + 42);
      } else {
        const lineHeightPx = Math.max(46, Math.round((preRendered.solFont || 15) * 3.1));
        const availSolH = sh - 42;
        const maxFit = Math.max(1, Math.floor(availSolH / lineHeightPx));
        const focusEndIdx = showAllSolution
          ? mode === 'solve'
            ? solveStepIdx + 1
            : 1
          : visibleSolCount;
        const startIdx = Math.max(0, focusEndIdx - maxFit);

        let curY = sy + 34;
        for (let i = startIdx; i < visibleSolCount; i++) {
          const isCurrent = mode === 'solve' && i === solveStepIdx;
          const itemH = lineHeightPx - 4;
          if (curY + itemH > sy + sh - 4) break;

          if (isCurrent) {
            drawRoundedRect(ctx, sx + 10, curY, sw - 20, itemH, 8);
            ctx.fillStyle = 'rgba(16, 185, 129, 0.18)';
            ctx.fill();
            ctx.strokeStyle = 'rgba(52, 211, 153, 0.65)';
            ctx.lineWidth = 1;
            ctx.stroke();
          }

          const stepImgObj = preRendered.solStepImages[i];
          const chosenImg = isCurrent ? stepImgObj?.imgActive : stepImgObj?.imgNormal;
          if (chosenImg) {
            ctx.drawImage(chosenImg, sx + 16, curY + 4);
          } else {
            ctx.fillStyle = isCurrent ? '#ecfdf5' : '#e2e8f0';
            ctx.font = `${preRendered.solFont || 15}px "Times New Roman", serif`;
            ctx.fillText(solutionSteps[i]?.lineText || '', sx + 16, curY + 8);
          }

          curY += lineHeightPx;
        }
      }
      ctx.restore();
      ctx.restore();
    }

    // Thanh tiến trình dưới cùng
    const footerY = H - footerH;
    ctx.fillStyle = '#0f172a';
    ctx.fillRect(0, footerY, W, footerH);

    const progress = totalDurationSec > 0 ? Math.min(1, Math.max(0, elapsedSec / totalDurationSec)) : 0;
    ctx.fillStyle = '#1e293b';
    ctx.fillRect(16, footerY + 10, W - 32, 6);
    ctx.fillStyle = '#10b981';
    ctx.fillRect(16, footerY + 10, (W - 32) * progress, 6);
  };
}

async function decodeAndStretchAudio(audioUrl, playbackRate = 1) {
  if (!audioUrl) return null;
  const resp = await fetch(audioUrl);
  const arrayBuf = await resp.arrayBuffer();
  const AudioCtx = window.AudioContext || window.webkitAudioContext;
  const tempCtx = new AudioCtx();
  const decoded = await tempCtx.decodeAudioData(arrayBuf);
  await tempCtx.close();

  const rate = Math.max(0.5, Math.min(2.0, Number(playbackRate) || 1));
  const sampleRate = 48000;
  const channels = Math.min(2, Math.max(1, decoded.numberOfChannels || 1));
  const outLength = Math.max(1, Math.ceil((decoded.duration / rate) * sampleRate));

  const offlineCtx = new OfflineAudioContext(channels, outLength, sampleRate);
  const src = offlineCtx.createBufferSource();
  src.buffer = decoded;
  src.playbackRate.value = rate;
  src.connect(offlineCtx.destination);
  src.start(0);

  const rendered = await offlineCtx.startRendering();
  return rendered;
}

async function exportFastWebCodecsMp4({
  lesson,
  audioUrl,
  playbackRate = 1,
  audioDurationSec = 0,
  layoutSplits,
  visiblePanels,
  maximizedPanel,
  panelFontSizes,
  canvasView,
  showAllSolution = false,
  onProgress,
  signal
}) {
  const W = 1280;
  const H = 720;
  const fps = 24;
  const headerH = 44;
  const footerH = 26;

  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d', { alpha: false });

  onProgress?.(2);

  const layout = computePanelLayout({
    W,
    H,
    headerH,
    footerH,
    layoutSplits,
    visiblePanels,
    maximizedPanel
  });

  const canvasOptions = {
    zoom: canvasView?.zoom ?? 1,
    pan: canvasView?.pan ?? { x: 0, y: 0 },
    showGrid: canvasView?.showGrid !== false,
    showLabels: canvasView?.showLabels !== false,
    labelFontScale: panelFontSizes?.canvasLabel ?? 1
  };

  let preRendered = null;
  let decodedAudio = null;
  let muxer = null;

  try {
    // Pre-render toàn bộ công thức KaTeX theo đúng kích thước ô và cỡ chữ hiện tại trên web
    preRendered = await preRenderLectureTypography(lesson, layout, panelFontSizes);
    onProgress?.(8);

    const rate = Math.max(0.5, Math.min(2.0, Number(playbackRate) || 1));
    const totalSteps = Math.max(
      1,
      (lesson.drawingSteps?.length || 0) + (lesson.solutionSteps?.length || 0)
    );

    if (audioUrl) {
      try {
        decodedAudio = await decodeAndStretchAudio(audioUrl, rate);
      } catch (e) {
        console.warn('Không giải mã được âm thanh, tiếp tục xuất video:', e);
      }
    }

    // Thời lượng thực tế khớp 100% với trình phát trên web:
    // - Ưu tiên thời lượng AudioBuffer đã chỉnh tốc độ (decodedAudio.duration)
    // - Nếu không giải mã được AudioBuffer nhưng web đã biết audioDurationSec -> chia theo rate
    // - Nếu bài không có âm thanh -> chạy đúng nhịp 2.6s/bước như trình phát web
    const totalDurationSec = decodedAudio
      ? decodedAudio.duration
      : audioUrl && audioDurationSec > 0
        ? audioDurationSec / rate
        : (totalSteps * 2.6) / rate;

    const drawFrameAtTime = createFrameRenderer({
      ctx,
      W,
      H,
      lesson,
      hasAudio: Boolean(audioUrl),
      totalDurationSec,
      preRendered,
      layout,
      canvasOptions,
      showAllSolution
    });

    const sampleRate = decodedAudio ? decodedAudio.sampleRate : 48000;
    const channels = decodedAudio ? decodedAudio.numberOfChannels : 2;
    muxer = new SimpleMp4Muxer({ width: W, height: H, fps, sampleRate, channels });

    // 1. Mã hóa âm thanh AAC cực nhanh (nếu có)
    if (decodedAudio && typeof window.AudioEncoder !== 'undefined') {
      const audioEncoder = new window.AudioEncoder({
        output: (chunk, meta) => muxer.addAudioChunk(chunk, meta),
        error: (err) => console.error('AudioEncoder error:', err)
      });

      audioEncoder.configure({
        codec: 'mp4a.40.2',
        sampleRate,
        numberOfChannels: channels,
        bitrate: 128000
      });

      const chunkFrames = 1024;
      const totalSamples = decodedAudio.length;
      for (let offset = 0; offset < totalSamples; offset += chunkFrames) {
        if (signal?.aborted) {
          audioEncoder.close();
          throw new Error('ABORTED');
        }
        while (audioEncoder.encodeQueueSize > 32) {
          if (signal?.aborted) {
            audioEncoder.close();
            throw new Error('ABORTED');
          }
          await new Promise((r) => setTimeout(r, 4));
        }

        const len = Math.min(chunkFrames, totalSamples - offset);
        const planarData = new Float32Array(len * channels);
        for (let ch = 0; ch < channels; ch++) {
          const chData = decodedAudio.getChannelData(ch);
          planarData.set(chData.subarray(offset, offset + len), ch * len);
        }

        const audioData = new window.AudioData({
          format: 'f32-planar',
          sampleRate,
          numberOfFrames: len,
          numberOfChannels: channels,
          timestamp: Math.round((offset / sampleRate) * 1_000_000),
          data: planarData
        });
        audioEncoder.encode(audioData);
        audioData.close();
      }
      await audioEncoder.flush();
      audioEncoder.close();
    }

    // Giải phóng ngay bộ đệm PCM âm thanh sau khi mã hóa xong AAC
    decodedAudio = null;
    onProgress?.(18);

    // 2. Mã hóa hình ảnh H.264 siêu tốc theo đúng thời lượng totalDurationSec
    const videoEncoder = new window.VideoEncoder({
      output: (chunk, meta) => muxer.addVideoChunk(chunk, meta),
      error: (err) => console.error('VideoEncoder error:', err)
    });

    const codecCandidates = ['avc1.42E01F', 'avc1.4d001f', 'avc1.64001f'];
    let selectedCodec = 'avc1.42E01F';
    for (const c of codecCandidates) {
      try {
        const support = await window.VideoEncoder.isConfigSupported({
          codec: c,
          width: W,
          height: H,
          bitrate: 2_800_000,
          framerate: fps
        });
        if (support?.supported) {
          selectedCodec = c;
          break;
        }
      } catch {
        // Thử codec tiếp theo
      }
    }

    videoEncoder.configure({
      codec: selectedCodec,
      width: W,
      height: H,
      bitrate: 2_800_000,
      framerate: fps
    });

    const totalFrames = Math.max(1, Math.ceil(totalDurationSec * fps));
    const frameDurationUs = Math.round(1_000_000 / fps);

    for (let frameIdx = 0; frameIdx < totalFrames; frameIdx++) {
      if (signal?.aborted) {
        videoEncoder.close();
        throw new Error('ABORTED');
      }

      const elapsedSec = Math.min(totalDurationSec, frameIdx / fps);
      drawFrameAtTime(elapsedSec);

      const frame = new window.VideoFrame(canvas, {
        timestamp: frameIdx * frameDurationUs,
        duration: frameDurationUs
      });

      while (videoEncoder.encodeQueueSize > 8) {
        if (signal?.aborted) {
          frame.close();
          videoEncoder.close();
          throw new Error('ABORTED');
        }
        await new Promise((r) => setTimeout(r, 8));
      }

      const isKeyFrame = frameIdx === 0 || frameIdx % (fps * 2) === 0;
      videoEncoder.encode(frame, { keyFrame: isKeyFrame });
      frame.close();

      if (frameIdx % 4 === 0) {
        const pct = 18 + Math.round((frameIdx / totalFrames) * 78);
        onProgress?.(Math.min(96, pct));
        await new Promise((r) => setTimeout(r, 0));
      }
    }

    await videoEncoder.flush();
    videoEncoder.close();
    onProgress?.(98);

    const mp4Blob = muxer.finalize();
    return {
      blob: mp4Blob,
      ext: 'mp4'
    };
  } finally {
    if (muxer) muxer.clear();
    decodedAudio = null;
    preRendered = null;
    canvas.width = 0;
    canvas.height = 0;
  }
}

export async function exportLectureVideo({
  lesson,
  audioUrl,
  playbackRate = 1,
  audioDurationSec = 0,
  layoutSplits,
  visiblePanels,
  maximizedPanel,
  panelFontSizes,
  canvasView,
  showAllSolution = false,
  onProgress,
  signal
}) {
  if (!lesson) {
    throw new Error('Chưa có dữ liệu bài giảng để xuất video.');
  }

  if (typeof window.VideoEncoder === 'undefined' || typeof window.VideoFrame === 'undefined') {
    throw new Error(
      'Trình duyệt hiện tại chưa hỗ trợ WebCodecs MP4 tốc độ cao. Vui lòng mở bằng Google Chrome hoặc Microsoft Edge phiên bản mới.'
    );
  }

  const result = await exportFastWebCodecsMp4({
    lesson,
    audioUrl,
    playbackRate,
    audioDurationSec,
    layoutSplits,
    visiblePanels,
    maximizedPanel,
    panelFontSizes,
    canvasView,
    showAllSolution,
    onProgress,
    signal
  });

  if (signal?.aborted) throw new Error('ABORTED');

  onProgress?.(100);
  const safeName = (lesson.title || 'bai-giang-hinh-hoc')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/(^-|-$)/g, '');

  const url = URL.createObjectURL(result.blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `${safeName || 'bai-giang'}.${result.ext}`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 15000);
}
