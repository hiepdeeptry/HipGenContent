/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState, useEffect, useRef } from 'react';
import {
  GenerationResult,
  SessionItem,
  TargetLanguage,
} from './types.ts';
import { TARGET_LANGUAGES } from './constants/languages.ts';
import {
  extractYouTubeVideoId,
  fetchYouTubeInfo,
  YouTubeInfo,
  getYouTubeThumbnails,
} from './services/youtube.ts';
import {
  translateTitle,
  translateStoryChunk,
  generateYouTubeDescription,
  generateSeoTags,
  cleanNoiseMarkers,
} from './services/deepseek.ts';
import { Sidebar } from './components/Sidebar.tsx';
import { ThumbnailModal } from './components/ThumbnailModal.tsx';
import { SettingsModal } from './components/SettingsModal.tsx';
import {
  Settings,
  Sparkles,
  Link as LinkIcon,
  Copy,
  Check,
  Download,
  Eye,
  Rocket,
  Loader2,
  ChevronDown,
  ChevronUp,
  X,
  FileText,
  Video,
  Hash,
  Share2,
} from 'lucide-react';

// Storage Keys
const LEGACY_STORAGE_KEY_SETTINGS = 'hipne_setting'; // bản cũ từng lưu API key ở trình duyệt
const STORAGE_KEY_SESSIONS = 'hipne_history';

export default function App() {
  // Sessions State - loaded from localStorage only
  const [sessions, setSessions] = useState<SessionItem[]>(() => {
    try {
      const saved = localStorage.getItem(STORAGE_KEY_SESSIONS);
      if (saved) {
        const parsed: SessionItem[] = JSON.parse(saved);
        // Phiên đang chạy mà trang bị tải lại thì tiến trình đã mất -> đánh dấu lỗi
        return parsed.map((x) =>
          x.status === 'running'
            ? {
                ...x,
                status: 'error' as const,
                step: undefined,
                error: 'Bị gián đoạn do tải lại trang. Chọn phiên này rồi bấm "BẮT ĐẦU TẠO" để chạy lại.',
              }
            : x
        );
      }
    } catch (e) {
      console.warn('Failed to parse sessions:', e);
    }
    return [];
  });

  // Always start with a clean new session on first load or refresh
  const [currentSessionId, setCurrentSessionId] = useState<string | null>(null);

  // Input State: clean and empty for new session
  const [inputText, setInputText] = useState('');
  const [youtubeUrl, setYoutubeUrl] = useState('');
  const [selectedLanguageId, setSelectedLanguageId] = useState('vi');

  // YouTube Info State
  const [youtubeInfo, setYoutubeInfo] = useState<YouTubeInfo | null>(null);
  const [loadingYoutube, setLoadingYoutube] = useState(false);

  // Kết quả / trạng thái chạy được suy ra từ phiên đang xem (mỗi phiên chạy độc lập)
  const currentSession = sessions.find((x) => x.id === currentSessionId) || null;
  const currentResult: GenerationResult | null = currentSession ? currentSession.data : null;
  const isGenerating = currentSession?.status === 'running';
  const generationStep = currentSession?.step || '';

  // Ref để các tác vụ chạy nền luôn đọc được trạng thái mới nhất
  const sessionsRef = useRef(sessions);
  sessionsRef.current = sessions;
  const currentSessionIdRef = useRef(currentSessionId);
  currentSessionIdRef.current = currentSessionId;

  // UI state
  const [showThumbnailModal, setShowThumbnailModal] = useState(false);
  const [showSettings, setShowSettings] = useState(false);
  const [isSidebarCollapsed, setIsSidebarCollapsed] = useState(false);
  const [translationCollapsed, setTranslationCollapsed] = useState(false);
  const [toastMessage, setToastMessage] = useState<string | null>(null);

  const toastTimerRef = useRef<NodeJS.Timeout | null>(null);

  // Show Toast helper
  const showToast = (msg: string) => {
    if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    setToastMessage(msg);
    toastTimerRef.current = setTimeout(() => {
      setToastMessage(null);
    }, 3000);
  };

  // Copy helper
  const copyToClipboard = async (text: string, label: string) => {
    try {
      await navigator.clipboard.writeText(text);
      showToast(`Đã copy ${label}!`);
    } catch {
      showToast('Không thể sao chép vào bộ nhớ tạm.');
    }
  };

  // Lưu lịch sử vào localStorage mỗi khi danh sách phiên thay đổi
  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY_SESSIONS, JSON.stringify(sessions));
    } catch (e) {
      console.warn('Không thể lưu lịch sử phiên (có thể đã đầy bộ nhớ):', e);
    }
  }, [sessions]);

  // Cập nhật một phiên theo id — an toàn khi nhiều phiên chạy song song
  const patchSession = (
    id: string,
    patch: Partial<Omit<SessionItem, 'data'>> & { data?: Partial<GenerationResult> }
  ) => {
    setSessions((prev) =>
      prev.map((x) =>
        x.id === id ? { ...x, ...patch, data: { ...x.data, ...(patch.data || {}) } } : x
      )
    );
  };

  // Tự đặt tên phiên (bỏ qua nếu người dùng đã tự đổi tên)
  const setAutoTitle = (id: string, title: string) => {
    if (!title) return;
    setSessions((prev) =>
      prev.map((x) => (x.id === id && !x.titleEdited ? { ...x, title } : x))
    );
  };

  // Xóa API key cũ (nếu có) còn sót trong localStorage của trình duyệt
  useEffect(() => {
    localStorage.removeItem(LEGACY_STORAGE_KEY_SETTINGS);
  }, []);

  // Handle YouTube URL change & auto-detect
  useEffect(() => {
    if (!youtubeUrl.trim()) {
      setYoutubeInfo(null);
      return;
    }

    const videoId = extractYouTubeVideoId(youtubeUrl);
    if (!videoId) {
      setYoutubeInfo(null);
      return;
    }

    let isMounted = true;
    setLoadingYoutube(true);

    fetchYouTubeInfo(youtubeUrl)
      .then((info) => {
        if (isMounted && info) {
          setYoutubeInfo(info);
        }
      })
      .catch((err) => {
        console.warn('Failed to load YouTube info:', err);
      })
      .finally(() => {
        if (isMounted) setLoadingYoutube(false);
      });

    return () => {
      isMounted = false;
    };
  }, [youtubeUrl]);

  // Handle selecting a session from history
  const handleSelectSession = (id: string) => {
    const found = sessions.find((x) => x.id === id);
    if (found) {
      setCurrentSessionId(found.id);
      setInputText(found.data.originalText || '');
      setYoutubeUrl(found.data.youtubeUrl || '');
      setSelectedLanguageId(found.data.targetLanguage || 'vi');
      if (found.data.youtubeVideoId) {
        const thumbs = getYouTubeThumbnails(found.data.youtubeVideoId);
        setYoutubeInfo({
          videoId: found.data.youtubeVideoId,
          title: found.data.youtubeOriginalTitle || '',
          thumbnailUrl: thumbs.maxRes,
          maxResThumbnailUrl: thumbs.maxRes,
        });
      } else {
        setYoutubeInfo(null);
      }
    }
  };

  // Tạo phiên mới (form trống). Các phiên đang chạy vẫn tiếp tục chạy nền.
  const handleNewSession = () => {
    setCurrentSessionId(null);
    setInputText('');
    setYoutubeUrl('');
    setYoutubeInfo(null);
    showToast('Đã tạo phiên mới. Hãy dán nội dung hoặc link YouTube!');
  };

  // Handle Delete Session
  const handleDeleteSession = (id: string, e: React.MouseEvent) => {
    e.stopPropagation();
    const target = sessions.find((x) => x.id === id);
    if (
      target?.status === 'running' &&
      !window.confirm('Phiên này đang chạy. Xóa sẽ dừng các bước còn lại. Vẫn xóa?')
    ) {
      return;
    }
    const updated = sessions.filter((x) => x.id !== id);
    setSessions(updated);
    if (currentSessionId === id) {
      if (updated.length > 0) {
        handleSelectSession(updated[0].id);
      } else {
        handleNewSession();
      }
    }
    showToast('Đã xóa phiên khỏi lịch sử.');
  };

  // Đổi tên phiên
  const handleRenameSession = (id: string, title: string) => {
    const t = title.trim();
    if (!t) return;
    setSessions((prev) =>
      prev.map((x) => (x.id === id ? { ...x, title: t, titleEdited: true } : x))
    );
  };

  // Handle Clear All Sessions
  const handleClearAllSessions = () => {
    const running = sessions.some((x) => x.status === 'running');
    const msg = running
      ? 'Có phiên đang chạy. Xóa tất cả sẽ dừng các bước còn lại của chúng. Vẫn xóa toàn bộ lịch sử?'
      : 'Bạn có chắc chắn muốn xóa toàn bộ lịch sử các phiên không?';
    if (window.confirm(msg)) {
      setSessions([]);
      handleNewSession();
      showToast('Đã xóa tất cả các phiên.');
    }
  };

  // Download Thumbnail Helper
  const handleDownloadThumbnail = async () => {
    if (!youtubeInfo) return;
    try {
      const response = await fetch(youtubeInfo.maxResThumbnailUrl);
      const blob = await response.blob();
      const blobUrl = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = blobUrl;
      a.download = `youtube_thumbnail_${youtubeInfo.videoId}.jpg`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(blobUrl);
      showToast('Đã tải ảnh thumbnail HD về máy!');
    } catch {
      // Fallback: direct link open
      window.open(youtubeInfo.maxResThumbnailUrl, '_blank');
    }
  };

  // Tách văn bản dài thành các phần ~15.000 ký tự, cắt tại cuối đoạn / cuối câu.
  // `seps` = khoảng trắng gốc giữa phần i và i+1, dùng để ghép lại đúng bố cục.
  const chunkText = (
    text: string,
    maxChunkLength = 15000
  ): { chunks: string[]; seps: string[] } => {
    const src = text.trim();
    if (src.length <= maxChunkLength) return { chunks: [src], seps: [] };

    const chunks: string[] = [];
    const seps: string[] = [];
    const minCut = Math.floor(maxChunkLength * 0.5); // tránh cắt quá sớm
    const sentenceEnd = /(?:[.!?…]["'”’»)\]]*(?=\s)|[。！？]["'”’»)\]」』]*)/g;
    let rest = src;

    while (rest.length > maxChunkLength) {
      const win = rest.slice(0, maxChunkLength);
      let cut = -1;

      // Ưu tiên 1: cuối đoạn văn (dòng trống)
      const para = win.lastIndexOf('\n\n');
      if (para >= minCut) cut = para;

      // Ưu tiên 2: cuối câu (. ! ? … 。！？)
      if (cut < 0) {
        let last = -1;
        for (const m of win.matchAll(sentenceEnd)) last = m.index! + m[0].length;
        if (last >= minCut) cut = last;
      }

      // Ưu tiên 3: xuống dòng / khoảng trắng gần nhất
      if (cut < 0) {
        const sp = Math.max(win.lastIndexOf('\n'), win.lastIndexOf(' '));
        if (sp >= minCut) cut = sp;
      }

      // Cuối cùng: cắt cứng
      if (cut < 0) cut = maxChunkLength;

      chunks.push(rest.slice(0, cut).trim());
      const tail = rest.slice(cut);
      const ws = tail.match(/^\s*/)![0];
      seps.push(ws.includes('\n\n') ? '\n\n' : ws.includes('\n') ? '\n' : ws ? ' ' : '');
      rest = tail.slice(ws.length);
    }

    if (rest.trim()) chunks.push(rest.trim());
    return { chunks, seps };
  };

  // Main Generation Handler — mỗi lần bấm tạo một phiên riêng, chạy nền độc lập
  const handleStartGeneration = async () => {
    if (!inputText.trim() && !youtubeUrl.trim()) {
      showToast('Vui lòng dán văn bản nội dung hoặc link YouTube!');
      return;
    }
    if (isGenerating) return; // phiên đang xem vẫn đang chạy

    const targetLang =
      TARGET_LANGUAGES.find((l) => l.id === selectedLanguageId) || TARGET_LANGUAGES[0];

    // Chụp lại đầu vào tại thời điểm bấm (người dùng có thể đổi form ngay sau đó)
    const rawText = inputText;
    const url = youtubeUrl;
    const videoId = extractYouTubeVideoId(url);
    const originalTitle = youtubeInfo?.title || '';

    const now = new Date();
    const timeStr = `${String(now.getHours()).padStart(2, '0')}:${String(
      now.getMinutes()
    ).padStart(2, '0')}:${String(now.getSeconds()).padStart(2, '0')} • ${now.getDate()}/${
      now.getMonth() + 1
    }/${now.getFullYear()}`;

    const sessionId = `session-${Date.now()}`;
    const initialTitle =
      originalTitle ||
      rawText.slice(0, 32).replace(/\n/g, ' ') + (rawText.length > 32 ? '...' : '') ||
      'Phiên dịch mới';

    const newSession: SessionItem = {
      id: sessionId,
      title: initialTitle,
      timestamp: timeStr,
      createdAt: Date.now(),
      status: 'running',
      step: 'Đang khởi tạo...',
      data: {
        id: sessionId,
        timestamp: timeStr,
        originalText: rawText,
        youtubeUrl: url,
        youtubeVideoId: videoId || undefined,
        youtubeOriginalTitle: originalTitle || undefined,
        thumbnailUrl: videoId ? getYouTubeThumbnails(videoId).maxRes : undefined,
        targetLanguage: targetLang.id,
        chunks: [],
        fullTranslation: '',
        youtubeDescription: '',
        seoTags: '',
      },
    };

    sessionsRef.current = [newSession, ...sessionsRef.current];
    setSessions((prev) => [newSession, ...prev]);
    setCurrentSessionId(sessionId);

    // Phiên đã bị xóa giữa chừng thì dừng các bước còn lại
    const alive = () => sessionsRef.current.some((x) => x.id === sessionId);
    const setStep = (step: string) => patchSession(sessionId, { step });
    const titleOf = () =>
      sessionsRef.current.find((x) => x.id === sessionId)?.title || 'Phiên dịch';
    const isViewing = () => currentSessionIdRef.current === sessionId;

    try {
      // 1. Dịch Tiêu Đề (nếu có tiêu đề YouTube)
      if (originalTitle) {
        setStep('Đang dịch tiêu đề nguyên nghĩa...');
        let translatedTitle = originalTitle; // fallback
        try {
          translatedTitle = await translateTitle(originalTitle, targetLang);
        } catch (err) {
          console.warn('Translate title error:', err);
        }
        if (!alive()) return;
        patchSession(sessionId, { data: { youtubeTranslatedTitle: translatedTitle } });
        setAutoTitle(sessionId, translatedTitle);
      }

      // 2. Dịch văn bản: tách ~15.000 ký tự theo dấu câu, gửi song song, ghép lại thành 1 bản
      // Làm sạch [music], [hắng giọng], >> << trước khi tách đoạn & dịch
      const textToTranslate = cleanNoiseMarkers(rawText.trim() || originalTitle);
      const { chunks: textChunks, seps } = chunkText(textToTranslate);

      let doneCount = 0;
      const updateStep = () =>
        setStep(`Đang dịch văn học (${doneCount}/${textChunks.length} phần hoàn tất)...`);
      updateStep();

      const translatedParts = await Promise.all(
        textChunks.map(async (part) => {
          let result: string;
          try {
            result = await translateStoryChunk(part, targetLang);
          } catch {
            result = await translateStoryChunk(part, targetLang); // thử lại 1 lần
          }
          doneCount++;
          if (alive()) updateStep();
          return result;
        })
      );

      const fullTranslation = translatedParts.reduce(
        (acc, part, i) => acc + part + (i < translatedParts.length - 1 ? seps[i] : ''),
        ''
      );
      if (!alive()) return;
      patchSession(sessionId, { data: { fullTranslation } });

      // 3. Tạo Mô Tả YouTube (4 phần chuẩn viral)
      setStep('Đang tạo mô tả YouTube chuyên nghiệp...');
      const storyContext = fullTranslation || textToTranslate;
      const youtubeDescription = await generateYouTubeDescription(storyContext, targetLang);
      if (!alive()) return;
      patchSession(sessionId, { data: { youtubeDescription } });

      // 4. Tạo SEO Tags Viral (<400 ký tự)
      setStep('Đang tạo bộ thẻ SEO tags tối ưu...');
      const seoTags = await generateSeoTags(storyContext, targetLang);
      if (!alive()) return;
      patchSession(sessionId, { status: 'done', step: undefined, data: { seoTags } });

      showToast(
        isViewing()
          ? 'Đã tạo thành công toàn bộ nội dung!'
          : `Phiên "${titleOf()}" đã hoàn thành!`
      );
    } catch (err: any) {
      console.error('Generation failed:', err);
      const msg = err?.message || 'Có lỗi xảy ra trong quá trình tạo nội dung.';
      if (!alive()) return;
      patchSession(sessionId, { status: 'error', step: undefined, error: msg });
      showToast(isViewing() ? msg : `Phiên "${titleOf()}" bị lỗi: ${msg}`);
    }
  };

  const selectedLang =
    TARGET_LANGUAGES.find((l) => l.id === selectedLanguageId) || TARGET_LANGUAGES[0];

  return (
    <div className="flex h-screen w-screen overflow-hidden bg-[#f4f7fb] text-slate-800 font-sans antialiased">
      {/* Toast Notification */}
      {toastMessage && (
        <div className="fixed top-6 right-6 z-50 flex items-center gap-2.5 px-4 py-3 rounded-2xl bg-slate-900/90 text-white text-xs font-semibold shadow-xl border border-slate-700/60 backdrop-blur-md animate-in slide-in-from-top-3 fade-in duration-200">
          <Check className="w-4 h-4 text-emerald-400 shrink-0" />
          <span>{toastMessage}</span>
        </div>
      )}

      {/* Left Sidebar */}
      <Sidebar
        sessions={sessions}
        currentSessionId={currentSessionId}
        onSelectSession={handleSelectSession}
        onNewSession={handleNewSession}
        onDeleteSession={handleDeleteSession}
        onRenameSession={handleRenameSession}
        onClearAll={handleClearAllSessions}
        isCollapsed={isSidebarCollapsed}
        onToggleCollapse={() => setIsSidebarCollapsed(!isSidebarCollapsed)}
      />

      {/* Main Content Area */}
      <main className="flex-1 flex flex-col h-full overflow-y-auto">
        {/* Top Header Bar */}
        <header className="sticky top-0 z-10 px-8 py-5 flex items-center justify-between bg-white/80 backdrop-blur-md border-b border-slate-200/70">
          <div className="flex-1 text-center">
            <h1 className="text-2xl lg:text-3xl font-black italic tracking-wide text-transparent bg-clip-text bg-gradient-to-r from-blue-700 via-blue-600 to-indigo-700">
              Hịp Nè
            </h1>
            <p className="text-[11px] font-bold tracking-widest text-slate-400 uppercase mt-0.5">
              Dịch - Việt Content - Mô Tả - Hastag
            </p>
          </div>

        </header>

        {/* Scrollable Workspace */}
        <div className="flex-1 max-w-5xl w-full mx-auto p-6 md:p-8 space-y-8">
          {/* Main Input Form Card */}
          <div className="bg-white rounded-3xl p-6 md:p-7 shadow-xs border border-slate-200/80 space-y-5">
            {/* Large Text Area */}
            <div className="relative">
              <textarea
                value={inputText}
                onChange={(e) => setInputText(e.target.value)}
                placeholder="Dán văn bản nội dung cần xử lý vào đây (Không giới hạn độ dài)..."
                rows={6}
                className="w-full p-4 pb-8 rounded-2xl border border-slate-200 bg-slate-50/40 text-slate-800 text-sm leading-relaxed placeholder:text-slate-400 focus:outline-hidden focus:ring-2 focus:ring-blue-500 focus:bg-white transition-all resize-y"
              />
              <span className="absolute bottom-3 right-4 text-[11px] font-mono text-slate-400 select-none">
                {inputText.length.toLocaleString('vi-VN')} ký tự
              </span>
            </div>

            {/* YouTube Link Input Area */}
            <div className="space-y-3">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2 text-xs font-bold text-slate-800 tracking-wider uppercase">
                  <span className="w-4 h-4 rounded-sm bg-blue-600 text-white flex items-center justify-center text-[10px]">
                    ▶
                  </span>
                  <span>DÁN LINK YOUTUBE VIDEO (TÙY CHỌN)</span>
                </div>
                {youtubeInfo && (
                  <span className="text-[11px] font-semibold text-emerald-700 bg-emerald-50 border border-emerald-200 px-3 py-0.5 rounded-full flex items-center gap-1.5">
                    ✓ ĐÃ NHẬN DIỆN VIDEO
                  </span>
                )}
              </div>

              <div className="relative flex items-center">
                <div className="absolute left-4 text-slate-400 pointer-events-none">
                  <LinkIcon className="w-4 h-4" />
                </div>
                <input
                  type="text"
                  value={youtubeUrl}
                  onChange={(e) => setYoutubeUrl(e.target.value)}
                  placeholder="Dán URL YouTube (ví dụ: https://www.youtube.com/watch?v=... hoặc https://youtu.be/...)"
                  className="w-full pl-11 pr-10 py-3 rounded-2xl border border-slate-200 bg-slate-50/40 text-slate-800 text-sm placeholder:text-slate-400 focus:outline-hidden focus:ring-2 focus:ring-blue-500 focus:bg-white transition-all font-mono"
                />
                {youtubeUrl && (
                  <button
                    onClick={() => {
                      setYoutubeUrl('');
                      setYoutubeInfo(null);
                    }}
                    className="absolute right-3.5 text-slate-400 hover:text-slate-600 cursor-pointer"
                  >
                    <X className="w-4 h-4" />
                  </button>
                )}
              </div>

              {/* YouTube Video Preview Card */}
              {loadingYoutube ? (
                <div className="p-4 rounded-2xl bg-slate-50 border border-slate-200 flex items-center justify-center gap-2 text-xs text-slate-500">
                  <Loader2 className="w-4 h-4 animate-spin text-blue-600" />
                  <span>Đang tải thông tin video YouTube...</span>
                </div>
              ) : (
                youtubeInfo && (
                  <div className="p-3.5 rounded-2xl bg-slate-50/80 border border-slate-200 flex flex-col sm:flex-row items-center gap-4">
                    <img
                      src={youtubeInfo.thumbnailUrl}
                      alt={youtubeInfo.title}
                      className="w-full sm:w-32 aspect-video rounded-xl object-cover shadow-2xs border border-slate-200"
                    />
                    <div className="flex-1 min-w-0 w-full space-y-2">
                      <p className="text-xs font-semibold text-slate-800 line-clamp-2">
                        {youtubeInfo.title}
                      </p>
                      <div className="flex items-center gap-2 flex-wrap">
                        <button
                          type="button"
                          onClick={() => setShowThumbnailModal(true)}
                          className="px-2.5 py-1 rounded-lg bg-white border border-slate-200 hover:bg-slate-100 text-[11px] font-medium text-slate-700 flex items-center gap-1 cursor-pointer transition-colors shadow-2xs"
                        >
                          <Eye className="w-3 h-3 text-blue-600" />
                          <span>Xem ảnh</span>
                        </button>
                        <button
                          type="button"
                          onClick={handleDownloadThumbnail}
                          className="px-2.5 py-1 rounded-lg bg-white border border-slate-200 hover:bg-slate-100 text-[11px] font-medium text-slate-700 flex items-center gap-1 cursor-pointer transition-colors shadow-2xs"
                        >
                          <Download className="w-3 h-3 text-blue-600" />
                          <span>Tải về</span>
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            copyToClipboard(youtubeInfo.maxResThumbnailUrl, 'link Thumbnail HD')
                          }
                          className="px-2.5 py-1 rounded-lg bg-white border border-slate-200 hover:bg-slate-100 text-[11px] font-medium text-slate-700 flex items-center gap-1 cursor-pointer transition-colors shadow-2xs"
                        >
                          <Copy className="w-3 h-3 text-slate-500" />
                          <span>Copy HD</span>
                        </button>
                      </div>
                    </div>
                  </div>
                )
              )}
            </div>

            {/* Language & Submit Action */}
            <div className="pt-2 flex flex-col sm:flex-row items-stretch sm:items-end justify-between gap-4">
              <div className="space-y-1.5 flex-1 max-w-sm">
                <label className="text-[11px] font-bold text-slate-500 uppercase tracking-wider block">
                  NGÔN NGỮ MỤC TIÊU
                </label>
                <div className="relative">
                  <select
                    value={selectedLanguageId}
                    onChange={(e) => setSelectedLanguageId(e.target.value)}
                    className="w-full appearance-none px-4 py-3 rounded-2xl border border-slate-200 bg-white text-slate-800 text-sm font-medium focus:outline-hidden focus:ring-2 focus:ring-blue-500 cursor-pointer shadow-2xs"
                  >
                    {TARGET_LANGUAGES.map((lang) => (
                      <option key={lang.id} value={lang.id}>
                        {lang.name}
                      </option>
                    ))}
                  </select>
                  <ChevronDown className="w-4 h-4 text-slate-400 absolute right-4 top-1/2 -translate-y-1/2 pointer-events-none" />
                </div>
              </div>

              <button
                type="button"
                onClick={handleStartGeneration}
                disabled={isGenerating}
                className="py-3 px-8 rounded-2xl bg-gradient-to-r from-blue-600 to-indigo-600 hover:from-blue-500 hover:to-indigo-500 active:from-blue-700 active:to-indigo-700 text-white font-bold text-sm shadow-md shadow-blue-500/25 flex items-center justify-center gap-2.5 transition-all cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed shrink-0"
              >
                {isGenerating ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    <span>{generationStep || 'Đang tạo...'}</span>
                  </>
                ) : (
                  <>
                    <Rocket className="w-4 h-4" />
                    <span>BẮT ĐẦU TẠO</span>
                  </>
                )}
              </button>
            </div>
          </div>

          {/* Thông báo lỗi của phiên đang xem */}
          {currentSession?.status === 'error' && (
            <div className="p-4 rounded-2xl bg-red-50 border border-red-200 text-sm text-red-700 leading-relaxed">
              ⚠️ {currentSession.error || 'Có lỗi xảy ra trong quá trình tạo nội dung.'}
              {currentResult && (currentResult.fullTranslation || currentResult.youtubeTranslatedTitle) && (
                <span className="block mt-1 text-xs text-red-600/80">
                  Các phần đã hoàn thành trước khi lỗi vẫn được giữ lại bên dưới.
                </span>
              )}
            </div>
          )}

          {/* Generated Results Area */}
          {currentResult && (
            <div className="space-y-8 animate-in fade-in slide-in-from-bottom-4 duration-300">
              {/* Section: Video Title & Thumbnail */}
              {(currentResult.youtubeVideoId || currentResult.youtubeTranslatedTitle) && (
                <div className="bg-white rounded-3xl p-6 md:p-7 shadow-xs border border-slate-200/80 space-y-5">
                  <div className="flex items-center gap-2 text-sm font-bold text-slate-900">
                    <span className="w-4 h-4 rounded-sm bg-blue-600 text-white flex items-center justify-center text-[10px]">
                      ▶
                    </span>
                    <span>
                      Tiêu Đề & Thumbnail YouTube ({selectedLang.name})
                    </span>
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-12 gap-6 items-start">
                    {/* Thumbnail Column */}
                    {currentResult.youtubeVideoId && (
                      <div className="md:col-span-5 bg-slate-50/70 p-4 rounded-2xl border border-slate-200 space-y-3">
                        <div className="flex items-center justify-between">
                          <span className="text-[11px] font-bold text-slate-500 uppercase tracking-wider flex items-center gap-1.5">
                            🖼️ THUMBNAIL VIDEO YOUTUBE
                          </span>
                          <div className="flex items-center gap-1.5">
                            <button
                              onClick={() => setShowThumbnailModal(true)}
                              className="px-2.5 py-1 rounded-lg bg-white border border-slate-200 hover:bg-slate-100 text-[11px] font-semibold text-slate-700 flex items-center gap-1 cursor-pointer transition-colors shadow-2xs"
                            >
                              <Eye className="w-3 h-3 text-blue-600" />
                              Xem ảnh
                            </button>
                            <button
                              onClick={handleDownloadThumbnail}
                              className="px-2.5 py-1 rounded-lg bg-white border border-slate-200 hover:bg-slate-100 text-[11px] font-semibold text-blue-700 flex items-center gap-1 cursor-pointer transition-colors shadow-2xs"
                            >
                              <Download className="w-3 h-3" />
                              Tải ảnh
                            </button>
                            <button
                              onClick={() =>
                                copyToClipboard(
                                  currentResult.thumbnailUrl || '',
                                  'link Thumbnail HD'
                                )
                              }
                              className="px-2.5 py-1 rounded-lg bg-white border border-slate-200 hover:bg-slate-100 text-[11px] font-semibold text-slate-700 flex items-center gap-1 cursor-pointer transition-colors shadow-2xs"
                            >
                              <Copy className="w-3 h-3" />
                              Copy HD
                            </button>
                          </div>
                        </div>

                        <div
                          className="relative aspect-video rounded-xl overflow-hidden shadow-xs cursor-pointer group"
                          onClick={() => setShowThumbnailModal(true)}
                        >
                          <img
                            src={currentResult.thumbnailUrl}
                            alt="YouTube Thumbnail"
                            className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                          />
                          <div className="absolute inset-0 bg-black/20 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center">
                            <span className="px-3 py-1.5 rounded-full bg-black/70 text-white text-xs font-semibold flex items-center gap-1">
                              <Eye className="w-3.5 h-3.5" /> Xem phóng to
                            </span>
                          </div>
                        </div>
                      </div>
                    )}

                    {/* Titles Column */}
                    <div
                      className={`${
                        currentResult.youtubeVideoId ? 'md:col-span-7' : 'md:col-span-12'
                      } space-y-4`}
                    >
                      {/* Original Title */}
                      {currentResult.youtubeOriginalTitle && (
                        <div className="space-y-1.5">
                          <label className="text-[11px] font-bold text-slate-400 uppercase tracking-wider block">
                            TIÊU ĐỀ GỐC
                          </label>
                          <div className="p-3.5 rounded-2xl bg-slate-50 border border-slate-200 text-xs text-slate-700 font-medium leading-relaxed">
                            {currentResult.youtubeOriginalTitle}
                          </div>
                        </div>
                      )}

                      {/* Translated Title */}
                      {currentResult.youtubeTranslatedTitle && (
                        <div className="space-y-2">
                          <div className="flex items-center justify-between flex-wrap gap-2">
                            <label className="text-[11px] font-bold text-slate-800 uppercase tracking-wider flex items-center gap-2">
                              <span className="w-1.5 h-3 bg-blue-600 rounded-full"></span>
                              BẢN DỊCH NGUYÊN NGHĨA (ĐÚNG 100% CẤU TRÚC & NGỮ NGHĨA)
                            </label>
                            <div className="flex items-center gap-2">
                              <span
                                className={`text-[11px] font-semibold px-2.5 py-0.5 rounded-full border ${
                                  currentResult.youtubeTranslatedTitle.length <= 100
                                    ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                                    : 'bg-amber-50 text-amber-700 border-amber-200'
                                }`}
                              >
                                {currentResult.youtubeTranslatedTitle.length} ký tự (Chuẩn YouTube ≤ 100)
                              </span>
                              <button
                                onClick={() =>
                                  copyToClipboard(
                                    currentResult.youtubeTranslatedTitle || '',
                                    'tiêu đề dịch'
                                  )
                                }
                                className="px-3 py-1 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold flex items-center gap-1 shadow-xs cursor-pointer transition-colors"
                              >
                                <Copy className="w-3 h-3" />
                                Copy
                              </button>
                            </div>
                          </div>
                          <div className="p-4 rounded-2xl bg-white border border-slate-200 shadow-2xs text-sm font-bold text-slate-900 leading-relaxed border-l-4 border-l-blue-600">
                            {currentResult.youtubeTranslatedTitle}
                          </div>
                        </div>
                      )}
                    </div>
                  </div>
                </div>
              )}

              {/* Section 01: Bản Dịch Văn Học */}
              {currentResult.fullTranslation && (
                <div className="bg-white rounded-3xl p-6 md:p-7 shadow-xs border border-slate-200/80 space-y-4">
                  <div className="flex items-center justify-between pb-3 border-b border-slate-100 flex-wrap gap-2">
                    <div className="flex items-center gap-3">
                      <span className="w-7 h-7 rounded-xl bg-blue-100 text-blue-700 font-bold text-xs flex items-center justify-center">
                        01
                      </span>
                      <h2 className="text-base font-bold text-slate-900 tracking-tight">
                        Bản Dịch ({selectedLang.name})
                      </h2>
                    </div>

                    <div className="flex items-center gap-2">
                      <button
                        onClick={() => setTranslationCollapsed(!translationCollapsed)}
                        className="px-3 py-1.5 rounded-xl bg-slate-50 hover:bg-slate-100 border border-slate-200 text-xs font-semibold text-slate-700 flex items-center gap-1 transition-colors cursor-pointer"
                      >
                        {translationCollapsed ? (
                          <>
                            <ChevronDown className="w-3.5 h-3.5 text-blue-600" /> Xem chi tiết
                          </>
                        ) : (
                          <>
                            <ChevronUp className="w-3.5 h-3.5 text-blue-600" /> Thu gọn
                          </>
                        )}
                      </button>
                      <button
                        onClick={() =>
                          copyToClipboard(currentResult.fullTranslation, 'toàn bộ bản dịch')
                        }
                        className="px-3.5 py-1.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold flex items-center gap-1.5 shadow-xs transition-colors cursor-pointer"
                      >
                        <Copy className="w-3.5 h-3.5" />
                        Copy
                      </button>
                    </div>
                  </div>

                  {!translationCollapsed && (
                    <div className="space-y-4 pt-1">
                      <div className="rounded-2xl border border-slate-100 bg-slate-50/50 p-4 space-y-3">
                        <div className="text-xs font-bold tracking-wider uppercase text-slate-500 pb-2 border-b border-slate-200/60">
                          {currentResult.fullTranslation.length.toLocaleString('vi-VN')} KÝ TỰ
                        </div>
                        <div className="max-h-[480px] overflow-y-auto pr-2 text-sm text-slate-800 leading-relaxed font-serif whitespace-pre-line">
                          {currentResult.fullTranslation}
                        </div>
                      </div>
                    </div>
                  )}
                </div>
              )}

              {/* Section 02: Mô Tả YouTube */}
              {currentResult.youtubeDescription && (
                <div className="bg-white rounded-3xl p-6 md:p-7 shadow-xs border border-slate-200/80 space-y-4">
                  <div className="flex items-center justify-between pb-3 border-b border-slate-100 flex-wrap gap-2">
                    <div className="flex items-center gap-3">
                      <span className="w-7 h-7 rounded-xl bg-emerald-100 text-emerald-700 font-bold text-xs flex items-center justify-center">
                        02
                      </span>
                      <h2 className="text-base font-bold text-slate-900 tracking-tight">
                        Mô Tả YouTube ({selectedLang.name})
                      </h2>
                    </div>

                    <div className="flex items-center gap-3">
                      <span className="text-xs font-semibold px-2.5 py-1 rounded-full bg-slate-100 text-slate-600">
                        {currentResult.youtubeDescription.length} ký tự
                      </span>
                      <button
                        onClick={() =>
                          copyToClipboard(currentResult.youtubeDescription, 'mô tả YouTube')
                        }
                        className="px-3.5 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold flex items-center gap-1.5 shadow-xs transition-colors cursor-pointer"
                      >
                        <Copy className="w-3.5 h-3.5" />
                        Copy Mô Tả
                      </button>
                    </div>
                  </div>

                  <div className="p-5 rounded-2xl bg-slate-50/70 border border-slate-200 text-sm text-slate-800 leading-relaxed whitespace-pre-line font-sans">
                    {currentResult.youtubeDescription}
                  </div>
                </div>
              )}

              {/* Section 03: SEO Tags Viral */}
              {currentResult.seoTags && (
                <div className="bg-white rounded-3xl p-6 md:p-7 shadow-xs border border-slate-200/80 space-y-4">
                  <div className="flex items-center justify-between pb-3 border-b border-slate-100 flex-wrap gap-2">
                    <div className="flex items-center gap-3">
                      <span className="w-7 h-7 rounded-xl bg-amber-100 text-amber-700 font-bold text-xs flex items-center justify-center">
                        03
                      </span>
                      <h2 className="text-base font-bold text-slate-900 tracking-tight">
                        SEO Tags Viral
                      </h2>
                    </div>

                    <div className="flex items-center gap-3">
                      <span
                        className={`text-xs font-semibold px-2.5 py-1 rounded-full border ${
                          currentResult.seoTags.length <= 400
                            ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                            : 'bg-amber-50 text-amber-700 border-amber-200'
                        }`}
                      >
                        {currentResult.seoTags.length} / 400 ký tự (Tối đa 400)
                      </span>
                      <button
                        onClick={() => copyToClipboard(currentResult.seoTags, 'SEO Tags')}
                        className="px-3.5 py-1.5 rounded-xl bg-slate-800 hover:bg-slate-900 text-white text-xs font-semibold flex items-center gap-1.5 shadow-xs transition-colors cursor-pointer"
                      >
                        <Copy className="w-3.5 h-3.5" />
                        Copy Tags
                      </button>
                    </div>
                  </div>

                  <div className="p-4 rounded-2xl bg-amber-50/20 border border-amber-100/80 text-xs font-mono text-slate-700 leading-relaxed break-words">
                    {currentResult.seoTags}
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      </main>

      {/* Nút Cài đặt API — góc dưới bên phải */}
      <button
        onClick={() => setShowSettings(true)}
        title="Cài đặt API"
        aria-label="Cài đặt API"
        className="fixed bottom-6 right-6 z-40 w-12 h-12 rounded-full bg-white border border-slate-200 shadow-lg shadow-slate-900/10 text-slate-500 hover:text-blue-600 hover:border-blue-300 hover:rotate-45 flex items-center justify-center transition-all duration-300 cursor-pointer"
      >
        <Settings className="w-5 h-5" />
      </button>

      <SettingsModal
        isOpen={showSettings}
        onClose={() => setShowSettings(false)}
        onSaved={showToast}
      />

      {/* Thumbnail High-Res Modal */}
      {youtubeInfo && (
        <ThumbnailModal
          isOpen={showThumbnailModal}
          onClose={() => setShowThumbnailModal(false)}
          imageUrl={youtubeInfo.maxResThumbnailUrl}
          title={youtubeInfo.title}
          onCopyUrl={() =>
            copyToClipboard(youtubeInfo.maxResThumbnailUrl, 'link Thumbnail HD')
          }
          onDownload={handleDownloadThumbnail}
        />
      )}
    </div>
  );
}