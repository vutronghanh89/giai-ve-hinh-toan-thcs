import { Muxer, ArrayBufferTarget } from 'mp4-muxer';
import katex from 'katex';
import { renderGeometryScene } from '../components/GeometryCanvas';
import { renderMathBlockHtml } from '../components/MathText';
import { getStepTimeWindows } from './audioService';

function drawRoundRect(ctx, x, y, w, h, r) {
  const radius = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.arcTo(x + w, y, x + w, y + h, radius);
  ctx.arcTo(x + w, y + h, x, y + h, radius);
  ctx.arcTo(x, y + h, x, y, radius);
  ctx.arcTo(x, y, x + w, y, radius);
  ctx.closePath();
}

function wrapTextLines(ctx, text, maxWidth) {
  const rawParagraphs = String(text || '').split(/\r?\n/);
  const lines = [];

  for (const para of rawParagraphs) {
    const words = para.trim().split(/\s+/).filter(Boolean);
    if (words.length === 0) continue;

    let current = words[0];
    for (let i = 1; i < words.length; i++) {
      const candidate = `${current} ${words[i]}`;
      if (ctx.measureText(candidate).width <= maxWidth) {
        current = candidate;
      } else {
        lines.push(current);
        current = words[i];
      }
    }
    lines.push(current);
  }

  return lines;
}

function escapeXml(str) {
  return String(str || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function createRenderContext(width, height) {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  return { canvas, ctx };
}

function createVideoFrameFromCanvas(ctx, width, height, timestampUs, durationUs) {
  try {
    const imageData = ctx.getImageData(0, 0, width, height);
    return new VideoFrame(imageData.data, {
      format: 'RGBA',
      codedWidth: width,
      codedHeight: height,
      timestamp: timestampUs,
      duration: durationUs
    });
  } catch {
    return new VideoFrame(ctx.canvas, {
      timestamp: timestampUs,
      duration: durationUs
    });
  }
}

let cachedKatexCssPromise = null;

async function getInlineKatexCss() {
  if (cachedKatexCssPromise) return cachedKatexCssPromise;

  cachedKatexCssPromise = (async () => {
    try {
      const sampleHtml = katex.renderToString('\\dfrac{1}{2} + \\sqrt{x^2}', {
        throwOnError: false
      });
      if (!sampleHtml) return '';

      let cssText = '';
      for (const sheet of Array.from(document.styleSheets)) {
        try {
          const rules = Array.from(sheet.cssRules || []);
          const hasKatex = rules.some((r) => r.cssText && r.cssText.includes('.katex'));
          if (hasKatex) {
            cssText += rules.map((r) => r.cssText).join('\n') + '\n';
          }
        } catch {
          // Bỏ qua stylesheet khác domain
        }
      }

      if (!cssText) {
        const res = await fetch('https://cdn.jsdelivr.net/npm/katex@0.16.11/dist/katex.min.css');
        if (res.ok) {
          cssText = await res.text();
        }
      }

      cssText = cssText.replace(/@font-face\s*\{[\s\S]*?\}/g, '');
      return cssText;
    } catch {
      return '';
    }
  })();

  return cachedKatexCssPromise;
}

async function rasterizeMathHtmlToCanvas({
  innerHtml,
  width,
  fontSize = 18,
  lineHeight = 1.44,
  color = '#f1f5f9',
  fontWeight = 400,
  maxLines = 0
}) {
  const safeW = Math.max(120, Math.round(width));
  const katexCss = await getInlineKatexCss();

  const clampCss =
    maxLines > 0
      ? `display: -webkit-box; -webkit-line-clamp: ${maxLines}; -webkit-box-orient: vertical; overflow: hidden;`
      : '';

  const fullCss = `
    ${katexCss}
    * { box-sizing: border-box; margin: 0; padding: 0; }
    .root {
      width: ${safeW}px;
      font-family: Inter, system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif;
      font-size: ${fontSize}px;
      font-weight: ${fontWeight};
      line-height: ${lineHeight};
      color: ${color};
      white-space: normal;
      word-wrap: break-word;
      overflow-wrap: break-word;
      ${clampCss}
    }
    .katex {
      font-size: 1.05em;
      line-height: 1.44;
      color: inherit;
    }
    .katex .text {
      font-family: Inter, system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif;
      font-style: normal;
    }
    .katex-display {
      margin: 3px 0;
      text-align: left;
    }
    .math-line {
      margin-bottom: 4px;
      white-space: normal;
      word-break: normal;
      overflow-wrap: break-word;
    }
    .math-line:last-child {
      margin-bottom: 0;
    }
    .math-eq-line .katex .mfrac {
      margin: 0.1em 0.08em;
    }
    .math-atomic {
      display: inline-block;
      white-space: nowrap;
      vertical-align: middle;
    }
    .math-inline-wrap {
      display: inline;
      white-space: normal;
    }
    .gtkl-list {
      padding-left: 18px;
      list-style-type: disc;
    }
    .gtkl-list li {
      margin-bottom: 3px;
    }
  `;

  const measureHost = document.createElement('div');
  measureHost.style.cssText = `
    position: fixed;
    left: -99999px;
    top: 0;
    width: ${safeW}px;
    visibility: hidden;
    pointer-events: none;
    z-index: -1;
  `;

  const styleEl = document.createElement('style');
  styleEl.textContent = fullCss;
  const contentEl = document.createElement('div');
  contentEl.className = 'root';
  contentEl.innerHTML = innerHtml;

  measureHost.appendChild(styleEl);
  measureHost.appendChild(contentEl);
  document.body.appendChild(measureHost);

  const measuredHeight = Math.max(
    Math.ceil(fontSize * lineHeight),
    Math.ceil(contentEl.getBoundingClientRect().height) + 4
  );

  document.body.removeChild(measureHost);

  const svgMarkup = `
    <svg xmlns="http://www.w3.org/2000/svg" width="${safeW}" height="${measuredHeight}">
      <foreignObject x="0" y="0" width="100%" height="100%">
        <div xmlns="http://www.w3.org/1999/xhtml">
          <style>${escapeXml(fullCss)}</style>
          <div class="root">${innerHtml}</div>
        </div>
      </foreignObject>
    </svg>
  `;

  const svgBlob = new Blob([svgMarkup], { type: 'image/svg+xml;charset=utf-8' });
  const svgUrl = URL.createObjectURL(svgBlob);

  try {
    const img = await new Promise((resolve, reject) => {
      const image = new Image();
      image.onload = () => resolve(image);
      image.onerror = (e) => reject(e);
      image.src = svgUrl;
    });

    const dpr = 1.5;
    const outCanvas = document.createElement('canvas');
    outCanvas.width = Math.round(safeW * dpr);
    outCanvas.height = Math.round(measuredHeight * dpr);
    const outCtx = outCanvas.getContext('2d');
    outCtx.scale(dpr, dpr);
    outCtx.drawImage(img, 0, 0, safeW, measuredHeight);

    return {
      canvas: outCanvas,
      width: safeW,
      height: measuredHeight
    };
  } finally {
    URL.revokeObjectURL(svgUrl);
  }
}

async function decodeAudioUrlToBuffer(audioUrl) {
  if (!audioUrl) return null;
  try {
    const resp = await fetch(audioUrl);
    if (!resp.ok) return null;
    const arrayBuf = await resp.arrayBuffer();
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    const audioCtx = new AudioCtx();
    try {
      const decoded = await audioCtx.decodeAudioData(arrayBuf);
      return decoded;
    } finally {
      await audioCtx.close();
    }
  } catch (err) {
    console.warn('Không giải mã được âm thanh khi xuất video:', err);
    return null;
  }
}

async function selectSupportedVideoCodec(width, height, fps) {
  const candidates = [
    {
      muxerCodec: 'avc',
      webCodecsCodec: 'avc1.420028',
      hardwareAcceleration: 'prefer-software'
    },
    {
      muxerCodec: 'avc',
      webCodecsCodec: 'avc1.42E01F',
      hardwareAcceleration: 'prefer-software'
    },
    {
      muxerCodec: 'avc',
      webCodecsCodec: 'avc1.4d002a',
      hardwareAcceleration: 'prefer-software'
    },
    {
      muxerCodec: 'vp9',
      webCodecsCodec: 'vp09.00.10.08',
      hardwareAcceleration: 'prefer-software'
    },
    {
      muxerCodec: 'avc',
      webCodecsCodec: 'avc1.420028',
      hardwareAcceleration: 'no-preference'
    }
  ];

  for (const cand of candidates) {
    try {
      const support = await VideoEncoder.isConfigSupported({
        codec: cand.webCodecsCodec,
        width,
        height,
        bitrate: 3_600_000,
        framerate: fps,
        hardwareAcceleration: cand.hardwareAcceleration
      });
      if (support.supported) return cand;
    } catch {
      // Thử codec tiếp theo
    }
  }
  return null;
}

async function exportWithMediaRecorderFallback({
  renderFrameAtTime,
  audioBuffer,
  totalDurationSec,
  fps,
  onProgress,
  signal
}) {
  const { ctx, canvas } = renderFrameAtTime(0);
  const stream = canvas.captureStream(fps);

  let audioCtx = null;
  let sourceNode = null;

  if (audioBuffer) {
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    audioCtx = new AudioCtx();
    const dest = audioCtx.createMediaStreamDestination();
    sourceNode = audioCtx.createBufferSource();
    sourceNode.buffer = audioBuffer;
    sourceNode.connect(dest);
    dest.stream.getAudioTracks().forEach((track) => stream.addTrack(track));
  }

  const mimeTypes = [
    'video/webm;codecs=vp9,opus',
    'video/webm;codecs=vp8,opus',
    'video/webm'
  ];
  const chosenMime = mimeTypes.find((m) => MediaRecorder.isTypeSupported(m)) || '';

  const chunks = [];
  const recorder = new MediaRecorder(
    stream,
    chosenMime ? { mimeType: chosenMime, videoBitsPerSecond: 3_500_000 } : undefined
  );

  recorder.ondataavailable = (e) => {
    if (e.data && e.data.size > 0) chunks.push(e.data);
  };

  const stoppedPromise = new Promise((resolve, reject) => {
    recorder.onstop = () => resolve();
    recorder.onerror = (e) => reject(e.error || new Error('Lỗi ghi hình dự phòng.'));
  });

  recorder.start(250);
  if (sourceNode) sourceNode.start(0);

  const startMs = performance.now();
  const totalMs = totalDurationSec * 1000;

  while (true) {
    if (signal?.aborted) {
      recorder.stop();
      if (sourceNode) try { sourceNode.stop(); } catch {}
      if (audioCtx) await audioCtx.close();
      throw new DOMException('Đã hủy xuất video.', 'AbortError');
    }

    const elapsedMs = performance.now() - startMs;
    const tSec = Math.min(totalDurationSec, elapsedMs / 1000);
    renderFrameAtTime(tSec);

    if (onProgress) {
      onProgress(Math.min(99, Math.round((elapsedMs / totalMs) * 100)));
    }

    if (elapsedMs >= totalMs) break;
    await new Promise((r) => setTimeout(r, Math.round(1000 / fps)));
  }

  recorder.stop();
  await stoppedPromise;
  if (sourceNode) try { sourceNode.stop(); } catch {}
  if (audioCtx) await audioCtx.close();

  if (onProgress) onProgress(100);
  return {
    blob: new Blob(chunks, { type: chosenMime || 'video/webm' }),
    extension: 'webm'
  };
}

/**
 * Xuất bài giảng ra video HD (.mp4) với cỡ chữ lớn rõ nét cho cả Tivi và Điện thoại
 */
export async function exportLessonToMp4({ lesson, audioUrl, onProgress, signal }) {
  const WIDTH = 1280;
  const HEIGHT = 720;
  const FPS = 24;

  const drawingSteps = lesson?.drawingSteps || [];
  const solutionSteps = lesson?.solutionSteps || [];
  const totalDrawSteps = drawingSteps.length;
  const totalSolveSteps = solutionSteps.length;
  const totalSteps = Math.max(1, totalDrawSteps + totalSolveSteps);

  const audioBuffer = await decodeAudioUrlToBuffer(audioUrl);
  const windows = getStepTimeWindows({
    audioTimeline: lesson?.audioTimeline || [],
    totalSteps,
    audioDurationSec: audioBuffer?.duration || 0,
    fallbackSecPerStep: 3.5
  });

  const totalDurationSec =
    windows.length > 0 ? Math.max(2, windows[windows.length - 1].end) : totalSteps * 3.5;

  const { canvas, ctx } = createRenderContext(WIDTH, HEIGHT);

  const pad = 16;
  const gap = 12;
  const headerH = 44;
  const subBarH = 88;
  const colW = (WIDTH - pad * 2 - gap) / 2;
  const leftX = pad;
  const rightX = pad + colW + gap;
  const topRowY = headerH + 6;
  const innerCardW = colW - 28;

  // 1. Kết xuất Đề bài với cỡ chữ 18.5px chuẩn Tivi & Điện thoại
  const problemHtml = renderMathBlockHtml(lesson?.problemText || '', { inline: false });
  const problemGraphic = await rasterizeMathHtmlToCanvas({
    innerHtml: problemHtml || '<div>Đang cập nhật đề bài...</div>',
    width: innerCardW,
    fontSize: 18.5,
    lineHeight: 1.42,
    color: '#f8fafc',
    fontWeight: 500
  });

  // 2. Kết xuất GT - KL với cỡ chữ 17px rõ nét
  const gtColW = Math.floor((innerCardW - 20) / 2);
  const givenItemsHtml = (lesson?.given || [])
    .map((g) => `<li>${renderMathBlockHtml(g, { inline: true })}</li>`)
    .join('');
  const proveItemsHtml = (lesson?.prove || [])
    .map((p) => `<li>${renderMathBlockHtml(p, { inline: true })}</li>`)
    .join('');

  const givenGraphic = await rasterizeMathHtmlToCanvas({
    innerHtml: `<ul class="gtkl-list">${givenItemsHtml || '<li>Theo đề bài</li>'}</ul>`,
    width: gtColW,
    fontSize: 17,
    lineHeight: 1.4,
    color: '#f8fafc'
  });

  const proveGraphic = await rasterizeMathHtmlToCanvas({
    innerHtml: `<ul class="gtkl-list">${proveItemsHtml || '<li>Chứng minh theo yêu cầu</li>'}</ul>`,
    width: gtColW,
    fontSize: 17,
    lineHeight: 1.4,
    color: '#f8fafc'
  });

  // Tự động cân chỉnh chiều cao hàng 1 (từ 148px đến tối đa 222px) để vừa đủ chữ to
  const neededProblemH = 38 + problemGraphic.height + 12;
  const neededGtKlH = 38 + 24 + Math.max(givenGraphic.height, proveGraphic.height) + 12;
  const topRowH = Math.min(222, Math.max(148, neededProblemH, neededGtKlH));

  const bottomRowY = topRowY + topRowH + gap;
  const bottomLimitY = HEIGHT - subBarH - 12;
  const bottomRowH = Math.max(300, bottomLimitY - bottomRowY);

  // 3. Kết xuất từng dòng Lời giải chi tiết với cỡ chữ 20px chuẩn Tivi & Điện thoại
  const solutionGraphics = [];
  for (let i = 0; i < solutionSteps.length; i++) {
    const step = solutionSteps[i];
    const lineHtml = renderMathBlockHtml(step?.lineText || '', { inline: false });
    const normalGraphic = await rasterizeMathHtmlToCanvas({
      innerHtml: lineHtml,
      width: colW - 36,
      fontSize: 20,
      lineHeight: 1.45,
      color: '#f1f5f9',
      fontWeight: 400
    });
    const activeGraphic = await rasterizeMathHtmlToCanvas({
      innerHtml: lineHtml,
      width: colW - 36,
      fontSize: 20,
      lineHeight: 1.45,
      color: '#ffffff',
      fontWeight: 600
    });
    solutionGraphics.push({
      normal: normalGraphic,
      active: activeGraphic
    });
  }

  // 4. Kết xuất trước Lời thuyết minh cỡ 19.5px (hiển thị tối đa 2 dòng to rõ)
  const subTextWidth = WIDTH - pad * 2 - 224;
  const subtitleCache = new Map();
  async function getSubtitleGraphic(text) {
    const key = String(text || '').trim();
    if (subtitleCache.has(key)) return subtitleCache.get(key);
    const subHtml = renderMathBlockHtml(key, { inline: true });
    const graphic = await rasterizeMathHtmlToCanvas({
      innerHtml: subHtml,
      width: subTextWidth,
      fontSize: 19.5,
      lineHeight: 1.36,
      color: '#ffffff',
      fontWeight: 500,
      maxLines: 2
    });
    subtitleCache.set(key, graphic);
    return graphic;
  }

  const allStepSubtitles = new Array(totalSteps).fill('');
  for (let s = 0; s < totalSteps; s++) {
    if (s < totalDrawSteps) {
      const st = drawingSteps[s];
      allStepSubtitles[s] = st?.voiceExplanation || st?.caption || 'Đang dựng hình...';
    } else {
      const st = solutionSteps[s - totalDrawSteps];
      allStepSubtitles[s] = st?.voiceExplanation || st?.lineText || '';
    }
    await getSubtitleGraphic(allStepSubtitles[s]);
  }

  const renderFrameAtTime = (tSec) => {
    let globalIdx = 0;
    for (let i = 0; i < windows.length; i++) {
      if (tSec >= windows[i].start && tSec < windows[i].end) {
        globalIdx = i;
        break;
      }
      if (i === windows.length - 1 && tSec >= windows[i].start) {
        globalIdx = i;
      }
    }

    const win = windows[globalIdx] || { start: 0, end: totalDurationSec };
    const winSpan = Math.max(0.05, win.end - win.start);
    const localProgress = Math.min(1, Math.max(0, (tSec - win.start) / winSpan));

    const mode = globalIdx < totalDrawSteps ? 'draw' : 'solve';
    const activeDrawStep = mode === 'draw' ? globalIdx : Math.max(0, totalDrawSteps - 1);
    const activeSolveStep = mode === 'solve' ? globalIdx - totalDrawSteps : -1;
    const drawProgress = mode === 'draw' ? Math.min(1, localProgress / 0.85) : 1;

    const activeStepConfig =
      mode === 'draw'
        ? drawingSteps[activeDrawStep] || null
        : solutionSteps[activeSolveStep] || null;

    // Nền tổng thể
    ctx.fillStyle = '#0b1120';
    ctx.fillRect(0, 0, WIDTH, HEIGHT);

    // Thanh tiêu đề trên cùng
    ctx.fillStyle = '#0f172a';
    ctx.fillRect(0, 0, WIDTH, headerH);
    ctx.fillStyle = '#34d399';
    ctx.font = '700 20px Inter, system-ui, sans-serif';
    ctx.textBaseline = 'middle';
    ctx.textAlign = 'left';
    ctx.fillText(`△ ${lesson?.title || 'Bài giảng Hình học THCS'}`, pad, headerH / 2);

    ctx.fillStyle = '#cbd5e1';
    ctx.font = '600 15px Inter, system-ui, sans-serif';
    ctx.textAlign = 'right';
    ctx.fillText(
      `${lesson?.grade || 'Toán THCS'} • ${lesson?.topic || ''}`,
      WIDTH - pad,
      headerH / 2
    );
    ctx.textAlign = 'left';

    // Ô 1: ĐỀ BÀI
    drawRoundRect(ctx, leftX, topRowY, colW, topRowH, 12);
    ctx.fillStyle = '#0f172a';
    ctx.fill();
    ctx.strokeStyle = '#1e293b';
    ctx.lineWidth = 1.5;
    ctx.stroke();

    ctx.fillStyle = '#38bdf8';
    ctx.font = '700 16px Inter, system-ui, sans-serif';
    ctx.fillText('ĐỀ BÀI', leftX + 14, topRowY + 20);

    ctx.save();
    ctx.beginPath();
    ctx.rect(leftX + 12, topRowY + 34, colW - 24, topRowH - 40);
    ctx.clip();
    ctx.drawImage(
      problemGraphic.canvas,
      leftX + 14,
      topRowY + 36,
      problemGraphic.width,
      problemGraphic.height
    );
    ctx.restore();

    // Ô 2: GT - KL
    drawRoundRect(ctx, rightX, topRowY, colW, topRowH, 12);
    ctx.fillStyle = '#0f172a';
    ctx.fill();
    ctx.strokeStyle = '#1e293b';
    ctx.stroke();

    ctx.fillStyle = '#34d399';
    ctx.font = '700 16px Inter, system-ui, sans-serif';
    ctx.fillText('GT - KL', rightX + 14, topRowY + 20);

    const halfGtW = (colW - 34) / 2;
    ctx.save();
    ctx.beginPath();
    ctx.rect(rightX + 12, topRowY + 34, colW - 24, topRowH - 40);
    ctx.clip();

    ctx.fillStyle = '#38bdf8';
    ctx.font = '700 15px Inter, system-ui, sans-serif';
    ctx.fillText('Giả thiết (GT):', rightX + 14, topRowY + 46);
    ctx.drawImage(
      givenGraphic.canvas,
      rightX + 14,
      topRowY + 58,
      givenGraphic.width,
      givenGraphic.height
    );

    ctx.strokeStyle = '#1e293b';
    ctx.beginPath();
    ctx.moveTo(rightX + 14 + halfGtW + 4, topRowY + 38);
    ctx.lineTo(rightX + 14 + halfGtW + 4, topRowY + topRowH - 8);
    ctx.stroke();

    const klX = rightX + 14 + halfGtW + 12;
    ctx.fillStyle = '#34d399';
    ctx.font = '700 15px Inter, system-ui, sans-serif';
    ctx.fillText('Kết luận (KL):', klX, topRowY + 46);
    ctx.drawImage(
      proveGraphic.canvas,
      klX,
      topRowY + 58,
      proveGraphic.width,
      proveGraphic.height
    );
    ctx.restore();

    // Ô 3: HÌNH VẼ
    drawRoundRect(ctx, leftX, bottomRowY, colW, bottomRowH, 12);
    ctx.fillStyle = '#090f1d';
    ctx.fill();
    ctx.strokeStyle = '#1e293b';
    ctx.stroke();

    ctx.save();
    drawRoundRect(ctx, leftX + 2, bottomRowY + 2, colW - 4, bottomRowH - 4, 10);
    ctx.clip();
    ctx.translate(leftX, bottomRowY);
    renderGeometryScene(ctx, colW, bottomRowH, {
      geometry: lesson?.geometry,
      mode,
      activeDrawStep,
      activeSolveStep,
      activeStepConfig,
      drawProgress,
      zoom: 1,
      showGrid: true,
      showLabels: true
    });
    ctx.restore();

    // Ô 4: LỜI GIẢI CHI TIẾT
    drawRoundRect(ctx, rightX, bottomRowY, colW, bottomRowH, 12);
    ctx.fillStyle = '#0f172a';
    ctx.fill();
    ctx.strokeStyle = '#1e293b';
    ctx.stroke();

    ctx.fillStyle = '#f8fafc';
    ctx.font = '700 16px Inter, system-ui, sans-serif';
    ctx.fillText('LỜI GIẢI CHI TIẾT', rightX + 14, bottomRowY + 20);

    const visibleSolveCount = mode === 'solve' ? activeSolveStep + 1 : 0;
    ctx.fillStyle = '#cbd5e1';
    ctx.font = '600 14.5px Inter, system-ui, sans-serif';
    ctx.textAlign = 'right';
    ctx.fillText(`${visibleSolveCount} / ${totalSolveSteps}`, rightX + colW - 14, bottomRowY + 20);
    ctx.textAlign = 'left';

    const solViewportY = bottomRowY + 36;
    const solViewportH = bottomRowH - 44;

    if (visibleSolveCount === 0) {
      ctx.fillStyle = '#cbd5e1';
      ctx.font = '500 17px Inter, system-ui, sans-serif';
      ctx.fillText(
        'Đang dựng hình từng bước trên bảng vẽ bên trái...',
        rightX + 16,
        solViewportY + 34
      );
    } else {
      const cardGap = 9;
      const cards = [];
      let totalContentH = 0;

      for (let i = 0; i < visibleSolveCount; i++) {
        const isCurrent = i === activeSolveStep;
        const graphic = isCurrent ? solutionGraphics[i].active : solutionGraphics[i].normal;
        const cardH = graphic.height + 16;
        cards.push({ idx: i, isCurrent, graphic, cardH });
        totalContentH += cardH + (i > 0 ? cardGap : 0);
      }

      const scrollOffset = Math.max(0, totalContentH - solViewportH + 8);

      ctx.save();
      ctx.beginPath();
      ctx.rect(rightX + 10, solViewportY, colW - 20, solViewportH);
      ctx.clip();

      let curY = solViewportY - scrollOffset;
      for (const card of cards) {
        if (curY + card.cardH >= solViewportY - 10 && curY <= solViewportY + solViewportH + 10) {
          drawRoundRect(ctx, rightX + 12, curY, colW - 24, card.cardH, 9);
          ctx.fillStyle = card.isCurrent ? 'rgba(6, 78, 59, 0.52)' : 'rgba(15, 23, 42, 0.82)';
          ctx.fill();
          if (card.isCurrent) {
            ctx.strokeStyle = 'rgba(52, 211, 153, 0.85)';
            ctx.lineWidth = 1.6;
            ctx.stroke();
          }

          ctx.drawImage(
            card.graphic.canvas,
            rightX + 18,
            curY + 8,
            card.graphic.width,
            card.graphic.height
          );
        }
        curY += card.cardH + cardGap;
      }
      ctx.restore();
    }

    // Thanh LỜI THUYẾT MINH phía dưới
    const subY = HEIGHT - subBarH - 6;
    drawRoundRect(ctx, pad, subY, WIDTH - pad * 2, subBarH - 8, 12);
    ctx.fillStyle = '#090f1d';
    ctx.fill();
    ctx.strokeStyle = '#334155';
    ctx.lineWidth = 1.5;
    ctx.stroke();

    ctx.fillStyle = '#38bdf8';
    ctx.font = '700 15.5px Inter, system-ui, sans-serif';
    ctx.textBaseline = 'middle';
    const subBarInnerH = subBarH - 8;
    ctx.fillText('LỜI THUYẾT MINH:', pad + 16, subY + subBarInnerH / 2);

    const subText = allStepSubtitles[globalIdx] || '';
    const subGraphic = subtitleCache.get(String(subText).trim());
    if (subGraphic) {
      const drawY = subY + Math.max(8, (subBarInnerH - subGraphic.height) / 2);
      ctx.drawImage(subGraphic.canvas, pad + 195, drawY, subGraphic.width, subGraphic.height);
    } else {
      ctx.fillStyle = '#f8fafc';
      ctx.font = '500 19px Inter, system-ui, sans-serif';
      const subLines = wrapTextLines(ctx, subText, subTextWidth).slice(0, 2);
      if (subLines.length === 1) {
        ctx.fillText(subLines[0], pad + 195, subY + subBarInnerH / 2);
      } else if (subLines.length >= 2) {
        ctx.fillText(subLines[0], pad + 195, subY + subBarInnerH / 2 - 14);
        ctx.fillText(subLines[1], pad + 195, subY + subBarInnerH / 2 + 14);
      }
    }

    // Thanh tiến trình dưới đáy
    const progPct = Math.min(1, Math.max(0, tSec / totalDurationSec));
    ctx.fillStyle = '#1e293b';
    ctx.fillRect(0, HEIGHT - 5, WIDTH, 5);
    ctx.fillStyle = '#10b981';
    ctx.fillRect(0, HEIGHT - 5, WIDTH * progPct, 5);

    return { canvas, ctx };
  };

  if (typeof VideoEncoder === 'undefined') {
    return exportWithMediaRecorderFallback({
      renderFrameAtTime,
      audioBuffer,
      totalDurationSec,
      fps: FPS,
      onProgress,
      signal
    });
  }

  const codecInfo = await selectSupportedVideoCodec(WIDTH, HEIGHT, FPS);
  if (!codecInfo) {
    return exportWithMediaRecorderFallback({
      renderFrameAtTime,
      audioBuffer,
      totalDurationSec,
      fps: FPS,
      onProgress,
      signal
    });
  }

  let hasAudio = Boolean(audioBuffer) && typeof AudioEncoder !== 'undefined';
  let audioSampleRate = audioBuffer?.sampleRate || 44100;
  let audioChannels = Math.min(2, audioBuffer?.numberOfChannels || 1);

  if (hasAudio) {
    try {
      const aSup = await AudioEncoder.isConfigSupported({
        codec: 'mp4a.40.2',
        sampleRate: audioSampleRate,
        numberOfChannels: audioChannels,
        bitrate: 128_000
      });
      if (!aSup.supported) hasAudio = false;
    } catch {
      hasAudio = false;
    }
  }

  const target = new ArrayBufferTarget();
  const muxer = new Muxer({
    target,
    video: {
      codec: codecInfo.muxerCodec,
      width: WIDTH,
      height: HEIGHT
    },
    audio: hasAudio
      ? {
          codec: 'aac',
          sampleRate: audioSampleRate,
          numberOfChannels: audioChannels
        }
      : undefined,
    fastStart: 'in-memory',
    firstTimestampBehavior: 'offset'
  });

  let encoderError = null;
  const videoEncoder = new VideoEncoder({
    output: (chunk, meta) => muxer.addVideoChunk(chunk, meta),
    error: (err) => {
      encoderError = err;
    }
  });

  videoEncoder.configure({
    codec: codecInfo.webCodecsCodec,
    width: WIDTH,
    height: HEIGHT,
    bitrate: 3_600_000,
    framerate: FPS,
    hardwareAcceleration: codecInfo.hardwareAcceleration
  });

  let audioEncoder = null;
  if (hasAudio) {
    audioEncoder = new AudioEncoder({
      output: (chunk, meta) => muxer.addAudioChunk(chunk, meta),
      error: (err) => {
        console.warn('AudioEncoder error:', err);
      }
    });
    audioEncoder.configure({
      codec: 'mp4a.40.2',
      sampleRate: audioSampleRate,
      numberOfChannels: audioChannels,
      bitrate: 128_000
    });
  }

  try {
    const totalFrames = Math.ceil(totalDurationSec * FPS);
    const frameDurationUs = Math.round(1_000_000 / FPS);

    for (let f = 0; f < totalFrames; f++) {
      if (signal?.aborted) {
        try { videoEncoder.close(); } catch {}
        if (audioEncoder) try { audioEncoder.close(); } catch {}
        throw new DOMException('Đã hủy xuất video.', 'AbortError');
      }
      if (encoderError) throw encoderError;

      const tSec = f / FPS;
      renderFrameAtTime(tSec);

      const timestampUs = f * frameDurationUs;
      const frame = createVideoFrameFromCanvas(ctx, WIDTH, HEIGHT, timestampUs, frameDurationUs);
      videoEncoder.encode(frame, { keyFrame: f % (FPS * 2) === 0 });
      frame.close();

      if (f % 4 === 0) {
        if (onProgress) {
          onProgress(Math.min(92, Math.round((f / totalFrames) * 92)));
        }
        if (videoEncoder.encodeQueueSize > 8) {
          await videoEncoder.flush();
        }
        await new Promise((r) => setTimeout(r, 0));
      }
    }

    await videoEncoder.flush();
    videoEncoder.close();

    if (hasAudio && audioEncoder && audioBuffer) {
      const totalSamples = audioBuffer.length;
      const chunkSamples = 4096;
      const ch0 = audioBuffer.getChannelData(0);
      const ch1 = audioChannels > 1 ? audioBuffer.getChannelData(1) : ch0;

      for (let offset = 0; offset < totalSamples; offset += chunkSamples) {
        const len = Math.min(chunkSamples, totalSamples - offset);
        const planar = new Float32Array(len * audioChannels);
        planar.set(ch0.subarray(offset, offset + len), 0);
        if (audioChannels > 1) {
          planar.set(ch1.subarray(offset, offset + len), len);
        }

        const audioData = new AudioData({
          format: 'f32-planar',
          sampleRate: audioSampleRate,
          numberOfFrames: len,
          numberOfChannels: audioChannels,
          timestamp: Math.round((offset / audioSampleRate) * 1_000_000),
          data: planar
        });
        audioEncoder.encode(audioData);
        audioData.close();
      }

      await audioEncoder.flush();
      audioEncoder.close();
    }

    muxer.finalize();
    if (onProgress) onProgress(100);

    return {
      blob: new Blob([target.buffer], { type: 'video/mp4' }),
      extension: 'mp4'
    };
  } catch (err) {
    if (err?.name === 'AbortError') throw err;
    console.warn('VideoEncoder gặp sự cố, chuyển sang chế độ ghi hình dự phòng:', err);
    try { videoEncoder.close(); } catch {}
    if (audioEncoder) try { audioEncoder.close(); } catch {}
    return exportWithMediaRecorderFallback({
      renderFrameAtTime,
      audioBuffer,
      totalDurationSec,
      fps: FPS,
      onProgress,
      signal
    });
  }
}
