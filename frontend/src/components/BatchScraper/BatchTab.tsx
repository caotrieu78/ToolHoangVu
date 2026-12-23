import React, { useState, useEffect } from 'react';
import {
  DownloadCloud,
  Play,
  Square,
  ExternalLink,
  AlertCircle,
  Loader2,
  X,
  Film,
  Image as ImageIcon,
  Check,
  BookmarkCheck,
  Maximize2,
  Minimize2,
  FolderDown,
  LayoutGrid,
  List,
  Eye,
  ChevronLeft,
  ChevronRight,
  Copy,
  RotateCcw
} from 'lucide-react';
import { api } from '../../services/api';
import { Category, BatchJob } from '../../types';

interface BatchTabProps {
  categories: Category[];
  onOpenVault: () => void;
  showToast: (msg: string, type?: 'success' | 'error' | 'info') => void;
  initialUrls?: string;
}

interface FbParsedInfo {
  typeLabel: string;
  badgeClass: string;
  idSlug: string;
}

const parseFbUrl = (rawUrl: string): FbParsedInfo => {
  const url = (rawUrl || '').trim();
  let typeLabel = 'Bài viết';
  let badgeClass = 'text-blue-400 bg-blue-500/10 border-blue-500/20';
  let idSlug = '';

  if (url.includes('threads.com') || url.includes('threads.net')) {
    typeLabel = 'Threads';
    badgeClass = 'text-fuchsia-300 bg-fuchsia-500/15 border-fuchsia-500/30';
    const m = url.match(/(?:post|share|t)\/([a-zA-Z0-9_\-]+)/);
    idSlug = m ? m[1] : '';
  } else if (url.includes('/reel/') || url.includes('/share/r/')) {
    typeLabel = 'Reel';
    badgeClass = 'text-pink-400 bg-pink-500/10 border-pink-500/20';
    const m = url.match(/(?:reel|r)\/([a-zA-Z0-9_\-]+)/);
    idSlug = m ? m[1] : '';
  } else if (url.includes('/watch') || url.includes('/videos/') || url.includes('/share/v/')) {
    typeLabel = 'Video';
    badgeClass = 'text-amber-400 bg-amber-500/10 border-amber-500/20';
    const m = url.match(/(?:videos\/|share\/v\/|v=)([a-zA-Z0-9_\-]+)/);
    idSlug = m ? m[1] : '';
  } else if (url.includes('/share/p/')) {
    typeLabel = 'Bài viết';
    badgeClass = 'text-blue-400 bg-blue-500/10 border-blue-500/20';
    const m = url.match(/share\/p\/([a-zA-Z0-9_\-]+)/);
    idSlug = m ? m[1] : '';
  } else if (url.includes('/posts/')) {
    typeLabel = 'Bài viết';
    badgeClass = 'text-blue-400 bg-blue-500/10 border-blue-500/20';
    const m = url.match(/posts\/([a-zA-Z0-9_\-]+)/);
    idSlug = m ? m[1] : '';
  }

  if (!idSlug) {
    const clean = url.split('?')[0].replace(/\/+$/, '');
    const parts = clean.split('/');
    idSlug = parts[parts.length - 1] || url;
  }
  if (idSlug.length > 14) {
    idSlug = idSlug.slice(0, 12) + '…';
  }

  return { typeLabel, badgeClass, idSlug };
};

const ItemThumbnail: React.FC<{
  thumbUrl?: string;
  isVideo: boolean;
}> = ({ thumbUrl, isVideo }) => {
  const [hasError, setHasError] = useState(false);

  if (!thumbUrl || hasError) {
    return (
      <div
        className={`w-12 h-12 rounded-xl flex items-center justify-center shrink-0 border ${
          isVideo
            ? 'bg-amber-500/15 border-amber-500/30 text-amber-400'
            : 'bg-indigo-500/15 border-indigo-500/30 text-indigo-400'
        }`}
      >
        {isVideo ? <Film className="w-5 h-5" /> : <ImageIcon className="w-5 h-5" />}
      </div>
    );
  }

  return (
    <div className="relative w-12 h-12 rounded-xl overflow-hidden shrink-0 border border-slate-700/80 bg-slate-950 shadow-sm group-hover:border-indigo-500/60 transition-colors">
      <img
        src={thumbUrl}
        alt=""
        onError={() => setHasError(true)}
        className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
      />
      {isVideo && (
        <div className="absolute inset-0 bg-black/40 flex items-center justify-center">
          <Film className="w-4 h-4 text-white" />
        </div>
      )}
    </div>
  );
};

export const BatchTab: React.FC<BatchTabProps> = ({ categories, onOpenVault, showToast, initialUrls }) => {
  const [urlsText, setUrlsText] = useState(initialUrls || '');
  const [selectedCat, setSelectedCat] = useState('');
  const [activeJob, setActiveJob] = useState<BatchJob | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  // Selection state: items in deselectedIds are UNTICKED by user.
  // By default, every successful post is TICKED!
  const [deselectedIds, setDeselectedIds] = useState<Set<string>>(new Set());
  const [saveTargetCat, setSaveTargetCat] = useState('');
  const [isSaving, setIsSaving] = useState(false);
  const [isExpandedHeight, setIsExpandedHeight] = useState(false);
  const [viewMode, setViewMode] = useState<'grid' | 'list'>('grid');

  // Preview Modal state (store ID so it stays 100% live-synced with activeJob & deselectedIds)
  const [previewItemId, setPreviewItemId] = useState<string | null>(null);
  const previewItem = previewItemId
    ? (activeJob?.items || []).find((it: any) => it.id === previewItemId) || null
    : null;
  const setPreviewItem = (item: any | null) => setPreviewItemId(item ? item.id : null);
  const [previewMediaIndex, setPreviewMediaIndex] = useState<number>(0);
  const [copiedCaption, setCopiedCaption] = useState(false);

  useEffect(() => {
    if (initialUrls) {
      setUrlsText(initialUrls);
    }
  }, [initialUrls]);

  // Reviewable (succeeded) items for Rapid Review Popup (OK / NO)
  const reviewableItems = (activeJob?.items || []).filter((it: any) => it.status === 'success');
  const currentReviewIdx = previewItem
    ? reviewableItems.findIndex((it: any) => it.id === previewItem.id)
    : -1;

  const setItemSelection = (itemId: string, keep: boolean) => {
    setDeselectedIds((prev) => {
      const next = new Set(prev);
      if (keep) next.delete(itemId);
      else next.add(itemId);
      return next;
    });
  };

  const goToReviewIndex = (nextIdx: number) => {
    if (nextIdx >= 0 && nextIdx < reviewableItems.length) {
      setPreviewItem(reviewableItems[nextIdx]);
      setPreviewMediaIndex(0);
      setCopiedCaption(false);
    }
  };

  const handleReviewDecision = (keep: boolean) => {
    if (!previewItem) return;
    setItemSelection(previewItem.id, keep);
    if (currentReviewIdx >= 0 && currentReviewIdx < reviewableItems.length - 1) {
      goToReviewIndex(currentReviewIdx + 1);
    } else {
      const nextSelectedCount = reviewableItems.filter((it: any) => {
        if (it.saved_to_vault) return false;
        if (it.id === previewItem.id) return keep;
        return !deselectedIds.has(it.id);
      }).length;
      showToast(
        `Đã duyệt xong tất cả ${reviewableItems.length} bài! Đang chọn ${nextSelectedCount} bài để lưu vào kho.`,
        'success'
      );
    }
  };

  // Handle keyboard shortcuts inside Rapid Review Popup (ESC, O/Enter=OK, N/X=NO, ArrowLeft/Right)
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (!previewItem) return;
      const tag = (e.target as HTMLElement | null)?.tagName?.toLowerCase();
      if (tag === 'input' || tag === 'textarea' || tag === 'select') return;

      if (e.key === 'Escape') {
        setPreviewItem(null);
      } else if (e.key === 'ArrowRight') {
        e.preventDefault();
        if (currentReviewIdx >= 0 && currentReviewIdx < reviewableItems.length - 1) {
          goToReviewIndex(currentReviewIdx + 1);
        }
      } else if (e.key === 'ArrowLeft') {
        e.preventDefault();
        if (currentReviewIdx > 0) {
          goToReviewIndex(currentReviewIdx - 1);
        }
      } else if (e.key === 'Enter' || e.key.toLowerCase() === 'o') {
        e.preventDefault();
        handleReviewDecision(true);
      } else if (e.key.toLowerCase() === 'n' || e.key.toLowerCase() === 'x' || e.key === 'Backspace') {
        e.preventDefault();
        handleReviewDecision(false);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [previewItem, currentReviewIdx, reviewableItems, deselectedIds]);

  useEffect(() => {
    checkActiveBatch();
    const es = new EventSource('/api/batch/events');
    es.onmessage = (e) => {
      try {
        const ev = JSON.parse(e.data);
        if (ev.type === 'item_progress') {
          setActiveJob((prev) => {
            if (!prev || !prev.items) return prev;
            const newItems = [...prev.items];
            if (newItems[ev.index]) {
              newItems[ev.index] = {
                ...newItems[ev.index],
                percent: ev.percent,
                current_log: ev.log,
              };
            }
            return { ...prev, items: newItems };
          });
        } else if (ev.type === 'item_log') {
          setActiveJob((prev) => {
            if (!prev || !prev.items) return prev;
            const newItems = [...prev.items];
            if (newItems[ev.index]) {
              newItems[ev.index] = {
                ...newItems[ev.index],
                current_log: ev.log,
              };
            }
            return { ...prev, items: newItems };
          });
        } else if (ev.type === 'item_processing') {
          setActiveJob((prev) => {
            if (!prev || !prev.items) return prev;
            const newItems = [...prev.items];
            if (newItems[ev.index]) {
              newItems[ev.index] = {
                ...newItems[ev.index],
                ...(ev.item || {}),
                status: 'processing',
                percent: ev.item?.percent || 10,
                current_log: ev.item?.current_log || 'Đang bắt đầu bóc tách...',
              };
            }
            return { ...prev, items: newItems, current_index: ev.index };
          });
        } else if (ev.type === 'item_finished') {
          setActiveJob((prev) => {
            if (!prev || !prev.items) return prev;
            const newItems = [...prev.items];
            if (newItems[ev.index]) {
              newItems[ev.index] = {
                ...newItems[ev.index],
                ...(ev.item || {}),
              };
            }
            const sCount = newItems.filter((i) => i.status === 'success').length;
            const fCount = newItems.filter((i) => i.status === 'failed' || i.status === 'error').length;
            return {
              ...prev,
              items: newItems,
              completed_count: sCount + fCount,
              success_count: sCount,
              failed_count: fCount,
            };
          });
          checkActiveBatch();
        } else if (ev.type === 'job_updated' && ev.job) {
          setActiveJob(ev.job);
        } else if (['job_started', 'job_completed', 'job_stopped'].includes(ev.type)) {
          checkActiveBatch();
        }
      } catch (err) {}
    };
    return () => es.close();
  }, []);

  const checkActiveBatch = async () => {
    try {
      const job = await api.getActiveBatch();
      setActiveJob(job);
    } catch (e) {}
  };

  const handleStart = async (e: React.FormEvent) => {
    e.preventDefault();
    const urls = urlsText
      .split('\n')
      .map((l) => l.trim())
      .filter((l) => l.length > 0);

    if (urls.length === 0) {
      showToast('Vui lòng dán ít nhất 1 link Facebook hoặc Threads!', 'error');
      return;
    }

    try {
      setIsSubmitting(true);
      await api.startBatch({
        urls,
        category_id: selectedCat || undefined,
        download_media: true,
        auto_save: false,
      });
      showToast(`Đã bắt đầu cào ${urls.length} link!`, 'success');
      setUrlsText('');
      setDeselectedIds(new Set());
      checkActiveBatch();
    } catch (err: any) {
      showToast(err.message, 'error');
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleStop = async () => {
    if (!activeJob) return;
    try {
      setActiveJob((prev) => (prev ? { ...prev, status: 'stopped' } : null));
      await api.stopBatch(activeJob.id);
      showToast('Đã dừng tiến trình tải!', 'info');
      checkActiveBatch();
    } catch (err: any) {
      showToast(err.message || 'Không thể dừng tiến trình', 'error');
    }
  };

  const handleResume = async () => {
    if (!activeJob) return;
    try {
      await api.resumeBatch(activeJob.id);
      showToast('Đang tiếp tục tải các bài viết còn lại!', 'success');
      checkActiveBatch();
    } catch (err: any) {
      showToast(err.message || 'Không thể tiếp tục tiến trình', 'error');
    }
  };

  const handleDismiss = async () => {
    if (!activeJob) return;
    try {
      await api.dismissBatch(activeJob.id);
      setActiveJob(null);
      setDeselectedIds(new Set());
      showToast('Đã làm mới và dọn sạch tiến trình cào!', 'success');
    } catch (err: any) {
      setActiveJob(null);
      setDeselectedIds(new Set());
    }
  };

  const total = activeJob?.total || 0;
  const successCount = activeJob?.success_count || 0;
  const errorCount = activeJob?.error_count ?? (activeJob as any)?.failed_count ?? 0;
  const finished = (activeJob as any)?.completed_count ?? (successCount + errorCount);
  const isRunning = activeJob?.status === 'running';

  // Successful items
  const allSuccessItems = (activeJob?.items || []).filter(
    (it: any) => it.status === 'success'
  );
  const savedSuccessItems = (activeJob?.items || []).filter(
    (it: any) => it.status === 'success' && it.saved_to_vault
  );

  // Selected items: by default all items are ticked, unless in deselectedIds
  const selectedItems = allSuccessItems.filter((it: any) => !deselectedIds.has(it.id));
  const selectedCount = selectedItems.length;
  const isAllSelected = allSuccessItems.length > 0 && deselectedIds.size === 0;

  // Toggle item selection (tick / un-tick)
  const toggleSelectItem = (itemId: string) => {
    setDeselectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(itemId)) {
        next.delete(itemId); // re-tick
      } else {
        next.add(itemId); // un-tick
      }
      return next;
    });
  };

  const selectAll = () => {
    setDeselectedIds(new Set());
  };

  const deselectAll = () => {
    setDeselectedIds(new Set(allSuccessItems.map((it: any) => it.id)));
  };

  const openPreview = (item: any) => {
    setPreviewItem(item);
    setPreviewMediaIndex(0);
    setCopiedCaption(false);
  };

  const handleSaveSelected = async () => {
    if (!activeJob || selectedItems.length === 0) return;
    try {
      setIsSaving(true);
      const catToUse = saveTargetCat || selectedCat || 'cat_default';
      const targetIds = selectedItems.map((it: any) => it.id);
      const res = await api.saveBatchSelected(activeJob.id, targetIds, catToUse);
      showToast(res.message || `Đã lưu thành công ${targetIds.length} bài viết vào kho!`, 'success');
      if (res.job) {
        setActiveJob(res.job);
      } else {
        checkActiveBatch();
      }
    } catch (err: any) {
      showToast(err.message || 'Lỗi khi lưu bài viết', 'error');
    } finally {
      setIsSaving(false);
    }
  };

  const handleCopyCaption = (text: string) => {
    if (!text) return;
    navigator.clipboard.writeText(text);
    setCopiedCaption(true);
    showToast('Đã sao chép caption vào bộ nhớ tạm!', 'success');
    setTimeout(() => setCopiedCaption(false), 2000);
  };

  // Find currently processing item
  const processingIndex = activeJob?.items?.findIndex((i: any) => i.status === 'processing');
  const currentItem = processingIndex !== undefined && processingIndex >= 0 ? activeJob?.items[processingIndex] : null;
  const currentItemPct = currentItem ? Math.min(99, Math.max(5, currentItem.percent || 10)) : 0;

  // Real continuous smooth percentage
  const rawPercent = total > 0
    ? (activeJob?.status === 'completed'
        ? 100
        : Math.min(99, Math.max(0, ((finished + (currentItemPct / 100)) / total) * 100)))
    : 0;
  const percent = Math.round(rawPercent);

  // Subtle simulated micro-ticker to keep the bar feeling alive between network steps
  useEffect(() => {
    if (!isRunning || !currentItem) return;
    const timer = setInterval(() => {
      setActiveJob((prev) => {
        if (!prev || !prev.items || prev.status !== 'running') return prev;
        const idx = prev.items.findIndex((i: any) => i.status === 'processing');
        if (idx === -1) return prev;
        const it = prev.items[idx];
        const curPct = it.percent || 10;
        if (curPct < 92) {
          const newItems = [...prev.items];
          newItems[idx] = { ...it, percent: curPct + 1 };
          return { ...prev, items: newItems };
        }
        return prev;
      });
    }, 450);
    return () => clearInterval(timer);
  }, [isRunning, currentItem?.id, currentItem?.status]);

  return (
    <div className="space-y-4 pb-28">
      {/* Input Card - Simple and clean */}
      <div className="glass-panel rounded-2xl p-5 border border-slate-800 space-y-4">
        <div>
          <h2 className="text-base font-bold text-white flex items-center gap-2">
            <DownloadCloud className="w-5 h-5 text-indigo-400" />
            Cào Bài Viết & Video Hàng Loạt
          </h2>
          <p className="text-xs text-slate-400 mt-0.5">
            Dán nhiều link (mỗi dòng 1 link): Facebook (Reels, Watch, Video, Album, Bài viết) và Threads (link share hoặc bài viết).
          </p>
        </div>

        <form onSubmit={handleStart} className="space-y-3.5">
          <textarea
            rows={5}
            value={urlsText}
            onChange={(e) => setUrlsText(e.target.value)}
            placeholder={"https://www.facebook.com/reel/123456789/\nhttps://www.facebook.com/share/p/AbcDef123/\nhttps://www.threads.com/share/Eaj4QiKbV"}
            className="w-full bg-slate-950/80 border border-slate-800 rounded-xl p-3.5 text-xs text-slate-200 font-mono focus:ring-2 focus:ring-indigo-500 focus:outline-none transition resize-y"
          />

          <div className="flex flex-wrap items-center justify-between gap-3 pt-0.5">
            <div className="flex items-center gap-2">
              <span className="text-xs text-slate-400 font-medium">Lưu vào nhóm:</span>
              <select
                value={selectedCat}
                onChange={(e) => setSelectedCat(e.target.value)}
                className="bg-slate-900 border border-slate-700/80 rounded-xl px-3 py-1.5 text-xs text-slate-200 focus:ring-1 focus:ring-indigo-500 focus:outline-none"
              >
                <option value="">(Tự động theo định dạng)</option>
                {categories.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
            </div>

            <button
              type="submit"
              disabled={isSubmitting || isRunning}
              className="px-5 py-2.5 rounded-xl bg-gradient-to-r from-indigo-600 to-violet-600 hover:from-indigo-500 hover:to-violet-500 text-white font-bold text-xs shadow-lg shadow-indigo-600/30 transition-all flex items-center gap-2 disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer"
            >
              {isSubmitting ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <Play className="w-4 h-4 fill-white" />
              )}
              <span>Bắt Đầu Cào</span>
            </button>
          </div>
        </form>
      </div>

      {/* Progress & Item Results Card (When Active) */}
      {activeJob && (
        <div className="glass-panel rounded-2xl p-4 sm:p-5 border border-slate-800 space-y-4">
          {/* Header Row */}
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-2.5 min-w-0">
              <span
                className={`w-2.5 h-2.5 rounded-full shrink-0 ${
                  isRunning
                    ? 'bg-amber-400 animate-pulse ring-4 ring-amber-400/20'
                    : activeJob?.status === 'stopped'
                    ? 'bg-rose-400 ring-4 ring-rose-400/20'
                    : 'bg-emerald-400'
                }`}
              />
              <h3 className="text-sm font-bold text-white truncate">
                {isRunning
                  ? 'Tiến Trình Đang Chạy'
                  : activeJob?.status === 'stopped'
                  ? 'Tiến Trình Đã Dừng'
                  : 'Tiến Trình Đã Xong'}
              </h3>
              <span className="text-xs font-mono font-bold px-2.5 py-0.5 rounded-full bg-indigo-500/20 text-indigo-300 border border-indigo-500/30 shrink-0">
                {percent}%
              </span>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              {/* Big Rapid Review Popup Button (OK / NO) */}
              {reviewableItems.length > 0 && (
                <button
                  type="button"
                  onClick={() => openPreview(reviewableItems[0])}
                  className="px-3 py-1.5 rounded-xl bg-gradient-to-r from-emerald-600 to-teal-600 hover:from-emerald-500 hover:to-teal-500 text-white text-xs font-bold shadow-md shadow-emerald-600/25 flex items-center gap-1.5 transition active:scale-95 cursor-pointer"
                  title="Mở popup lớn để xem ảnh/video và bấm OK (chọn) / NO (bỏ chọn) cực nhanh"
                >
                  <Eye className="w-3.5 h-3.5" />
                  <span>Duyệt nhanh ({reviewableItems.length})</span>
                </button>
              )}

              {/* Toggle height / view controls */}
              <button
                type="button"
                onClick={() => setIsExpandedHeight(!isExpandedHeight)}
                className={`px-2.5 py-1.5 rounded-xl text-xs font-medium border flex items-center gap-1.5 transition cursor-pointer ${
                  isExpandedHeight
                    ? 'bg-indigo-600/20 text-indigo-300 border-indigo-500/40'
                    : 'bg-slate-900 text-slate-400 border-slate-800 hover:text-white'
                }`}
                title={isExpandedHeight ? 'Thu gọn danh sách (cuộn)' : 'Mở dài danh sách xuống dưới'}
              >
                {isExpandedHeight ? <Minimize2 className="w-3.5 h-3.5" /> : <Maximize2 className="w-3.5 h-3.5" />}
                <span className="hidden sm:inline">{isExpandedHeight ? 'Thu gọn' : 'Xem dài xuống'}</span>
              </button>

              <button
                type="button"
                onClick={() => setViewMode(viewMode === 'grid' ? 'list' : 'grid')}
                className="p-1.5 rounded-xl bg-slate-900 border border-slate-800 text-slate-400 hover:text-white transition cursor-pointer"
                title={viewMode === 'grid' ? 'Chuyển sang dạng danh sách 1 cột rộng' : 'Chuyển sang dạng lưới 2 cột'}
              >
                {viewMode === 'grid' ? <List className="w-4 h-4" /> : <LayoutGrid className="w-4 h-4" />}
              </button>

              {isRunning && (
                <button
                  type="button"
                  onClick={handleStop}
                  className="px-3 py-1.5 rounded-xl bg-rose-600/20 hover:bg-rose-600/30 text-rose-300 border border-rose-500/30 text-xs font-semibold flex items-center gap-1.5 transition active:scale-95 cursor-pointer"
                >
                  <Square className="w-3.5 h-3.5" /> Dừng
                </button>
              )}
              {activeJob?.status === 'stopped' && (
                <button
                  type="button"
                  onClick={handleResume}
                  className="px-3 py-1.5 rounded-xl bg-emerald-600/20 hover:bg-emerald-600/30 text-emerald-300 border border-emerald-500/30 text-xs font-semibold flex items-center gap-1.5 transition active:scale-95 cursor-pointer"
                  title="Tiếp tục tải các bài viết chưa xong"
                >
                  <Play className="w-3.5 h-3.5 fill-emerald-300" /> Tiếp tục
                </button>
              )}
              <button
                type="button"
                onClick={onOpenVault}
                className="px-3 py-1.5 rounded-xl bg-indigo-600/20 hover:bg-indigo-600/30 text-indigo-300 border border-indigo-500/30 text-xs font-semibold flex items-center gap-1.5 transition active:scale-95 cursor-pointer"
              >
                <ExternalLink className="w-3.5 h-3.5" /> Mở Kho Bài
              </button>
              {!isRunning && (
                <button
                  type="button"
                  onClick={handleDismiss}
                  className="px-3 py-1.5 rounded-xl bg-slate-900 hover:bg-slate-800 text-slate-300 hover:text-white border border-slate-800 hover:border-slate-700 text-xs font-semibold flex items-center gap-1.5 transition active:scale-95 cursor-pointer"
                  title="Làm mới tiến trình này để bắt đầu lượt cào mới (xóa sạch tiến trình cũ)"
                >
                  <RotateCcw className="w-3.5 h-3.5 text-indigo-400" />
                  <span>Làm mới</span>
                </button>
              )}
            </div>
          </div>

          {/* Smooth Progress Bar with Glowing Shimmer */}
          <div className="w-full bg-slate-950/80 rounded-full h-2.5 overflow-hidden border border-slate-800/80 p-0.5">
            <div
              className="bg-gradient-to-r from-indigo-500 via-purple-500 to-emerald-400 h-full rounded-full transition-all duration-500 ease-out shadow-[0_0_12px_rgba(99,102,241,0.5)]"
              style={{ width: `${percent}%` }}
            />
          </div>

          {/* Clean Status Summary Strip - Minimal, no duplicate buttons */}
          <div className="flex flex-wrap items-center justify-between gap-3 text-xs py-1 px-1 border-b border-slate-800/60 pb-3">
            <div className="flex flex-wrap items-center gap-2.5">
              <span className="text-slate-400">
                Tiến độ: <strong className="text-white font-mono">{finished}/{total}</strong>
              </span>
              <span className="inline-flex items-center gap-1 text-[11px] px-2 py-0.5 rounded-full bg-emerald-500/10 text-emerald-400 border border-emerald-500/20 font-medium">
                <Check className="w-3 h-3" /> {successCount} cào xong
              </span>
              {savedSuccessItems.length > 0 && (
                <span className="inline-flex items-center gap-1 text-[11px] px-2 py-0.5 rounded-full bg-indigo-500/15 text-indigo-300 border border-indigo-500/30 font-medium">
                  <BookmarkCheck className="w-3 h-3" /> {savedSuccessItems.length} đã lưu kho
                </span>
              )}
              {errorCount > 0 && (
                <span className="inline-flex items-center gap-1 text-[11px] px-2 py-0.5 rounded-full bg-rose-500/10 text-rose-400 border border-rose-500/20 font-medium">
                  <AlertCircle className="w-3 h-3" /> {errorCount} lỗi
                </span>
              )}
            </div>

            {isRunning && currentItem && (
              <div className="flex items-center gap-1.5 text-xs text-indigo-300 font-medium max-w-[280px] sm:max-w-md truncate">
                <Loader2 className="w-3 h-3 animate-spin shrink-0 text-indigo-400" />
                <span className="truncate">{currentItem.current_log || 'Đang xử lý dữ liệu...'}</span>
              </div>
            )}
          </div>

          {/* ITEM STATUS CARDS: Click card body to preview, click checkbox to untick/tick */}
          <div
            className={`transition-all ${
              isExpandedHeight
                ? 'max-h-none'
                : 'max-h-[640px] overflow-y-auto pr-1'
            }`}
          >
            <div className={`grid gap-2.5 ${viewMode === 'list' ? 'grid-cols-1' : 'grid-cols-1 md:grid-cols-2'}`}>
              {activeJob.items.map((it: any, idx: number) => {
                const parsed = parseFbUrl(it.url);
                const isItemRunning = it.status === 'processing';
                const isSuccess = it.status === 'success';
                const isFailed = it.status === 'error' || it.status === 'failed';
                const isSaved = Boolean(it.saved_to_vault);

                // By default: all successful items are ticked, UNLESS in deselectedIds
                const isSelected = isSuccess && !deselectedIds.has(it.id);

                const res = it.result || {};
                const thumbUrl = res.thumbnail || res.media_files?.[0]?.url;
                const isVideo = res.type === 'video' || res.type === 'reel' || parsed.typeLabel === 'Video' || parsed.typeLabel === 'Reel';
                const mediaCount = res.media_files?.length || 0;

                return (
                  <div
                    key={it.id || idx}
                    onClick={() => {
                      if (isSuccess) {
                        openPreview(it);
                      }
                    }}
                    className={`group relative overflow-hidden rounded-xl border p-3 flex items-start gap-3 transition-all ${
                      isSuccess ? 'cursor-pointer hover:shadow-lg' : ''
                    } ${
                      isSelected
                        ? 'bg-indigo-950/30 border-indigo-500/60'
                        : isItemRunning
                        ? 'bg-indigo-950/25 border-indigo-500/40'
                        : isSuccess
                        ? 'bg-slate-900/40 border-slate-800 opacity-60 hover:opacity-100'
                        : isFailed
                        ? 'bg-rose-950/20 border-rose-500/30'
                        : 'bg-slate-950/40 border-slate-800/50 opacity-70'
                    }`}
                  >
                    {/* Left Interactive Checkbox (Clicking here only ticks/unticks, does not open preview) */}
                    <div className="pt-0.5 shrink-0" onClick={(e) => e.stopPropagation()}>
                      {isSuccess ? (
                        <button
                          type="button"
                          onClick={() => toggleSelectItem(it.id)}
                          className={`w-5 h-5 rounded-md flex items-center justify-center transition-all cursor-pointer ${
                            isSelected
                              ? 'bg-indigo-600 border border-indigo-400 text-white shadow-sm shadow-indigo-600/40'
                              : 'bg-slate-900 border border-slate-700 hover:border-slate-500 text-transparent'
                          }`}
                          title={isSelected ? 'Bấm để bỏ chọn bài này' : 'Bấm để chọn bài này'}
                        >
                          <Check className={`w-3.5 h-3.5 stroke-[3] transition-opacity ${isSelected ? 'opacity-100' : 'opacity-0'}`} />
                        </button>
                      ) : (
                        <div className="w-5 h-5 rounded-md border border-slate-800/80 bg-slate-950/40 flex items-center justify-center text-[10px] text-slate-600 font-mono">
                          {idx + 1}
                        </div>
                      )}
                    </div>

                    {/* Thumbnail */}
                    {isSuccess ? (
                      <div className="relative">
                        <ItemThumbnail thumbUrl={thumbUrl} isVideo={isVideo} />
                        <div className="absolute inset-0 bg-indigo-600/20 rounded-xl opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center">
                          <Eye className="w-4 h-4 text-white drop-shadow" />
                        </div>
                      </div>
                    ) : isItemRunning ? (
                      <div className="w-12 h-12 rounded-xl bg-indigo-500/20 border border-indigo-500/40 flex items-center justify-center shrink-0 text-indigo-400">
                        <Loader2 className="w-5 h-5 animate-spin" />
                      </div>
                    ) : isFailed ? (
                      <div className="w-12 h-12 rounded-xl bg-rose-500/15 border border-rose-500/30 flex items-center justify-center shrink-0 text-rose-400">
                        <AlertCircle className="w-5 h-5" />
                      </div>
                    ) : (
                      <div className="w-12 h-12 rounded-xl bg-slate-900 border border-slate-800 flex items-center justify-center shrink-0 text-slate-500 font-mono text-xs font-semibold">
                        #{idx + 1}
                      </div>
                    )}

                    {/* Middle details */}
                    <div className="flex-1 min-w-0 space-y-1">
                      {/* Row 1: Index, Badge, Author, Media count */}
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <span className="font-mono text-[10px] text-slate-400 font-bold shrink-0">#{idx + 1}</span>
                        <span className={`text-[10px] font-semibold px-2 py-0.5 rounded-md border shrink-0 ${parsed.badgeClass}`}>
                          {parsed.typeLabel}
                        </span>

                        {isSuccess ? (
                          <>
                            <span className="text-xs font-bold text-white truncate max-w-[150px] sm:max-w-[200px] group-hover:text-indigo-300 transition-colors">
                              {res.author || 'Tác giả Facebook'}
                            </span>
                            <span className="text-[10px] px-2 py-0.5 rounded-full bg-emerald-500/15 text-emerald-300 border border-emerald-500/20 font-medium shrink-0">
                              {mediaCount > 1 ? `${mediaCount} ảnh` : isVideo ? 'Video HD' : mediaCount === 1 ? '1 ảnh' : 'Bài viết'}
                            </span>
                          </>
                        ) : isItemRunning ? (
                          <>
                            <span className="text-xs font-bold text-indigo-200 truncate font-mono">
                              {parsed.idSlug}
                            </span>
                            <span className="text-[10px] px-2 py-0.5 rounded-full bg-indigo-500/20 text-indigo-300 border border-indigo-500/30 font-bold shrink-0 animate-pulse">
                              {it.percent || 10}%
                            </span>
                          </>
                        ) : isFailed ? (
                          <>
                            <span className="text-xs font-bold text-rose-300 truncate font-mono">
                              {parsed.idSlug}
                            </span>
                            <span className="text-[10px] px-2 py-0.5 rounded-full bg-rose-500/20 text-rose-300 border border-rose-500/30 font-medium shrink-0">
                              Thất bại
                            </span>
                          </>
                        ) : (
                          <>
                            <span className="text-xs font-medium text-slate-300 truncate font-mono">
                              {parsed.idSlug}
                            </span>
                            <span className="text-[10px] px-2 py-0.5 rounded-full bg-slate-800 text-slate-400 font-medium shrink-0">
                              Chờ
                            </span>
                          </>
                        )}
                      </div>

                      {/* Row 2: Caption or URL */}
                      <div>
                        {isSuccess ? (
                          <p className="text-xs text-slate-300 line-clamp-2 leading-relaxed">
                            {res.caption || <span className="text-slate-500 italic">(Bài viết không có caption)</span>}
                          </p>
                        ) : isItemRunning ? (
                          <p className="text-xs text-indigo-300/90 font-medium truncate">
                            {it.current_log || 'Đang bóc tách dữ liệu...'}
                          </p>
                        ) : isFailed ? (
                          <p className="text-xs text-rose-400/90 truncate">
                            {it.error || 'Lỗi bóc tách nội dung'}
                          </p>
                        ) : (
                          <p className="text-[11px] font-mono text-slate-500 truncate">
                            {it.url}
                          </p>
                        )}
                      </div>

                      {/* Row 3: Status badge (No extra buttons - clicking card opens preview directly) */}
                      {isSuccess && (
                        <div className="flex items-center gap-2 pt-0.5">
                          {isSaved ? (
                            <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-emerald-400 bg-emerald-500/10 px-2 py-0.5 rounded-md border border-emerald-500/20">
                              <Check className="w-3 h-3" /> Đã lưu vào kho
                            </span>
                          ) : (
                            <span
                              className={`inline-flex items-center gap-1 text-[11px] font-medium px-2 py-0.5 rounded-md border ${
                                isSelected
                                  ? 'text-indigo-300 bg-indigo-500/10 border-indigo-500/20'
                                  : 'text-slate-400 bg-slate-800/80 border-slate-700'
                              }`}
                            >
                              {isSelected ? 'Đã tick chọn' : 'Đã bỏ tick'}
                            </span>
                          )}
                        </div>
                      )}
                    </div>

                    {/* Micro progress line at bottom of active card */}
                    {isItemRunning && (
                      <div className="absolute bottom-0 left-0 right-0 h-[2.5px] bg-slate-800/80">
                        <div
                          className="h-full bg-gradient-to-r from-indigo-500 to-purple-500 transition-all duration-300"
                          style={{ width: `${it.percent || 10}%` }}
                        />
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {/* FIXED BOTTOM FLOATING ACTION BAR: Minimal, clear, 1-line */}
      {allSuccessItems.length > 0 && (
        <div className="fixed bottom-5 left-1/2 -translate-x-1/2 z-50 w-[95%] max-w-3xl bg-slate-900/95 backdrop-blur-xl border border-indigo-500/40 rounded-2xl p-3 sm:px-5 shadow-2xl shadow-indigo-950/80 flex flex-wrap items-center justify-between gap-3 animate-in fade-in slide-in-from-bottom-5 duration-300">
          {/* Left: Count & Quick Select/Deselect */}
          <div className="flex items-center gap-3">
            <span className="text-xs text-slate-300">
              Đã tick: <strong className="text-white font-mono text-sm">{selectedCount}</strong> / {allSuccessItems.length} bài
            </span>

            <button
              type="button"
              onClick={isAllSelected ? deselectAll : selectAll}
              className="text-xs font-semibold px-2.5 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 hover:text-white border border-slate-700 transition cursor-pointer"
            >
              {isAllSelected ? 'Bỏ chọn tất cả' : 'Chọn lại tất cả'}
            </button>
          </div>

          {/* Right: Group & Single Clean Save Button */}
          <div className="flex items-center gap-2.5">
            <div className="flex items-center gap-1.5">
              <span className="text-xs text-slate-400 hidden sm:inline">Nhóm:</span>
              <select
                value={saveTargetCat || selectedCat}
                onChange={(e) => setSaveTargetCat(e.target.value)}
                className="bg-slate-950 border border-slate-700/80 rounded-xl px-3 py-2 text-xs text-slate-200 focus:outline-none focus:border-indigo-500"
              >
                <option value="">(Tự động theo định dạng)</option>
                {categories.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
            </div>

            <button
              type="button"
              disabled={selectedCount === 0 || isSaving}
              onClick={handleSaveSelected}
              className="px-5 py-2.5 rounded-xl bg-gradient-to-r from-indigo-600 via-indigo-500 to-purple-600 hover:from-indigo-500 hover:to-purple-500 text-white font-bold text-xs shadow-lg shadow-indigo-600/40 flex items-center gap-2 transition-all active:scale-95 disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer"
              title="Lưu các bài đang được tick chọn vào kho bài viết"
            >
              {isSaving ? <Loader2 className="w-4 h-4 animate-spin" /> : <FolderDown className="w-4 h-4" />}
              <span>LƯU {selectedCount > 0 ? `(${selectedCount})` : ''} BÀI VÀO KHO</span>
            </button>

            {!isRunning && (
              <button
                type="button"
                onClick={handleDismiss}
                className="px-3.5 py-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 hover:text-white border border-slate-700 text-xs font-semibold flex items-center gap-1.5 transition active:scale-95 cursor-pointer"
                title="Làm mới để bắt đầu lượt cào mới (xóa sạch tiến trình cũ)"
              >
                <RotateCcw className="w-3.5 h-3.5 text-indigo-400" />
                <span className="hidden sm:inline">Làm mới</span>
              </button>
            )}
          </div>
        </div>
      )}

      {/* FULL-SIZE RAPID REVIEW POPUP MODAL (OK / NO Quick Selection) */}
      {previewItem && (
        <div
          className="fixed inset-0 z-50 bg-black/85 backdrop-blur-md flex items-center justify-center p-3 sm:p-5 animate-in fade-in duration-200"
          onClick={() => setPreviewItem(null)}
        >
          <div
            className="bg-slate-900 border border-slate-700/90 rounded-2xl w-full max-w-5xl h-[90vh] flex flex-col shadow-2xl shadow-indigo-950/60 overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            {/* Top Progress Strip */}
            {reviewableItems.length > 0 && currentReviewIdx >= 0 && (
              <div className="w-full h-1.5 bg-slate-950 shrink-0">
                <div
                  className="h-full bg-gradient-to-r from-indigo-500 via-purple-500 to-emerald-400 transition-all duration-300"
                  style={{ width: `${((currentReviewIdx + 1) / reviewableItems.length) * 100}%` }}
                />
              </div>
            )}

            {/* Modal Header */}
            <div className="px-5 py-3.5 border-b border-slate-800 flex flex-wrap items-center justify-between gap-3 bg-slate-950/70 shrink-0">
              <div className="flex items-center gap-2.5 min-w-0">
                {reviewableItems.length > 1 && (
                  <div className="flex items-center gap-1 bg-slate-900 border border-slate-700/80 rounded-xl p-0.5 shrink-0">
                    <button
                      type="button"
                      disabled={currentReviewIdx <= 0}
                      onClick={() => goToReviewIndex(currentReviewIdx - 1)}
                      className="p-1.5 rounded-lg text-slate-300 hover:text-white hover:bg-slate-800 disabled:opacity-30 disabled:cursor-not-allowed transition cursor-pointer"
                      title="Bài trước (←)"
                    >
                      <ChevronLeft className="w-4 h-4" />
                    </button>
                    <span className="px-2 text-xs font-mono font-bold text-white">
                      {currentReviewIdx + 1} / {reviewableItems.length}
                    </span>
                    <button
                      type="button"
                      disabled={currentReviewIdx >= reviewableItems.length - 1}
                      onClick={() => goToReviewIndex(currentReviewIdx + 1)}
                      className="p-1.5 rounded-lg text-slate-300 hover:text-white hover:bg-slate-800 disabled:opacity-30 disabled:cursor-not-allowed transition cursor-pointer"
                      title="Bài tiếp theo (→)"
                    >
                      <ChevronRight className="w-4 h-4" />
                    </button>
                  </div>
                )}

                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <h3 className="font-bold text-sm text-white truncate">
                      {previewItem.result?.author || 'Chi Tiết Bài Viết'}
                    </h3>
                    <span className="text-[10px] font-semibold px-2 py-0.5 rounded-md bg-indigo-500/15 text-indigo-300 border border-indigo-500/30 shrink-0">
                      {parseFbUrl(previewItem.url).typeLabel}
                    </span>
                    {previewItem.saved_to_vault ? (
                      <span className="text-[10px] font-bold px-2 py-0.5 rounded-md bg-emerald-500/20 text-emerald-300 border border-emerald-500/40 shrink-0">
                        ✓ Đã lưu kho
                      </span>
                    ) : !deselectedIds.has(previewItem.id) ? (
                      <span className="text-[10px] font-bold px-2 py-0.5 rounded-md bg-indigo-500/20 text-indigo-300 border border-indigo-500/40 shrink-0">
                        ✓ Đang chọn
                      </span>
                    ) : (
                      <span className="text-[10px] font-bold px-2 py-0.5 rounded-md bg-rose-500/20 text-rose-300 border border-rose-500/40 shrink-0">
                        ✕ Đã bỏ chọn
                      </span>
                    )}
                  </div>
                  <div className="text-[11px] text-slate-400 flex items-center gap-2 mt-0.5">
                    <span>
                      Đang chọn lưu: <b className="text-emerald-300 font-mono">{selectedItems.length}</b> bài
                    </span>
                    <span className="text-slate-600">•</span>
                    <span className="hidden sm:inline text-slate-500">
                      Phím tắt: <kbd className="px-1 rounded bg-slate-800 text-emerald-300">Enter / O</kbd> = OK,{' '}
                      <kbd className="px-1 rounded bg-slate-800 text-rose-300">N / X</kbd> = Bỏ chọn,{' '}
                      <kbd className="px-1 rounded bg-slate-800 text-slate-300">← →</kbd> = Chuyển bài
                    </span>
                  </div>
                </div>
              </div>

              <div className="flex items-center gap-2 shrink-0">
                {previewItem.url && (
                  <a
                    href={previewItem.url}
                    target="_blank"
                    rel="noreferrer"
                    className="px-2.5 py-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 text-xs font-semibold flex items-center gap-1.5 transition"
                    title={previewItem.url.includes('threads.') ? 'Mở bài viết gốc trên Threads' : 'Mở bài viết gốc trên Facebook'}
                  >
                    <ExternalLink className="w-3.5 h-3.5 text-indigo-400" />
                    <span className="hidden sm:inline">{previewItem.url.includes('threads.') ? 'Mở Threads' : 'Mở Facebook'}</span>
                  </a>
                )}
                <button
                  type="button"
                  onClick={() => setPreviewItem(null)}
                  className="p-1.5 rounded-xl hover:bg-slate-800 text-slate-400 hover:text-white transition cursor-pointer"
                  title="Đóng (ESC)"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>
            </div>

            {/* Modal Body: Fixed-height Wide 2-Column Layout so footer NEVER jumps */}
            <div className="p-4 sm:p-5 overflow-hidden grid grid-cols-1 lg:grid-cols-[1.45fr_1fr] gap-5 flex-1 min-h-0">
              {/* Left: Media viewer */}
              {(() => {
                const res = previewItem.result || {};
                const mediaFiles = res.media_files || [];
                const isVideo = res.type === 'video' || res.type === 'reel';
                const curMedia = mediaFiles[previewMediaIndex] || mediaFiles[0];

                if (mediaFiles.length === 0 && !res.thumbnail) {
                  return (
                    <div className="bg-slate-950/80 rounded-xl p-8 text-center border border-slate-800 text-xs text-slate-500 flex items-center justify-center h-full">
                      Bài viết dạng văn bản thuần, không kèm tệp ảnh hoặc video.
                    </div>
                  );
                }

                return (
                  <div className="flex flex-col gap-3 h-full min-h-0">
                    <div className="relative bg-black/95 rounded-2xl overflow-hidden flex items-center justify-center flex-1 min-h-0 border border-slate-800 shadow-inner group">
                      {isVideo || curMedia?.type === 'video' ? (
                        <video
                          key={curMedia?.url || res.thumbnail}
                          src={curMedia?.url || res.thumbnail}
                          controls
                          autoPlay
                          playsInline
                          className="max-h-full max-w-full w-auto mx-auto rounded-lg shadow-lg"
                        />
                      ) : curMedia?.url || res.thumbnail ? (
                        <img
                          key={curMedia?.url || res.thumbnail}
                          src={curMedia?.url || res.thumbnail}
                          alt=""
                          className="max-h-full max-w-full w-auto object-contain mx-auto rounded-lg shadow-lg"
                        />
                      ) : null}

                      {mediaFiles.length > 1 && (
                        <>
                          <button
                            type="button"
                            onClick={() =>
                              setPreviewMediaIndex((prev) =>
                                prev > 0 ? prev - 1 : mediaFiles.length - 1
                              )
                            }
                            className="absolute left-3 top-1/2 -translate-y-1/2 w-9 h-9 rounded-full bg-black/70 hover:bg-black/90 text-white flex items-center justify-center transition border border-white/10 shadow-lg cursor-pointer"
                            title="Ảnh trước"
                          >
                            <ChevronLeft className="w-5 h-5" />
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              setPreviewMediaIndex((prev) =>
                                prev < mediaFiles.length - 1 ? prev + 1 : 0
                              )
                            }
                            className="absolute right-3 top-1/2 -translate-y-1/2 w-9 h-9 rounded-full bg-black/70 hover:bg-black/90 text-white flex items-center justify-center transition border border-white/10 shadow-lg cursor-pointer"
                            title="Ảnh sau"
                          >
                            <ChevronRight className="w-5 h-5" />
                          </button>
                        </>
                      )}

                      {mediaFiles.length > 1 && (
                        <div className="absolute top-3 right-3 bg-black/80 backdrop-blur-md px-2.5 py-1 rounded-full text-[11px] font-mono font-bold text-white border border-white/10 shadow flex items-center gap-1.5">
                          {curMedia?.type === 'video' ? (
                            <Film className="w-3.5 h-3.5 text-amber-400" />
                          ) : (
                            <ImageIcon className="w-3.5 h-3.5 text-indigo-400" />
                          )}
                          <span>
                            {previewMediaIndex + 1} / {mediaFiles.length}
                          </span>
                        </div>
                      )}

                      {(curMedia?.url || res.thumbnail) && (
                        <a
                          href={curMedia?.url || res.thumbnail}
                          target="_blank"
                          rel="noreferrer"
                          className="absolute top-3 left-3 bg-black/80 backdrop-blur-md px-2.5 py-1 rounded-full text-[11px] text-slate-200 hover:text-white border border-white/10 flex items-center gap-1.5 transition"
                        >
                          <Maximize2 className="w-3.5 h-3.5 text-indigo-400" />
                          <span>Xem ảnh gốc HD</span>
                        </a>
                      )}
                    </div>

                    {mediaFiles.length > 1 && (
                      <div className="flex items-center gap-2 overflow-x-auto py-1 px-1 scrollbar-thin shrink-0">
                        {mediaFiles.map((m: any, idx: number) => {
                          const isSel = idx === previewMediaIndex;
                          const isVid = m.type === 'video';
                          return (
                            <button
                              key={idx}
                              type="button"
                              onClick={() => setPreviewMediaIndex(idx)}
                              className={`relative w-14 h-14 rounded-xl overflow-hidden shrink-0 border-2 transition-all cursor-pointer ${
                                isSel
                                  ? 'border-indigo-400 ring-2 ring-indigo-500/60 scale-105 shadow-md shadow-indigo-500/20'
                                  : 'border-slate-800 opacity-60 hover:opacity-100 hover:border-slate-600'
                              }`}
                            >
                              {isVid ? (
                                <div className="w-full h-full bg-slate-950 flex items-center justify-center text-amber-400">
                                  <Film className="w-5 h-5" />
                                </div>
                              ) : (
                                <img src={m.url} alt="" className="w-full h-full object-cover" />
                              )}
                              <span className="absolute bottom-0.5 right-1 text-[9px] font-mono font-bold text-white bg-black/75 px-1 rounded">
                                #{idx + 1}
                              </span>
                            </button>
                          );
                        })}
                      </div>
                    )}
                  </div>
                );
              })()}

              {/* Right: Caption Section */}
              <div className="bg-slate-950/70 rounded-xl p-4 border border-slate-800 flex flex-col gap-3 h-full min-h-0 overflow-hidden">
                <div className="flex items-center justify-between shrink-0">
                  <span className="text-xs font-bold text-slate-300 uppercase tracking-wider">Nội dung bài viết</span>
                  <button
                    type="button"
                    onClick={() => handleCopyCaption(previewItem.result?.caption || '')}
                    className="px-2.5 py-1 rounded-lg bg-slate-900 hover:bg-slate-800 text-slate-300 hover:text-white border border-slate-700 text-xs font-medium flex items-center gap-1.5 transition cursor-pointer"
                  >
                    {copiedCaption ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
                    <span>{copiedCaption ? 'Đã chép!' : 'Copy'}</span>
                  </button>
                </div>
                <div className="text-sm text-slate-200 whitespace-pre-wrap leading-relaxed flex-1 overflow-y-auto pr-1">
                  {previewItem.result?.caption || (
                    <span className="text-slate-500 italic text-xs">Bài viết này không có nội dung chữ (caption).</span>
                  )}
                </div>
              </div>
            </div>

            {/* Modal Footer: FIXED BIG OK / NO Decision Buttons + Save to Vault */}
            <div className="px-5 py-4 border-t border-slate-800 bg-slate-950/95 flex flex-wrap items-center justify-between gap-3 shrink-0">
              <div className="flex items-center gap-2.5">
                <button
                  type="button"
                  onClick={() => handleReviewDecision(false)}
                  className="px-5 py-2.5 rounded-xl bg-rose-600/20 hover:bg-rose-600 text-rose-200 hover:text-white border border-rose-500/50 text-sm font-bold flex items-center gap-2 transition active:scale-95 cursor-pointer shadow-md shadow-rose-600/10"
                  title="Bỏ chọn bài này (đồng bộ bỏ tick ngoài danh sách) và nhảy sang bài tiếp theo (Phím N hoặc X)"
                >
                  <X className="w-4 h-4 stroke-[3]" />
                  <span>NO — Bỏ chọn</span>
                </button>

                <button
                  type="button"
                  onClick={() => handleReviewDecision(true)}
                  className="px-6 py-2.5 rounded-xl bg-gradient-to-r from-emerald-600 to-teal-600 hover:from-emerald-500 hover:to-teal-500 text-white text-sm font-bold flex items-center gap-2 transition active:scale-95 cursor-pointer shadow-lg shadow-emerald-600/30"
                  title="Tick chọn bài này (đồng bộ ngoài danh sách) và nhảy sang bài tiếp theo (Phím Enter hoặc O)"
                >
                  <Check className="w-4 h-4 stroke-[3]" />
                  <span>OK — Chọn bài</span>
                </button>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                {selectedItems.length > 0 && (
                  <>
                    <select
                      value={saveTargetCat || selectedCat}
                      onChange={(e) => setSaveTargetCat(e.target.value)}
                      className="bg-slate-900 border border-slate-700 rounded-xl px-2.5 py-2 text-xs text-slate-200 focus:outline-none focus:border-indigo-500"
                      title="Chọn nhóm lưu vào kho"
                    >
                      <option value="">(Mặc định)</option>
                      {categories.map((c) => (
                        <option key={c.id} value={c.id}>
                          {c.name}
                        </option>
                      ))}
                    </select>
                    <button
                      type="button"
                      onClick={async () => {
                        await handleSaveSelected();
                        setPreviewItem(null);
                      }}
                      disabled={isSaving}
                      className="px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-bold flex items-center gap-1.5 transition cursor-pointer disabled:opacity-50"
                    >
                      {isSaving ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <FolderDown className="w-3.5 h-3.5" />}
                      <span>Lưu kho ({selectedItems.length})</span>
                    </button>
                  </>
                )}
                <button
                  type="button"
                  onClick={() => setPreviewItem(null)}
                  className="px-4 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 hover:text-white text-xs font-semibold transition cursor-pointer"
                >
                  Đóng
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
