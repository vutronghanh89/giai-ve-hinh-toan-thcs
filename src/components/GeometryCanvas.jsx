import React, { useEffect, useRef, useState } from 'react';

const COLOR_MAP = {
  main: '#e2e8f0',
  accent: '#38bdf8',
  emerald: '#34d399',
  red: '#fb7185'
};

const POLYGON_FILL_MAP = {
  blue: 'rgba(56, 189, 248, 0.16)',
  amber: 'rgba(251, 191, 36, 0.18)',
  emerald: 'rgba(52, 211, 153, 0.18)'
};

function computeSceneBounds(geometry, visiblePoints, visibleSegments, visibleCircles) {
  let minX = Infinity;
  let maxX = -Infinity;
  let minY = Infinity;
  let maxY = -Infinity;

  const expand = (x, y, pad = 16) => {
    if (!Number.isFinite(x) || !Number.isFinite(y)) return;
    if (x - pad < minX) minX = x - pad;
    if (x + pad > maxX) maxX = x + pad;
    if (y - pad < minY) minY = y - pad;
    if (y + pad > maxY) maxY = y + pad;
  };

  const ptMap = new Map();
  (geometry?.points || []).forEach((p) => ptMap.set(p.id, p));

  visiblePoints.forEach((p) => {
    expand(p.x, p.y, 18);
    expand(p.x + (p.dx || 0), p.y + (p.dy || -14), 18);
  });

  visibleSegments.forEach((s) => {
    const p1 = ptMap.get(s.from);
    const p2 = ptMap.get(s.to);
    if (p1) expand(p1.x, p1.y, 14);
    if (p2) expand(p2.x, p2.y, 14);
  });

  visibleCircles.forEach((c) => {
    const center = ptMap.get(c.center);
    if (!center) return;
    const r = Number(c.radius) || 60;
    if (typeof c.startAngle === 'number' && typeof c.endAngle === 'number') {
      expand(center.x, center.y, 14);
      const startRad = (c.startAngle * Math.PI) / 180;
      const endRad = (c.endAngle * Math.PI) / 180;
      const samples = 24;
      for (let i = 0; i <= samples; i++) {
        const t = startRad + ((endRad - startRad) * i) / samples;
        expand(center.x + r * Math.cos(t), center.y + r * Math.sin(t), 16);
      }
    } else {
      expand(center.x - r, center.y - r, 16);
      expand(center.x + r, center.y + r, 16);
    }
  });

  if (!Number.isFinite(minX)) {
    return { minX: -160, maxX: 160, minY: -120, maxY: 120 };
  }

  return { minX, maxX, minY, maxY };
}

function drawTickMarks(ctx, x1, y1, x2, y2, ticks, color) {
  if (!ticks || ticks <= 0) return;
  const mx = (x1 + x2) / 2;
  const my = (y1 + y2) / 2;
  const dx = x2 - x1;
  const dy = y2 - y1;
  const len = Math.hypot(dx, dy);
  if (len < 12) return;

  const ux = dx / len;
  const uy = dy / len;
  const nx = -uy;
  const ny = ux;
  const tickHalf = 5;
  const spacing = 4;

  ctx.save();
  ctx.strokeStyle = color;
  ctx.lineWidth = 1.6;
  for (let i = 0; i < ticks; i++) {
    const offset = (i - (ticks - 1) / 2) * spacing;
    const cx = mx + ux * offset;
    const cy = my + uy * offset;
    ctx.beginPath();
    ctx.moveTo(cx - nx * tickHalf, cy - ny * tickHalf);
    ctx.lineTo(cx + nx * tickHalf, cy + ny * tickHalf);
    ctx.stroke();
  }
  ctx.restore();
}

function drawDraftingTool(ctx, tool, targetX, targetY, angleRad = 0) {
  if (!tool || !Number.isFinite(targetX) || !Number.isFinite(targetY)) return;
  ctx.save();
  ctx.translate(targetX, targetY);
  ctx.rotate(angleRad);

  if (tool === 'ruler') {
    ctx.fillStyle = 'rgba(250, 204, 21, 0.22)';
    ctx.strokeStyle = 'rgba(250, 204, 21, 0.78)';
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.roundRect(-55, 6, 110, 22, 4);
    ctx.fill();
    ctx.stroke();
    for (let x = -45; x <= 45; x += 10) {
      ctx.beginPath();
      ctx.moveTo(x, 6);
      ctx.lineTo(x, x % 20 === 0 ? 14 : 11);
      ctx.stroke();
    }
  } else if (tool === 'eke') {
    // Đặt đỉnh góc vuông của ê-ke trùng khít ngay tại điểm vuông góc (0, 0)
    ctx.fillStyle = 'rgba(56, 189, 248, 0.22)';
    ctx.strokeStyle = 'rgba(56, 189, 248, 0.85)';
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(74, 0);
    ctx.lineTo(0, -74);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Lỗ tam giác bên trong ê-ke
    ctx.fillStyle = 'rgba(15, 23, 42, 0.45)';
    ctx.beginPath();
    ctx.moveTo(14, -14);
    ctx.lineTo(42, -14);
    ctx.lineTo(14, -42);
    ctx.closePath();
    ctx.fill();
  } else if (tool === 'compass') {
    ctx.strokeStyle = '#fbbf24';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(-14, -52);
    ctx.lineTo(14, -6);
    ctx.stroke();
    ctx.fillStyle = '#f8fafc';
    ctx.beginPath();
    ctx.arc(-14, -52, 4, 0, Math.PI * 2);
    ctx.fill();
  } else if (tool === 'protractor') {
    ctx.fillStyle = 'rgba(167, 139, 250, 0.22)';
    ctx.strokeStyle = 'rgba(167, 139, 250, 0.85)';
    ctx.lineWidth = 1.3;
    ctx.beginPath();
    ctx.arc(0, 0, 46, Math.PI, 0);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
  }

  ctx.restore();
}

export function renderGeometryScene(ctx, width, height, options = {}) {
  const {
    geometry,
    mode = 'draw',
    activeDrawStep = 0,
    activeSolveStep = -1,
    activeStepConfig = null,
    drawProgress = 1,
    zoom = 1,
    panOffset = { x: 0, y: 0 },
    showGrid = true,
    showLabels = true,
    padTop = 26,
    padBottom = 22,
    padX = 24
  } = options;

  ctx.clearRect(0, 0, width, height);

  // Nền bảng vẽ tối dịu mắt
  ctx.fillStyle = '#090f1d';
  ctx.fillRect(0, 0, width, height);

  // Lưới tọa độ mờ
  if (showGrid) {
    ctx.save();
    ctx.strokeStyle = 'rgba(51, 65, 85, 0.24)';
    ctx.lineWidth = 1;
    const step = 24;
    for (let x = (width % step) / 2; x < width; x += step) {
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x, height);
      ctx.stroke();
    }
    for (let y = (height % step) / 2; y < height; y += step) {
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(width, y);
      ctx.stroke();
    }
    ctx.restore();
  }

  if (!geometry) return;

  const maxVisibleDrawStep = mode === 'solve' ? 9999 : activeDrawStep;

  const allPoints = Array.isArray(geometry.points) ? geometry.points : [];
  const allSegments = Array.isArray(geometry.segments) ? geometry.segments : [];
  const allCircles = Array.isArray(geometry.circles) ? geometry.circles : [];
  const allRightAngles = Array.isArray(geometry.rightAngles) ? geometry.rightAngles : [];
  const allAngleArcs = Array.isArray(geometry.angleArcs) ? geometry.angleArcs : [];

  const visiblePoints = allPoints.filter(
    (p) =>
      (p.drawStep ?? 0) <= maxVisibleDrawStep &&
      (p.hideAtStep === undefined || maxVisibleDrawStep < p.hideAtStep)
  );
  const visibleSegments = allSegments.filter(
    (s) =>
      (s.drawStep ?? 0) <= maxVisibleDrawStep &&
      (s.hideAtStep === undefined || maxVisibleDrawStep < s.hideAtStep)
  );
  const visibleCircles = allCircles.filter(
    (c) =>
      (c.drawStep ?? 0) <= maxVisibleDrawStep &&
      (c.hideAtStep === undefined || maxVisibleDrawStep < c.hideAtStep)
  );

  // Tính bounding box toàn bộ hình để căn giữa & scale tự động theo kích thước khung hiện tại
  const bounds = computeSceneBounds(geometry, allPoints, allSegments, allCircles);
  const sceneW = Math.max(40, bounds.maxX - bounds.minX);
  const sceneH = Math.max(40, bounds.maxY - bounds.minY);
  const availW = Math.max(60, width - padX * 2);
  const availH = Math.max(60, height - padTop - padBottom);
  const baseScale = Math.min(availW / sceneW, availH / sceneH);
  const finalScale = Math.max(0.25, Math.min(3.5, baseScale * zoom));

  const centerSceneX = (bounds.minX + bounds.maxX) / 2;
  const centerSceneY = (bounds.minY + bounds.maxY) / 2;
  const centerCanvasX = width / 2 + (panOffset?.x || 0);
  const centerCanvasY = padTop + availH / 2 + (panOffset?.y || 0);

  const toScreen = (x, y) => ({
    sx: centerCanvasX + (x - centerSceneX) * finalScale,
    sy: centerCanvasY + (y - centerSceneY) * finalScale
  });

  const ptMap = new Map();
  allPoints.forEach((p) => ptMap.set(p.id, p));

  const highlightSegSet = new Set(
    (activeStepConfig?.highlightSegments || []).flatMap((pair) => {
      const [a, b] = String(pair).split('-');
      return a && b ? [`${a}-${b}`, `${b}-${a}`] : [];
    })
  );
  const highlightPtSet = new Set((activeStepConfig?.highlightPoints || []).map(String));

  // 1. Tô màu đa giác nổi bật (nếu bước lời giải có highlightPolygons)
  const polygons = activeStepConfig?.highlightPolygons || [];
  polygons.forEach((poly) => {
    const pts = (poly.points || []).map((id) => ptMap.get(id)).filter(Boolean);
    if (pts.length < 3) return;
    ctx.save();
    ctx.fillStyle = POLYGON_FILL_MAP[poly.color] || POLYGON_FILL_MAP.blue;
    ctx.beginPath();
    pts.forEach((p, idx) => {
      const { sx, sy } = toScreen(p.x, p.y);
      if (idx === 0) ctx.moveTo(sx, sy);
      else ctx.lineTo(sx, sy);
    });
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  });

  // 2. Vẽ đường tròn & cung tròn
  visibleCircles.forEach((c) => {
    const center = ptMap.get(c.center);
    if (!center) return;
    const { sx, sy } = toScreen(center.x, center.y);
    const r = (Number(c.radius) || 60) * finalScale;
    const isCurrentStep = mode === 'draw' && (c.drawStep ?? 0) === activeDrawStep;
    const prog = isCurrentStep ? drawProgress : 1;

    ctx.save();
    ctx.strokeStyle = COLOR_MAP[c.color] || COLOR_MAP.main;
    ctx.lineWidth = c.isConstruction ? 1.2 : 2.1;
    if (c.style === 'dashed' || c.isConstruction) {
      ctx.setLineDash([6, 5]);
    }

    const startRad =
      typeof c.startAngle === 'number' ? (c.startAngle * Math.PI) / 180 : 0;
    const fullEndRad =
      typeof c.endAngle === 'number' ? (c.endAngle * Math.PI) / 180 : Math.PI * 2;
    const currentEndRad = startRad + (fullEndRad - startRad) * prog;

    ctx.beginPath();
    ctx.arc(sx, sy, r, startRad, currentEndRad);
    ctx.stroke();
    ctx.restore();
  });

  // 3. Vẽ đoạn thẳng / tia / đường thẳng
  let lastAnimatedTip = null;
  let lastAnimatedAngle = 0;

  visibleSegments.forEach((s) => {
    const p1 = ptMap.get(s.from);
    const p2 = ptMap.get(s.to);
    if (!p1 || !p2) return;

    const a = toScreen(p1.x, p1.y);
    const b = toScreen(p2.x, p2.y);

    const isCurrentStep = mode === 'draw' && (s.drawStep ?? 0) === activeDrawStep;
    const prog = isCurrentStep ? drawProgress : 1;

    let x1 = a.sx;
    let y1 = a.sy;
    let x2 = a.sx + (b.sx - a.sx) * prog;
    let y2 = a.sy + (b.sy - a.sy) * prog;

    if (s.type === 'ray' || s.type === 'line') {
      const dx = b.sx - a.sx;
      const dy = b.sy - a.sy;
      const len = Math.hypot(dx, dy) || 1;
      const ux = dx / len;
      const uy = dy / len;
      if (s.type === 'line') {
        x1 = a.sx - ux * 40;
        y1 = a.sy - uy * 40;
      }
      x2 = a.sx + ux * (len + 40) * prog;
      y2 = a.sy + uy * (len + 40) * prog;
    }

    const isHighlighted = highlightSegSet.has(`${s.from}-${s.to}`);
    const baseColor = COLOR_MAP[s.color] || COLOR_MAP.main;

    ctx.save();
    if (isHighlighted) {
      ctx.strokeStyle = '#fbbf24';
      ctx.lineWidth = 3.4;
      ctx.shadowColor = 'rgba(251, 191, 36, 0.55)';
      ctx.shadowBlur = 8;
    } else {
      ctx.strokeStyle = baseColor;
      ctx.lineWidth = 2.1;
    }

    if (s.style === 'dashed') {
      ctx.setLineDash([6, 5]);
    }

    ctx.beginPath();
    ctx.moveTo(x1, y1);
    ctx.lineTo(x2, y2);
    ctx.stroke();
    ctx.restore();

    if (isCurrentStep && !s.noRuler) {
      lastAnimatedTip = { x: x2, y: y2 };
      lastAnimatedAngle = Math.atan2(b.sy - a.sy, b.sx - a.sx);
    }

    const showTicks =
      s.ticks > 0 &&
      prog >= 0.95 &&
      (s.ticksFromStep === undefined || maxVisibleDrawStep >= s.ticksFromStep);
    if (showTicks) {
      drawTickMarks(ctx, a.sx, a.sy, b.sx, b.sy, s.ticks, isHighlighted ? '#fbbf24' : baseColor);
    }
  });

  // 4. Vẽ ký hiệu góc vuông
  let activePerpVertex = null;
  let activePerpAngle = 0;

  allRightAngles.forEach((r) => {
    const canShowByDraw = (r.drawStep ?? 0) <= maxVisibleDrawStep;
    const canShowBySolve =
      r.solveRevealStep === undefined ||
      (mode === 'solve' && activeSolveStep >= r.solveRevealStep);

    if (!canShowByDraw || !canShowBySolve) return;

    const v = ptMap.get(r.vertex);
    const p1 = ptMap.get(r.p1);
    const p2 = ptMap.get(r.p2);
    if (!v || !p1 || !p2) return;

    const sv = toScreen(v.x, v.y);
    const sp1 = toScreen(p1.x, p1.y);
    const sp2 = toScreen(p2.x, p2.y);

    const u1x = sp1.sx - sv.sx;
    const u1y = sp1.sy - sv.sy;
    const len1 = Math.hypot(u1x, u1y) || 1;
    const u2x = sp2.sx - sv.sx;
    const u2y = sp2.sy - sv.sy;
    const len2 = Math.hypot(u2x, u2y) || 1;

    const size = Math.max(9, Math.min(14, 12 * finalScale));
    const n1x = (u1x / len1) * size;
    const n1y = (u1y / len1) * size;
    const n2x = (u2x / len2) * size;
    const n2y = (u2y / len2) * size;

    ctx.save();
    ctx.strokeStyle = '#38bdf8';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.moveTo(sv.sx + n1x, sv.sy + n1y);
    ctx.lineTo(sv.sx + n1x + n2x, sv.sy + n1y + n2y);
    ctx.lineTo(sv.sx + n2x, sv.sy + n2y);
    ctx.stroke();
    ctx.restore();

    if (mode === 'draw' && (r.drawStep ?? 0) === activeDrawStep) {
      activePerpVertex = sv;
      activePerpAngle = Math.atan2(u2y, u2x);
    }
  });

  // 5. Vẽ cung góc
  allAngleArcs.forEach((arc) => {
    const canShowByDraw = (arc.drawStep ?? 0) <= maxVisibleDrawStep;
    const canShowBySolve =
      arc.solveRevealStep === undefined ||
      (mode === 'solve' && activeSolveStep >= arc.solveRevealStep);

    if (!canShowByDraw || !canShowBySolve) return;

    const v = ptMap.get(arc.vertex);
    const p1 = ptMap.get(arc.p1);
    const p2 = ptMap.get(arc.p2);
    if (!v || !p1 || !p2) return;

    const sv = toScreen(v.x, v.y);
    const sp1 = toScreen(p1.x, p1.y);
    const sp2 = toScreen(p2.x, p2.y);

    const a1 = Math.atan2(sp1.sy - sv.sy, sp1.sx - sv.sx);
    const a2 = Math.atan2(sp2.sy - sv.sy, sp2.sx - sv.sx);
    let diff = a2 - a1;
    while (diff <= -Math.PI) diff += Math.PI * 2;
    while (diff > Math.PI) diff -= Math.PI * 2;

    const rad = Math.max(14, (arc.radius || 24) * finalScale);
    const col = COLOR_MAP[arc.color] || COLOR_MAP.accent;

    ctx.save();
    ctx.strokeStyle = col;
    ctx.lineWidth = 1.7;
    ctx.beginPath();
    ctx.arc(sv.sx, sv.sy, rad, a1, a1 + diff, diff < 0);
    ctx.stroke();

    if (arc.label) {
      const midA = a1 + diff / 2;
      const lx = sv.sx + (rad + 14) * Math.cos(midA);
      const ly = sv.sy + (rad + 14) * Math.sin(midA);
      ctx.fillStyle = col;
      ctx.font = '600 12px Inter, system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(arc.label, lx, ly);
    }
    ctx.restore();
  });

  // 6. Vẽ điểm & nhãn tên điểm
  visiblePoints.forEach((p) => {
    const { sx, sy } = toScreen(p.x, p.y);
    const isHighlighted = highlightPtSet.has(p.id);

    if (!p.hideDot) {
      ctx.save();
      ctx.fillStyle = isHighlighted ? '#fbbf24' : '#f8fafc';
      ctx.beginPath();
      ctx.arc(sx, sy, isHighlighted ? 4.5 : 3.2, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    if (showLabels && p.label) {
      const lx = sx + (p.dx ?? 0) * Math.min(1.15, Math.max(0.75, finalScale));
      const ly = sy + (p.dy ?? -14) * Math.min(1.15, Math.max(0.75, finalScale));

      ctx.save();
      ctx.font = isHighlighted
        ? 'bold 14px Inter, system-ui, sans-serif'
        : '600 13.5px Inter, system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';

      // Viền chữ mờ giúp đọc rõ ngay cả khi nhãn nằm gần nét vẽ
      ctx.strokeStyle = 'rgba(9, 15, 29, 0.88)';
      ctx.lineWidth = 3.2;
      ctx.strokeText(p.label, lx, ly);

      ctx.fillStyle = isHighlighted ? '#fde047' : '#f1f5f9';
      ctx.fillText(p.label, lx, ly);
      ctx.restore();
    }
  });

  // 7. Vẽ dụng cụ trực quan khi đang ở chế độ dựng hình
  if (mode === 'draw' && activeStepConfig?.tool && drawProgress < 0.98) {
    const tool = activeStepConfig.tool;
    if (tool === 'eke' && activePerpVertex) {
      drawDraftingTool(ctx, 'eke', activePerpVertex.sx, activePerpVertex.sy, activePerpAngle);
    } else if (lastAnimatedTip) {
      drawDraftingTool(ctx, tool, lastAnimatedTip.x, lastAnimatedTip.y, lastAnimatedAngle);
    }
  }
}

export default function GeometryCanvas({
  geometry,
  mode = 'draw',
  activeDrawStep = 0,
  activeSolveStep = -1,
  activeStepConfig = null,
  drawProgress = 1,
  zoom = 1,
  showGrid = true,
  showLabels = true
}) {
  const containerRef = useRef(null);
  const canvasRef = useRef(null);
  const [size, setSize] = useState({ width: 480, height: 320 });

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;

    const updateSize = () => {
      const rect = el.getBoundingClientRect();
      const w = Math.max(120, Math.floor(rect.width));
      const h = Math.max(120, Math.floor(rect.height));
      setSize((prev) => (prev.width === w && prev.height === h ? prev : { width: w, height: h }));
    };

    updateSize();

    if (typeof ResizeObserver !== 'undefined') {
      const ro = new ResizeObserver(() => updateSize());
      ro.observe(el);
      return () => ro.disconnect();
    }

    window.addEventListener('resize', updateSize);
    return () => window.removeEventListener('resize', updateSize);
  }, []);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    canvas.width = Math.floor(size.width * dpr);
    canvas.height = Math.floor(size.height * dpr);
    const ctx = canvas.getContext('2d');
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    renderGeometryScene(ctx, size.width, size.height, {
      geometry,
      mode,
      activeDrawStep,
      activeSolveStep,
      activeStepConfig,
      drawProgress,
      zoom,
      showGrid,
      showLabels
    });
  }, [
    size.width,
    size.height,
    geometry,
    mode,
    activeDrawStep,
    activeSolveStep,
    activeStepConfig,
    drawProgress,
    zoom,
    showGrid,
    showLabels
  ]);

  return (
    <div ref={containerRef} className="relative w-full h-full overflow-hidden bg-[#090f1d]">
      <canvas
        ref={canvasRef}
        style={{ width: `${size.width}px`, height: `${size.height}px` }}
        className="block w-full h-full"
      />
    </div>
  );
}
