import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  BookOpen,
  FolderArchive,
  Sparkles,
  Settings,
  Play,
  Pause,
  RotateCcw,
  ChevronLeft,
  ChevronRight,
  Volume2,
  VolumeX,
  Eye,
  ListChecks,
  CheckCircle2,
  Video,
  MessageSquareQuote,
  FileText,
  Scale,
  X,
  Maximize2,
  Minimize2,
  EyeOff,
  LayoutGrid,
  GripVertical,
  GripHorizontal
} from 'lucide-react';
import GeometryCanvas from './components/GeometryCanvas.jsx';
import DraftStudioDrawer from './components/DraftStudioDrawer.jsx';
import MathText from './components/MathText.jsx';
import { fetchLessonsCatalog, fetchLessonDetail } from './services/lessonLoader.js';
import {
  loadSavedGithubConfig,
  saveGithubConfigToLocal,
  testGithubConnection,
  loadExternalScript,
  buildUnifiedAudioPackage
} from './services/githubStorageService.js';
import { exportLectureVideo } from './services/videoExporter.js';
import { buildEffectiveTimeline, resolveVisualStateAtTime } from './services/timelineHelper.js';
import savedSamples from './data/savedSamples.json';

const API_KEY_STORAGE = 'toan_hinh_gemini_api_key';
const JSZIP_CDN = 'https://cdn.jsdelivr.net/npm/jszip@3.10.1/dist/jszip.min.js';

const DEFAULT_FALLBACK_LESSON = {
  id: 'toan-9-dien-tich-hinh-quat-giay',
  grade: 'Toán 9',
  topic: 'Độ dài cung tròn & Diện tích hình quạt tròn',
  title: 'Tính diện tích phần giấy dán của chiếc quạt giấy',
  hasStaticAudio: false,
  problemText:
    'Một chiếc quạt giấy khi xòe ra hoàn toàn có dạng một hình quạt tròn bán kính 24 cm và góc ở tâm bằng 150°. Phần giấy dán của quạt là một hình vành khuyên giới hạn bởi hai cung tròn đồng tâm có bán kính lần lượt là 24 cm và 10 cm ứng với góc ở tâm 150°. Tính diện tích phần giấy dán của chiếc quạt đó theo đơn vị cm² (lấy π ≈ 3,14, kết quả làm tròn đến hàng đơn vị).',
  given: [
    'Hình quạt tròn tâm O, bán kính $R = 24\\text{ cm}$, góc ở tâm $150^\\circ$',
    'Phần giấy dán là phần hình vành khuyên giới hạn bởi hai cung tròn đồng tâm O, bán kính $R = 24\\text{ cm}$ và $r = 10\\text{ cm}$, góc ở tâm $150^\\circ$',
    '$\\pi \\approx 3{,}14$'
  ],
  prove: ['Tính diện tích phần giấy dán của chiếc quạt đó theo đơn vị cm² (làm tròn đến hàng đơn vị)'],
  drawingSteps: [
    {
      caption: 'Vẽ tâm O và hai bán kính OA, OB tạo thành góc ở tâm 150°.',
      voiceExplanation: 'Bước một, ta lấy điểm O làm tâm và vẽ hai bán kính O A, O B tạo với nhau góc 150 độ.',
      tool: 'protractor',
      highlightSegments: ['O-A', 'O-B'],
      highlightPoints: ['O', 'A', 'B']
    },
    {
      caption: 'Quay cung tròn lớn tâm O bán kính R = 24 cm và cung tròn nhỏ bán kính r = 10 cm.',
      voiceExplanation: 'Bước hai, dùng compa quay cung tròn lớn bán kính 24 xen ti mét và cung tròn nhỏ bán kính 10 xen ti mét, hoàn thiện hình chiếc quạt giấy.',
      tool: 'compass',
      highlightSegments: ['C-A', 'D-B'],
      highlightPoints: ['C', 'D']
    }
  ],
  geometry: {
    points: [
      { id: 'O', label: 'O', x: 0, y: 95, dx: 0, dy: 18, drawStep: 0 },
      { id: 'A', label: 'A', x: -154, y: 54, dx: -16, dy: 10, drawStep: 0 },
      { id: 'B', label: 'B', x: 154, y: 54, dx: 16, dy: 10, drawStep: 0 },
      { id: 'C', label: 'C', x: -64, y: 78, dx: -12, dy: 16, drawStep: 1 },
      { id: 'D', label: 'D', x: 64, y: 78, dx: 12, dy: 16, drawStep: 1 }
    ],
    segments: [
      { from: 'O', to: 'A', style: 'dashed', color: 'main', ticks: 0, drawStep: 0 },
      { from: 'O', to: 'B', style: 'dashed', color: 'main', ticks: 0, drawStep: 0 },
      { from: 'C', to: 'A', style: 'solid', color: 'accent', ticks: 0, drawStep: 1 },
      { from: 'D', to: 'B', style: 'solid', color: 'accent', ticks: 0, drawStep: 1 }
    ],
    circles: [
      {
        center: 'O',
        radius: 160,
        startAngle: Math.PI + 0.26,
        endAngle: Math.PI * 2 - 0.26,
        style: 'solid',
        color: 'accent',
        drawStep: 1
      },
      {
        center: 'O',
        radius: 67,
        startAngle: Math.PI + 0.26,
        endAngle: Math.PI * 2 - 0.26,
        style: 'solid',
        color: 'emerald',
        drawStep: 1
      }
    ],
    rightAngles: [],
    angleArcs: [
      { vertex: 'O', p1: 'B', p2: 'A', radius: 28, label: '150°', color: 'accent', drawStep: 0 }
    ]
  },
  solutionSteps: [
    {
      lineText:
        'Phân tích: Diện tích phần giấy dán bằng hiệu diện tích hình quạt tròn lớn ($R = 24\\text{ cm}$, góc ở tâm $150^\\circ$) và hình quạt tròn nhỏ không dán giấy ($r = 10\\text{ cm}$, góc ở tâm $150^\\circ$).',
      voiceExplanation:
        'Diện tích phần giấy dán bằng hiệu diện tích hình quạt tròn lớn bán kính 24 xen ti mét và hình quạt tròn nhỏ không dán giấy bán kính 10 xen ti mét.',
      highlightSegments: ['O-A', 'O-B'],
      highlightPoints: ['O', 'A', 'B'],
      highlightPolygons: []
    },
    {
      lineText:
        'Diện tích hình quạt tròn lớn (bán kính $R = 24\\text{ cm}$, góc ở tâm $n = 150^\\circ$): $S_1 = \\dfrac{\\pi \\cdot R^2 \\cdot n}{360} = \\dfrac{\\pi \\cdot 24^2 \\cdot 150}{360} = 240\\pi\\ (\\text{cm}^2)$',
      voiceExplanation:
        'Diện tích hình quạt tròn lớn S 1 bằng pi nhân R bình phương nhân n phần 360, bằng pi nhân 24 bình phương nhân 150 phần 360, bằng 240 pi xen ti mét vuông.',
      highlightSegments: ['C-A', 'D-B'],
      highlightPoints: ['A', 'B'],
      highlightPolygons: []
    },
    {
      lineText:
        'Diện tích hình quạt tròn nhỏ không dán giấy (bán kính $r = 10\\text{ cm}$, góc ở tâm $n = 150^\\circ$): $S_2 = \\dfrac{\\pi \\cdot r^2 \\cdot n}{360} = \\dfrac{\\pi \\cdot 10^2 \\cdot 150}{360} = \\dfrac{125}{3}\\pi\\ (\\text{cm}^2)$',
      voiceExplanation:
        'Diện tích hình quạt tròn nhỏ không dán giấy S 2 bằng pi nhân r bình phương nhân n phần 360, bằng pi nhân 10 bình phương nhân 150 phần 360, bằng 125 phần 3 pi xen ti mét vuông.',
      highlightSegments: ['O-C', 'O-D'],
      highlightPoints: ['O', 'C', 'D'],
      highlightPolygons: []
    },
    {
      lineText:
        'Diện tích phần giấy dán của chiếc quạt là: $S = S_1 - S_2 = 240\\pi - \\dfrac{125}{3}\\pi = \\dfrac{595}{3}\\pi\\ (\\text{cm}^2)$',
      voiceExplanation:
        'Diện tích phần giấy dán của chiếc quạt là S bằng S 1 trừ S 2, bằng 240 pi trừ 125 phần 3 pi, bằng 595 phần 3 pi xen ti mét vuông.',
      highlightSegments: ['C-A', 'D-B'],
      highlightPoints: ['A', 'B', 'C', 'D'],
      highlightPolygons: []
    },
    {
      lineText:
        'Thay $\\pi \\approx 3{,}14$ ta được: $S \\approx \\dfrac{595 \\cdot 3{,}14}{3} \\approx 622{,}77 \\approx 623\\ (\\text{cm}^2)$. Vậy diện tích phần giấy dán khoảng 623 cm².',
      voiceExplanation:
        'Thay pi xấp xỉ 3 phẩy 14 ta được S xấp xỉ 595 nhân 3 phẩy 14 phần 3, xấp xỉ 622 phẩy 77, làm tròn đến hàng đơn vị bằng 623 xen ti mét vuông.',
      highlightSegments: ['C-A', 'D-B'],
      highlightPoints: ['A', 'B', 'C', 'D'],
      highlightPolygons: []
    }
  ]
};

function formatTimeMMSS(sec) {
  if (!Number.isFinite(sec) || sec < 0) return '00:00';
  const m = Math.floor(sec / 60);
  const s = Math.floor(sec % 60);
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

export default function App() {
  const [catalog, setCatalog] = useState([]);
  const [lesson, setLesson] = useState(DEFAULT_FALLBACK_LESSON);
  const [audioUrl, setAudioUrl] = useState('');
  const [resolvedAudioUrl, setResolvedAudioUrl] = useState('');

  const [mode, setMode] = useState('draw');
  const [drawStepIdx, setDrawStepIdx] = useState(0);
  const [solveStepIdx, setSolveStepIdx] = useState(-1);
  const [drawProgress, setDrawProgress] = useState(1);
  const [isPlaying, setIsPlaying] = useState(false);
  const [playbackRate, setPlaybackRate] = useState(1);
  const [isMuted, setIsMuted] = useState(false);
  const [volume, setVolume] = useState(1);
  const [showAllSolution, setShowAllSolution] = useState(false);

  const [audioCurrentSec, setAudioCurrentSec] = useState(0);
  const [audioDurationSec, setAudioDurationSec] = useState(0);
  const [isScrubbing, setIsScrubbing] = useState(false);

  const [isExportingVideo, setIsExportingVideo] = useState(false);
  const [videoProgressPct, setVideoProgressPct] = useState(0);
  const [showVideoConfirmModal, setShowVideoConfirmModal] = useState(false);
  const videoAbortRef = useRef(null);
  const canvasViewRef = useRef({ zoom: 1, pan: { x: 0, y: 0 }, showGrid: true, showLabels: true });

  const [showCatalogModal, setShowCatalogModal] = useState(false);
  const [showStudioDrawer, setShowStudioDrawer] = useState(false);
  const [showSettingsModal, setShowSettingsModal] = useState(false);

  // Mức cỡ chữ tổng quát: 'normal' (Vừa), 'large' (TV/Điện thoại), 'xlarge' (Rất lớn)
  const [fontScale, setFontScale] = useState(() => localStorage.getItem('toan_hinh_font_scale') || 'large');

  // Cỡ chữ độc lập cho từng ô (px cho văn bản, hệ số cho nhãn hình vẽ)
  const [panelFontSizes, setPanelFontSizes] = useState(() => {
    try {
      const saved = JSON.parse(localStorage.getItem('toan_hinh_panel_fonts') || 'null');
      if (saved && typeof saved === 'object') {
        return {
          problem: Number(saved.problem) || 17,
          gtkl: Number(saved.gtkl) || 16.5,
          solution: Number(saved.solution) || 17.5,
          canvasLabel: Number(saved.canvasLabel) || 1
        };
      }
    } catch {
      // ignore
    }
    return { problem: 17, gtkl: 16.5, solution: 17.5, canvasLabel: 1 };
  });

  const updatePanelFont = useCallback((panelKey, delta) => {
    setPanelFontSizes((prev) => {
      let nextVal;
      if (panelKey === 'canvasLabel') {
        nextVal = Math.min(1.8, Math.max(0.7, +(prev.canvasLabel + delta).toFixed(2)));
      } else {
        nextVal = Math.min(34, Math.max(12, +(prev[panelKey] + delta).toFixed(1)));
      }
      const next = { ...prev, [panelKey]: nextVal };
      localStorage.setItem('toan_hinh_panel_fonts', JSON.stringify(next));
      return next;
    });
  }, []);

  const changeFontScale = useCallback((nextScale) => {
    setFontScale(nextScale);
    localStorage.setItem('toan_hinh_font_scale', nextScale);
    const preset =
      nextScale === 'normal'
        ? { problem: 15, gtkl: 14.5, solution: 15.5, canvasLabel: 0.9 }
        : nextScale === 'xlarge'
        ? { problem: 20, gtkl: 19, solution: 21, canvasLabel: 1.25 }
        : { problem: 17, gtkl: 16.5, solution: 17.5, canvasLabel: 1 };
    setPanelFontSizes(preset);
    localStorage.setItem('toan_hinh_panel_fonts', JSON.stringify(preset));
  }, []);

  // Tỷ lệ chia kích thước các ô theo cả 2 hướng (Ngang & Dọc độc lập từng cột) — kéo thả tự do
  const [layoutSplits, setLayoutSplits] = useState(() => {
    try {
      const saved = JSON.parse(localStorage.getItem('toan_hinh_layout_splits') || 'null');
      if (saved && typeof saved === 'object') {
        const fallbackCol = Number(saved.centerColPct ?? saved.topColPct ?? 50) || 50;
        const fallbackLeftRow = Number(saved.leftRowPct ?? saved.topRowPct ?? 31) || 31;
        const fallbackRightRow = Number(saved.rightRowPct ?? saved.topRowPct ?? 31) || 31;
        return {
          centerColPct: Math.min(80, Math.max(20, fallbackCol)),
          leftRowPct: Math.min(85, Math.max(12, fallbackLeftRow)),
          rightRowPct: Math.min(85, Math.max(12, fallbackRightRow))
        };
      }
    } catch {
      // ignore
    }
    return { centerColPct: 50, leftRowPct: 31, rightRowPct: 31 };
  });

  const mainGridRef = useRef(null);
  const leftColRef = useRef(null);
  const rightColRef = useRef(null);
  const [activeSplitter, setActiveSplitter] = useState(null); // 'centerCol' | 'leftRow' | 'rightRow' | null

  useEffect(() => {
    if (!activeSplitter) return;

    const handlePointerMove = (e) => {
      if (activeSplitter === 'centerCol' && mainGridRef.current) {
        const rect = mainGridRef.current.getBoundingClientRect();
        if (rect.width > 240) {
          const pct = ((e.clientX - rect.left) / rect.width) * 100;
          const clamped = Math.min(80, Math.max(20, +pct.toFixed(1)));
          setLayoutSplits((prev) => ({ ...prev, centerColPct: clamped }));
        }
      } else if (activeSplitter === 'leftRow' && leftColRef.current) {
        const rect = leftColRef.current.getBoundingClientRect();
        if (rect.height > 140) {
          const pct = ((e.clientY - rect.top) / rect.height) * 100;
          const clamped = Math.min(85, Math.max(12, +pct.toFixed(1)));
          setLayoutSplits((prev) => ({ ...prev, leftRowPct: clamped }));
        }
      } else if (activeSplitter === 'rightRow' && rightColRef.current) {
        const rect = rightColRef.current.getBoundingClientRect();
        if (rect.height > 140) {
          const pct = ((e.clientY - rect.top) / rect.height) * 100;
          const clamped = Math.min(85, Math.max(12, +pct.toFixed(1)));
          setLayoutSplits((prev) => ({ ...prev, rightRowPct: clamped }));
        }
      }
    };

    const handlePointerUp = () => {
      setActiveSplitter(null);
      setLayoutSplits((latest) => {
        localStorage.setItem('toan_hinh_layout_splits', JSON.stringify(latest));
        return latest;
      });
    };

    window.addEventListener('pointermove', handlePointerMove);
    window.addEventListener('pointerup', handlePointerUp);
    window.addEventListener('pointercancel', handlePointerUp);
    return () => {
      window.removeEventListener('pointermove', handlePointerMove);
      window.removeEventListener('pointerup', handlePointerUp);
      window.removeEventListener('pointercancel', handlePointerUp);
    };
  }, [activeSplitter]);

  // Quản lý Bật/Tắt & Phóng to toàn khung cho 4 ô: Đề bài, GT - KL, Hình vẽ, Lời giải
  const [visiblePanels, setVisiblePanels] = useState({
    problem: true,
    gtkl: true,
    canvas: true,
    solution: true
  });
  const [maximizedPanel, setMaximizedPanel] = useState(null); // 'problem' | 'gtkl' | 'canvas' | 'solution' | null

  const togglePanelVisibility = useCallback((panelKey) => {
    setVisiblePanels((prev) => {
      const nextVal = !prev[panelKey];
      const nextState = { ...prev, [panelKey]: nextVal };
      const activeCount = Object.values(nextState).filter(Boolean).length;
      if (activeCount === 0) {
        return prev; // Luôn giữ tối thiểu 1 ô hiển thị
      }
      return nextState;
    });
    setMaximizedPanel((cur) => (cur === panelKey ? null : cur));
  }, []);

  const hideSinglePanel = useCallback((panelKey) => {
    setVisiblePanels((prev) => {
      const nextState = { ...prev, [panelKey]: false };
      const activeCount = Object.values(nextState).filter(Boolean).length;
      if (activeCount === 0) return prev;
      return nextState;
    });
    setMaximizedPanel((cur) => (cur === panelKey ? null : cur));
  }, []);

  const togglePanelMaximize = useCallback((panelKey) => {
    setVisiblePanels((prev) => ({ ...prev, [panelKey]: true }));
    setMaximizedPanel((cur) => (cur === panelKey ? null : panelKey));
  }, []);

  const isLayoutCustomized = useMemo(() => {
    const anyHidden = !Object.values(visiblePanels).every(Boolean);
    const splitChanged =
      Math.abs(layoutSplits.centerColPct - 50) > 0.5 ||
      Math.abs(layoutSplits.leftRowPct - 31) > 0.5 ||
      Math.abs(layoutSplits.rightRowPct - 31) > 0.5;
    return Boolean(maximizedPanel) || anyHidden || splitChanged;
  }, [visiblePanels, layoutSplits, maximizedPanel]);

  const resetAllPanels = useCallback(() => {
    setVisiblePanels({
      problem: true,
      gtkl: true,
      canvas: true,
      solution: true
    });
    setMaximizedPanel(null);
    const defaultSplits = { centerColPct: 50, leftRowPct: 31, rightRowPct: 31 };
    setLayoutSplits(defaultSplits);
    localStorage.setItem('toan_hinh_layout_splits', JSON.stringify(defaultSplits));
  }, []);

  useEffect(() => {
    const handleKeyDown = (e) => {
      if (e.key === 'Escape' && maximizedPanel) {
        setMaximizedPanel(null);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [maximizedPanel]);

  const scaleClasses = useMemo(() => {
    if (fontScale === 'normal') {
      return {
        sectionHeader: 'text-xs',
        subtitleText: 'text-[13px] sm:text-[14px] leading-snug',
        controlText: 'text-xs'
      };
    }
    if (fontScale === 'xlarge') {
      return {
        sectionHeader: 'text-xs sm:text-[13.5px]',
        subtitleText: 'text-[14.5px] sm:text-[16px] leading-snug',
        controlText: 'text-xs sm:text-[13px]'
      };
    }
    return {
      sectionHeader: 'text-xs sm:text-[13px]',
      subtitleText: 'text-[13.5px] sm:text-[15px] leading-snug',
      controlText: 'text-xs'
    };
  }, [fontScale]);

  const [apiKey, setApiKey] = useState(() => localStorage.getItem(API_KEY_STORAGE) || '');
  const [ghConfig, setGhConfig] = useState(() => loadSavedGithubConfig());
  const [ghTestStatus, setGhTestStatus] = useState('');

  const audioRef = useRef(null);
  const progressBarRef = useRef(null);
  const isScrubbingRef = useRef(false);
  const seekLockUntilRef = useRef(0);
  const ownedBlobUrlRef = useRef('');
  const zipInputRef = useRef(null);
  const solutionScrollRef = useRef(null);
  const activeStepRef = useRef(null);

  const drawingSteps = lesson?.drawingSteps || [];
  const solutionSteps = lesson?.solutionSteps || [];
  const totalDrawSteps = drawingSteps.length;
  const totalSolveSteps = solutionSteps.length;
  const totalTimelineSteps = Math.max(1, totalDrawSteps + totalSolveSteps);

  // Nạp âm thanh tĩnh thành Blob URL trong RAM để tua (seek) tức thì, không bao giờ nhảy về 0:00
  useEffect(() => {
    let cancelled = false;

    if (ownedBlobUrlRef.current) {
      URL.revokeObjectURL(ownedBlobUrlRef.current);
      ownedBlobUrlRef.current = '';
    }

    if (!audioUrl) {
      setResolvedAudioUrl('');
      return;
    }

    if (audioUrl.startsWith('blob:') || audioUrl.startsWith('data:')) {
      setResolvedAudioUrl(audioUrl);
      return;
    }

    setResolvedAudioUrl(audioUrl);
    fetch(audioUrl)
      .then((res) => (res.ok ? res.blob() : null))
      .then((blob) => {
        if (cancelled || !blob) return;
        const localBlobUrl = URL.createObjectURL(blob);
        ownedBlobUrlRef.current = localBlobUrl;
        setResolvedAudioUrl(localBlobUrl);
      })
      .catch(() => {});

    return () => {
      cancelled = true;
    };
  }, [audioUrl]);

  useEffect(() => {
    return () => {
      if (ownedBlobUrlRef.current) {
        URL.revokeObjectURL(ownedBlobUrlRef.current);
        ownedBlobUrlRef.current = '';
      }
    };
  }, []);

  useEffect(() => {
    let mounted = true;
    fetchLessonsCatalog().then(async (list) => {
      if (!mounted) return;
      const merged = list.length > 0 ? list : Array.isArray(savedSamples) ? savedSamples : [];
      setCatalog(merged);
      if (merged.length > 0 && merged[0].path) {
        try {
          const firstDetail = await fetchLessonDetail(merged[0]);
          if (mounted) {
            applyLoadedLesson(firstDetail);
          }
        } catch {
          // Giữ bài mặc định nếu chạy offline
        }
      }
    });
    return () => {
      mounted = false;
    };
  }, []);

  const applyLoadedLesson = (newLesson, customAudioBlobUrl = '') => {
    setIsPlaying(false);
    setAudioCurrentSec(0);
    setAudioDurationSec(0);
    seekLockUntilRef.current = 0;
    if (audioRef.current) {
      audioRef.current.pause();
      audioRef.current.currentTime = 0;
    }

    setLesson(newLesson);
    const dCount = (newLesson.drawingSteps || []).length;
    const sCount = (newLesson.solutionSteps || []).length;
    setMode(dCount > 0 ? 'draw' : 'solve');
    setDrawStepIdx(0);
    setSolveStepIdx(dCount === 0 && sCount > 0 ? 0 : -1);
    setDrawProgress(1);
    setShowAllSolution(false);

    if (customAudioBlobUrl) {
      setAudioUrl(customAudioBlobUrl);
    } else if (newLesson.hasStaticAudio && newLesson.audioBasePath && newLesson.audioFile) {
      setAudioUrl(`${newLesson.audioBasePath}/${newLesson.audioFile}?t=${Date.now()}`);
    } else {
      setAudioUrl('');
    }
  };

  const syncVisualStateToTime = useCallback(
    (targetSec, durationOverride) => {
      const dur =
        Number.isFinite(durationOverride) && durationOverride > 0
          ? durationOverride
          : audioDurationSec;
      const st = resolveVisualStateAtTime(lesson, targetSec, dur);
      setMode(st.mode);
      setDrawStepIdx(st.drawIdx);
      setSolveStepIdx(st.solveIdx);
      setDrawProgress(st.drawProg);
    },
    [lesson, audioDurationSec]
  );

  const handleSelectCatalogItem = async (item) => {
    setShowCatalogModal(false);
    try {
      if (item.path) {
        const detail = await fetchLessonDetail(item);
        applyLoadedLesson(detail);
      } else {
        applyLoadedLesson(item);
      }
    } catch (err) {
      alert(err.message || 'Không tải được bài học.');
    }
  };

  const handleImportZipFile = async (e) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    try {
      await loadExternalScript(JSZIP_CDN);
      const zip = await window.JSZip.loadAsync(file);

      let jsonEntry = null;
      let audioEntry = null;
      zip.forEach((relPath, entry) => {
        if (!entry.dir && relPath.endsWith('data.json')) jsonEntry = entry;
        if (!entry.dir && (relPath.endsWith('.mp3') || relPath.endsWith('.wav'))) audioEntry = entry;
      });

      if (!jsonEntry) {
        throw new Error('Không tìm thấy tệp data.json bên trong gói .zip.');
      }

      const jsonText = await jsonEntry.async('string');
      const parsedLesson = JSON.parse(jsonText);

      let blobUrl = '';
      if (audioEntry) {
        const audioBlob = await audioEntry.async('blob');
        blobUrl = URL.createObjectURL(audioBlob);
        parsedLesson.hasStaticAudio = true;
      }

      applyLoadedLesson(parsedLesson, blobUrl);
    } catch (err) {
      alert(err.message || 'Không đọc được gói bài giảng .zip.');
    }
  };

  useEffect(() => {
    const audio = audioRef.current;
    if (!audio) return;
    audio.playbackRate = playbackRate;
    audio.muted = isMuted;
    audio.volume = volume;
  }, [playbackRate, isMuted, volume, resolvedAudioUrl]);

  useEffect(() => {
    const audio = audioRef.current;
    if (!audio || !resolvedAudioUrl) return;

    const onLoadedMetadata = () => {
      if (Number.isFinite(audio.duration) && audio.duration > 0) {
        setAudioDurationSec(audio.duration);
        // Nếu người dùng đã tua trước khi metadata tải xong, khôi phục đúng vị trí đã chọn
        if (audioCurrentSec > 0.05 && Math.abs(audio.currentTime - audioCurrentSec) > 0.25) {
          audio.currentTime = Math.min(audio.duration - 0.05, audioCurrentSec);
        }
      }
    };

    const onTimeUpdate = () => {
      if (isScrubbingRef.current || audio.seeking) return;
      if (performance.now() < seekLockUntilRef.current) return;

      const t = audio.currentTime;
      const dur = Number.isFinite(audio.duration) && audio.duration > 0 ? audio.duration : audioDurationSec;
      setAudioCurrentSec(t);
      if (dur > 0 && dur !== audioDurationSec) {
        setAudioDurationSec(dur);
      }
      syncVisualStateToTime(t, dur);
    };

    const onEnded = () => {
      setIsPlaying(false);
      setMode(totalSolveSteps > 0 ? 'solve' : 'draw');
      setDrawProgress(1);
      if (totalSolveSteps > 0) setSolveStepIdx(totalSolveSteps - 1);
    };

    audio.addEventListener('loadedmetadata', onLoadedMetadata);
    audio.addEventListener('timeupdate', onTimeUpdate);
    audio.addEventListener('ended', onEnded);
    return () => {
      audio.removeEventListener('loadedmetadata', onLoadedMetadata);
      audio.removeEventListener('timeupdate', onTimeUpdate);
      audio.removeEventListener('ended', onEnded);
    };
  }, [resolvedAudioUrl, audioDurationSec, audioCurrentSec, totalSolveSteps, syncVisualStateToTime]);

  useEffect(() => {
    if (!isPlaying || resolvedAudioUrl) return;

    const intervalMs = 60;
    const stepDurationMs = 2600 / playbackRate;
    let elapsed = 0;

    const timer = setInterval(() => {
      elapsed += intervalMs;
      if (mode === 'draw') {
        const prog = Math.min(1, elapsed / (stepDurationMs * 0.7));
        setDrawProgress(prog);
        if (elapsed >= stepDurationMs) {
          elapsed = 0;
          if (drawStepIdx + 1 < totalDrawSteps) {
            setDrawStepIdx((i) => i + 1);
            setDrawProgress(0.05);
          } else if (totalSolveSteps > 0) {
            setMode('solve');
            setSolveStepIdx(0);
            setDrawProgress(1);
          } else {
            setIsPlaying(false);
          }
        }
      } else {
        if (elapsed >= stepDurationMs) {
          elapsed = 0;
          if (solveStepIdx + 1 < totalSolveSteps) {
            setSolveStepIdx((i) => i + 1);
          } else {
            setIsPlaying(false);
          }
        }
      }
    }, intervalMs);

    return () => clearInterval(timer);
  }, [isPlaying, resolvedAudioUrl, mode, drawStepIdx, solveStepIdx, totalDrawSteps, totalSolveSteps, playbackRate]);

  // Tự động cuộn khung Lời giải theo bước đang thuyết minh
  useEffect(() => {
    if (mode !== 'solve' || solveStepIdx < 0) return;
    const container = solutionScrollRef.current;
    const activeEl = activeStepRef.current;
    if (!container) return;

    if (showAllSolution && activeEl) {
      activeEl.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    } else {
      container.scrollTo({
        top: container.scrollHeight,
        behavior: 'smooth'
      });
    }
  }, [mode, solveStepIdx, showAllSolution]);

  const seekToSecond = useCallback(
    (targetSec) => {
      const audio = audioRef.current;
      const dur =
        audio && Number.isFinite(audio.duration) && audio.duration > 0
          ? audio.duration
          : audioDurationSec;

      if (dur > 0) {
        const clampedSec = Math.max(0, Math.min(Math.max(0, dur - 0.05), targetSec));
        seekLockUntilRef.current = performance.now() + 350;
        setAudioCurrentSec(clampedSec);
        syncVisualStateToTime(clampedSec, dur);
        if (audio && resolvedAudioUrl && audio.readyState >= 1) {
          try {
            audio.currentTime = clampedSec;
          } catch {
            // Sẽ tự đồng bộ trong onLoadedMetadata
          }
        }
      }
    },
    [audioDurationSec, resolvedAudioUrl, syncVisualStateToTime]
  );

  const jumpToGlobalStep = (globalIdx) => {
    const clamped = Math.max(0, Math.min(totalTimelineSteps - 1, globalIdx));
    if (clamped < totalDrawSteps) {
      setMode('draw');
      setDrawStepIdx(clamped);
      setSolveStepIdx(-1);
      setDrawProgress(1);
    } else {
      setMode('solve');
      setDrawStepIdx(Math.max(0, totalDrawSteps - 1));
      setDrawProgress(1);
      setSolveStepIdx(clamped - totalDrawSteps);
    }

    const dur =
      audioRef.current && Number.isFinite(audioRef.current.duration) && audioRef.current.duration > 0
        ? audioRef.current.duration
        : audioDurationSec;
    const effectiveTimeline = buildEffectiveTimeline(lesson, dur);
    const entry = effectiveTimeline.find((item) => item.stepIndex === clamped);
    if (resolvedAudioUrl && entry) {
      seekToSecond(entry.startSec);
    }
  };

  const handleTogglePlay = () => {
    if (isPlaying) {
      setIsPlaying(false);
      if (audioRef.current) audioRef.current.pause();
      return;
    }

    if (audioRef.current && resolvedAudioUrl) {
      const audio = audioRef.current;
      const dur = Number.isFinite(audio.duration) && audio.duration > 0 ? audio.duration : audioDurationSec;
      // Nếu đã chạy hết bài thì phát lại từ đầu, ngược lại phát tiếp ngay tại vị trí vừa tua
      if (dur > 0 && audioCurrentSec >= dur - 0.12) {
        seekToSecond(0);
      } else if (Math.abs(audio.currentTime - audioCurrentSec) > 0.2) {
        try {
          audio.currentTime = audioCurrentSec;
        } catch {}
      }
      setIsPlaying(true);
      audio.play().catch(() => {
        setIsPlaying(false);
      });
      return;
    }

    setIsPlaying(true);
  };

  const handleReset = () => {
    setIsPlaying(false);
    seekLockUntilRef.current = performance.now() + 300;
    setAudioCurrentSec(0);
    if (audioRef.current) {
      audioRef.current.pause();
      try {
        audioRef.current.currentTime = 0;
      } catch {}
    }
    setMode(totalDrawSteps > 0 ? 'draw' : 'solve');
    setDrawStepIdx(0);
    setSolveStepIdx(totalDrawSteps === 0 && totalSolveSteps > 0 ? 0 : -1);
    setDrawProgress(1);
  };

  const currentGlobalStep =
    mode === 'draw' ? drawStepIdx : totalDrawSteps + Math.max(0, solveStepIdx);

  const handlePrevStep = () => jumpToGlobalStep(currentGlobalStep - 1);
  const handleNextStep = () => jumpToGlobalStep(currentGlobalStep + 1);

  const scrubToClientX = useCallback(
    (clientX) => {
      const bar = progressBarRef.current;
      if (!bar) return;
      const rect = bar.getBoundingClientRect();
      const ratio = Math.max(0, Math.min(1, (clientX - rect.left) / Math.max(1, rect.width)));

      const dur =
        audioRef.current && Number.isFinite(audioRef.current.duration) && audioRef.current.duration > 0
          ? audioRef.current.duration
          : audioDurationSec;

      if (resolvedAudioUrl && dur > 0) {
        seekToSecond(ratio * dur);
        return;
      }

      const targetStep = Math.min(totalTimelineSteps - 1, Math.floor(ratio * totalTimelineSteps));
      jumpToGlobalStep(targetStep);
    },
    [audioDurationSec, resolvedAudioUrl, seekToSecond, totalTimelineSteps]
  );

  const handleProgressPointerDown = (e) => {
    e.preventDefault();
    isScrubbingRef.current = true;
    setIsScrubbing(true);
    e.currentTarget.setPointerCapture?.(e.pointerId);
    scrubToClientX(e.clientX);
  };

  const handleProgressPointerMove = (e) => {
    if (!isScrubbingRef.current) return;
    scrubToClientX(e.clientX);
  };

  const handleProgressPointerUp = (e) => {
    if (!isScrubbingRef.current) return;
    scrubToClientX(e.clientX);
    isScrubbingRef.current = false;
    setIsScrubbing(false);
  };

  const runExportLectureVideo = async () => {
    setShowVideoConfirmModal(false);

    if (isPlaying) {
      setIsPlaying(false);
      if (audioRef.current) audioRef.current.pause();
    }

    const controller = new AbortController();
    videoAbortRef.current = controller;
    setIsExportingVideo(true);
    setVideoProgressPct(0);

    try {
      await exportLectureVideo({
        lesson,
        audioUrl: resolvedAudioUrl || audioUrl,
        playbackRate,
        audioDurationSec,
        layoutSplits,
        visiblePanels,
        maximizedPanel,
        panelFontSizes,
        canvasView: canvasViewRef.current,
        showAllSolution,
        onProgress: setVideoProgressPct,
        signal: controller.signal
      });
    } catch (err) {
      if (err.message !== 'ABORTED') {
        alert(err.message || 'Không xuất được video bài giảng.');
      }
    } finally {
      setIsExportingVideo(false);
      setVideoProgressPct(0);
    }
  };

  const handleExportVideo = () => {
    if (isExportingVideo) {
      videoAbortRef.current?.abort();
      return;
    }
    setShowVideoConfirmModal(true);
  };

  const activeStepConfig =
    mode === 'draw'
      ? drawingSteps[drawStepIdx] || null
      : solutionSteps[solveStepIdx] || null;

  const activeSubtitleText = useMemo(() => {
    if (mode === 'draw') {
      const st = drawingSteps[drawStepIdx];
      return st?.voiceExplanation || st?.caption || 'Đang dựng hình theo yêu cầu đề bài...';
    }
    const st = solutionSteps[solveStepIdx];
    return st?.voiceExplanation || st?.lineText || 'Bấm "Tự động giảng" để bắt đầu bài giảng.';
  }, [mode, drawStepIdx, solveStepIdx, drawingSteps, solutionSteps]);

  const visibleSolutionSteps = useMemo(() => {
    if (showAllSolution) return solutionSteps;
    if (mode === 'draw') return [];
    return solutionSteps.slice(0, Math.max(0, solveStepIdx + 1));
  }, [solutionSteps, showAllSolution, mode, solveStepIdx]);

  const progressPercent = useMemo(() => {
    if (resolvedAudioUrl && audioDurationSec > 0) {
      return Math.min(100, Math.max(0, (audioCurrentSec / audioDurationSec) * 100));
    }
    const subProg = mode === 'draw' ? drawProgress : 1;
    return Math.min(100, Math.max(0, ((currentGlobalStep + subProg) / totalTimelineSteps) * 100));
  }, [resolvedAudioUrl, audioDurationSec, audioCurrentSec, mode, drawProgress, currentGlobalStep, totalTimelineSteps]);

  return (
    <div className="flex min-h-screen flex-col bg-[#0b1120] text-slate-100 lg:h-screen lg:overflow-hidden">
      {resolvedAudioUrl && <audio ref={audioRef} src={resolvedAudioUrl} preload="auto" />}

      {/* Header gọn trên cùng */}
      <header className="shrink-0 border-b border-slate-800/90 bg-[#0f172a] px-3 py-2 sm:px-4">
        <div className="mx-auto flex max-w-[1680px] flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2.5">
            <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-gradient-to-br from-emerald-500 to-teal-600 font-bold text-slate-950 shadow">
              △
            </div>
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h1 className="text-sm font-bold tracking-tight text-white sm:text-[15px]">
                  Giải & Vẽ Hình Toán Hình Học THCS
                </h1>
                <span className="rounded bg-emerald-500/15 px-2 py-0.5 text-[11px] font-bold text-emerald-400">
                  {lesson.grade}
                </span>
                <span className="hidden text-xs text-slate-400 md:inline">• {lesson.topic}</span>
              </div>
              <p className="text-[11px] font-medium text-slate-300 line-clamp-1">{lesson.title}</p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            {/* Nút con mắt khôi phục nhanh các ô đang ẩn (chỉ hiện khi có ô bị ẩn, không tốn thêm dòng) */}
            {[
              { key: 'problem', label: 'Đề' },
              { key: 'gtkl', label: 'GT-KL' },
              { key: 'canvas', label: 'Hình' },
              { key: 'solution', label: 'Lời giải' }
            ]
              .filter((item) => !visiblePanels[item.key])
              .map((item) => (
                <button
                  key={item.key}
                  type="button"
                  onClick={() => togglePanelVisibility(item.key)}
                  title={`Bấm để hiện lại ô ${item.label}`}
                  className="flex items-center gap-1 rounded-lg border border-amber-500/60 bg-amber-500/15 px-2 py-1 text-xs font-semibold text-amber-200 transition hover:bg-amber-500/25"
                >
                  <EyeOff className="h-3.5 w-3.5 text-amber-400" />
                  <span>{item.label}</span>
                </button>
              ))}

            {isLayoutCustomized && (
              <button
                type="button"
                onClick={resetAllPanels}
                title="Hiện đủ 4 ô & đặt lại tỷ lệ chia khung mặc định"
                className="flex items-center gap-1 rounded-lg border border-emerald-500/50 bg-emerald-500/15 px-2 py-1 text-xs font-semibold text-emerald-200 transition hover:bg-emerald-500/25"
              >
                <LayoutGrid className="h-3.5 w-3.5 text-emerald-400" />
                <span className="hidden sm:inline">4 ô chuẩn</span>
              </button>
            )}

            {/* Bộ chọn cỡ chữ nhanh cho Tivi & Điện thoại */}
            <div
              className="flex items-center rounded-lg border border-slate-700 bg-slate-800/90 p-0.5 text-xs"
              title="Điều chỉnh cỡ chữ hiển thị trên Tivi / Điện thoại"
            >
              <button
                type="button"
                onClick={() => changeFontScale('normal')}
                className={`rounded-md px-2 py-1 font-semibold transition ${
                  fontScale === 'normal'
                    ? 'bg-emerald-600 text-white'
                    : 'text-slate-300 hover:text-white'
                }`}
              >
                A-
              </button>
              <button
                type="button"
                onClick={() => changeFontScale('large')}
                className={`rounded-md px-2.5 py-1 font-bold transition ${
                  fontScale === 'large'
                    ? 'bg-emerald-600 text-white'
                    : 'text-slate-300 hover:text-white'
                }`}
              >
                A (TV)
              </button>
              <button
                type="button"
                onClick={() => changeFontScale('xlarge')}
                className={`rounded-md px-2 py-1 font-bold transition ${
                  fontScale === 'xlarge'
                    ? 'bg-emerald-600 text-white'
                    : 'text-slate-300 hover:text-white'
                }`}
              >
                A+
              </button>
            </div>

            <button
              type="button"
              onClick={() => setShowCatalogModal(true)}
              className={`flex items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-800/90 px-2.5 py-1.5 font-medium text-slate-100 transition hover:border-emerald-500/50 hover:bg-slate-800 ${scaleClasses.controlText}`}
            >
              <BookOpen className="h-4 w-4 text-emerald-400" />
              <span>Bài mẫu ({catalog.length})</span>
            </button>

            <button
              type="button"
              onClick={() => zipInputRef.current?.click()}
              className={`flex items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-800/90 px-2.5 py-1.5 font-medium text-slate-100 transition hover:border-sky-500/50 hover:bg-slate-800 ${scaleClasses.controlText}`}
            >
              <FolderArchive className="h-4 w-4 text-sky-400" />
              <span>Tải gói bài (.zip)</span>
            </button>
            <input
              ref={zipInputRef}
              type="file"
              accept=".zip"
              onChange={handleImportZipFile}
              className="hidden"
            />

            <button
              type="button"
              onClick={() => setShowStudioDrawer(true)}
              className={`flex items-center gap-1.5 rounded-lg bg-indigo-600 px-3 py-1.5 font-semibold text-white shadow-sm transition hover:bg-indigo-500 ${scaleClasses.controlText}`}
            >
              <Sparkles className="h-4 w-4" />
              <span>Soạn bài / AI</span>
            </button>

            <button
              type="button"
              onClick={() => setShowSettingsModal(true)}
              title="Cài đặt API Key & GitHub"
              className="rounded-lg border border-slate-700 bg-slate-800/90 p-1.5 text-slate-300 transition hover:bg-slate-800 hover:text-white"
            >
              <Settings className="h-4 w-4" />
            </button>
          </div>
        </div>
      </header>

      {/* Khung chính 4 ô linh hoạt 2 chiều (kéo giãn ngang/dọc tự do, chỉnh cỡ chữ riêng từng ô, nút mắt ẩn/hiện ngay trên mỗi ô) */}
      <main
        ref={mainGridRef}
        className={`mx-auto flex w-full max-w-[1680px] flex-1 flex-col p-1.5 sm:px-3 sm:py-1.5 lg:min-h-0 ${
          activeSplitter ? 'select-none' : ''
        }`}
      >
        {/* Chế độ phóng to toàn khung 1 ô bất kỳ */}
        {maximizedPanel === 'problem' && (
          <section className="flex min-h-[340px] flex-1 flex-col overflow-hidden rounded-xl border border-sky-500/50 bg-[#0f172a] shadow-lg lg:min-h-0">
            <div className="flex shrink-0 items-center justify-between gap-2 border-b border-slate-800/90 bg-slate-900/80 px-3 py-1">
              <div className={`flex items-center gap-1.5 font-bold uppercase tracking-wide text-sky-400 ${scaleClasses.sectionHeader}`}>
                <FileText className="h-3.5 w-3.5" />
                <span>Đề bài (Phóng to)</span>
              </div>
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={() => updatePanelFont('problem', -1.5)}
                  title="Thu nhỏ cỡ chữ ô Đề bài"
                  className="rounded px-1.5 py-0.5 text-[11px] font-bold text-slate-200 transition hover:bg-slate-800"
                >
                  A-
                </button>
                <span className="font-mono text-[11px] text-slate-400">{Math.round(panelFontSizes.problem)}px</span>
                <button
                  type="button"
                  onClick={() => updatePanelFont('problem', 1.5)}
                  title="Phóng to cỡ chữ ô Đề bài"
                  className="rounded px-1.5 py-0.5 text-[11px] font-bold text-slate-200 transition hover:bg-slate-800"
                >
                  A+
                </button>
                <div className="mx-0.5 h-3.5 w-px bg-slate-700" />
                <button
                  type="button"
                  onClick={() => togglePanelMaximize('problem')}
                  title="Thu nhỏ về bố cục chia ô"
                  className="flex items-center gap-1 rounded border border-amber-500/50 bg-amber-500/20 px-2 py-0.5 text-xs font-semibold text-amber-200 transition hover:bg-amber-500/30"
                >
                  <Minimize2 className="h-3.5 w-3.5" />
                  <span>Thu nhỏ</span>
                </button>
                <button
                  type="button"
                  onClick={() => hideSinglePanel('problem')}
                  title="Ẩn ô Đề bài"
                  className="rounded p-1 text-sky-300 transition hover:bg-slate-800 hover:text-white"
                >
                  <Eye className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>
            <div
              style={{ fontSize: `${panelFontSizes.problem}px`, lineHeight: 1.55 }}
              className="flex-1 overflow-y-auto px-4 py-3 text-slate-50"
            >
              <MathText text={lesson.problemText} blockEquations={false} />
            </div>
          </section>
        )}

        {maximizedPanel === 'gtkl' && (
          <section className="flex min-h-[340px] flex-1 flex-col overflow-hidden rounded-xl border border-emerald-500/50 bg-[#0f172a] shadow-lg lg:min-h-0">
            <div className="flex shrink-0 items-center justify-between gap-2 border-b border-slate-800/90 bg-slate-900/80 px-3 py-1">
              <div className={`flex items-center gap-1.5 font-bold uppercase tracking-wide text-emerald-400 ${scaleClasses.sectionHeader}`}>
                <Scale className="h-3.5 w-3.5" />
                <span>GT - KL (Phóng to)</span>
              </div>
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={() => updatePanelFont('gtkl', -1.5)}
                  title="Thu nhỏ cỡ chữ ô GT - KL"
                  className="rounded px-1.5 py-0.5 text-[11px] font-bold text-slate-200 transition hover:bg-slate-800"
                >
                  A-
                </button>
                <span className="font-mono text-[11px] text-slate-400">{Math.round(panelFontSizes.gtkl)}px</span>
                <button
                  type="button"
                  onClick={() => updatePanelFont('gtkl', 1.5)}
                  title="Phóng to cỡ chữ ô GT - KL"
                  className="rounded px-1.5 py-0.5 text-[11px] font-bold text-slate-200 transition hover:bg-slate-800"
                >
                  A+
                </button>
                <div className="mx-0.5 h-3.5 w-px bg-slate-700" />
                <button
                  type="button"
                  onClick={() => togglePanelMaximize('gtkl')}
                  title="Thu nhỏ về bố cục chia ô"
                  className="flex items-center gap-1 rounded border border-amber-500/50 bg-amber-500/20 px-2 py-0.5 text-xs font-semibold text-amber-200 transition hover:bg-amber-500/30"
                >
                  <Minimize2 className="h-3.5 w-3.5" />
                  <span>Thu nhỏ</span>
                </button>
                <button
                  type="button"
                  onClick={() => hideSinglePanel('gtkl')}
                  title="Ẩn ô GT - KL"
                  className="rounded p-1 text-emerald-300 transition hover:bg-slate-800 hover:text-white"
                >
                  <Eye className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>
            <div
              style={{ fontSize: `${panelFontSizes.gtkl}px`, lineHeight: 1.5 }}
              className="grid flex-1 grid-cols-1 gap-4 overflow-y-auto px-4 py-3 sm:grid-cols-2"
            >
              <div className="border-b border-slate-800/70 pb-2 sm:border-b-0 sm:border-r sm:pb-0 sm:pr-4">
                <div className="font-bold text-sky-400">Giả thiết (GT):</div>
                <ul className="mt-1 list-disc space-y-1 pl-5 text-slate-50">
                  {(lesson.given || []).map((g, idx) => (
                    <li key={idx}>
                      <MathText text={g} blockEquations={false} />
                    </li>
                  ))}
                </ul>
              </div>
              <div className="sm:pl-2">
                <div className="font-bold text-emerald-400">Kết luận (KL):</div>
                <ul className="mt-1 list-disc space-y-1 pl-5 text-slate-50">
                  {(lesson.prove || []).map((p, idx) => (
                    <li key={idx}>
                      <MathText text={p} blockEquations={false} />
                    </li>
                  ))}
                </ul>
              </div>
            </div>
          </section>
        )}

        {maximizedPanel === 'canvas' && (
          <section className="flex min-h-[360px] flex-1 flex-col overflow-hidden rounded-xl border border-amber-500/50 bg-[#0f172a] shadow-lg lg:min-h-0">
            <GeometryCanvas
              geometry={lesson.geometry}
              mode={mode}
              activeDrawStep={drawStepIdx}
              activeSolveStep={solveStepIdx}
              activeStepConfig={activeStepConfig}
              drawProgress={drawProgress}
              isMaximized={true}
              onToggleMaximize={() => togglePanelMaximize('canvas')}
              onHidePanel={() => hideSinglePanel('canvas')}
              labelFontScale={panelFontSizes.canvasLabel}
              onDecreaseLabelScale={() => updatePanelFont('canvasLabel', -0.1)}
              onIncreaseLabelScale={() => updatePanelFont('canvasLabel', 0.1)}
              viewStateRef={canvasViewRef}
            />
          </section>
        )}

        {maximizedPanel === 'solution' && (
          <section className="flex min-h-[360px] flex-1 flex-col overflow-hidden rounded-xl border border-indigo-500/50 bg-[#0f172a] shadow-lg lg:min-h-0">
            <div className="flex shrink-0 items-center justify-between gap-2 border-b border-slate-800/90 bg-slate-900/80 px-3 py-1">
              <div className="flex items-center gap-1.5">
                <ListChecks className="h-3.5 w-3.5 text-emerald-400" />
                <h2 className={`font-bold uppercase tracking-wide text-white ${scaleClasses.sectionHeader}`}>
                  Lời giải chi tiết (Phóng to)
                </h2>
              </div>

              <div className="flex items-center gap-1">
                <span className="mr-1 text-xs font-semibold text-slate-300">
                  {showAllSolution
                    ? `${totalSolveSteps}/${totalSolveSteps}`
                    : `${mode === 'solve' ? Math.max(0, solveStepIdx + 1) : 0}/${totalSolveSteps}`}
                </span>
                <button
                  type="button"
                  onClick={() => {
                    const nextShowAll = !showAllSolution;
                    setShowAllSolution(nextShowAll);
                    if (nextShowAll) {
                      setMode('solve');
                      setDrawProgress(1);
                      if (totalSolveSteps > 0 && solveStepIdx < 0) {
                        setSolveStepIdx(totalSolveSteps - 1);
                      }
                    }
                  }}
                  className="flex items-center gap-1 rounded border border-slate-700 bg-slate-800 px-2 py-0.5 text-xs font-semibold text-slate-100 transition hover:bg-slate-700"
                >
                  <span>{showAllSolution ? 'Từng bước' : 'Hiện tất cả'}</span>
                </button>
                <div className="mx-0.5 h-3.5 w-px bg-slate-700" />
                <button
                  type="button"
                  onClick={() => updatePanelFont('solution', -1.5)}
                  title="Thu nhỏ cỡ chữ ô Lời giải"
                  className="rounded px-1.5 py-0.5 text-[11px] font-bold text-slate-200 transition hover:bg-slate-800"
                >
                  A-
                </button>
                <span className="font-mono text-[11px] text-slate-400">{Math.round(panelFontSizes.solution)}px</span>
                <button
                  type="button"
                  onClick={() => updatePanelFont('solution', 1.5)}
                  title="Phóng to cỡ chữ ô Lời giải"
                  className="rounded px-1.5 py-0.5 text-[11px] font-bold text-slate-200 transition hover:bg-slate-800"
                >
                  A+
                </button>
                <div className="mx-0.5 h-3.5 w-px bg-slate-700" />
                <button
                  type="button"
                  onClick={() => togglePanelMaximize('solution')}
                  title="Thu nhỏ về bố cục chia ô"
                  className="flex items-center gap-1 rounded border border-amber-500/50 bg-amber-500/20 px-2 py-0.5 text-xs font-semibold text-amber-200 transition hover:bg-amber-500/30"
                >
                  <Minimize2 className="h-3.5 w-3.5" />
                  <span>Thu nhỏ</span>
                </button>
                <button
                  type="button"
                  onClick={() => hideSinglePanel('solution')}
                  title="Ẩn ô Lời giải"
                  className="rounded p-1 text-indigo-300 transition hover:bg-slate-800 hover:text-white"
                >
                  <Eye className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>

            <div
              ref={solutionScrollRef}
              className="flex-1 space-y-2 overflow-y-auto px-4 py-3"
            >
              {visibleSolutionSteps.length === 0 ? (
                <div className="flex h-full min-h-[160px] flex-col items-center justify-center rounded-lg border border-dashed border-slate-800 p-4 text-center">
                  <p style={{ fontSize: `${panelFontSizes.solution}px` }} className="font-semibold text-slate-200">
                    Đang ở giai đoạn dựng hình từng bước
                  </p>
                  <p className="mt-1 max-w-lg text-xs text-slate-400">
                    Bấm "Tự động giảng" để xem dựng hình và lời giải đồng bộ, hoặc bấm "Hiện tất cả".
                  </p>
                </div>
              ) : (
                visibleSolutionSteps.map((step, idx) => {
                  const isActive = mode === 'solve' && solveStepIdx === idx;
                  return (
                    <div
                      key={idx}
                      ref={isActive ? activeStepRef : null}
                      onClick={() => {
                        setMode('solve');
                        setDrawProgress(1);
                        setSolveStepIdx(idx);
                        jumpToGlobalStep(totalDrawSteps + idx);
                      }}
                      className={`cursor-pointer rounded-lg border px-3 py-2 transition ${
                        isActive
                          ? 'border-emerald-500/80 bg-emerald-950/45 text-white shadow-sm'
                          : 'border-transparent bg-slate-900/60 text-slate-100 hover:border-slate-700/80 hover:bg-slate-900'
                      }`}
                    >
                      <div style={{ fontSize: `${panelFontSizes.solution}px`, lineHeight: 1.5 }} className="min-w-0">
                        <MathText text={step.lineText} blockEquations={true} />
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          </section>
        )}

        {/* Chế độ lưới đa ô co giãn 2 chiều (kéo ngang & dọc độc lập từng cột) */}
        {!maximizedPanel && (
          <div className="flex flex-1 flex-col gap-1.5 lg:min-h-0 lg:flex-row lg:gap-0">
            {/* CỘT TRÁI: ĐỀ BÀI | THANH KÉO DỌC | HÌNH VẼ */}
            {(visiblePanels.problem || visiblePanels.canvas) && (
              <div
                ref={leftColRef}
                style={
                  visiblePanels.gtkl || visiblePanels.solution
                    ? { '--center-col-w': `${layoutSplits.centerColPct}%` }
                    : undefined
                }
                className={`flex flex-col gap-1.5 lg:min-h-0 lg:gap-0 ${
                  visiblePanels.gtkl || visiblePanels.solution
                    ? 'lg:w-[var(--center-col-w)] lg:shrink-0'
                    : 'flex-1'
                }`}
              >
                {/* Ô 1: Đề bài */}
                {visiblePanels.problem && (
                  <section
                    style={
                      visiblePanels.canvas
                        ? { '--left-row-h': `${layoutSplits.leftRowPct}%` }
                        : undefined
                    }
                    className={`flex min-h-[110px] flex-col overflow-hidden rounded-xl border border-slate-800 bg-[#0f172a] shadow lg:min-h-0 ${
                      visiblePanels.canvas ? 'lg:h-[var(--left-row-h)] lg:shrink-0' : 'flex-1'
                    }`}
                  >
                    <div className="flex shrink-0 items-center justify-between gap-1 border-b border-slate-800/90 bg-slate-900/70 px-2.5 py-1">
                      <div className={`flex items-center gap-1.5 font-bold uppercase tracking-wide text-sky-400 ${scaleClasses.sectionHeader}`}>
                        <FileText className="h-3.5 w-3.5 shrink-0" />
                        <span>Đề bài</span>
                      </div>
                      <div className="flex items-center gap-0.5">
                        <button
                          type="button"
                          onClick={() => updatePanelFont('problem', -1.5)}
                          title="Thu nhỏ cỡ chữ Đề bài"
                          className="rounded px-1.5 py-0.5 text-[11px] font-bold text-slate-300 transition hover:bg-slate-800 hover:text-white"
                        >
                          A-
                        </button>
                        <button
                          type="button"
                          onClick={() => updatePanelFont('problem', 1.5)}
                          title="Phóng to cỡ chữ Đề bài"
                          className="rounded px-1.5 py-0.5 text-[11px] font-bold text-slate-300 transition hover:bg-slate-800 hover:text-white"
                        >
                          A+
                        </button>
                        <div className="mx-0.5 h-3.5 w-px bg-slate-700/80" />
                        <button
                          type="button"
                          onClick={() => togglePanelMaximize('problem')}
                          title="Phóng to toàn khung ô Đề bài"
                          className="rounded p-1 text-slate-300 transition hover:bg-slate-800 hover:text-white"
                        >
                          <Maximize2 className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => hideSinglePanel('problem')}
                          title="Ẩn ô Đề bài"
                          className="rounded p-1 text-sky-400 transition hover:bg-slate-800 hover:text-white"
                        >
                          <Eye className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </div>
                    <div
                      style={{ fontSize: `${panelFontSizes.problem}px`, lineHeight: 1.5 }}
                      className="flex-1 overflow-y-auto px-3 py-2 text-slate-100"
                    >
                      <MathText text={lesson.problemText} blockEquations={false} />
                    </div>
                  </section>
                )}

                {/* Thanh kéo thay đổi chiều cao riêng giữa Đề bài và Hình vẽ */}
                {visiblePanels.problem && visiblePanels.canvas && (
                  <div
                    role="separator"
                    aria-orientation="horizontal"
                    onPointerDown={(e) => {
                      e.preventDefault();
                      setActiveSplitter('leftRow');
                    }}
                    onDoubleClick={() =>
                      setLayoutSplits((prev) => {
                        const next = { ...prev, leftRowPct: 31 };
                        localStorage.setItem('toan_hinh_layout_splits', JSON.stringify(next));
                        return next;
                      })
                    }
                    title="Kéo lên/xuống để thay đổi chiều cao riêng giữa Đề bài và Hình vẽ (nháy đúp để đặt lại)"
                    className={`group hidden h-2.5 shrink-0 cursor-row-resize touch-none items-center justify-center lg:flex ${
                      activeSplitter === 'leftRow' ? 'bg-sky-500/20' : ''
                    }`}
                  >
                    <div
                      className={`flex h-1.5 w-12 items-center justify-center rounded-full transition ${
                        activeSplitter === 'leftRow'
                          ? 'bg-sky-400 text-slate-950'
                          : 'bg-slate-800 text-slate-500 group-hover:bg-sky-500/70 group-hover:text-white'
                      }`}
                    >
                      <GripHorizontal className="h-3 w-3" />
                    </div>
                  </div>
                )}

                {/* Ô 3: Hình vẽ */}
                {visiblePanels.canvas && (
                  <section className="flex min-h-[280px] min-w-0 flex-1 flex-col overflow-hidden rounded-xl border border-slate-800 bg-[#0f172a] shadow lg:min-h-0">
                    <GeometryCanvas
                      geometry={lesson.geometry}
                      mode={mode}
                      activeDrawStep={drawStepIdx}
                      activeSolveStep={solveStepIdx}
                      activeStepConfig={activeStepConfig}
                      drawProgress={drawProgress}
                      isMaximized={false}
                      onToggleMaximize={() => togglePanelMaximize('canvas')}
                      onHidePanel={() => hideSinglePanel('canvas')}
                      labelFontScale={panelFontSizes.canvasLabel}
                      onDecreaseLabelScale={() => updatePanelFont('canvasLabel', -0.1)}
                      onIncreaseLabelScale={() => updatePanelFont('canvasLabel', 0.1)}
                      viewStateRef={canvasViewRef}
                    />
                  </section>
                )}
              </div>
            )}

            {/* Thanh kéo thay đổi bề ngang giữa Cột trái (Đề bài + Hình vẽ) và Cột phải (GT - KL + Lời giải) */}
            {(visiblePanels.problem || visiblePanels.canvas) && (visiblePanels.gtkl || visiblePanels.solution) && (
              <div
                role="separator"
                aria-orientation="vertical"
                onPointerDown={(e) => {
                  e.preventDefault();
                  setActiveSplitter('centerCol');
                }}
                onDoubleClick={() =>
                  setLayoutSplits((prev) => {
                    const next = { ...prev, centerColPct: 50 };
                    localStorage.setItem('toan_hinh_layout_splits', JSON.stringify(next));
                    return next;
                  })
                }
                title="Kéo trái/phải để phóng to/thu nhỏ Cột trái (Đề bài + Hình vẽ) hoặc Cột phải (GT - KL + Lời giải) — nháy đúp để chia đều 50/50"
                className={`group hidden w-2.5 shrink-0 cursor-col-resize touch-none items-center justify-center lg:flex ${
                  activeSplitter === 'centerCol' ? 'bg-amber-500/20' : ''
                }`}
              >
                <div
                  className={`flex h-12 w-1.5 items-center justify-center rounded-full transition ${
                    activeSplitter === 'centerCol'
                      ? 'bg-amber-400 text-slate-950'
                      : 'bg-slate-800 text-slate-500 group-hover:bg-amber-500/70 group-hover:text-white'
                  }`}
                >
                  <GripVertical className="h-3 w-3" />
                </div>
              </div>
            )}

            {/* CỘT PHẢI: GT - KL | THANH KÉO DỌC | LỜI GIẢI */}
            {(visiblePanels.gtkl || visiblePanels.solution) && (
              <div
                ref={rightColRef}
                className="flex min-h-[320px] min-w-0 flex-1 flex-col gap-1.5 lg:min-h-0 lg:gap-0"
              >
                {/* Ô 2: GT - KL */}
                {visiblePanels.gtkl && (
                  <section
                    style={
                      visiblePanels.solution
                        ? { '--right-row-h': `${layoutSplits.rightRowPct}%` }
                        : undefined
                    }
                    className={`flex min-h-[110px] flex-col overflow-hidden rounded-xl border border-slate-800 bg-[#0f172a] shadow lg:min-h-0 ${
                      visiblePanels.solution ? 'lg:h-[var(--right-row-h)] lg:shrink-0' : 'flex-1'
                    }`}
                  >
                    <div className="flex shrink-0 items-center justify-between gap-1 border-b border-slate-800/90 bg-slate-900/70 px-2.5 py-1">
                      <div className={`flex items-center gap-1.5 font-bold uppercase tracking-wide text-emerald-400 ${scaleClasses.sectionHeader}`}>
                        <Scale className="h-3.5 w-3.5 shrink-0" />
                        <span>GT - KL</span>
                      </div>
                      <div className="flex items-center gap-0.5">
                        <button
                          type="button"
                          onClick={() => updatePanelFont('gtkl', -1.5)}
                          title="Thu nhỏ cỡ chữ GT - KL"
                          className="rounded px-1.5 py-0.5 text-[11px] font-bold text-slate-300 transition hover:bg-slate-800 hover:text-white"
                        >
                          A-
                        </button>
                        <button
                          type="button"
                          onClick={() => updatePanelFont('gtkl', 1.5)}
                          title="Phóng to cỡ chữ GT - KL"
                          className="rounded px-1.5 py-0.5 text-[11px] font-bold text-slate-300 transition hover:bg-slate-800 hover:text-white"
                        >
                          A+
                        </button>
                        <div className="mx-0.5 h-3.5 w-px bg-slate-700/80" />
                        <button
                          type="button"
                          onClick={() => togglePanelMaximize('gtkl')}
                          title="Phóng to toàn khung ô GT - KL"
                          className="rounded p-1 text-slate-300 transition hover:bg-slate-800 hover:text-white"
                        >
                          <Maximize2 className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => hideSinglePanel('gtkl')}
                          title="Ẩn ô GT - KL"
                          className="rounded p-1 text-emerald-400 transition hover:bg-slate-800 hover:text-white"
                        >
                          <Eye className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </div>
                    <div
                      style={{ fontSize: `${panelFontSizes.gtkl}px`, lineHeight: 1.48 }}
                      className="grid flex-1 grid-cols-1 gap-2 overflow-y-auto px-3 py-2 sm:grid-cols-2"
                    >
                      <div className="border-b border-slate-800/70 pb-1.5 sm:border-b-0 sm:border-r sm:pb-0 sm:pr-2.5">
                        <div className="font-bold text-sky-400">Giả thiết (GT):</div>
                        <ul className="mt-1 list-disc space-y-1 pl-4 text-slate-100">
                          {(lesson.given || []).map((g, idx) => (
                            <li key={idx}>
                              <MathText text={g} blockEquations={false} />
                            </li>
                          ))}
                        </ul>
                      </div>
                      <div className="sm:pl-1">
                        <div className="font-bold text-emerald-400">Kết luận (KL):</div>
                        <ul className="mt-1 list-disc space-y-1 pl-4 text-slate-100">
                          {(lesson.prove || []).map((p, idx) => (
                            <li key={idx}>
                              <MathText text={p} blockEquations={false} />
                            </li>
                          ))}
                        </ul>
                      </div>
                    </div>
                  </section>
                )}

                {/* Thanh kéo thay đổi chiều cao riêng giữa GT - KL và Lời giải */}
                {visiblePanels.gtkl && visiblePanels.solution && (
                  <div
                    role="separator"
                    aria-orientation="horizontal"
                    onPointerDown={(e) => {
                      e.preventDefault();
                      setActiveSplitter('rightRow');
                    }}
                    onDoubleClick={() =>
                      setLayoutSplits((prev) => {
                        const next = { ...prev, rightRowPct: 31 };
                        localStorage.setItem('toan_hinh_layout_splits', JSON.stringify(next));
                        return next;
                      })
                    }
                    title="Kéo lên/xuống để thay đổi chiều cao riêng giữa GT - KL và Lời giải (nháy đúp để đặt lại)"
                    className={`group hidden h-2.5 shrink-0 cursor-row-resize touch-none items-center justify-center lg:flex ${
                      activeSplitter === 'rightRow' ? 'bg-emerald-500/20' : ''
                    }`}
                  >
                    <div
                      className={`flex h-1.5 w-12 items-center justify-center rounded-full transition ${
                        activeSplitter === 'rightRow'
                          ? 'bg-emerald-400 text-slate-950'
                          : 'bg-slate-800 text-slate-500 group-hover:bg-emerald-500/70 group-hover:text-white'
                      }`}
                    >
                      <GripHorizontal className="h-3 w-3" />
                    </div>
                  </div>
                )}

                {/* Ô 4: Lời giải */}
                {visiblePanels.solution && (
                  <section className="flex min-h-[280px] min-w-0 flex-1 flex-col overflow-hidden rounded-xl border border-slate-800 bg-[#0f172a] shadow lg:min-h-0">
                    <div className="flex shrink-0 items-center justify-between gap-1 border-b border-slate-800/90 bg-slate-900/70 px-2.5 py-1">
                      <div className="flex items-center gap-1.5">
                        <ListChecks className="h-3.5 w-3.5 shrink-0 text-emerald-400" />
                        <h2 className={`font-bold uppercase tracking-wide text-white ${scaleClasses.sectionHeader}`}>
                          Lời giải
                        </h2>
                      </div>

                      <div className="flex items-center gap-0.5">
                        <span className="mr-1 text-[11px] font-semibold text-slate-300">
                          {showAllSolution
                            ? `${totalSolveSteps}/${totalSolveSteps}`
                            : `${mode === 'solve' ? Math.max(0, solveStepIdx + 1) : 0}/${totalSolveSteps}`}
                        </span>
                        <button
                          type="button"
                          onClick={() => {
                            const nextShowAll = !showAllSolution;
                            setShowAllSolution(nextShowAll);
                            if (nextShowAll) {
                              setMode('solve');
                              setDrawProgress(1);
                              if (totalSolveSteps > 0 && solveStepIdx < 0) {
                                setSolveStepIdx(totalSolveSteps - 1);
                              }
                            }
                          }}
                          className="rounded border border-slate-700 bg-slate-800 px-2 py-0.5 text-[11px] font-semibold text-slate-100 transition hover:bg-slate-700"
                        >
                          {showAllSolution ? 'Từng bước' : 'Hiện tất cả'}
                        </button>
                        <div className="mx-0.5 h-3.5 w-px bg-slate-700/80" />
                        <button
                          type="button"
                          onClick={() => updatePanelFont('solution', -1.5)}
                          title="Thu nhỏ cỡ chữ Lời giải"
                          className="rounded px-1.5 py-0.5 text-[11px] font-bold text-slate-300 transition hover:bg-slate-800 hover:text-white"
                        >
                          A-
                        </button>
                        <button
                          type="button"
                          onClick={() => updatePanelFont('solution', 1.5)}
                          title="Phóng to cỡ chữ Lời giải"
                          className="rounded px-1.5 py-0.5 text-[11px] font-bold text-slate-300 transition hover:bg-slate-800 hover:text-white"
                        >
                          A+
                        </button>
                        <div className="mx-0.5 h-3.5 w-px bg-slate-700/80" />
                        <button
                          type="button"
                          onClick={() => togglePanelMaximize('solution')}
                          title="Phóng to toàn khung ô Lời giải"
                          className="rounded p-1 text-slate-300 transition hover:bg-slate-800 hover:text-white"
                        >
                          <Maximize2 className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => hideSinglePanel('solution')}
                          title="Ẩn ô Lời giải"
                          className="rounded p-1 text-indigo-400 transition hover:bg-slate-800 hover:text-white"
                        >
                          <Eye className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </div>

                    <div
                      ref={solutionScrollRef}
                      className="flex-1 space-y-1.5 overflow-y-auto px-3 py-2"
                    >
                      {visibleSolutionSteps.length === 0 ? (
                        <div className="flex h-full min-h-[160px] flex-col items-center justify-center rounded-lg border border-dashed border-slate-800 p-3 text-center">
                          <p style={{ fontSize: `${panelFontSizes.solution}px` }} className="font-semibold text-slate-200">
                            Đang ở giai đoạn dựng hình từng bước
                          </p>
                          <p className="mt-1 max-w-lg text-xs text-slate-400">
                            Bấm "Tự động giảng" để xem dựng hình và lời giải đồng bộ, hoặc bấm "Hiện tất cả".
                          </p>
                        </div>
                      ) : (
                        visibleSolutionSteps.map((step, idx) => {
                          const isActive = mode === 'solve' && solveStepIdx === idx;
                          return (
                            <div
                              key={idx}
                              ref={isActive ? activeStepRef : null}
                              onClick={() => {
                                setMode('solve');
                                setDrawProgress(1);
                                setSolveStepIdx(idx);
                                jumpToGlobalStep(totalDrawSteps + idx);
                              }}
                              className={`cursor-pointer rounded-lg border px-2.5 py-1.5 transition ${
                                isActive
                                  ? 'border-emerald-500/80 bg-emerald-950/45 text-white shadow-sm'
                                  : 'border-transparent bg-slate-900/60 text-slate-100 hover:border-slate-700/80 hover:bg-slate-900'
                              }`}
                            >
                              <div style={{ fontSize: `${panelFontSizes.solution}px`, lineHeight: 1.48 }} className="min-w-0">
                                <MathText text={step.lineText} blockEquations={true} />
                              </div>
                            </div>
                          );
                        })
                      )}
                    </div>
                  </section>
                )}
              </div>
            )}
          </div>
        )}
      </main>

      {/* Cụm điều khiển gọn nhẹ phía dưới để nhường tối đa diện tích cho 4 ô bài giảng */}
      <footer className="shrink-0 border-t border-slate-800 bg-[#0f172a] px-2.5 py-1 sm:px-3">
        <div className="mx-auto flex max-w-[1680px] flex-col gap-1">
          {/* 1. Dòng Lời thuyết minh thu gọn */}
          <div className="flex items-center gap-1.5 rounded-md border border-slate-800/90 bg-slate-950/85 px-2.5 py-1">
            <MessageSquareQuote className="h-3.5 w-3.5 shrink-0 text-sky-400" />
            <span className="shrink-0 text-[11px] font-bold uppercase tracking-wider text-sky-400">
              Thuyết minh:
            </span>
            <p className={`min-w-0 flex-1 line-clamp-2 text-slate-50 ${scaleClasses.subtitleText}`} title={activeSubtitleText}>
              {activeSubtitleText}
            </p>
          </div>

          {/* 2. Dòng thanh đoạn chạy thu gọn */}
          <div className="flex items-center gap-2">
            <span className="shrink-0 font-mono text-[11px] font-semibold text-slate-300">
              {resolvedAudioUrl && audioDurationSec > 0
                ? formatTimeMMSS(audioCurrentSec)
                : `B${currentGlobalStep + 1}`}
            </span>

            <div
              ref={progressBarRef}
              onPointerDown={handleProgressPointerDown}
              onPointerMove={handleProgressPointerMove}
              onPointerUp={handleProgressPointerUp}
              onPointerCancel={handleProgressPointerUp}
              title="Bấm hoặc kéo để tua nhanh đến vị trí bài giảng"
              className="group relative flex h-2.5 flex-1 cursor-pointer touch-none items-center"
            >
              <div className="relative h-1.5 w-full overflow-hidden rounded-full bg-slate-800">
                <div
                  className={`h-full rounded-full bg-gradient-to-r from-sky-500 to-emerald-400 ${
                    isScrubbing ? '' : 'transition-all duration-100'
                  }`}
                  style={{ width: `${progressPercent}%` }}
                />
                {Array.from({ length: Math.max(0, totalTimelineSteps - 1) }).map((_, i) => {
                  const leftPct = ((i + 1) / totalTimelineSteps) * 100;
                  return (
                    <span
                      key={i}
                      style={{ left: `${leftPct}%` }}
                      className="pointer-events-none absolute top-0 h-full w-[1.5px] bg-slate-950/80"
                    />
                  );
                })}
              </div>

              <span
                style={{ left: `${progressPercent}%` }}
                className={`pointer-events-none absolute h-3 w-3 -translate-x-1/2 rounded-full border border-white bg-emerald-400 shadow transition-opacity ${
                  isScrubbing ? 'scale-110 opacity-100' : 'opacity-0 group-hover:opacity-100'
                }`}
              />
            </div>

            <span className="shrink-0 font-mono text-[11px] font-semibold text-slate-300">
              {resolvedAudioUrl && audioDurationSec > 0
                ? formatTimeMMSS(audioDurationSec)
                : `${totalTimelineSteps}`}
            </span>
          </div>

          {/* 3. Dòng nút điều khiển & Tải video thu gọn */}
          <div className="flex flex-wrap items-center justify-between gap-1.5">
            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={handleReset}
                className="flex items-center gap-1 rounded-md border border-slate-700 bg-slate-800 px-2 py-1 text-xs font-medium text-slate-200 transition hover:bg-slate-700"
              >
                <RotateCcw className="h-3.5 w-3.5" />
                <span>Vẽ lại</span>
              </button>

              <button
                type="button"
                onClick={handlePrevStep}
                disabled={currentGlobalStep <= 0}
                title="Bước trước"
                className="rounded-md border border-slate-700 bg-slate-800 p-1 text-slate-200 transition hover:bg-slate-700 disabled:opacity-40"
              >
                <ChevronLeft className="h-3.5 w-3.5" />
              </button>

              <span className="px-1 text-xs font-semibold text-slate-200">
                Bước {currentGlobalStep + 1}/{totalTimelineSteps}
              </span>

              <button
                type="button"
                onClick={handleNextStep}
                disabled={currentGlobalStep >= totalTimelineSteps - 1}
                title="Bước tiếp theo"
                className="rounded-md border border-slate-700 bg-slate-800 p-1 text-slate-200 transition hover:bg-slate-700 disabled:opacity-40"
              >
                <ChevronRight className="h-3.5 w-3.5" />
              </button>
            </div>

            <div className="flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                onClick={handleTogglePlay}
                className="flex items-center gap-1 rounded-lg bg-emerald-600 px-3 py-1 text-xs font-bold text-white shadow transition hover:bg-emerald-500"
              >
                {isPlaying ? <Pause className="h-3.5 w-3.5" /> : <Play className="h-3.5 w-3.5" />}
                <span>{isPlaying ? 'Tạm dừng' : 'Tự động giảng'}</span>
              </button>

              <div className="flex items-center gap-1 rounded-md border border-slate-700 bg-slate-800 px-2 py-1 text-xs text-slate-200">
                <span className="text-slate-400">Tốc độ:</span>
                <select
                  value={playbackRate}
                  onChange={(e) => setPlaybackRate(Number(e.target.value))}
                  className="bg-transparent font-semibold text-white focus:outline-none"
                >
                  <option value={0.75} className="bg-slate-900">0.75x</option>
                  <option value={1} className="bg-slate-900">1x</option>
                  <option value={1.25} className="bg-slate-900">1.25x</option>
                  <option value={1.5} className="bg-slate-900">1.5x</option>
                </select>
              </div>

              <div className="flex items-center gap-1 rounded-md border border-slate-700 bg-slate-800 px-2 py-1">
                <button
                  type="button"
                  onClick={() => setIsMuted((m) => !m)}
                  title={isMuted ? 'Bật loa' : 'Tắt loa'}
                  className="text-slate-200 hover:text-white"
                >
                  {isMuted || volume === 0 ? (
                    <VolumeX className="h-3.5 w-3.5 text-rose-400" />
                  ) : (
                    <Volume2 className="h-3.5 w-3.5 text-emerald-400" />
                  )}
                </button>
                <input
                  type="range"
                  min={0}
                  max={1}
                  step={0.05}
                  value={isMuted ? 0 : volume}
                  onChange={(e) => {
                    const v = Number(e.target.value);
                    setVolume(v);
                    if (v > 0 && isMuted) setIsMuted(false);
                  }}
                  title="Âm lượng loa"
                  className="h-1 w-14 cursor-pointer accent-emerald-400"
                />
              </div>
            </div>

            <div className="flex items-center">
              <button
                type="button"
                onClick={handleExportVideo}
                className={`flex items-center gap-1 rounded-lg px-2.5 py-1 text-xs font-semibold shadow transition ${
                  isExportingVideo
                    ? 'border border-amber-500/60 bg-amber-950/60 text-amber-200 hover:bg-amber-900/60'
                    : 'border border-sky-500/50 bg-sky-600/20 text-sky-200 hover:bg-sky-600/35 hover:text-white'
                }`}
              >
                <Video className="h-3.5 w-3.5 text-sky-400" />
                <span>
                  {isExportingVideo
                    ? `Đang xuất (${videoProgressPct}%) • Hủy`
                    : 'Tải video'}
                </span>
              </button>
            </div>
          </div>
        </div>
      </footer>

      {/* Modal danh sách bài mẫu */}
      {showCatalogModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-sm">
          <div className="flex max-h-[85vh] w-full max-w-2xl flex-col overflow-hidden rounded-2xl border border-slate-700 bg-[#0f172a] shadow-2xl">
            <div className="flex items-center justify-between border-b border-slate-800 px-5 py-3.5">
              <h3 className="text-sm font-bold text-white">Kho Bài Giảng Mẫu THCS</h3>
              <button
                type="button"
                onClick={() => setShowCatalogModal(false)}
                className="rounded-lg p-1 text-slate-400 hover:bg-slate-800 hover:text-white"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <div className="space-y-2 overflow-y-auto p-4">
              {catalog.length === 0 ? (
                <p className="text-xs text-slate-400">
                  Chưa tải được danh sách từ /lessons/index.json. Thầy có thể bấm "Tải gói bài (.zip)" hoặc dùng bài mặc định hiện tại.
                </p>
              ) : (
                catalog.map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => handleSelectCatalogItem(item)}
                    className="flex w-full items-center justify-between rounded-xl border border-slate-800 bg-slate-900/80 p-3.5 text-left transition hover:border-emerald-500/50 hover:bg-slate-900"
                  >
                    <div>
                      <div className="flex items-center gap-2">
                        <span className="rounded bg-emerald-500/15 px-2 py-0.5 text-[11px] font-bold text-emerald-400">
                          {item.grade}
                        </span>
                        <span className="text-xs text-slate-400">{item.topic}</span>
                      </div>
                      <div className="mt-1 text-sm font-semibold text-white">{item.title}</div>
                    </div>
                    {item.hasStaticAudio && (
                      <span className="shrink-0 rounded-full bg-sky-500/15 px-2.5 py-1 text-[11px] font-medium text-sky-300">
                        Có giọng đọc
                      </span>
                    )}
                  </button>
                ))
              )}
            </div>
          </div>
        </div>
      )}

      {/* Modal Cài đặt API Key & GitHub */}
      {showSettingsModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-sm">
          <div className="w-full max-w-lg rounded-2xl border border-slate-700 bg-[#0f172a] p-5 shadow-2xl">
            <div className="flex items-center justify-between border-b border-slate-800 pb-3">
              <h3 className="text-sm font-bold text-white">Cài đặt Gemini AI & Lưu trữ GitHub</h3>
              <button
                type="button"
                onClick={() => setShowSettingsModal(false)}
                className="rounded-lg p-1 text-slate-400 hover:bg-slate-800 hover:text-white"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="mt-4 space-y-3 text-xs">
              <div>
                <label className="mb-1 block font-semibold text-slate-300">Gemini API Key</label>
                <input
                  type="password"
                  value={apiKey}
                  onChange={(e) => setApiKey(e.target.value)}
                  placeholder="AIzaSy..."
                  className="w-full rounded-xl border border-slate-700 bg-slate-900 px-3 py-2 text-white"
                />
              </div>

              <div className="border-t border-slate-800 pt-3">
                <div className="mb-2 font-semibold text-indigo-300">
                  Cấu hình GitHub (lưu bài giảng trực tiếp lên web)
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <input
                    type="text"
                    value={ghConfig.owner}
                    onChange={(e) => setGhConfig({ ...ghConfig, owner: e.target.value })}
                    placeholder="GitHub Owner (VD: vutronghanh)"
                    className="rounded-xl border border-slate-700 bg-slate-900 px-3 py-2 text-white"
                  />
                  <input
                    type="text"
                    value={ghConfig.repo}
                    onChange={(e) => setGhConfig({ ...ghConfig, repo: e.target.value })}
                    placeholder="Tên Repo (VD: giai-ve-hinh-toan-thcs)"
                    className="rounded-xl border border-slate-700 bg-slate-900 px-3 py-2 text-white"
                  />
                </div>
                <div className="mt-2 grid grid-cols-3 gap-2">
                  <input
                    type="password"
                    value={ghConfig.token}
                    onChange={(e) => setGhConfig({ ...ghConfig, token: e.target.value })}
                    placeholder="GitHub Personal Access Token"
                    className="col-span-2 rounded-xl border border-slate-700 bg-slate-900 px-3 py-2 text-white"
                  />
                  <input
                    type="text"
                    value={ghConfig.branch}
                    onChange={(e) => setGhConfig({ ...ghConfig, branch: e.target.value })}
                    placeholder="Branch (main)"
                    className="rounded-xl border border-slate-700 bg-slate-900 px-3 py-2 text-white"
                  />
                </div>
                {ghTestStatus && (
                  <div className="mt-2 flex items-center gap-1.5 text-emerald-300">
                    <CheckCircle2 className="h-3.5 w-3.5" />
                    <span>{ghTestStatus}</span>
                  </div>
                )}
              </div>

              <div className="flex justify-end gap-2 pt-3">
                <button
                  type="button"
                  onClick={async () => {
                    try {
                      await testGithubConnection(ghConfig);
                      setGhTestStatus('Kết nối GitHub thành công!');
                    } catch (err) {
                      setGhTestStatus(err.message);
                    }
                  }}
                  className="rounded-xl border border-slate-700 bg-slate-800 px-3.5 py-2 font-medium text-slate-200 hover:bg-slate-700"
                >
                  Kiểm tra GitHub
                </button>
                <button
                  type="button"
                  onClick={() => {
                    localStorage.setItem(API_KEY_STORAGE, apiKey.trim());
                    saveGithubConfigToLocal(ghConfig);
                    setShowSettingsModal(false);
                  }}
                  className="rounded-xl bg-emerald-600 px-4 py-2 font-semibold text-white hover:bg-emerald-500"
                >
                  Lưu cài đặt
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Drawer Xưởng Soạn Bài AI */}
      {showVideoConfirmModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/75 p-4 backdrop-blur-sm">
          <div className="w-full max-w-md rounded-2xl border border-amber-500/40 bg-slate-900 p-5 text-slate-100 shadow-2xl">
            <h3 className="text-base font-bold text-amber-300">
              Bạn đã chốt tinh chỉnh tỉ lệ trước khi tạo video chưa?
            </h3>
            <p className="mt-2 text-sm leading-relaxed text-slate-300">
              Video xuất ra sẽ giữ nguyên tỉ lệ chia các ô, cỡ chữ từng khung, góc thu/phóng hình vẽ và tốc độ giảng ({playbackRate}x) mà bạn đang chỉnh trên màn hình web.
            </p>
            <div className="mt-3 rounded-xl border border-slate-800 bg-slate-950/70 px-3.5 py-2.5 text-xs text-slate-300 space-y-1">
              <div>• Chia cột trái/phải: <span className="font-semibold text-sky-300">{Math.round(layoutSplits.centerColPct)}% / {100 - Math.round(layoutSplits.centerColPct)}%</span></div>
              <div>• Cỡ chữ (Đề / GT-KL / Lời giải): <span className="font-semibold text-emerald-300">{panelFontSizes.problem}px / {panelFontSizes.gtkl}px / {panelFontSizes.solution}px</span></div>
              <div>• Thu phóng hình vẽ: <span className="font-semibold text-amber-300">{Math.round((canvasViewRef.current?.zoom || 1) * 100)}%</span> • Tốc độ: <span className="font-semibold text-amber-300">{playbackRate}x</span></div>
            </div>
            <div className="mt-5 flex items-center justify-end gap-2.5">
              <button
                type="button"
                onClick={() => setShowVideoConfirmModal(false)}
                className="rounded-xl border border-slate-700 bg-slate-800 px-3.5 py-2 text-xs font-semibold text-slate-200 transition hover:bg-slate-700"
              >
                Chưa, để mình chỉnh lại
              </button>
              <button
                type="button"
                onClick={runExportLectureVideo}
                className="rounded-xl bg-emerald-600 px-4 py-2 text-xs font-semibold text-white shadow-lg shadow-emerald-950/50 transition hover:bg-emerald-500"
              >
                OK, tạo &amp; tải video
              </button>
            </div>
          </div>
        </div>
      )}

      <DraftStudioDrawer
        isOpen={showStudioDrawer}
        onClose={() => setShowStudioDrawer(false)}
        apiKey={apiKey}
        currentLesson={lesson}
        onOpenSettings={() => {
          setShowStudioDrawer(false);
          setShowSettingsModal(true);
        }}
        onApplyLesson={async (newDraft, audioEntriesMap, timelineItems) => {
          if (audioEntriesMap && audioEntriesMap.size > 0) {
            const unified = await buildUnifiedAudioPackage(timelineItems.length, audioEntriesMap, 0.25);
            if (unified) {
              const url = URL.createObjectURL(unified.blob);
              applyLoadedLesson(
                {
                  ...newDraft,
                  hasStaticAudio: true,
                  audioTimeline: unified.audioTimeline
                },
                url
              );
              return;
            }
          }
          applyLoadedLesson(newDraft);
        }}
      />
    </div>
  );
}
