import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Play,
  Pause,
  SkipBack,
  SkipForward,
  RotateCcw,
  Volume2,
  VolumeX,
  Grid,
  Tag,
  ZoomIn,
  ZoomOut,
  Video,
  Settings,
  RefreshCw,
  FolderUp,
  Plus,
  Edit3,
  BookOpen,
  Compass,
  CheckCircle2,
  X,
  Loader2,
  MoveHorizontal,
  MoveVertical
} from 'lucide-react';
import GeometryCanvas from './components/GeometryCanvas.jsx';
import MathText from './components/MathText.jsx';
import DraftStudioDrawer from './components/DraftStudioDrawer.jsx';
import { fetchLessonsCatalog, fetchLessonDetail } from './services/lessonLoader.js';
import {
  loadSavedGithubConfig,
  saveGithubConfigToLocal,
  testGithubConnection,
  loadExternalScript
} from './services/githubStorageService.js';
import { exportLectureVideo } from './services/videoExporter.js';
import fallbackSamples from './data/savedSamples.json';

const API_KEY_STORAGE = 'toan_hinh_gemini_api_key';
const SPLIT_X_STORAGE = 'toan_hinh_split_x';
const SPLIT_Y_STORAGE = 'toan_hinh_split_y';
const JSZIP_CDN = 'https://cdn.jsdelivr.net/npm/jszip@3.10.1/dist/jszip.min.js';

function formatTimeMMSS(sec) {
  const s = Math.max(0, Math.floor(Number(sec) || 0));
  const m = Math.floor(s / 60);
  const rem = s % 60;
  return `${String(m).padStart(2, '0')}:${String(rem).padStart(2, '0')}`;
}

export default function App() {
  // Danh mục & bài học hiện tại
  const [catalog, setCatalog] = useState([]);
  const [selectedGrade, setSelectedGrade] = useState('ALL');
  const [selectedLessonId, setSelectedLessonId] = useState('');
  const [currentLesson, setCurrentLesson] = useState(fallbackSamples[0]);
  const [isLoadingLesson, setIsLoadingLesson] = useState(false);

  // Tỷ lệ chia 4 khung (Ngang & Dọc) có lưu localStorage
  const [splitX, setSplitX] = useState(() => {
    const saved = Number(localStorage.getItem(SPLIT_X_STORAGE));
    return Number.isFinite(saved) && saved >= 25 && saved <= 75 ? saved : 50;
  });
  const [splitY, setSplitY] = useState(() => {
    const saved = Number(localStorage.getItem(SPLIT_Y_STORAGE));
    return Number.isFinite(saved) && saved >= 18 && saved <= 65 ? saved : 30;
  });

  const workspaceRef = useRef(null);
  const dragAxisRef = useRef(null); // 'x' | 'y' | null

  // Trạng thái trình chiếu từng bước
  const [globalStep, setGlobalStep] = useState(0);
  const [drawProgress, setDrawProgress] = useState(1);
  const [isPlaying, setIsPlaying] = useState(false);
  const [playbackSpeed, setPlaybackSpeed] = useState(1);
  const [isMuted, setIsMuted] = useState(false);

  // Hiển thị canvas
  const [zoom, setZoom] = useState(1);
  const [showGrid, setShowGrid] = useState(true);
  const [showLabels, setShowLabels] = useState(true);

  // Âm thanh đồng bộ
  const audioRef = useRef(null);
  const [audioCurrentSec, setAudioCurrentSec] = useState(0);
  const [audioDurationSec, setAudioDurationSec] = useState(0);
  const [localAudioBlobUrl, setLocalAudioBlobUrl] = useState('');

  // Drawer soạn bài & Cài đặt
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [drawerInitialLesson, setDrawerInitialLesson] = useState(null);
  const [settingsOpen, setSettingsOpen] = useState(false);

  const [apiKey, setApiKey] = useState(() => localStorage.getItem(API_KEY_STORAGE) || '');
  const [githubConfig, setGithubConfig] = useState(() => loadSavedGithubConfig());
  const [githubTestStatus, setGithubTestStatus] = useState('');

  // Xuất video
  const [isExportingVideo, setIsExportingVideo] = useState(false);
  const [exportProgress, setExportProgress] = useState(0);
  const exportAbortRef = useRef(null);

  // Ref danh sách lời giải để tự động cuộn mượt
  const solutionStepRefs = useRef([]);

  const drawingSteps = currentLesson?.drawingSteps || [];
  const solutionSteps = currentLesson?.solutionSteps || [];
  const totalDraw = drawingSteps.length;
  const totalSolve = solutionSteps.length;
  const totalSteps = Math.max(1, totalDraw + totalSolve);

  const mode = globalStep < totalDraw ? 'draw' : 'solve';
  const activeDrawStep = mode === 'draw' ? globalStep : Math.max(0, totalDraw - 1);
  const activeSolveStep = mode === 'solve' ? Math.min(totalSolve - 1, globalStep - totalDraw) : -1;
  const activeStepConfig =
    mode === 'draw' ? drawingSteps[activeDrawStep] || null : solutionSteps[activeSolveStep] || null;

  const activeAudioUrl = useMemo(() => {
    if (localAudioBlobUrl) return localAudioBlobUrl;
    if (currentLesson?.hasStaticAudio && currentLesson?.audioBasePath && currentLesson?.audioFile) {
      return `${currentLesson.audioBasePath}/${currentLesson.audioFile}`;
    }
    return '';
  }, [localAudioBlobUrl, currentLesson]);

  // Nạp danh mục từ public/lessons/index.json
  const reloadCatalog = useCallback(async () => {
    const items = await fetchLessonsCatalog();
    if (items.length > 0) {
      setCatalog(items);
      setSelectedLessonId((prev) => prev || items[0].id);
    } else {
      setCatalog(fallbackSamples);
      setSelectedLessonId(fallbackSamples[0].id);
    }
  }, []);

  useEffect(() => {
    reloadCatalog();
  }, [reloadCatalog]);

  // Khi chọn bài học trong danh mục
  useEffect(() => {
    if (!selectedLessonId || catalog.length === 0) return;
    const item = catalog.find((it) => it.id === selectedLessonId);
    if (!item) return;

    if (!item.path) {
      setLocalAudioBlobUrl('');
      setCurrentLesson(item);
      setGlobalStep(0);
      setDrawProgress(1);
      setIsPlaying(false);
      return;
    }

    let cancelled = false;
    setIsLoadingLesson(true);
    fetchLessonDetail(item)
      .then((detail) => {
        if (cancelled) return;
        setLocalAudioBlobUrl('');
        setCurrentLesson(detail);
        setGlobalStep(0);
        setDrawProgress(1);
        setIsPlaying(false);
      })
      .catch(() => {
        // Giữ nguyên bài hiện tại nếu lỗi mạng
      })
      .finally(() => {
        if (!cancelled) setIsLoadingLesson(false);
      });

    return () => {
      cancelled = true;
    };
  }, [selectedLessonId, catalog]);

  // Lưu tỷ lệ chia khung
  useEffect(() => {
    localStorage.setItem(SPLIT_X_STORAGE, String(splitX));
  }, [splitX]);

  useEffect(() => {
    localStorage.setItem(SPLIT_Y_STORAGE, String(splitY));
  }, [splitY]);

  // Xử lý kéo thanh chia Ngang & Dọc bằng Pointer Capture (mượt cả chuột và cảm ứng)
  useEffect(() => {
    const handlePointerMove = (e) => {
      if (!dragAxisRef.current || !workspaceRef.current) return;
      const rect = workspaceRef.current.getBoundingClientRect();
      if (dragAxisRef.current === 'x') {
        const pct = ((e.clientX - rect.left) / Math.max(1, rect.width)) * 100;
        setSplitX(Math.min(75, Math.max(25, Number(pct.toFixed(1)))));
      } else if (dragAxisRef.current === 'y') {
        const pct = ((e.clientY - rect.top) / Math.max(1, rect.height)) * 100;
        setSplitY(Math.min(65, Math.max(18, Number(pct.toFixed(1)))));
      }
    };

    const handlePointerUp = () => {
      if (dragAxisRef.current) {
        dragAxisRef.current = null;
        document.body.style.cursor = '';
        document.body.style.userSelect = '';
      }
    };

    window.addEventListener('pointermove', handlePointerMove);
    window.addEventListener('pointerup', handlePointerUp);
    window.addEventListener('pointercancel', handlePointerUp);
    return () => {
      window.removeEventListener('pointermove', handlePointerMove);
      window.removeEventListener('pointerup', handlePointerUp);
      window.removeEventListener('pointercancel', handlePointerUp);
    };
  }, []);

  const startDragSplitter = (axis) => (e) => {
    e.preventDefault();
    dragAxisRef.current = axis;
    document.body.style.cursor = axis === 'x' ? 'col-resize' : 'row-resize';
    document.body.style.userSelect = 'none';
  };

  // Tự động cuộn tới dòng lời giải hiện tại
  useEffect(() => {
    if (mode === 'solve' && activeSolveStep >= 0) {
      const el = solutionStepRefs.current[activeSolveStep];
      el?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    }
  }, [mode, activeSolveStep]);

  // Điều khiển Audio element & đồng bộ bước theo audioTimeline
  useEffect(() => {
    const audio = audioRef.current;
    if (!audio) return;
    audio.playbackRate = playbackSpeed;
    audio.muted = isMuted;
  }, [playbackSpeed, isMuted]);

  useEffect(() => {
    const audio = audioRef.current;
    if (!audio) return;

    if (!activeAudioUrl) {
      audio.pause();
      audio.removeAttribute('src');
      setAudioCurrentSec(0);
      setAudioDurationSec(0);
      return;
    }

    audio.src = activeAudioUrl;
    audio.load();
    setAudioCurrentSec(0);
  }, [activeAudioUrl]);

  useEffect(() => {
    const audio = audioRef.current;
    if (!audio || !activeAudioUrl) return;

    if (isPlaying) {
      audio.play().catch(() => {
        setIsPlaying(false);
      });
    } else {
      audio.pause();
    }
  }, [isPlaying, activeAudioUrl]);

  // Chế độ tự động chạy khi bài không có file âm thanh tĩnh
  useEffect(() => {
    if (!isPlaying || activeAudioUrl) return;

    let rafId = null;
    const stepMs = 2600 / playbackSpeed;
    let stepStart = performance.now();

    const tick = (now) => {
      const elapsed = now - stepStart;
      const frac = Math.min(1, elapsed / stepMs);
      if (globalStep < totalDraw) {
        setDrawProgress(Math.min(1, frac / 0.72));
      } else {
        setDrawProgress(1);
      }

      if (frac >= 1) {
        if (globalStep + 1 < totalSteps) {
          setGlobalStep((s) => s + 1);
          stepStart = now;
        } else {
          setIsPlaying(false);
          setDrawProgress(1);
          return;
        }
      }
      rafId = requestAnimationFrame(tick);
    };

    rafId = requestAnimationFrame(tick);
    return () => {
      if (rafId) cancelAnimationFrame(rafId);
    };
  }, [isPlaying, activeAudioUrl, globalStep, totalDraw, totalSteps, playbackSpeed]);

  const handleAudioTimeUpdate = () => {
    const audio = audioRef.current;
    if (!audio) return;
    const t = audio.currentTime;
    setAudioCurrentSec(t);

    const timeline = Array.isArray(currentLesson?.audioTimeline) ? currentLesson.audioTimeline : [];
    if (timeline.length > 0) {
      const hit = timeline.find((it) => t >= it.startSec && t < it.endSec) || timeline[timeline.length - 1];
      if (hit) {
        const clampedIdx = Math.min(totalSteps - 1, Math.max(0, hit.stepIndex));
        if (clampedIdx !== globalStep) {
          setGlobalStep(clampedIdx);
        }
        if (clampedIdx < totalDraw) {
          const span = Math.max(0.2, hit.endSec - hit.startSec);
          setDrawProgress(Math.min(1, Math.max(0.08, (t - hit.startSec) / (span * 0.75))));
        } else {
          setDrawProgress(1);
        }
      }
    }
  };

  const jumpToStep = (targetIdx) => {
    const clamped = Math.min(totalSteps - 1, Math.max(0, targetIdx));
    setGlobalStep(clamped);
    setDrawProgress(1);

    const audio = audioRef.current;
    const timeline = Array.isArray(currentLesson?.audioTimeline) ? currentLesson.audioTimeline : [];
    if (audio && activeAudioUrl && timeline.length > 0) {
      const hit = timeline.find((it) => it.stepIndex === clamped);
      if (hit) {
        audio.currentTime = hit.startSec + 0.02;
        setAudioCurrentSec(hit.startSec);
      }
    }
  };

  // Nạp trực tiếp gói .zip hoặc .json từ máy tính
  const handleImportLocalFile = async (e) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    try {
      if (file.name.toLowerCase().endsWith('.json')) {
        const text = await file.text();
        const parsed = JSON.parse(text);
        setLocalAudioBlobUrl('');
        setCurrentLesson(parsed);
        setGlobalStep(0);
        setDrawProgress(1);
        setIsPlaying(false);
        return;
      }

      if (file.name.toLowerCase().endsWith('.zip')) {
        await loadExternalScript(JSZIP_CDN);
        const zip = await window.JSZip.loadAsync(file);
        const jsonEntry = Object.values(zip.files).find(
          (f) => !f.dir && f.name.toLowerCase().endsWith('data.json')
        );
        if (!jsonEntry) {
          alert('Không tìm thấy tệp data.json bên trong gói .zip!');
          return;
        }
        const jsonText = await jsonEntry.async('string');
        const parsed = JSON.parse(jsonText);

        const audioEntry = Object.values(zip.files).find(
          (f) =>
            !f.dir &&
            (f.name.toLowerCase().endsWith('.mp3') || f.name.toLowerCase().endsWith('.wav'))
        );
        if (audioEntry) {
          const blob = await audioEntry.async('blob');
          const url = URL.createObjectURL(blob);
          setLocalAudioBlobUrl(url);
          parsed.hasStaticAudio = true;
        } else {
          setLocalAudioBlobUrl('');
        }

        setCurrentLesson(parsed);
        setGlobalStep(0);
        setDrawProgress(1);
        setIsPlaying(false);
      }
    } catch (err) {
      alert(`Không đọc được tệp bài học: ${err.message}`);
    }
  };

  const handleExportVideo = async () => {
    if (isExportingVideo) {
      exportAbortRef.current?.abort();
      return;
    }

    const controller = new AbortController();
    exportAbortRef.current = controller;
    setIsExportingVideo(true);
    setExportProgress(0);
    setIsPlaying(false);

    try {
      await exportLectureVideo({
        lesson: currentLesson,
        audioUrl: activeAudioUrl,
        onProgress: (pct) => setExportProgress(pct),
        signal: controller.signal
      });
    } catch (err) {
      if (err.message !== 'ABORTED') {
        alert(err.message || 'Lỗi khi xuất video.');
      }
    } finally {
      setIsExportingVideo(false);
      setExportProgress(0);
      exportAbortRef.current = null;
    }
  };

  const filteredCatalog = useMemo(() => {
    if (selectedGrade === 'ALL') return catalog;
    return catalog.filter((item) => item.grade === selectedGrade);
  }, [catalog, selectedGrade]);

  const speechCaption =
    activeStepConfig?.voiceExplanation ||
    activeStepConfig?.caption ||
    activeStepConfig?.lineText ||
    'Sẵn sàng trình chiếu bài giảng.';

  return (
    <div className="h-screen w-screen overflow-hidden flex flex-col bg-slate-950 text-slate-100">
      <audio
        ref={audioRef}
        preload="metadata"
        onLoadedMetadata={(e) => setAudioDurationSec(e.currentTarget.duration || 0)}
        onTimeUpdate={handleAudioTimeUpdate}
        onEnded={() => {
          setIsPlaying(false);
          setGlobalStep(totalSteps - 1);
          setDrawProgress(1);
        }}
      />

      {/* TẦNG TRÊN 1: THANH TIÊU ĐỀ & CÔNG CỤ QUẢN LÝ */}
      <header className="shrink-0 px-3.5 py-2 bg-slate-900/95 border-b border-slate-800 flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="w-8 h-8 rounded-lg bg-emerald-500/15 border border-emerald-500/40 flex items-center justify-center shrink-0">
            <Compass className="w-4 h-4 text-emerald-400" />
          </div>
          <div className="min-w-0">
            <h1 className="text-sm font-bold text-slate-100 truncate">
              Giải &amp; Vẽ Hình Toán Hình Học THCS
            </h1>
            <p className="text-[11px] text-slate-400 truncate">
              Chương trình GDPT 2018 • Trình chiếu dựng hình &amp; Lời giải từng bước
            </p>
          </div>
        </div>

        <div className="flex items-center gap-1.5 flex-wrap">
          <button
            onClick={reloadCatalog}
            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-xs text-slate-200 border border-slate-700 transition"
            title="Nạp lại danh sách bài mẫu"
          >
            <RefreshCw className="w-3.5 h-3.5 text-slate-300" />
            <span className="hidden sm:inline">Nạp lại</span>
          </button>

          <label
            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-xs text-slate-200 border border-slate-700 cursor-pointer transition"
            title="Mở trực tiếp gói bài .zip hoặc .json từ máy tính"
          >
            <FolderUp className="w-3.5 h-3.5 text-sky-400" />
            <span>Tải tệp bài (.zip/.json)</span>
            <input
              type="file"
              accept=".zip,.json"
              onChange={handleImportLocalFile}
              className="hidden"
            />
          </label>

          <button
            onClick={() => {
              setDrawerInitialLesson(null);
              setDrawerOpen(true);
            }}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-xs font-semibold text-white transition"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Soạn bài mới</span>
          </button>

          <button
            onClick={() => {
              setDrawerInitialLesson(currentLesson);
              setDrawerOpen(true);
            }}
            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-xs text-slate-200 border border-slate-700 transition"
          >
            <Edit3 className="w-3.5 h-3.5 text-amber-400" />
            <span className="hidden md:inline">Chỉnh sửa bài mẫu</span>
          </button>

          <button
            onClick={() => setSettingsOpen(true)}
            className="p-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 border border-slate-700 transition"
            title="Cài đặt Gemini API Key & GitHub"
          >
            <Settings className="w-4 h-4" />
          </button>
        </div>
      </header>

      {/* TẦNG TRÊN 2: THANH CHỌN KHỐI LỚP, BÀI HỌC & CHỈ BÁO TỶ LỆ CHIA KHUNG */}
      <div className="shrink-0 px-3.5 py-1.5 bg-slate-900/70 border-b border-slate-800/90 flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2 flex-1 min-w-0">
          <select
            value={selectedGrade}
            onChange={(e) => setSelectedGrade(e.target.value)}
            className="rounded-lg bg-slate-950 border border-slate-700/90 px-2.5 py-1 text-xs text-slate-200 focus:outline-none focus:border-emerald-500"
          >
            <option value="ALL">Tất cả khối lớp</option>
            <option value="Toán 6">Toán 6</option>
            <option value="Toán 7">Toán 7</option>
            <option value="Toán 8">Toán 8</option>
            <option value="Toán 9">Toán 9</option>
          </select>

          <select
            value={selectedLessonId}
            onChange={(e) => setSelectedLessonId(e.target.value)}
            className="flex-1 max-w-2xl rounded-lg bg-slate-950 border border-slate-700/90 px-2.5 py-1 text-xs text-slate-100 truncate focus:outline-none focus:border-emerald-500"
          >
            {filteredCatalog.map((item) => (
              <option key={item.id} value={item.id}>
                [{item.grade}] {item.title}
              </option>
            ))}
          </select>

          {isLoadingLesson && <Loader2 className="w-3.5 h-3.5 animate-spin text-emerald-400 shrink-0" />}
        </div>

        <div className="flex items-center gap-2 text-[11px] text-slate-400 shrink-0">
          <span className="hidden lg:inline px-2 py-0.5 rounded bg-slate-800/90 border border-slate-700/70 text-emerald-300">
            {currentLesson?.topic || 'Hình học phẳng'} • {totalDraw} bước vẽ + {totalSolve} bước giải
          </span>
          <button
            onClick={() => {
              setSplitX(50);
              setSplitY(30);
            }}
            className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded bg-slate-800/90 hover:bg-slate-700 border border-slate-700/70 text-slate-300 transition"
            title="Nhấp để đặt lại tỷ lệ chia khung mặc định (Ngang 50% / Dọc 30%)"
          >
            <MoveHorizontal className="w-3 h-3 text-sky-400" />
            <span>Ngang: {Math.round(splitX)}%</span>
            <span className="text-slate-600">|</span>
            <MoveVertical className="w-3 h-3 text-emerald-400" />
            <span>Dọc: {Math.round(splitY)}%</span>
          </button>
        </div>
      </div>

      {/* KHU VỰC CHÍNH: BỐ CỤC 4 KHUNG CHIA NGANG & DỌC LINH HOẠT */}
      <main
        ref={workspaceRef}
        className="flex-1 min-h-0 flex flex-col lg:flex-row overflow-hidden p-2 gap-1.5"
      >
        {/* CỘT TRÁI: ĐỀ BÀI (TRÊN) + THANH CHIA DỌC + HÌNH VẼ (DƯỚI) */}
        <section
          style={{ '--split-x': `${splitX}%` }}
          className="w-full lg:w-[var(--split-x)] h-1/2 lg:h-full min-h-0 flex flex-col shrink-0"
        >
          {/* Khung 1: ĐỀ BÀI */}
          <div
            style={{ height: `${splitY}%` }}
            className="min-h-[72px] rounded-xl bg-slate-900/90 border border-slate-800 flex flex-col overflow-hidden"
          >
            <div className="shrink-0 px-3 py-1.5 bg-slate-900 border-b border-slate-800/90 flex items-center justify-between">
              <span className="text-[11px] font-bold uppercase tracking-wider text-sky-400 flex items-center gap-1.5">
                <BookOpen className="w-3.5 h-3.5" />
                Đề bài
              </span>
              <span className="text-[11px] text-slate-500">{currentLesson?.grade}</span>
            </div>
            <div className="flex-1 overflow-y-auto px-3 py-2 text-xs sm:text-[13px] text-slate-200">
              <MathText text={currentLesson?.problemText || ''} />
            </div>
          </div>

          {/* Thanh kéo chia chiều dọc (Đề bài <-> Hình vẽ) */}
          <div
            onPointerDown={startDragSplitter('y')}
            onDoubleClick={() => setSplitY(30)}
            title="Kéo lên/xuống để chỉnh chiều cao Đề bài & Hình vẽ (Nhấp đúp để đặt lại)"
            className="group shrink-0 h-2.5 my-0.5 cursor-row-resize flex items-center justify-center select-none touch-none"
          >
            <div className="w-16 h-1 rounded-full bg-slate-700/80 group-hover:bg-emerald-400 group-active:bg-emerald-400 transition-colors" />
          </div>

          {/* Khung 2: HÌNH VẼ MINH HỌA */}
          <div className="flex-1 min-h-[110px] rounded-xl bg-slate-900/90 border border-slate-800 flex flex-col overflow-hidden">
            <div className="shrink-0 px-3 py-1.5 bg-slate-900 border-b border-slate-800/90 flex items-center justify-between gap-2">
              <span className="text-[11px] font-bold uppercase tracking-wider text-emerald-400 flex items-center gap-1.5">
                <Compass className="w-3.5 h-3.5" />
                Hình vẽ trực quan
              </span>
              <div className="flex items-center gap-1">
                <button
                  onClick={() => setShowGrid((v) => !v)}
                  className={`p-1 rounded text-xs transition ${
                    showGrid ? 'bg-slate-800 text-sky-400' : 'text-slate-500 hover:text-slate-300'
                  }`}
                  title="Bật/tắt lưới tọa độ"
                >
                  <Grid className="w-3.5 h-3.5" />
                </button>
                <button
                  onClick={() => setShowLabels((v) => !v)}
                  className={`p-1 rounded text-xs transition ${
                    showLabels ? 'bg-slate-800 text-emerald-400' : 'text-slate-500 hover:text-slate-300'
                  }`}
                  title="Bật/tắt tên điểm"
                >
                  <Tag className="w-3.5 h-3.5" />
                </button>
                <button
                  onClick={() => setZoom((z) => Math.max(0.6, Number((z - 0.1).toFixed(2))))}
                  className="p-1 rounded text-slate-400 hover:text-white hover:bg-slate-800"
                  title="Thu nhỏ hình"
                >
                  <ZoomOut className="w-3.5 h-3.5" />
                </button>
                <button
                  onClick={() => setZoom(1)}
                  className="px-1.5 py-0.5 rounded text-[11px] text-slate-300 hover:bg-slate-800"
                  title="Đặt lại mức thu phóng 100%"
                >
                  {Math.round(zoom * 100)}%
                </button>
                <button
                  onClick={() => setZoom((z) => Math.min(2.2, Number((z + 0.1).toFixed(2))))}
                  className="p-1 rounded text-slate-400 hover:text-white hover:bg-slate-800"
                  title="Phóng to hình"
                >
                  <ZoomIn className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>

            <div className="flex-1 min-h-0 relative">
              <GeometryCanvas
                geometry={currentLesson?.geometry}
                mode={mode}
                activeDrawStep={activeDrawStep}
                activeSolveStep={activeSolveStep}
                activeStepConfig={activeStepConfig}
                drawProgress={drawProgress}
                zoom={zoom}
                showGrid={showGrid}
                showLabels={showLabels}
              />
            </div>
          </div>
        </section>

        {/* THANH KÉO CHIA CHIỀU NGANG (CỘT TRÁI <-> CỘT PHẢI) */}
        <div
          onPointerDown={startDragSplitter('x')}
          onDoubleClick={() => setSplitX(50)}
          title="Kéo trái/phải để chỉnh độ rộng hai cột (Nhấp đúp để chia đều 50/50)"
          className="hidden lg:flex group shrink-0 w-2.5 cursor-col-resize items-center justify-center select-none touch-none"
        >
          <div className="h-16 w-1 rounded-full bg-slate-700/80 group-hover:bg-sky-400 group-active:bg-sky-400 transition-colors" />
        </div>

        {/* CỘT PHẢI: GT - KL (TRÊN) + THANH CHIA DỌC + LỜI GIẢI CHI TIẾT (DƯỚI) */}
        <section className="flex-1 min-w-0 h-1/2 lg:h-full min-h-0 flex flex-col">
          {/* Khung 3: GIẢ THIẾT - KẾT LUẬN */}
          <div
            style={{ height: `${splitY}%` }}
            className="min-h-[72px] rounded-xl bg-slate-900/90 border border-slate-800 flex flex-col overflow-hidden"
          >
            <div className="shrink-0 px-3 py-1.5 bg-slate-900 border-b border-slate-800/90 flex items-center justify-between">
              <span className="text-[11px] font-bold uppercase tracking-wider text-amber-400">
                Tóm tắt Giả thiết – Kết luận (GT / KL)
              </span>
            </div>
            <div className="flex-1 overflow-y-auto px-3 py-2 grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-xs">
              <div className="bg-slate-950/60 rounded-lg p-2 border border-slate-800/80">
                <div className="font-bold text-sky-400 mb-1">GT:</div>
                <ul className="space-y-1 text-slate-200">
                  {(currentLesson?.given || []).map((g, i) => (
                    <li key={i} className="flex items-start gap-1.5">
                      <span className="text-sky-500 mt-0.5">•</span>
                      <MathText text={g} />
                    </li>
                  ))}
                </ul>
              </div>
              <div className="bg-slate-950/60 rounded-lg p-2 border border-slate-800/80">
                <div className="font-bold text-emerald-400 mb-1">KL:</div>
                <ul className="space-y-1 text-slate-200">
                  {(currentLesson?.prove || []).map((p, i) => (
                    <li key={i} className="flex items-start gap-1.5">
                      <span className="text-emerald-500 mt-0.5">•</span>
                      <MathText text={p} />
                    </li>
                  ))}
                </ul>
              </div>
            </div>
          </div>

          {/* Thanh kéo chia chiều dọc đồng bộ (GT-KL <-> Lời giải) */}
          <div
            onPointerDown={startDragSplitter('y')}
            onDoubleClick={() => setSplitY(30)}
            title="Kéo lên/xuống để chỉnh chiều cao GT-KL & Lời giải (Nhấp đúp để đặt lại)"
            className="group shrink-0 h-2.5 my-0.5 cursor-row-resize flex items-center justify-center select-none touch-none"
          >
            <div className="w-16 h-1 rounded-full bg-slate-700/80 group-hover:bg-emerald-400 group-active:bg-emerald-400 transition-colors" />
          </div>

          {/* Khung 4: LỜI GIẢI CHI TIẾT */}
          <div className="flex-1 min-h-[110px] rounded-xl bg-slate-900/90 border border-slate-800 flex flex-col overflow-hidden">
            <div className="shrink-0 px-3 py-1.5 bg-slate-900 border-b border-slate-800/90 flex items-center justify-between">
              <span className="text-[11px] font-bold uppercase tracking-wider text-emerald-400 flex items-center gap-1.5">
                <CheckCircle2 className="w-3.5 h-3.5" />
                Lời giải chi tiết
              </span>
              <span className="text-[11px] text-slate-400">
                {mode === 'draw'
                  ? `Đang dựng hình (${activeDrawStep + 1}/${totalDraw})`
                  : `Bước giải ${activeSolveStep + 1}/${totalSolve}`}
              </span>
            </div>

            <div className="flex-1 overflow-y-auto px-3 py-2 space-y-1.5 text-xs sm:text-[13.5px]">
              {mode === 'draw' ? (
                <div className="h-full flex flex-col items-center justify-center text-center px-4 text-slate-400 space-y-1.5">
                  <p className="text-xs font-medium text-sky-300">
                    Đang trình chiếu phần dựng hình ({activeDrawStep + 1}/{totalDraw})
                  </p>
                  <p className="text-[11px] text-slate-400 max-w-md">
                    {drawingSteps[activeDrawStep]?.caption ||
                      'Sau khi hoàn tất các bước vẽ hình, lời giải chi tiết sẽ tự động hiển thị tại đây.'}
                  </p>
                  <button
                    onClick={() => jumpToStep(totalDraw)}
                    className="mt-1 px-3 py-1 rounded-lg bg-emerald-600/20 hover:bg-emerald-600/30 text-emerald-300 border border-emerald-500/40 text-xs transition"
                  >
                    Chuyển thẳng tới Lời giải →
                  </button>
                </div>
              ) : (
                solutionSteps.slice(0, activeSolveStep + 1).map((step, idx) => {
                  const isCurrent = idx === activeSolveStep;
                  return (
                    <div
                      key={idx}
                      ref={(el) => {
                        solutionStepRefs.current[idx] = el;
                      }}
                      onClick={() => jumpToStep(totalDraw + idx)}
                      className={`px-3 py-1.5 rounded-lg cursor-pointer transition border ${
                        isCurrent
                          ? 'bg-emerald-500/15 border-emerald-500/50 text-emerald-50 shadow-sm'
                          : 'bg-slate-950/40 border-transparent text-slate-200 hover:border-slate-700'
                      }`}
                    >
                      <MathText text={step.lineText} />
                    </div>
                  );
                })
              )}
            </div>
          </div>
        </section>
      </main>

      {/* THANH ĐIỀU KHIỂN 3 TẦNG CỐ ĐỊNH BÊN DƯỚI */}
      <footer className="shrink-0 bg-slate-900/95 border-t border-slate-800 px-3.5 py-2 space-y-1.5">
        {/* Tầng 1: Lời thuyết minh cô giáo */}
        <div className="flex items-center gap-2 bg-slate-950/80 border border-slate-800 rounded-lg px-3 py-1.5">
          <span className="shrink-0 text-[10px] font-bold uppercase tracking-wider px-2 py-0.5 rounded bg-sky-500/15 text-sky-300 border border-sky-500/30">
            Lời thuyết minh
          </span>
          <p className="text-xs text-slate-100 truncate flex-1" title={speechCaption}>
            {speechCaption}
          </p>
        </div>

        {/* Tầng 2: Thanh tiến trình từng bước */}
        <div className="flex items-center gap-2.5">
          <span className="text-[11px] font-mono text-slate-400 shrink-0">
            Bước {globalStep + 1}/{totalSteps}
          </span>
          <input
            type="range"
            min={0}
            max={totalSteps - 1}
            value={globalStep}
            onChange={(e) => jumpToStep(Number(e.target.value))}
            className="flex-1 accent-emerald-500 h-1.5 bg-slate-800 rounded-lg cursor-pointer"
          />
          {activeAudioUrl && (
            <span className="text-[11px] font-mono text-slate-400 shrink-0">
              {formatTimeMMSS(audioCurrentSec)} / {formatTimeMMSS(audioDurationSec)}
            </span>
          )}
        </div>

        {/* Tầng 3: Nút điều khiển phát, tốc độ, âm thanh & tải video */}
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-1.5">
            <button
              onClick={() => jumpToStep(0)}
              className="p-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 transition"
              title="Về bước đầu tiên"
            >
              <RotateCcw className="w-3.5 h-3.5" />
            </button>
            <button
              onClick={() => jumpToStep(globalStep - 1)}
              disabled={globalStep <= 0}
              className="p-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 disabled:opacity-40 text-slate-200 transition"
              title="Bước trước"
            >
              <SkipBack className="w-3.5 h-3.5" />
            </button>
            <button
              onClick={() => {
                if (!isPlaying && globalStep >= totalSteps - 1) {
                  jumpToStep(0);
                }
                setIsPlaying((p) => !p);
              }}
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-xs font-semibold text-white transition"
            >
              {isPlaying ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
              <span>{isPlaying ? 'Tạm dừng' : 'Tự động giảng'}</span>
            </button>
            <button
              onClick={() => jumpToStep(globalStep + 1)}
              disabled={globalStep >= totalSteps - 1}
              className="p-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 disabled:opacity-40 text-slate-200 transition"
              title="Bước tiếp theo"
            >
              <SkipForward className="w-3.5 h-3.5" />
            </button>
          </div>

          <div className="flex items-center gap-2">
            <div className="flex items-center gap-1 bg-slate-950 border border-slate-800 rounded-lg px-2 py-1 text-xs">
              <span className="text-slate-400 text-[11px]">Tốc độ:</span>
              {[0.75, 1, 1.25, 1.5].map((sp) => (
                <button
                  key={sp}
                  onClick={() => setPlaybackSpeed(sp)}
                  className={`px-1.5 py-0.5 rounded text-[11px] font-medium transition ${
                    playbackSpeed === sp
                      ? 'bg-emerald-600 text-white'
                      : 'text-slate-400 hover:text-slate-200'
                  }`}
                >
                  {sp}x
                </button>
              ))}
            </div>

            <button
              onClick={() => setIsMuted((m) => !m)}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-xs text-slate-200 border border-slate-700 transition"
              title={isMuted ? 'Bật loa' : 'Tắt tiếng'}
            >
              {isMuted ? (
                <VolumeX className="w-3.5 h-3.5 text-rose-400" />
              ) : (
                <Volume2 className="w-3.5 h-3.5 text-emerald-400" />
              )}
              <span className="hidden sm:inline">{isMuted ? 'Tắt tiếng' : 'Loa'}</span>
            </button>

            <button
              onClick={handleExportVideo}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-sky-600 hover:bg-sky-500 text-xs font-semibold text-white transition"
            >
              {isExportingVideo ? (
                <>
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  <span>Đang xuất {exportProgress}% (Hủy)</span>
                </>
              ) : (
                <>
                  <Video className="w-3.5 h-3.5" />
                  <span>Tải video</span>
                </>
              )}
            </button>
          </div>
        </div>
      </footer>

      {/* DRAWER SOẠN BÀI & HIỆU CHỈNH */}
      <DraftStudioDrawer
        isOpen={drawerOpen}
        onClose={() => setDrawerOpen(false)}
        initialLesson={drawerInitialLesson}
        apiKey={apiKey}
        githubConfig={githubConfig}
        onOpenSettings={() => {
          setDrawerOpen(false);
          setSettingsOpen(true);
        }}
        onApplyLessonToStage={(lesson, catalogItem) => {
          setLocalAudioBlobUrl('');
          setCurrentLesson(lesson);
          setGlobalStep(0);
          setDrawProgress(1);
          if (catalogItem) {
            setCatalog((prev) => [catalogItem, ...prev.filter((it) => it.id !== catalogItem.id)]);
            setSelectedLessonId(catalogItem.id);
          }
        }}
      />

      {/* MODAL CÀI ĐẶT API KEY & GITHUB */}
      {settingsOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/80 backdrop-blur-sm p-4">
          <div className="w-full max-w-md rounded-2xl bg-slate-900 border border-slate-800 p-5 space-y-4 shadow-2xl">
            <div className="flex items-center justify-between border-b border-slate-800 pb-3">
              <h3 className="text-sm font-bold text-slate-100">Cài đặt Kết nối AI &amp; GitHub</h3>
              <button
                onClick={() => setSettingsOpen(false)}
                className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="space-y-3 text-xs">
              <div>
                <label className="block text-slate-300 font-semibold mb-1">
                  Google Gemini API Key
                </label>
                <input
                  type="password"
                  value={apiKey}
                  onChange={(e) => setApiKey(e.target.value)}
                  placeholder="AIzaSy..."
                  className="w-full rounded-lg bg-slate-950 border border-slate-700 px-3 py-2 text-slate-100"
                />
              </div>

              <div className="pt-2 border-t border-slate-800 space-y-2">
                <div className="font-semibold text-emerald-400">
                  Lưu bài giảng trực tiếp lên GitHub
                </div>
                <input
                  type="password"
                  value={githubConfig.token}
                  onChange={(e) => setGithubConfig({ ...githubConfig, token: e.target.value })}
                  placeholder="GitHub Personal Access Token (ghp_...)"
                  className="w-full rounded-lg bg-slate-950 border border-slate-700 px-3 py-2 text-slate-100"
                />
                <div className="grid grid-cols-2 gap-2">
                  <input
                    type="text"
                    value={githubConfig.owner}
                    onChange={(e) => setGithubConfig({ ...githubConfig, owner: e.target.value })}
                    placeholder="Owner (VD: vutronghanh)"
                    className="rounded-lg bg-slate-950 border border-slate-700 px-3 py-2 text-slate-100"
                  />
                  <input
                    type="text"
                    value={githubConfig.repo}
                    onChange={(e) => setGithubConfig({ ...githubConfig, repo: e.target.value })}
                    placeholder="Tên Repo"
                    className="rounded-lg bg-slate-950 border border-slate-700 px-3 py-2 text-slate-100"
                  />
                </div>
                <input
                  type="text"
                  value={githubConfig.branch}
                  onChange={(e) => setGithubConfig({ ...githubConfig, branch: e.target.value })}
                  placeholder="Nhánh (mặc định: main)"
                  className="w-full rounded-lg bg-slate-950 border border-slate-700 px-3 py-2 text-slate-100"
                />

                {githubTestStatus && (
                  <p className="text-[11px] text-sky-300">{githubTestStatus}</p>
                )}
              </div>
            </div>

            <div className="flex items-center justify-between pt-2 border-t border-slate-800">
              <button
                onClick={async () => {
                  try {
                    setGithubTestStatus('Đang kiểm tra kết nối...');
                    await testGithubConnection(githubConfig);
                    setGithubTestStatus('Kết nối GitHub thành công!');
                  } catch (err) {
                    setGithubTestStatus(err.message);
                  }
                }}
                className="px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-xs text-slate-200 border border-slate-700"
              >
                Kiểm tra GitHub
              </button>

              <button
                onClick={() => {
                  localStorage.setItem(API_KEY_STORAGE, apiKey.trim());
                  saveGithubConfigToLocal(githubConfig);
                  setSettingsOpen(false);
                }}
                className="px-4 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-xs font-semibold text-white"
              >
                Lưu cài đặt
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
