import { SimpleMp4Muxer } from './mp4Muxer';
import { resolveVisualStateAtTime } from './timelineHelper';
import { renderGeometryScene } from '../components/GeometryCanvas';
import {
  expandSolutionRowsForCanvas,
  layoutMathLines,
  drawLaidOutMathLines
} from './canvasMathRenderer';

function clampPct(val, min, max, fallback) {
  const num = Number(val);
  if (!Number.isFinite(num)) return fallback;
  return Math.max(min, Math.min(max, num));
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

function measureLaidOutHeight(lines) {
  return lines.reduce((acc, line) => acc + line.height + 2, 0);
}

function prepareLectureMathLayouts(ctx, lesson, layout, panelFontSizes) {
  const probFont = Math.max(12, Math.min(28, Number(panelFontSizes?.problem) || 15));
  const gtklFont = Math.max(12, Math.min(28, Number(panelFontSizes?.gtkl) || 14));
  const solFont = Math.max(12, Math.min(28, Number(panelFontSizes?.solution) || 15));

  const probBox = layout.problem || { w: 600, h: 165 };
  const gtklBox = layout.gtkl || { w: 600, h: 165 };
  const solBox = layout.solution || { w: 600, h: 365 };

  const probMaxW = Math.max(120, probBox.w - 28);
  const problemLines = layout.problem
    ? layoutMathLines(ctx, lesson.problemText || '', probMaxW, probFont, '400')
    : [];

  const gtRaw = Array.isArray(lesson.given)
    ? lesson.given
    : Array.isArray(lesson.gt)
      ? lesson.gt
      : [];
  const klRaw = Array.isArray(lesson.prove)
    ? lesson.prove
    : Array.isArray(lesson.kl)
      ? lesson.kl
      : [];

  const halfColW = Math.max(80, Math.floor((gtklBox.w - 36) / 2));
  const gtItems = layout.gtkl
    ? gtRaw.map((item) => layoutMathLines(ctx, `• ${item}`, halfColW, gtklFont, '400'))
    : [];
  const klItems = layout.gtkl
    ? klRaw.map((item) => layoutMathLines(ctx, `• ${item}`, halfColW, gtklFont, '400'))
    : [];

  const solutionSteps = Array.isArray(lesson.solutionSteps) ? lesson.solutionSteps : [];
  const solInnerW = Math.max(120, solBox.w - 40);

  const solStepsPrepared = solutionSteps.map((step) => {
    const subRows = expandSolutionRowsForCanvas(step?.lineText || '');
    const laidRows = subRows.map((row) => {
      const indentPx = row.indent ? 14 : 0;
      const lines = layoutMathLines(
        ctx,
        row.text,
        Math.max(80, solInnerW - indentPx),
        solFont,
        '500'
      );
      return {
        indentPx,
        lines,
        height: measureLaidOutHeight(lines)
      };
    });
    const contentH = laidRows.reduce((sum, r) => sum + r.height + 2, 0);
    return {
      rows: laidRows,
      boxHeight: Math.max(36, contentH + 12)
    };
  });

  return {
    probFont,
    gtklFont,
    solFont,
    problemLines,
    gtItems,
    klItems,
    solStepsPrepared
  };
}

function drawGeometryPanel(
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
  ctx.font = 'bold 12px Inter, "Segoe UI", Arial, sans-serif';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.fillText('HÌNH VẼ MINH HỌA', bx + 14, by + headerH / 2);

  if (activeStepConfig?.caption) {
    ctx.fillStyle = '#fde68a';
    ctx.font = '11px Inter, "Segoe UI", Arial, sans-serif';
    ctx.textAlign = 'right';
    const maxChars = Math.max(24, Math.floor((bw - 170) / 6));
    const cap =
      activeStepConfig.caption.length > maxChars
        ? activeStepConfig.caption.slice(0, maxChars - 2) + '…'
        : activeStepConfig.caption;
    ctx.fillText(cap, bx + bw - 14, by + headerH / 2);
  }

  const cx0 = bx + 1;
  const cy0 = by + headerH;
  const cw = Math.max(120, bw - 2);
  const ch = Math.max(120, bh - headerH - 1);

  ctx.save();
  ctx.beginPath();
  ctx.rect(cx0, cy0, cw, ch);
  ctx.clip();

  const panX = Number(pan?.x) || 0;
  const panY = Number(pan?.y) || 0;
  ctx.translate(cx0 + panX, cy0 + panY);

  renderGeometryScene(ctx, cw, ch, {
    geometry,
    mode,
    activeDrawStep,
    activeSolveStep,
    activeStepConfig,
    drawProgress,
    zoom: Math.max(0.4, Math.min(3.5, Number(zoom) || 1)),
    showGrid,
    showLabels,
    labelFontScale: Math.max(0.7, Math.min(1.8, Number(labelFontScale) || 1)),
    padTop: 22,
    padBottom: 18,
    padX: 24
  });

  ctx.restore();
  ctx.restore();
}

function createFrameRenderer({
  ctx,
  W,
  H,
  lesson,
  totalDurationSec,
  preparedMath,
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
    ctx.font = 'bold 14px Inter, "Segoe UI", Arial, sans-serif';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    const rawGrade = String(lesson.grade || '').trim();
    const gradeTag = rawGrade
      ? rawGrade.toLowerCase().startsWith('toán')
        ? `[${rawGrade}] `
        : `[Toán ${rawGrade}] `
      : '';
    const titleStr = `${gradeTag}${lesson.title || 'Bài giảng Hình học THCS'}`;
    ctx.fillText(titleStr, 16, headerH / 2);

    // Đọc đúng tên thuộc tính từ timelineHelper.js: drawIdx, solveIdx, drawProg
    const visualState = resolveVisualStateAtTime(lesson, elapsedSec, totalDurationSec);
    const mode = visualState.mode === 'solve' ? 'solve' : 'draw';
    const drawStepIdx = Number.isFinite(visualState.drawIdx) ? visualState.drawIdx : 0;
    const solveStepIdx = Number.isFinite(visualState.solveIdx) ? visualState.solveIdx : -1;
    const drawProgress = Number.isFinite(visualState.drawProg) ? visualState.drawProg : 1;

    const activeStepConfig =
      mode === 'draw' ? drawingSteps[drawStepIdx] || null : solutionSteps[solveStepIdx] || null;

    ctx.fillStyle = mode === 'draw' ? '#38bdf8' : '#34d399';
    ctx.font = 'bold 12px Inter, "Segoe UI", Arial, sans-serif';
    ctx.textAlign = 'right';
    const statusLabel =
      mode === 'draw'
        ? `Bước dựng hình ${Math.min(drawStepIdx + 1, Math.max(1, drawingSteps.length))}/${Math.max(1, drawingSteps.length)}`
        : `Bước giải ${Math.min(Math.max(1, solveStepIdx + 1), Math.max(1, solutionSteps.length))}/${Math.max(1, solutionSteps.length)}`;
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
      ctx.font = 'bold 12px Inter, "Segoe UI", Arial, sans-serif';
      ctx.textAlign = 'left';
      ctx.textBaseline = 'top';
      ctx.fillText('ĐỀ BÀI', px + 14, py + 10);

      ctx.save();
      ctx.beginPath();
      ctx.rect(px + 10, py + 28, pw - 20, ph - 34);
      ctx.clip();
      drawLaidOutMathLines(
        ctx,
        preparedMath.problemLines,
        px + 14,
        py + 30,
        preparedMath.probFont,
        '#f1f5f9',
        '400'
      );
      ctx.restore();
      ctx.restore();
    }

    // Ô 2: HÌNH VẼ MINH HỌA (dùng chung renderGeometryScene với web)
    if (layout.canvas) {
      drawGeometryPanel(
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
      ctx.font = 'bold 12px Inter, "Segoe UI", Arial, sans-serif';
      ctx.textAlign = 'left';
      ctx.textBaseline = 'top';
      ctx.fillText('GIẢ THIẾT (GT)', gx + 12, gy + 10);

      ctx.fillStyle = '#fcd34d';
      ctx.fillText('KẾT LUẬN (KL)', gx + halfW + 12, gy + 10);

      ctx.save();
      ctx.beginPath();
      ctx.rect(gx + 8, gy + 28, halfW - 14, gh - 34);
      ctx.clip();
      let curGtY = gy + 30;
      for (const itemLines of preparedMath.gtItems) {
        const usedH = drawLaidOutMathLines(
          ctx,
          itemLines,
          gx + 12,
          curGtY,
          preparedMath.gtklFont,
          '#f1f5f9',
          '400'
        );
        curGtY += usedH + 4;
      }
      ctx.restore();

      ctx.save();
      ctx.beginPath();
      ctx.rect(gx + halfW + 8, gy + 28, halfW - 14, gh - 34);
      ctx.clip();
      let curKlY = gy + 30;
      for (const itemLines of preparedMath.klItems) {
        const usedH = drawLaidOutMathLines(
          ctx,
          itemLines,
          gx + halfW + 12,
          curKlY,
          preparedMath.gtklFont,
          '#f1f5f9',
          '400'
        );
        curKlY += usedH + 4;
      }
      ctx.restore();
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
      ctx.font = 'bold 12px Inter, "Segoe UI", Arial, sans-serif';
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
          ? Math.max(0, solveStepIdx + 1)
          : 0;

      if (visibleSolCount === 0) {
        ctx.fillStyle = '#94a3b8';
        ctx.font = 'italic 13px Inter, "Segoe UI", Arial, sans-serif';
        ctx.fillText(
          'Đang dựng hình minh họa... Lời giải sẽ hiển thị ngay sau khi dựng xong.',
          sx + 14,
          sy + 42
        );
      } else {
        const availSolH = sh - 40;
        const focusEndIdx = showAllSolution
          ? mode === 'solve'
            ? Math.max(1, solveStepIdx + 1)
            : 1
          : visibleSolCount;

        // Tự động cuộn lên khi tổng chiều cao các bước vượt quá chiều cao khung Lời giải
        let startIdx = 0;
        let accH = 0;
        for (let k = focusEndIdx - 1; k >= 0; k--) {
          const h = (preparedMath.solStepsPrepared[k]?.boxHeight || 44) + 6;
          if (accH + h > availSolH && k < focusEndIdx - 1) {
            startIdx = k + 1;
            break;
          }
          accH += h;
        }

        let curY = sy + 34;
        for (let i = startIdx; i < visibleSolCount; i++) {
          const stepPrep = preparedMath.solStepsPrepared[i];
          if (!stepPrep) continue;
          const isCurrent = mode === 'solve' && i === solveStepIdx;
          const itemH = stepPrep.boxHeight;
          if (curY > sy + sh - 8) break;

          drawRoundedRect(ctx, sx + 10, curY, sw - 20, itemH, 8);
          if (isCurrent) {
            ctx.fillStyle = 'rgba(16, 185, 129, 0.20)';
            ctx.fill();
            ctx.strokeStyle = 'rgba(52, 211, 153, 0.72)';
            ctx.lineWidth = 1.2;
            ctx.stroke();
          } else {
            ctx.fillStyle = 'rgba(30, 41, 59, 0.45)';
            ctx.fill();
          }

          let rowY = curY + 6;
          for (const r of stepPrep.rows) {
            drawLaidOutMathLines(
              ctx,
              r.lines,
              sx + 18 + r.indentPx,
              rowY,
              preparedMath.solFont,
              isCurrent ? '#ecfdf5' : '#e2e8f0',
              isCurrent ? '600' : '400'
            );
            rowY += r.height + 2;
          }

          curY += itemH + 6;
        }
      }
      ctx.restore();
      ctx.restore();
    }

    // Thanh tiến trình dưới cùng
    const footerY = H - footerH;
    ctx.fillStyle = '#0f172a';
    ctx.fillRect(0, footerY, W, footerH);

    const progress =
      totalDurationSec > 0 ? Math.min(1, Math.max(0, elapsedSec / totalDurationSec)) : 0;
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

  let decodedAudio = null;
  let muxer = null;

  try {
    const preparedMath = prepareLectureMathLayouts(ctx, lesson, layout, panelFontSizes);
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
      preparedMath,
      layout,
      canvasOptions,
      showAllSolution
    });

    const sampleRate = decodedAudio ? decodedAudio.sampleRate : 48000;
    const channels = decodedAudio ? decodedAudio.numberOfChannels : 2;
    muxer = new SimpleMp4Muxer({ width: W, height: H, fps, sampleRate, channels });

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

    decodedAudio = null;
    onProgress?.(18);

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
