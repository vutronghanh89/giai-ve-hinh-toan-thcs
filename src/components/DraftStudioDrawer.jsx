import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  X,
  Sparkles,
  ImagePlus,
  Send,
  Volume2,
  Square,
  Github,
  Download,
  CheckCircle2,
  AlertCircle,
  Loader2,
  Play
} from 'lucide-react';
import {
  generateGeometryAndSolution,
  refineDraftProblemWithChat,
  generateStepAudioTTS
} from '../services/geminiService.js';
import {
  saveLessonDirectToGithub,
  downloadLessonZipBackup
} from '../services/githubStorageService.js';

export default function DraftStudioDrawer({
  isOpen,
  onClose,
  initialLesson,
  apiKey,
  githubConfig,
  onApplyLessonToStage,
  onOpenSettings
}) {
  const [problemInput, setProblemInput] = useState('');
  const [imageAttachment, setImageAttachment] = useState(null);
  const [draft, setDraft] = useState(null);

  const [grade, setGrade] = useState('Toán 7');
  const [topic, setTopic] = useState('Hình học phẳng');
  const [title, setTitle] = useState('');

  const [chatInstruction, setChatInstruction] = useState('');
  const [isGeneratingJson, setIsGeneratingJson] = useState(false);
  const [isRefining, setIsRefining] = useState(false);

  const [audioMap, setAudioMap] = useState(() => new Map());
  const [isGeneratingAudio, setIsGeneratingAudio] = useState(false);
  const [audioProgressText, setAudioProgressText] = useState('');
  const audioAbortRef = useRef(null);

  const [isSavingGithub, setIsSavingGithub] = useState(false);
  const [statusMsg, setStatusMsg] = useState(null);

  useEffect(() => {
    if (!isOpen) return;
    if (initialLesson) {
      setDraft(initialLesson);
      setProblemInput(initialLesson.problemText || '');
      setGrade(initialLesson.grade || 'Toán 7');
      setTopic(initialLesson.topic || 'Hình học phẳng');
      setTitle(initialLesson.title || '');
      setAudioMap(new Map());
      setStatusMsg(null);
    } else {
      setDraft(null);
      setProblemInput('');
      setImageAttachment(null);
      setGrade('Toán 7');
      setTopic('Hình học phẳng');
      setTitle('');
      setAudioMap(new Map());
      setStatusMsg(null);
    }
  }, [isOpen, initialLesson]);

  const timelineItems = useMemo(() => {
    if (!draft) return [];
    const draws = (draft.drawingSteps || []).map((st, i) => ({
      index: i,
      kind: 'Vẽ',
      label: st.caption || `Bước vẽ ${i + 1}`,
      speech: st.voiceExplanation || st.caption || ''
    }));
    const solves = (draft.solutionSteps || []).map((st, i) => ({
      index: draws.length + i,
      kind: 'Giải',
      label: st.lineText || `Bước giải ${i + 1}`,
      speech: st.voiceExplanation || st.lineText || ''
    }));
    return [...draws, ...solves];
  }, [draft]);

  if (!isOpen) return null;

  const handleImageUpload = (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const dataUrl = String(reader.result || '');
      const commaIdx = dataUrl.indexOf(',');
      if (commaIdx !== -1) {
        setImageAttachment({
          name: file.name,
          mimeType: file.type || 'image/png',
          base64: dataUrl.slice(commaIdx + 1),
          previewUrl: dataUrl
        });
      }
    };
    reader.readAsDataURL(file);
  };

  const handleGenerateDraft = async () => {
    if (!apiKey) {
      setStatusMsg({ type: 'error', text: 'Thầy chưa nhập Gemini API Key. Hãy mở Cài đặt để nhập khóa trước nhé.' });
      onOpenSettings?.();
      return;
    }
    if (!problemInput.trim() && !imageAttachment) {
      setStatusMsg({ type: 'error', text: 'Vui lòng nhập nội dung đề toán hoặc tải ảnh đề bài lên.' });
      return;
    }

    setIsGeneratingJson(true);
    setStatusMsg(null);
    try {
      const generated = await generateGeometryAndSolution({
        problemText: problemInput,
        imageAttachment,
        apiKey
      });
      setDraft(generated);
      setGrade(generated.grade || 'Toán 7');
      setTopic(generated.topic || 'Hình học phẳng');
      setTitle(generated.title || 'Bài toán hình học mới');
      setAudioMap(new Map());
      onApplyLessonToStage?.(generated);
      setStatusMsg({ type: 'success', text: 'Đã phân tích đề bài, dựng hình và tạo lời giải thành công!' });
    } catch (err) {
      setStatusMsg({ type: 'error', text: err.message || 'Lỗi khi tạo bài giảng từ AI.' });
    } finally {
      setIsGeneratingJson(false);
    }
  };

  const handleRefineDraft = async () => {
    if (!draft || !chatInstruction.trim()) return;
    if (!apiKey) {
      onOpenSettings?.();
      return;
    }

    setIsRefining(true);
    setStatusMsg(null);
    try {
      const updated = await refineDraftProblemWithChat({
        currentDraft: { ...draft, grade, topic, title },
        userInstruction: chatInstruction.trim(),
        apiKey
      });
      setDraft(updated);
      setChatInstruction('');
      onApplyLessonToStage?.(updated);
      setStatusMsg({ type: 'success', text: 'Đã hiệu chỉnh bài toán theo yêu cầu của thầy!' });
    } catch (err) {
      setStatusMsg({ type: 'error', text: err.message || 'Lỗi hiệu chỉnh bài toán.' });
    } finally {
      setIsRefining(false);
    }
  };

  const handleGenerateAllAudio = async () => {
    if (!draft || timelineItems.length === 0) return;
    if (!apiKey) {
      onOpenSettings?.();
      return;
    }

    const controller = new AbortController();
    audioAbortRef.current = controller;
    setIsGeneratingAudio(true);
    setStatusMsg(null);

    const nextMap = new Map(audioMap);

    try {
      for (let i = 0; i < timelineItems.length; i++) {
        if (controller.signal.aborted) break;
        if (nextMap.has(i)) continue;

        const item = timelineItems[i];
        setAudioProgressText(`Đang tạo giọng đọc bước ${i + 1}/${timelineItems.length}...`);

        const audioRes = await generateStepAudioTTS({
          text: item.speech,
          apiKey,
          signal: controller.signal,
          onCooldownTick: (sec) => {
            if (sec > 0) {
              setAudioProgressText(`Đang chờ giới hạn API (${sec}s) ở bước ${i + 1}/${timelineItems.length}...`);
            }
          }
        });

        nextMap.set(i, audioRes);
        setAudioMap(new Map(nextMap));
      }

      if (!controller.signal.aborted) {
        setStatusMsg({
          type: 'success',
          text: `Đã tạo xong giọng đọc thuyết minh cho ${nextMap.size}/${timelineItems.length} bước!`
        });
      }
    } catch (err) {
      if (err.message !== 'ABORTED') {
        setStatusMsg({ type: 'error', text: err.message || 'Lỗi khi tạo âm thanh.' });
      }
    } finally {
      setIsGeneratingAudio(false);
      setAudioProgressText('');
      audioAbortRef.current = null;
    }
  };

  const handleStopAudioGen = () => {
    audioAbortRef.current?.abort();
  };

  const handleSaveToGithub = async () => {
    if (!draft) return;
    setIsSavingGithub(true);
    setStatusMsg(null);
    try {
      const res = await saveLessonDirectToGithub({
        config: githubConfig,
        lessonData: draft,
        metadata: { grade, topic, title },
        timelineItems,
        audioEntriesMap: audioMap,
        onProgress: (msg) => setStatusMsg({ type: 'info', text: msg })
      });
      onApplyLessonToStage?.(res.lesson, res.catalogItem);
      setStatusMsg({
        type: 'success',
        text: `Đã lưu thành công bài "${title}" lên GitHub! Trang web sẽ tự cập nhật sau ~1 phút.`
      });
    } catch (err) {
      setStatusMsg({ type: 'error', text: err.message || 'Lỗi khi lưu lên GitHub.' });
    } finally {
      setIsSavingGithub(false);
    }
  };

  const handleDownloadZip = async () => {
    if (!draft) return;
    try {
      await downloadLessonZipBackup({
        lessonData: draft,
        metadata: { grade, topic, title },
        timelineItems,
        audioEntriesMap: audioMap
      });
      setStatusMsg({ type: 'success', text: 'Đã tải xuống gói bài giảng (.zip)!' });
    } catch (err) {
      setStatusMsg({ type: 'error', text: err.message || 'Lỗi xuất tệp ZIP.' });
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex justify-end bg-slate-950/75 backdrop-blur-sm">
      <div className="w-full max-w-2xl bg-slate-900 border-l border-slate-800 h-full flex flex-col shadow-2xl">
        {/* Header */}
        <div className="flex items-center justify-between px-5 py-3.5 border-b border-slate-800 bg-slate-900/95">
          <div>
            <h2 className="text-base font-bold text-slate-100 flex items-center gap-2">
              <Sparkles className="w-4 h-4 text-emerald-400" />
              Phòng Soạn Bài &amp; Hiệu Chỉnh AI
            </h2>
            <p className="text-xs text-slate-400">
              Nhập đề toán hoặc ảnh chụp → AI dựng hình, giải chi tiết &amp; tạo giọng đọc
            </p>
          </div>
          <button
            onClick={onClose}
            className="p-2 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 transition"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-5 space-y-5">
          {statusMsg && (
            <div
              className={`p-3 rounded-xl border text-xs flex items-start gap-2.5 ${
                statusMsg.type === 'error'
                  ? 'bg-rose-950/50 border-rose-800/70 text-rose-200'
                  : statusMsg.type === 'success'
                  ? 'bg-emerald-950/50 border-emerald-800/70 text-emerald-200'
                  : 'bg-sky-950/50 border-sky-800/70 text-sky-200'
              }`}
            >
              {statusMsg.type === 'error' ? (
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-rose-400" />
              ) : (
                <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5 text-emerald-400" />
              )}
              <span>{statusMsg.text}</span>
            </div>
          )}

          {/* Bước 1: Nhập đề */}
          <div className="bg-slate-950/60 border border-slate-800 rounded-xl p-4 space-y-3">
            <label className="block text-xs font-semibold uppercase tracking-wider text-emerald-400">
              1. Đề bài toán hình học
            </label>
            <textarea
              rows={3}
              value={problemInput}
              onChange={(e) => setProblemInput(e.target.value)}
              placeholder="Nhập đề bài toán hình học THCS tại đây (hoặc tải ảnh đề bài bên dưới)..."
              className="w-full rounded-lg bg-slate-900 border border-slate-700 px-3 py-2 text-sm text-slate-100 placeholder-slate-500 focus:outline-none focus:border-emerald-500"
            />
            <div className="flex flex-wrap items-center justify-between gap-2">
              <label className="inline-flex items-center gap-2 px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-xs text-slate-200 cursor-pointer border border-slate-700 transition">
                <ImagePlus className="w-4 h-4 text-sky-400" />
                <span>{imageAttachment ? imageAttachment.name : 'Đính kèm ảnh đề bài'}</span>
                <input type="file" accept="image/*" onChange={handleImageUpload} className="hidden" />
              </label>

              <button
                onClick={handleGenerateDraft}
                disabled={isGeneratingJson}
                className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-xs font-semibold text-white transition"
              >
                {isGeneratingJson ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    Đang phân tích &amp; dựng hình...
                  </>
                ) : (
                  <>
                    <Sparkles className="w-4 h-4" />
                    AI Dựng Hình &amp; Giải Toán
                  </>
                )}
              </button>
            </div>
          </div>

          {/* Bước 2: Thông tin bài & Chat hiệu chỉnh */}
          {draft && (
            <>
              <div className="bg-slate-950/60 border border-slate-800 rounded-xl p-4 space-y-3">
                <label className="block text-xs font-semibold uppercase tracking-wider text-sky-400">
                  2. Thông tin phân loại &amp; Hiệu chỉnh nhanh
                </label>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                  <select
                    value={grade}
                    onChange={(e) => setGrade(e.target.value)}
                    className="rounded-lg bg-slate-900 border border-slate-700 px-2.5 py-1.5 text-xs text-slate-100"
                  >
                    <option value="Toán 6">Toán 6</option>
                    <option value="Toán 7">Toán 7</option>
                    <option value="Toán 8">Toán 8</option>
                    <option value="Toán 9">Toán 9</option>
                  </select>
                  <input
                    type="text"
                    value={topic}
                    onChange={(e) => setTopic(e.target.value)}
                    placeholder="Chuyên đề"
                    className="rounded-lg bg-slate-900 border border-slate-700 px-2.5 py-1.5 text-xs text-slate-100"
                  />
                  <input
                    type="text"
                    value={title}
                    onChange={(e) => setTitle(e.target.value)}
                    placeholder="Tên bài toán"
                    className="rounded-lg bg-slate-900 border border-slate-700 px-2.5 py-1.5 text-xs text-slate-100"
                  />
                </div>

                <div className="flex gap-2 pt-1">
                  <input
                    type="text"
                    value={chatInstruction}
                    onChange={(e) => setChatInstruction(e.target.value)}
                    onKeyDown={(e) => e.key === 'Enter' && handleRefineDraft()}
                    placeholder="Yêu cầu AI sửa hình/lời giải (VD: Kéo điểm A cao hơn, đổi màu cung tròn sang đỏ)..."
                    className="flex-1 rounded-lg bg-slate-900 border border-slate-700 px-3 py-1.5 text-xs text-slate-100 placeholder-slate-500 focus:outline-none focus:border-sky-500"
                  />
                  <button
                    onClick={handleRefineDraft}
                    disabled={isRefining || !chatInstruction.trim()}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-sky-600 hover:bg-sky-500 disabled:opacity-50 text-xs font-semibold text-white transition"
                  >
                    {isRefining ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Send className="w-3.5 h-3.5" />}
                    Sửa
                  </button>
                </div>
              </div>

              {/* Bước 3: Tạo âm thanh thuyết minh */}
              <div className="bg-slate-950/60 border border-slate-800 rounded-xl p-4 space-y-3">
                <div className="flex items-center justify-between">
                  <label className="text-xs font-semibold uppercase tracking-wider text-amber-400">
                    3. Giọng đọc thuyết minh ({audioMap.size}/{timelineItems.length} bước)
                  </label>
                  {isGeneratingAudio ? (
                    <button
                      onClick={handleStopAudioGen}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-rose-600 hover:bg-rose-500 text-xs font-semibold text-white"
                    >
                      <Square className="w-3.5 h-3.5" />
                      Dừng tạo
                    </button>
                  ) : (
                    <button
                      onClick={handleGenerateAllAudio}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-amber-600 hover:bg-amber-500 text-xs font-semibold text-white"
                    >
                      <Volume2 className="w-3.5 h-3.5" />
                      Tạo giọng đọc toàn bài
                    </button>
                  )}
                </div>

                {audioProgressText && (
                  <p className="text-xs text-amber-300 flex items-center gap-2">
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    {audioProgressText}
                  </p>
                )}

                <div className="max-h-44 overflow-y-auto divide-y divide-slate-800/80 border border-slate-800 rounded-lg bg-slate-900/60">
                  {timelineItems.map((it) => {
                    const ready = audioMap.get(it.index);
                    return (
                      <div key={it.index} className="px-3 py-2 flex items-center justify-between gap-2 text-xs">
                        <div className="truncate text-slate-300">
                          <span className="font-semibold text-emerald-400 mr-1.5">
                            [{it.kind} {it.index + 1}]
                          </span>
                          {it.speech}
                        </div>
                        {ready ? (
                          <button
                            onClick={() => new Audio(ready.url).play()}
                            className="shrink-0 inline-flex items-center gap-1 px-2 py-1 rounded bg-emerald-500/20 text-emerald-300 hover:bg-emerald-500/30"
                            title="Nghe thử bước này"
                          >
                            <Play className="w-3 h-3" />
                            {ready.durationSec.toFixed(1)}s
                          </button>
                        ) : (
                          <span className="shrink-0 text-[11px] text-slate-500">Chưa có</span>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>
            </>
          )}
        </div>

        {/* Footer Actions */}
        <div className="px-5 py-3.5 border-t border-slate-800 bg-slate-900 flex flex-wrap items-center justify-between gap-2">
          <button
            onClick={handleDownloadZip}
            disabled={!draft}
            className="inline-flex items-center gap-2 px-3.5 py-2 rounded-lg bg-slate-800 hover:bg-slate-700 disabled:opacity-40 text-xs font-semibold text-slate-200 border border-slate-700 transition"
          >
            <Download className="w-4 h-4 text-sky-400" />
            Tải gói .ZIP dự phòng
          </button>

          <button
            onClick={handleSaveToGithub}
            disabled={!draft || isSavingGithub}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-500 disabled:opacity-40 text-xs font-semibold text-white transition"
          >
            {isSavingGithub ? (
              <>
                <Loader2 className="w-4 h-4 animate-spin" />
                Đang lưu GitHub...
              </>
            ) : (
              <>
                <Github className="w-4 h-4" />
                Lưu trực tiếp lên GitHub
              </>
            )}
          </button>
        </div>
      </div>
    </div>
  );
}
