import { renderMathBlockHtml } from '../components/MathText.jsx';
import { renderGeometryScene } from '../components/GeometryCanvas.jsx';
import { SimpleMp4Muxer } from './mp4Muxer';
import { resolveVisualStateAtTime } from './timelineHelper';

function collectSafeKatexCss() {
  const rules = [];
  try {
    for (const sheet of Array.from(document.styleSheets)) {
      let cssRules;
      try {
        cssRules = sheet.cssRules;
      } catch {
        continue;
      }
      if (!cssRules) continue;
      for (const rule of Array.from(cssRules)) {
        const text = rule.cssText || '';
        // Bỏ qua @font-face ngoài để tránh trình duyệt taint Canvas khi vẽ SVG foreignObject
        if (text.startsWith('@font-face')) continue;
        if (
          text.includes('.katex') ||
          text.includes('.math-line') ||
          text.includes('.math-eq-line') ||
          text.includes('.math-atomic')
        ) {
          rules.push(text);
        }
      }
    }
  } catch {
    // Bỏ qua stylesheet khác origin
  }
  return rules.join('\n');
}

function escapeXmlForSvg(str) {
  return String(str || '')
    .replace(/&nbsp;/g, '&#160;')
    .replace(/<br>/gi, '<br/>')
    .replace(/<hr>/gi, '<hr/>');
}

async function rasterizeRichMathBlock({
  text,
  width,
  fontSize = 18,
  lineHeight = 1.5,
  color = '#f1f5f9',
  katexCss = '',
  inline = false
}) {
  const safeW = Math.max(80, Math.round(width));
  const rawHtml = renderMathBlockHtml(text || '', { inline });
  const mathHtml = escapeXmlForSvg(rawHtml);

  const measureDiv = document.createElement('div');
  measureDiv.style.position = 'fixed';
  measureDiv.style.left = '-99999px';
  measureDiv.style.top = '0';
  measureDiv.style.width = `${safeW}px`;
  measureDiv.style.fontFamily = "'Times New Roman', Georgia, system-ui, serif";
  measureDiv.style.fontSize = `${fontSize}px`;
  measureDiv.style.lineHeight = String(lineHeight);
  measureDiv.style.color = color;
  measureDiv.style.wordBreak = 'break-word';
  measureDiv.innerHTML = rawHtml;
  document.body.appendChild(measureDiv);

  const measuredHeight = Math.max(
    Math.ceil(fontSize * lineHeight),
    Math.ceil(measureDiv.scrollHeight) + 8
  );
  document.body.removeChild(measureDiv);

  const dpr = 2;
  const svgMarkup = `
    <svg xmlns="http://www.w3.org/2000/svg" width="${safeW * dpr}" height="${measuredHeight * dpr}" viewBox="0 0 ${safeW} ${measuredHeight}">
      <style>
        ${katexCss}
        .root-box {
          width: ${safeW}px;
          font-family: 'Times New Roman', Georgia, system-ui, serif;
          font-size: ${fontSize}px;
          line-height: ${lineHeight};
          color: ${color};
          word-break: break-word;
        }
        .root-box .katex {
          font-family: 'Times New Roman', Georgia, serif !important;
          font-size: 1.06em;
          color: ${color};
        }
        .math-line {
          margin-bottom: 0.25em;
        }
        .math-line:last-child {
          margin-bottom: 0;
        }
        .math-eq-line {
          margin-top: 0.2em;
          margin-bottom: 0.3em;
        }
        .math-atomic {
          display: inline-block;
          white-space: nowrap;
          vertical-align: middle;
        }
      </style>
      <foreignObject x="0" y="0" width="${safeW}" height="${measuredHeight}">
        <div xmlns="http://www.w3.org/1999/xhtml" class="root-box">${mathHtml}</div>
      </foreignObject>
    </svg>
  `.trim();

  const svgUrl = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svgMarkup)}`;

  try {
    const img = await new Promise((resolve, reject) => {
      const image = new Image();
      image.onload = () => resolve(image);
      image.onerror = () => reject(new Error('SVG rasterize failed'));
      image.src = svgUrl;
    });

    const testCanvas = document.createElement('canvas');
    testCanvas.width = 4;
    testCanvas.height = 4;
    const tCtx = testCanvas.getContext('2d');
    tCtx.drawImage(img, 0, 0, 4, 4);
    tCtx.getImageData(0, 0, 1, 1);

    return {
      img,
      width: safeW,
      height: measuredHeight,
      fallbackText: String(text || '')
    };
  } catch {
    return {
      img: null,
      width: safeW,
      height: measuredHeight,
      fallbackText: String(text || '')
    };
  }
}

function drawPlainTextFallback(ctx, rawText, x, y, maxWidth, fontSize = 17, color = '#f1f5f9') {
  const cleaned = String(rawText || '')
    .replace(/\$/g, '')
    .replace(/\\dfrac\{([^{}]+)\}\{([^{}]+)\}/g, '($1)/($2)')
    .replace(/\\frac\{([^{}]+)\}\{([^{}]+)\}/g, '($1)/($2)')
    .replace(/\\widehat\{([^{}]+)\}/g, '$1')
    .replace(/\\perp/g, '⊥')
    .replace(/\\parallel/g, '∥')
    .replace(/\\triangle/g, '△')
    .replace(/\\Rightarrow/g, '⇒')
    .replace(/\\Leftrightarrow/g, '⇔')
    .replace(/\\approx/g, '≈')
    .replace(/\\pi/g, 'π')
    .replace(/\\cdot/g, '·')
    .replace(/\^\\circ/g, '°')
    .replace(/\\text\{([^{}]+)\}/g, '$1')
    .replace(/[{}]/g, '');

  ctx.save();
  ctx.font = `500 ${fontSize}px 'Times New Roman', Georgia, serif`;
  ctx.fillStyle = color;
  ctx.textAlign = 'left';
  ctx.textBaseline = 'top';

  const lineH = Math.round(fontSize * 1.48);
  let cursorY = y;
  for (const para of cleaned.split('\n')) {
    const words = para.split(/(\s+)/);
    let line = '';
    for (const w of words) {
      const test = line + w;
      if (line && ctx.measureText(test).width > maxWidth && w.trim()) {
        ctx.fillText(line.trimEnd(), x, cursorY);
        cursorY += lineH;
        line = w.trimStart();
      } else {
        line = test;
      }
    }
    if (line.trim()) {
      ctx.fillText(line.trimEnd(), x, cursorY);
      cursorY += lineH;
    }
  }
  ctx.restore();
  return cursorY - y;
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
  const pad = 14;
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

async function preRenderLectureTypography(lesson, layout, panelFontSizes, uiScale = 1.15) {
  const katexCss = collectSafeKatexCss();
  const probFont = Math.round(Math.max(14, Math.min(34, (Number(panelFontSizes?.problem) || 17) * uiScale)));
  const gtklFont = Math.round(Math.max(13, Math.min(32, (Number(panelFontSizes?.gtkl) || 16) * uiScale)));
  const solFont = Math.round(Math.max(15, Math.min(36, (Number(panelFontSizes?.solution) || 18) * uiScale)));

  const probBox = layout.problem || { w: 760, h: 220 };
  const gtklBox = layout.gtkl || { w: 760, h: 220 };
  const solBox = layout.solution || { w: 760, h: 520 };

  const problemBlock = layout.problem
    ? await rasterizeRichMathBlock({
        text: lesson.problemText || '',
        width: Math.max(160, probBox.w - 32),
        fontSize: probFont,
        lineHeight: 1.5,
        color: '#f8fafc',
        katexCss
      })
    : null;

  const givenList = Array.isArray(lesson.given)
    ? lesson.given
    : Array.isArray(lesson.gt)
      ? lesson.gt
      : [];
  const proveList = Array.isArray(lesson.prove)
    ? lesson.prove
    : Array.isArray(lesson.kl)
      ? lesson.kl
      : [];

  const colInnerW = Math.max(120, Math.floor((gtklBox.w - 44) / 2));
  const givenBlocks = [];
  const proveBlocks = [];

  if (layout.gtkl) {
    for (const g of givenList) {
      givenBlocks.push(
        await rasterizeRichMathBlock({
          text: `• ${g}`,
          width: colInnerW,
          fontSize: gtklFont,
          lineHeight: 1.46,
          color: '#f1f5f9',
          katexCss
        })
      );
    }
    for (const p of proveList) {
      proveBlocks.push(
        await rasterizeRichMathBlock({
          text: `• ${p}`,
          width: colInnerW,
          fontSize: gtklFont,
          lineHeight: 1.46,
          color: '#a7f3d0',
          katexCss
        })
      );
    }
  }

  const solutionSteps = Array.isArray(lesson.solutionSteps) ? lesson.solutionSteps : [];
  const solInnerW = Math.max(180, solBox.w - 52);
  const solStepBlocks = [];

  for (let i = 0; i < solutionSteps.length; i++) {
    const step = solutionSteps[i];
    const blk = await rasterizeRichMathBlock({
      text: step.lineText || '',
      width: solInnerW,
      fontSize: solFont,
      lineHeight: 1.52,
      color: '#f8fafc',
      katexCss
    });
    solStepBlocks.push(blk);
  }

  return {
    problemBlock,
    givenBlocks,
    proveBlocks,
    solStepBlocks,
    probFont,
    gtklFont,
    solFont
  };
}

function drawRoundedPanel(ctx, x, y, w, h, radius = 12, fill = '#0f172a', stroke = '#1e293b', lineWidth = 1.5) {
  ctx.save();
  ctx.fillStyle = fill;
  ctx.strokeStyle = stroke;
  ctx.lineWidth = lineWidth;
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, radius);
  ctx.fill();
  ctx.stroke();
  ctx.restore();
}

function drawPanelHeader(ctx, x, y, w, headerH, title, titleColor, rightText = '') {
  ctx.save();
  ctx.fillStyle = 'rgba(15, 23, 42, 0.95)';
  ctx.beginPath();
  ctx.roundRect(x + 1, y + 1, w - 2, headerH, [11, 11, 0, 0]);
  ctx.fill();

  ctx.strokeStyle = 'rgba(30, 41, 59, 0.9)';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(x, y + headerH);
  ctx.lineTo(x + w, y + headerH);
  ctx.stroke();

  ctx.fillStyle = titleColor;
  ctx.font = '700 13px Inter, "Segoe UI", Arial, sans-serif';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.fillText(title, x + 14, y + headerH / 2);

  if (rightText) {
    ctx.fillStyle = '#94a3b8';
    ctx.font = '600 12.5px Inter, "Segoe UI", Arial, sans-serif';
    ctx.textAlign = 'right';
    ctx.fillText(rightText, x + w - 14, y + headerH / 2);
  }
  ctx.restore();
}

function formatTimeMMSS(sec) {
  const s = Math.max(0, Math.floor(Number(sec) || 0));
  const mm = String(Math.floor(s / 60)).padStart(2, '0');
  const ss = String(s % 60).padStart(2, '0');
  return `${mm}:${ss}`;
}

function createFrameRenderer({
  ctx,
  W,
  H,
  lesson,
  totalDurationSec,
  preRendered,
  layout,
  canvasOptions,
  showAllSolution
}) {
  const drawingSteps = Array.isArray(lesson.drawingSteps) ? lesson.drawingSteps : [];
  const solutionSteps = Array.isArray(lesson.solutionSteps) ? lesson.solutionSteps : [];
  const totalDrawSteps = drawingSteps.length;
  const totalSolveSteps = solutionSteps.length;
  const totalSteps = Math.max(1, totalDrawSteps + totalSolveSteps);

  const headerH = 54;
  const footerH = 66;
  const panelHeaderH = 34;

  return function drawFrameAtTime(elapsedSec) {
    ctx.fillStyle = '#0b1120';
    ctx.fillRect(0, 0, W, H);

    // 1. Thanh tiêu đề trên cùng (giống hệt Header trên Web)
    ctx.fillStyle = '#0f172a';
    ctx.fillRect(0, 0, W, headerH);
    ctx.strokeStyle = '#1e293b';
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.moveTo(0, headerH);
    ctx.lineTo(W, headerH);
    ctx.stroke();

    const grad = ctx.createLinearGradient(16, 10, 50, 44);
    grad.addColorStop(0, '#10b981');
    grad.addColorStop(1, '#0d9488');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.roundRect(16, 10, 34, 34, 8);
    ctx.fill();

    ctx.fillStyle = '#020617';
    ctx.font = '700 18px Inter, system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('△', 33, 28);

    ctx.textAlign = 'left';
    ctx.fillStyle = '#ffffff';
    ctx.font = '700 16px Inter, "Segoe UI", Arial, sans-serif';
    const appTitle = 'Giải & Vẽ Hình Toán Hình Học THCS';
    ctx.fillText(appTitle, 60, 20);
    const appTitleW = ctx.measureText(appTitle).width;

    // Huy hiệu môn/lớp & chủ đề
    const gradeLabel = String(lesson.grade || 'Toán THCS');
    ctx.font = '700 12px Inter, "Segoe UI", Arial, sans-serif';
    const gradeW = ctx.measureText(gradeLabel).width + 16;
    ctx.fillStyle = 'rgba(16, 185, 129, 0.16)';
    ctx.beginPath();
    ctx.roundRect(60 + appTitleW + 10, 10, gradeW, 20, 5);
    ctx.fill();
    ctx.fillStyle = '#34d399';
    ctx.fillText(gradeLabel, 60 + appTitleW + 18, 20);

    if (lesson.topic) {
      ctx.fillStyle = '#94a3b8';
      ctx.font = '500 13px Inter, "Segoe UI", Arial, sans-serif';
      ctx.fillText(`•  ${lesson.topic}`, 60 + appTitleW + gradeW + 18, 20);
    }

    ctx.fillStyle = '#cbd5e1';
    ctx.font = '500 13px Inter, "Segoe UI", Arial, sans-serif';
    ctx.fillText(lesson.title || '', 60, 41);

    // Đồng bộ chính xác mốc thời gian với timelineHelper.js (dùng đúng tên thuộc tính drawIdx, solveIdx, drawProg, globalIdx)
    const visualState = resolveVisualStateAtTime(lesson, elapsedSec, totalDurationSec);
    const mode = visualState.mode;
    const drawIdx = Number.isFinite(visualState.drawIdx) ? visualState.drawIdx : 0;
    const solveIdx = Number.isFinite(visualState.solveIdx) ? visualState.solveIdx : -1;
    const drawProg = Number.isFinite(visualState.drawProg) ? visualState.drawProg : 1;
    const globalIdx = Number.isFinite(visualState.globalIdx) ? visualState.globalIdx : 0;

    const activeStepConfig =
      mode === 'draw' ? drawingSteps[drawIdx] || null : solutionSteps[solveIdx] || null;

    // Huy hiệu tiến độ bước ở góc phải Header
    const stepStatusStr =
      mode === 'draw'
        ? `Bước ${globalIdx + 1}/${totalSteps} • Dựng hình ${Math.min(drawIdx + 1, Math.max(1, totalDrawSteps))}/${Math.max(1, totalDrawSteps)}`
        : `Bước ${globalIdx + 1}/${totalSteps} • Lời giải ${Math.min(solveIdx + 1, Math.max(1, totalSolveSteps))}/${Math.max(1, totalSolveSteps)}`;
    ctx.font = '700 12.5px Inter, "Segoe UI", Arial, sans-serif';
    const badgeW = ctx.measureText(stepStatusStr).width + 22;
    ctx.fillStyle = mode === 'draw' ? 'rgba(56, 189, 248, 0.14)' : 'rgba(16, 185, 129, 0.16)';
    ctx.strokeStyle = mode === 'draw' ? 'rgba(56, 189, 248, 0.45)' : 'rgba(52, 211, 153, 0.45)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.roundRect(W - 16 - badgeW, 13, badgeW, 28, 7);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = mode === 'draw' ? '#7dd3fc' : '#6ee7b7';
    ctx.textAlign = 'right';
    ctx.fillText(stepStatusStr, W - 27, 27);

    // 2. Ô ĐỀ BÀI
    if (layout.problem) {
      const { x: px, y: py, w: pw, h: ph } = layout.problem;
      drawRoundedPanel(ctx, px, py, pw, ph, 12);
      drawPanelHeader(ctx, px, py, pw, panelHeaderH, 'ĐỀ BÀI', '#38bdf8');

      ctx.save();
      ctx.beginPath();
      ctx.rect(px + 14, py + panelHeaderH + 8, pw - 28, ph - panelHeaderH - 14);
      ctx.clip();

      const blk = preRendered.problemBlock;
      if (blk?.img) {
        ctx.drawImage(blk.img, px + 16, py + panelHeaderH + 10, blk.width, blk.height);
      } else {
        drawPlainTextFallback(
          ctx,
          lesson.problemText || '',
          px + 16,
          py + panelHeaderH + 10,
          pw - 32,
          preRendered.probFont,
          '#f8fafc'
        );
      }
      ctx.restore();
    }

    // 3. Ô HÌNH VẼ (sử dụng chung renderGeometryScene từ GeometryCanvas.jsx)
    if (layout.canvas) {
      const { x: cx, y: cy, w: cw, h: ch } = layout.canvas;
      drawRoundedPanel(ctx, cx, cy, cw, ch, 12);

      ctx.save();
      ctx.beginPath();
      ctx.roundRect(cx + 1, cy + 1, cw - 2, ch - 2, 11);
      ctx.clip();
      ctx.translate(cx, cy);

      const panX = Number(canvasOptions?.pan?.x) || 0;
      const panY = Number(canvasOptions?.pan?.y) || 0;
      ctx.save();
      ctx.translate(panX, panY);
      renderGeometryScene(ctx, cw, ch, {
        geometry: lesson.geometry,
        mode,
        activeDrawStep: drawIdx,
        activeSolveStep: solveIdx,
        activeStepConfig,
        drawProgress: drawProg,
        zoom: canvasOptions?.zoom ?? 1,
        showGrid: canvasOptions?.showGrid !== false,
        showLabels: canvasOptions?.showLabels !== false,
        labelFontScale: (canvasOptions?.labelFontScale ?? 1) * 1.12,
        padTop: 46,
        padBottom: mode === 'draw' && activeStepConfig?.caption ? 54 : 22,
        padX: 28
      });
      ctx.restore();

      // Nhãn góc trái trên "HÌNH VẼ" giống hệt GeometryCanvas.jsx
      const zoomPct = Math.round((Number(canvasOptions?.zoom) || 1) * 100);
      const badgeLabel = zoomPct !== 100 ? `HÌNH VẼ  ${zoomPct}%` : 'HÌNH VẼ';
      ctx.font = '700 12.5px Inter, "Segoe UI", Arial, sans-serif';
      const lblW = ctx.measureText(badgeLabel).width + 20;
      ctx.fillStyle = 'rgba(15, 23, 42, 0.88)';
      ctx.strokeStyle = 'rgba(30, 41, 59, 0.9)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.roundRect(12, 10, lblW, 24, 7);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#fbbf24';
      ctx.textAlign = 'left';
      ctx.textBaseline = 'middle';
      ctx.fillText(badgeLabel, 22, 22);

      // Chú thích bước dựng hình khi đang ở chế độ dựng hình
      if (mode === 'draw' && activeStepConfig?.caption) {
        ctx.fillStyle = 'rgba(15, 23, 42, 0.88)';
        ctx.strokeStyle = 'rgba(56, 189, 248, 0.4)';
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.roundRect(14, ch - 42, cw - 28, 30, 7);
        ctx.fill();
        ctx.stroke();

        ctx.fillStyle = '#bae6fd';
        ctx.font = '500 13px Inter, "Segoe UI", Arial, sans-serif';
        ctx.fillText(activeStepConfig.caption, 24, ch - 27);
      }

      ctx.restore();
    }

    // 4. Ô GT - KL (nếu đang bật hiển thị trên web)
    if (layout.gtkl) {
      const { x: gx, y: gy, w: gw, h: gh } = layout.gtkl;
      drawRoundedPanel(ctx, gx, gy, gw, gh, 12);
      drawPanelHeader(ctx, gx, gy, gw, panelHeaderH, 'GT - KL', '#34d399');

      const midX = gx + Math.floor(gw / 2);
      ctx.strokeStyle = 'rgba(30, 41, 59, 0.9)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(midX, gy + panelHeaderH + 6);
      ctx.lineTo(midX, gy + gh - 8);
      ctx.stroke();

      ctx.font = '700 13.5px Inter, "Segoe UI", Arial, sans-serif';
      ctx.textAlign = 'left';
      ctx.textBaseline = 'top';
      ctx.fillStyle = '#38bdf8';
      ctx.fillText('Giả thiết (GT):', gx + 14, gy + panelHeaderH + 8);
      ctx.fillStyle = '#34d399';
      ctx.fillText('Kết luận (KL):', midX + 14, gy + panelHeaderH + 8);

      const contentTop = gy + panelHeaderH + 28;
      const contentH = gh - panelHeaderH - 34;

      ctx.save();
      ctx.beginPath();
      ctx.rect(gx + 12, contentTop, gw / 2 - 20, contentH);
      ctx.clip();
      let curGy = contentTop;
      for (const gb of preRendered.givenBlocks) {
        if (gb.img) {
          ctx.drawImage(gb.img, gx + 14, curGy, gb.width, gb.height);
          curGy += gb.height + 3;
        } else {
          curGy += drawPlainTextFallback(ctx, gb.fallbackText, gx + 14, curGy, gw / 2 - 24, preRendered.gtklFont, '#f1f5f9') + 3;
        }
      }
      ctx.restore();

      ctx.save();
      ctx.beginPath();
      ctx.rect(midX + 12, contentTop, gw / 2 - 20, contentH);
      ctx.clip();
      let curPy = contentTop;
      for (const pb of preRendered.proveBlocks) {
        if (pb.img) {
          ctx.drawImage(pb.img, midX + 14, curPy, pb.width, pb.height);
          curPy += pb.height + 3;
        } else {
          curPy += drawPlainTextFallback(ctx, pb.fallbackText, midX + 14, curPy, gw / 2 - 24, preRendered.gtklFont, '#a7f3d0') + 3;
        }
      }
      ctx.restore();
    }

    // 5. Ô LỜI GIẢI (giống hệt giao diện Web: đếm số bước 4/5, tự động cuộn mượt, không cắt phân số)
    if (layout.solution) {
      const { x: sx, y: sy, w: sw, h: sh } = layout.solution;
      drawRoundedPanel(ctx, sx, sy, sw, sh, 12);

      const visibleSolCount = showAllSolution
        ? totalSolveSteps
        : mode === 'solve'
          ? Math.min(totalSolveSteps, Math.max(0, solveIdx + 1))
          : 0;

      const rightCounter = `${visibleSolCount}/${totalSolveSteps}${showAllSolution ? '  •  Hiện tất cả' : ''}`;
      drawPanelHeader(ctx, sx, sy, sw, panelHeaderH, 'LỜI GIẢI', '#ffffff', rightCounter);

      const listX = sx + 14;
      const listY = sy + panelHeaderH + 10;
      const listW = sw - 28;
      const listH = sh - panelHeaderH - 18;

      ctx.save();
      ctx.beginPath();
      ctx.rect(listX - 2, listY - 2, listW + 4, listH + 4);
      ctx.clip();

      if (visibleSolCount === 0) {
        drawRoundedPanel(
          ctx,
          listX,
          listY,
          listW,
          Math.min(140, listH),
          10,
          'rgba(15, 23, 42, 0.5)',
          '#1e293b',
          1.2
        );
        ctx.fillStyle = '#cbd5e1';
        ctx.font = '600 15px Inter, "Segoe UI", Arial, sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText('Đang ở giai đoạn dựng hình từng bước...', listX + listW / 2, listY + 52);
        ctx.fillStyle = '#94a3b8';
        ctx.font = '400 13px Inter, "Segoe UI", Arial, sans-serif';
        ctx.fillText('Lời giải chi tiết sẽ hiển thị đồng bộ ngay sau khi dựng xong hình.', listX + listW / 2, listY + 80);
      } else {
        const cardGap = 8;
        const padV = 10;
        const heights = [];
        let totalH = 0;
        for (let i = 0; i < visibleSolCount; i++) {
          const blk = preRendered.solStepBlocks[i];
          const cardH = (blk ? blk.height : 36) + padV * 2;
          heights.push(cardH);
          totalH += cardH + cardGap;
        }

        // Cuộn tự động giữ dòng đang giảng luôn nằm trong khung nhìn
        const focusCount = showAllSolution
          ? mode === 'solve'
            ? Math.min(totalSolveSteps, solveIdx + 1)
            : 1
          : visibleSolCount;
        let focusBottom = 0;
        for (let i = 0; i < focusCount; i++) {
          focusBottom += heights[i] + cardGap;
        }
        const scrollY = Math.max(0, Math.min(Math.max(0, totalH - listH), focusBottom - listH + 8));

        let curY = listY - scrollY;
        for (let i = 0; i < visibleSolCount; i++) {
          const blk = preRendered.solStepBlocks[i];
          const cardH = heights[i];
          const isCurrent = mode === 'solve' && i === solveIdx;

          if (curY + cardH >= listY - 12 && curY <= listY + listH + 12) {
            drawRoundedPanel(
              ctx,
              listX,
              curY,
              listW,
              cardH,
              10,
              isCurrent ? 'rgba(6, 78, 59, 0.45)' : 'rgba(15, 23, 42, 0.65)',
              isCurrent ? 'rgba(16, 185, 129, 0.85)' : 'rgba(51, 65, 85, 0.4)',
              isCurrent ? 1.6 : 1
            );

            if (blk?.img) {
              ctx.drawImage(blk.img, listX + 12, curY + padV, blk.width, blk.height);
            } else {
              drawPlainTextFallback(
                ctx,
                solutionSteps[i]?.lineText || '',
                listX + 12,
                curY + padV,
                listW - 24,
                preRendered.solFont,
                '#f8fafc'
              );
            }
          }

          curY += cardH + cardGap;
        }
      }
      ctx.restore();
    }

    // 6. Thanh THUYẾT MINH + Thanh tiến trình phía dưới (giống hệt Footer trên Web)
    const footerY = H - footerH;
    ctx.fillStyle = '#0f172a';
    ctx.fillRect(0, footerY, W, footerH);
    ctx.strokeStyle = '#1e293b';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(0, footerY);
    ctx.lineTo(W, footerY);
    ctx.stroke();

    // Khung THUYẾT MINH:
    const subX = 14;
    const subY = footerY + 6;
    const subW = W - 28;
    const subH = 34;
    drawRoundedPanel(ctx, subX, subY, subW, subH, 7, '#090f1d', '#1e293b', 1);

    ctx.fillStyle = '#38bdf8';
    ctx.font = '700 12px Inter, "Segoe UI", Arial, sans-serif';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    const prefixText = 'THUYẾT MINH:';
    ctx.fillText(prefixText, subX + 12, subY + subH / 2);
    const prefixW = ctx.measureText(prefixText).width;

    const rawSubtitle =
      mode === 'draw'
        ? activeStepConfig?.voiceExplanation || activeStepConfig?.caption || 'Đang dựng hình theo yêu cầu đề bài...'
        : activeStepConfig?.voiceExplanation || activeStepConfig?.lineText || '';
    const cleanSubtitle = String(rawSubtitle).replace(/\s+/g, ' ').trim();

    ctx.save();
    ctx.beginPath();
    ctx.rect(subX + 20 + prefixW, subY + 2, subW - prefixW - 30, subH - 4);
    ctx.clip();
    ctx.fillStyle = '#f8fafc';
    ctx.font = '500 14.5px Inter, "Segoe UI", Arial, sans-serif';
    ctx.fillText(cleanSubtitle, subX + 20 + prefixW, subY + subH / 2);
    ctx.restore();

    // Thanh tiến trình thời gian ở dưới cùng
    const barRowY = footerY + 51;
    ctx.fillStyle = '#cbd5e1';
    ctx.font = '600 12px monospace';
    ctx.textAlign = 'left';
    ctx.fillText(formatTimeMMSS(elapsedSec), 16, barRowY);

    ctx.textAlign = 'right';
    ctx.fillText(formatTimeMMSS(totalDurationSec), W - 16, barRowY);

    const trackX = 64;
    const trackW = W - 128;
    const trackY = barRowY - 3;
    const trackH = 6;

    ctx.fillStyle = '#1e293b';
    ctx.beginPath();
    ctx.roundRect(trackX, trackY, trackW, trackH, 3);
    ctx.fill();

    const progress = totalDurationSec > 0 ? Math.min(1, Math.max(0, elapsedSec / totalDurationSec)) : 0;
    if (progress > 0) {
      const barGrad = ctx.createLinearGradient(trackX, trackY, trackX + trackW, trackY);
      barGrad.addColorStop(0, '#0ea5e9');
      barGrad.addColorStop(1, '#10b981');
      ctx.fillStyle = barGrad;
      ctx.beginPath();
      ctx.roundRect(trackX, trackY, Math.max(6, trackW * progress), trackH, 3);
      ctx.fill();
    }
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

  return await offlineCtx.startRendering();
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
  const W = 1600;
  const H = 900;
  const fps = 24;
  const headerH = 54;
  const footerH = 66;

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

  const preRendered = await preRenderLectureTypography(lesson, layout, panelFontSizes, 1.15);
  onProgress?.(8);

  const rate = Math.max(0.5, Math.min(2.0, Number(playbackRate) || 1));
  const totalSteps = Math.max(
    1,
    (lesson.drawingSteps?.length || 0) + (lesson.solutionSteps?.length || 0)
  );

  let decodedAudio = null;
  if (audioUrl) {
    try {
      decodedAudio = await decodeAndStretchAudio(audioUrl, rate);
    } catch (e) {
      console.warn('Không giải mã được âm thanh, tiếp tục xuất video:', e);
    }
  }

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
    totalDurationSec,
    preRendered,
    layout,
    canvasOptions,
    showAllSolution
  });

  const sampleRate = decodedAudio ? decodedAudio.sampleRate : 48000;
  const channels = decodedAudio ? decodedAudio.numberOfChannels : 2;
  const muxer = new SimpleMp4Muxer({ width: W, height: H, fps, sampleRate, channels });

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
      if (signal?.aborted) throw new Error('ABORTED');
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

  onProgress?.(18);

  const videoEncoder = new window.VideoEncoder({
    output: (chunk, meta) => muxer.addVideoChunk(chunk, meta),
    error: (err) => console.error('VideoEncoder error:', err)
  });

  const codecCandidates = ['avc1.420028', 'avc1.4d0028', 'avc1.640028'];
  let selectedCodec = 'avc1.420028';
  for (const c of codecCandidates) {
    try {
      const support = await window.VideoEncoder.isConfigSupported({
        codec: c,
        width: W,
        height: H,
        bitrate: 3_600_000,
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
    bitrate: 3_600_000,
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

  const mp4Bytes = muxer.finalize();
  return {
    blob: new Blob([mp4Bytes], { type: 'video/mp4' }),
    ext: 'mp4'
  };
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
