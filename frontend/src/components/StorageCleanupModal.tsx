import React, { useState, useEffect } from 'react';
import { Sparkles, Trash2, CheckCircle2, AlertTriangle, X, RefreshCw, HardDrive, Film, Image as ImageIcon } from 'lucide-react';
import { api } from '../services/api';
import { StorageCleanupStats } from '../types';

interface StorageCleanupModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSuccess: () => void;
  showToast: (msg: string, type?: 'success' | 'error' | 'info') => void;
}

export const StorageCleanupModal: React.FC<StorageCleanupModalProps> = ({
  isOpen,
  onClose,
  onSuccess,
  showToast,
}) => {
  const [stats, setStats] = useState<StorageCleanupStats | null>(null);
  const [loading, setLoading] = useState(false);
  const [cleaning, setCleaning] = useState(false);

  useEffect(() => {
    if (isOpen) {
      loadStats();
    }
  }, [isOpen]);

  const loadStats = async () => {
    setLoading(true);
    try {
      const data = await api.getStorageCleanupStats();
      setStats(data);
    } catch (e: any) {
      showToast(e.message || 'Lỗi kiểm tra dung lượng rác', 'error');
    } finally {
      setLoading(false);
    }
  };

  const handleCleanup = async () => {
    setCleaning(true);
    try {
      const res = await api.cleanupStorage();
      showToast(res.message || 'Đã giải phóng dung lượng thành công!', 'success');
      onSuccess();
      onClose();
    } catch (e: any) {
      showToast(e.message || 'Lỗi khi dọn dẹp dung lượng', 'error');
    } finally {
      setCleaning(false);
    }
  };

  if (!isOpen) return null;

  return (
    <div
      className="fixed inset-0 bg-black/85 backdrop-blur-sm z-50 flex items-center justify-center p-4 overflow-y-auto"
      onClick={onClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="bg-slate-900 border border-slate-800 rounded-3xl w-full max-w-[560px] p-6 space-y-5 shadow-2xl animate-in fade-in zoom-in-95 duration-150"
      >
        {/* Header */}
        <div className="flex items-center justify-between border-b border-slate-800/80 pb-4">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-xl bg-amber-500/15 border border-amber-500/25 flex items-center justify-center text-amber-400">
              <Sparkles className="w-4 h-4" />
            </div>
            <h3 className="font-bold text-base text-white tracking-tight">
              Quản Lý & Giải Phóng Dung Lượng
            </h3>
          </div>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              disabled={loading}
              onClick={loadStats}
              title="Quét lại dung lượng"
              className="text-slate-400 hover:text-white p-2 rounded-xl hover:bg-slate-800 transition cursor-pointer"
            >
              <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin text-indigo-400' : ''}`} />
            </button>
            <button
              type="button"
              onClick={onClose}
              className="text-slate-400 hover:text-white p-2 rounded-xl hover:bg-slate-800 transition cursor-pointer"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Content */}
        {loading ? (
          <div className="py-14 flex flex-col items-center justify-center gap-3 text-slate-400 text-xs">
            <RefreshCw className="w-8 h-8 animate-spin text-indigo-400" />
            <span className="font-medium text-slate-300">Đang quét toàn bộ ổ đĩa và kho dữ liệu...</span>
          </div>
        ) : stats ? (
          <div className="space-y-4">
            {/* 2 Metric Cards: Active on Web vs Orphan Junk */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
              {/* Card 1: Active Storage on Web */}
              <div className="bg-slate-950/80 border border-slate-800/90 rounded-2xl p-4 flex flex-col justify-between space-y-3">
                <div className="flex items-center justify-between">
                  <span className="flex items-center gap-2 text-xs font-semibold text-slate-300">
                    <span className="p-1 rounded-lg bg-indigo-500/15 text-indigo-400">
                      <HardDrive className="w-3.5 h-3.5" />
                    </span>
                    <span>Đang dùng trên web</span>
                  </span>
                  <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-indigo-500/15 text-indigo-300 border border-indigo-500/30">
                    An toàn
                  </span>
                </div>

                <div className="py-0.5">
                  <div className="text-3xl font-black font-mono text-white tracking-tight flex items-baseline gap-1.5">
                    <span>{(stats.active_size_mb ?? 0).toFixed(2)}</span>
                    <span className="text-xs font-semibold text-slate-400 font-sans">MB</span>
                  </div>
                </div>

                <div className="flex items-center gap-2 text-[11px] pt-2 border-t border-slate-800/80">
                  <span className="flex items-center gap-1.5 px-2 py-0.5 rounded-lg bg-slate-900 border border-slate-800 text-slate-300 font-medium">
                    <Film className="w-3 h-3 text-indigo-400 shrink-0" />
                    <span><b>{stats.active_videos ?? 0}</b> video</span>
                  </span>
                  <span className="flex items-center gap-1.5 px-2 py-0.5 rounded-lg bg-slate-900 border border-slate-800 text-slate-300 font-medium">
                    <ImageIcon className="w-3 h-3 text-purple-400 shrink-0" />
                    <span><b>{stats.active_images ?? 0}</b> ảnh</span>
                  </span>
                </div>
              </div>

              {/* Card 2: Garbage that can be freed */}
              <div
                className={`rounded-2xl p-4 flex flex-col justify-between space-y-3 border transition ${
                  stats.orphan_count > 0
                    ? 'bg-amber-500/[0.07] border-amber-500/40'
                    : 'bg-emerald-500/[0.07] border-emerald-500/30'
                }`}
              >
                <div className="flex items-center justify-between">
                  <span className="flex items-center gap-2 text-xs font-semibold text-slate-300">
                    <span
                      className={`p-1 rounded-lg ${
                        stats.orphan_count > 0
                          ? 'bg-amber-500/20 text-amber-400'
                          : 'bg-emerald-500/20 text-emerald-400'
                      }`}
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </span>
                    <span>Có thể giải phóng</span>
                  </span>
                  <span
                    className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                      stats.orphan_count > 0
                        ? 'bg-amber-500/20 text-amber-300 border border-amber-500/40'
                        : 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/30'
                    }`}
                  >
                    {stats.orphan_count > 0 ? `${stats.orphan_count} file rác` : 'Đã tối ưu'}
                  </span>
                </div>

                <div className="py-0.5">
                  <div
                    className={`text-3xl font-black font-mono tracking-tight flex items-baseline gap-1.5 ${
                      stats.orphan_count > 0 ? 'text-amber-400' : 'text-emerald-400'
                    }`}
                  >
                    <span>{stats.orphan_size_mb.toFixed(2)}</span>
                    <span className="text-xs font-semibold text-slate-400 font-sans">MB</span>
                  </div>
                </div>

                <div className="flex items-center gap-2 text-[11px] pt-2 border-t border-slate-800/80">
                  <span className="flex items-center gap-1.5 px-2 py-0.5 rounded-lg bg-slate-900 border border-slate-800 text-slate-300 font-medium">
                    <Film className="w-3 h-3 text-slate-400 shrink-0" />
                    <span><b>{stats.orphan_videos}</b> video</span>
                  </span>
                  <span className="flex items-center gap-1.5 px-2 py-0.5 rounded-lg bg-slate-900 border border-slate-800 text-slate-300 font-medium">
                    <ImageIcon className="w-3 h-3 text-slate-400 shrink-0" />
                    <span><b>{stats.orphan_images}</b> ảnh</span>
                  </span>
                </div>
              </div>
            </div>

            {/* Status Strip (Concise, Clean & No Word Bloat) */}
            {stats.orphan_count > 0 ? (
              <div className="px-4 py-3 rounded-2xl bg-amber-500/[0.08] border border-amber-500/25 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs">
                <div className="font-semibold text-amber-300 flex items-center gap-2">
                  <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0" />
                  <span>Phát hiện {stats.orphan_count} tệp rác ({stats.orphan_size_mb.toFixed(2)} MB)</span>
                </div>
                <div className="flex items-center gap-1.5 text-emerald-400 text-[11px] font-medium">
                  <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                  <span>An toàn 100% cho bài trên web</span>
                </div>
              </div>
            ) : (
              <div className="px-4 py-3 rounded-2xl bg-emerald-500/[0.08] border border-emerald-500/20 flex items-center gap-2.5 text-xs text-emerald-300 font-medium">
                <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
                <span>Kho lưu trữ sạch sẽ, không có tệp rác tồn đọng.</span>
              </div>
            )}
          </div>
        ) : null}

        {/* Footer */}
        <div className="flex items-center justify-between pt-3 border-t border-slate-800/80">
          <button
            type="button"
            disabled={loading}
            onClick={loadStats}
            className="px-3.5 py-2 rounded-xl text-xs font-semibold text-slate-400 hover:text-white hover:bg-slate-800/80 flex items-center gap-2 transition cursor-pointer"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            <span>Quét lại</span>
          </button>

          <div className="flex items-center gap-2.5">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-xl bg-slate-800/70 hover:bg-slate-800 text-slate-300 hover:text-white text-xs font-semibold border border-slate-700/60 transition cursor-pointer"
            >
              Đóng
            </button>
            {stats && stats.orphan_count > 0 && (
              <button
                type="button"
                disabled={cleaning}
                onClick={handleCleanup}
                className="px-5 py-2 rounded-xl bg-gradient-to-r from-amber-600 via-rose-600 to-pink-600 hover:from-amber-500 hover:to-pink-500 text-white text-xs font-bold shadow-lg shadow-rose-600/30 flex items-center gap-2 transition disabled:opacity-50 cursor-pointer"
              >
                {cleaning ? (
                  <>
                    <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                    <span>Đang dọn dẹp...</span>
                  </>
                ) : (
                  <>
                    <Sparkles className="w-3.5 h-3.5" />
                    <span>Dọn Dẹp Ngay ({stats.orphan_size_mb.toFixed(2)} MB)</span>
                  </>
                )}
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
