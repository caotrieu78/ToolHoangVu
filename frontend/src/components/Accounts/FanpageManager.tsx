import React, { useState, useEffect, useMemo } from 'react';
import {
  Flag,
  Plus,
  Search,
  Edit,
  Trash2,
  ExternalLink,
  RefreshCw,
  X,
  User,
  Copy,
  Sparkles,
  Loader2,
} from 'lucide-react';
import { api } from '../../services/api';
import { Account, Fanpage } from '../../types';

interface FanpageManagerProps {
  accounts: Account[];
  showToast: (msg: string, type?: 'success' | 'error' | 'info') => void;
  onFanpagesChanged?: () => void;
}

export const FanpageManager: React.FC<FanpageManagerProps> = ({
  accounts,
  showToast,
  onFanpagesChanged,
}) => {
  const [fanpages, setFanpages] = useState<Fanpage[]>([]);
  const [filterUid, setFilterUid] = useState<string>(() => {
    return localStorage.getItem('fanpage_manager_filter_uid') || 'all';
  });

  useEffect(() => {
    localStorage.setItem('fanpage_manager_filter_uid', filterUid);
  }, [filterUid]);
  const [searchQuery, setSearchQuery] = useState('');
  const [scanningAccId, setScanningAccId] = useState<string | null>(null);

  // Create / Edit Modal
  const [showModal, setShowModal] = useState(false);
  const [editingFp, setEditingFp] = useState<Fanpage | null>(null);
  const [formAccId, setFormAccId] = useState('');
  const [formPageInput, setFormPageInput] = useState('');
  const [formName, setFormName] = useState('');
  const [formNote, setFormNote] = useState('');

  // Deduplicate accounts by UID so user doesn't see Luồng 1 & Luồng 2 twice when picking parent Nick
  const uniqueAccounts = useMemo(() => {
    const seen = new Set<string>();
    const out: Account[] = [];
    for (const acc of accounts) {
      const key = (acc.uid || acc.id).trim();
      if (!seen.has(key)) {
        seen.add(key);
        out.push(acc);
      }
    }
    return out;
  }, [accounts]);

  const [scanTargetAccId, setScanTargetAccId] = useState<string>('');

  useEffect(() => {
    if (uniqueAccounts.length > 0 && !scanTargetAccId) {
      setScanTargetAccId(uniqueAccounts[0].id);
    }
  }, [uniqueAccounts, scanTargetAccId]);

  useEffect(() => {
    loadFanpages();
  }, [filterUid, searchQuery]);

  const loadFanpages = async () => {
    try {
      const list = await api.getFanpages({
        account_uid: filterUid === 'all' ? undefined : filterUid,
        search: searchQuery.trim() || undefined,
      });
      setFanpages(list);
    } catch (e: any) {
      showToast(e.message || 'Lỗi tải danh sách Fanpage', 'error');
    }
  };

  const handleOpenModal = (fp?: Fanpage) => {
    if (fp) {
      setEditingFp(fp);
      setFormAccId(fp.account_id || uniqueAccounts[0]?.id || '');
      setFormPageInput(fp.page_id || '');
      setFormName(fp.name || '');
      setFormNote(fp.note || '');
    } else {
      setEditingFp(null);
      const defaultAcc =
        filterUid !== 'all'
          ? uniqueAccounts.find((a) => a.uid === filterUid)?.id || uniqueAccounts[0]?.id || ''
          : uniqueAccounts[0]?.id || '';
      setFormAccId(defaultAcc);
      setFormPageInput('');
      setFormName('');
      setFormNote('');
    }
    setShowModal(true);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!formAccId) {
      showToast('Vui lòng chọn Nick Facebook chứa Fanpage!', 'error');
      return;
    }
    if (!formPageInput.trim()) {
      showToast('Vui lòng nhập ID hoặc Link Fanpage Facebook!', 'error');
      return;
    }
    try {
      if (editingFp) {
        await api.updateFanpage(editingFp.id, {
          account_id: formAccId,
          page_input: formPageInput.trim(),
          name: formName.trim() || undefined,
          note: formNote.trim(),
        });
        showToast('Đã cập nhật Fanpage!', 'success');
      } else {
        await api.createFanpage({
          account_id: formAccId,
          page_input: formPageInput.trim(),
          name: formName.trim() || undefined,
          note: formNote.trim(),
        });
        showToast('Đã thêm Fanpage vào nick thành công!', 'success');
      }
      setShowModal(false);
      loadFanpages();
      onFanpagesChanged?.();
    } catch (err: any) {
      showToast(err.message || 'Không thể lưu Fanpage', 'error');
    }
  };

  const handleDelete = async (fp: Fanpage) => {
    if (!confirm(`Bạn có chắc chắn muốn xóa Fanpage "${fp.name}"?`)) return;
    try {
      await api.deleteFanpage(fp.id);
      showToast(`Đã xóa Fanpage "${fp.name}"`, 'success');
      loadFanpages();
      onFanpagesChanged?.();
    } catch (err: any) {
      showToast(err.message, 'error');
    }
  };

  const handleScanFanpages = async () => {
    const targetId = scanTargetAccId || uniqueAccounts[0]?.id;
    if (!targetId) {
      showToast('Chưa có tài khoản Facebook nào để quét Fanpage!', 'error');
      return;
    }
    setScanningAccId(targetId);
    showToast('Đang mở trình duyệt quét tự động danh sách Fanpage trong nick (khoảng 10-15 giây)...', 'info');
    try {
      const res = await api.scanFanpages(targetId);
      showToast(res.message || `Đã quét được ${res.found} Fanpage!`, res.found > 0 ? 'success' : 'info');
      loadFanpages();
      onFanpagesChanged?.();
    } catch (err: any) {
      showToast(err.message || 'Lỗi khi quét Fanpage', 'error');
    } finally {
      setScanningAccId(null);
    }
  };

  return (
    <div className="space-y-4">
      {/* Top Bar */}
      <div className="glass-panel rounded-2xl p-5 border border-slate-800 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div>
          <h3 className="text-base font-bold text-white flex items-center gap-2">
            <Flag className="w-4 h-4 text-amber-400" />
            Quản Lý Fanpage Trong Nick
          </h3>
          <p className="text-xs text-slate-400 mt-0.5">
            Quản lý các Fanpage (New Pages Experience) nằm trong từng nick Facebook để <b>đăng bài trực tiếp lên Fanpage</b> hoặc <b>dùng Fanpage đăng bài vào Nhóm (Group)</b>.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {/* Quick Scan from Nick */}
          {uniqueAccounts.length > 0 && (
            <div className="flex items-center gap-1.5 bg-slate-900 border border-slate-700 rounded-xl p-1 pl-2.5">
              <User className="w-3.5 h-3.5 text-indigo-400 shrink-0" />
              <select
                value={scanTargetAccId}
                onChange={(e) => setScanTargetAccId(e.target.value)}
                className="bg-transparent text-xs text-slate-200 font-semibold focus:outline-none cursor-pointer [color-scheme:dark] max-w-[160px]"
              >
                {uniqueAccounts.map((acc) => (
                  <option key={acc.id} value={acc.id} className="bg-slate-900 text-slate-200">
                    {acc.name} ({acc.uid})
                  </option>
                ))}
              </select>
              <button
                type="button"
                onClick={handleScanFanpages}
                disabled={scanningAccId !== null}
                className="px-3 py-1.5 rounded-lg bg-amber-500/15 hover:bg-amber-500/25 border border-amber-500/40 text-amber-300 hover:text-amber-200 text-xs font-bold transition flex items-center gap-1.5 disabled:opacity-50 cursor-pointer"
                title="Tự động dùng cookie của nick này để quét toàn bộ Fanpage đang quản lý"
              >
                {scanningAccId ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <Sparkles className="w-3.5 h-3.5" />
                )}
                <span>{scanningAccId ? 'Đang quét...' : 'Quét Fanpage'}</span>
              </button>
            </div>
          )}

          <button
            type="button"
            onClick={() => handleOpenModal()}
            disabled={uniqueAccounts.length === 0}
            className="px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-bold transition flex items-center gap-1.5 shadow-md shadow-indigo-600/30 disabled:opacity-50 cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Thêm Fanpage</span>
          </button>
        </div>
      </div>

      {/* Filter & Search Bar */}
      <div className="glass-panel rounded-2xl p-4 border border-slate-800 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setFilterUid('all')}
            className={`px-3 py-1.5 rounded-xl text-xs font-bold border transition cursor-pointer ${
              filterUid === 'all'
                ? 'bg-indigo-600 text-white border-indigo-400 shadow-sm'
                : 'bg-slate-900 border-slate-700/80 text-slate-300 hover:text-white'
            }`}
          >
            Tất cả nick
          </button>
          {uniqueAccounts.map((acc) => (
            <button
              key={acc.id}
              type="button"
              onClick={() => setFilterUid(acc.uid)}
              className={`px-3 py-1.5 rounded-xl text-xs font-bold border transition flex items-center gap-1.5 cursor-pointer ${
                filterUid === acc.uid
                  ? 'bg-indigo-600 text-white border-indigo-400 shadow-sm'
                  : 'bg-slate-900 border-slate-700/80 text-slate-300 hover:text-white'
              }`}
            >
              <User className="w-3 h-3" />
              <span>{acc.name}</span>
              <span className="font-mono text-[10px] opacity-75">({acc.uid})</span>
            </button>
          ))}
        </div>

        <div className="relative">
          <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-slate-500" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Tìm tên Fanpage, Page ID..."
            className="w-full sm:w-64 bg-slate-950/80 border border-slate-700/80 rounded-xl pl-9 pr-3 py-2 text-xs text-slate-200 focus:ring-1 focus:ring-indigo-500 focus:outline-none"
          />
        </div>
      </div>

      {/* Fanpages Table */}
      <div className="glass-panel rounded-2xl border border-slate-800 overflow-x-auto">
        <table className="w-full text-left border-collapse text-xs min-w-[640px]">
          <thead>
            <tr className="border-b border-slate-800 bg-slate-900/80 text-slate-400 uppercase font-semibold text-[11px]">
              <th className="p-3.5">Fanpage (Tên & Page ID)</th>
              <th className="p-3.5">Thuộc Nick Facebook</th>
              <th className="p-3.5">Ghi Chú</th>
              <th className="p-3.5 text-right">Thao Tác</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-800/60 text-slate-300">
            {fanpages.length === 0 ? (
              <tr>
                <td colSpan={4} className="p-10 text-center text-slate-500 text-xs space-y-2">
                  <div>
                    Chưa có Fanpage nào được lưu. Bấm <b className="text-amber-300">"Quét Fanpage"</b> để tự lấy từ nick, hoặc bấm <b className="text-indigo-300">"Thêm Fanpage"</b> để nhập Page ID / Link thủ công.
                  </div>
                </td>
              </tr>
            ) : (
              fanpages.map((fp) => (
                <tr key={fp.id} className="hover:bg-slate-900/40 transition">
                  <td className="p-3.5">
                    <div className="flex items-center gap-3">
                      {fp.avatar ? (
                        <img
                          src={fp.avatar}
                          alt=""
                          className="w-9 h-9 rounded-xl object-cover border border-slate-700 shrink-0"
                        />
                      ) : (
                        <div className="w-9 h-9 rounded-xl bg-amber-500/15 border border-amber-500/30 flex items-center justify-center text-amber-400 font-bold text-sm shrink-0">
                          {(fp.name || 'P').trim().charAt(0).toUpperCase()}
                        </div>
                      )}
                      <div className="min-w-0">
                        <div className="font-bold text-white text-xs flex items-center gap-1.5">
                          <span className="truncate">{fp.name}</span>
                          <a
                            href={fp.url}
                            target="_blank"
                            rel="noreferrer"
                            className="text-slate-400 hover:text-indigo-400 transition shrink-0"
                            title="Mở Fanpage trên Facebook"
                          >
                            <ExternalLink className="w-3.5 h-3.5" />
                          </a>
                        </div>
                        <div className="flex items-center gap-1.5 font-mono text-[11px] text-slate-400 mt-0.5">
                          <span>ID: {fp.page_id}</span>
                          <button
                            type="button"
                            onClick={() => {
                              navigator.clipboard.writeText(fp.page_id);
                              showToast('Đã copy Page ID!', 'success');
                            }}
                            className="text-slate-500 hover:text-white transition cursor-pointer"
                            title="Copy Page ID"
                          >
                            <Copy className="w-3 h-3" />
                          </button>
                        </div>
                      </div>
                    </div>
                  </td>

                  <td className="p-3.5">
                    <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-indigo-500/10 border border-indigo-500/25 text-indigo-300 font-semibold">
                      <User className="w-3 h-3" />
                      <span>{fp.account_name}</span>
                    </div>
                    <div className="font-mono text-[10px] text-slate-500 mt-1">UID: {fp.account_uid}</div>
                  </td>

                  <td className="p-3.5 text-slate-400 max-w-xs truncate">
                    {fp.note || <span className="text-slate-600">—</span>}
                  </td>

                  <td className="p-3.5 text-right whitespace-nowrap">
                    <div className="flex items-center justify-end gap-2">
                      <button
                        type="button"
                        onClick={() => handleOpenModal(fp)}
                        className="px-2.5 py-1.5 rounded-lg bg-indigo-500/10 hover:bg-indigo-500/20 border border-indigo-500/30 text-indigo-400 hover:text-indigo-300 text-xs font-medium flex items-center gap-1.5 transition cursor-pointer"
                      >
                        <Edit className="w-3.5 h-3.5" />
                        <span>Sửa</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDelete(fp)}
                        className="px-2.5 py-1.5 rounded-lg bg-rose-500/10 hover:bg-rose-500/20 border border-rose-500/30 text-rose-400 hover:text-rose-300 text-xs font-medium flex items-center gap-1.5 transition cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                        <span>Xóa</span>
                      </button>
                    </div>
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      {/* Create / Edit Fanpage Modal */}
      {showModal && (
        <div
          className="fixed inset-0 bg-black/85 backdrop-blur-sm z-50 flex items-center justify-center p-4 overflow-y-auto"
          onClick={() => setShowModal(false)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="bg-slate-900 border border-slate-800 rounded-2xl w-full max-w-lg overflow-hidden shadow-2xl"
          >
            <div className="px-5 py-4 border-b border-slate-800 flex items-center justify-between bg-slate-950/40">
              <h3 className="font-bold text-sm text-white flex items-center gap-2">
                <Flag className="w-4 h-4 text-amber-400" />
                <span>{editingFp ? 'Chỉnh Sửa Fanpage' : 'Thêm Fanpage Vào Nick'}</span>
              </h3>
              <button
                type="button"
                onClick={() => setShowModal(false)}
                className="text-slate-400 hover:text-white p-1 rounded-lg hover:bg-slate-800 transition cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSave} className="p-5 space-y-4 text-xs">
              <div>
                <label className="block font-bold text-slate-300 uppercase tracking-wider mb-1.5">
                  Thuộc Nick Facebook <span className="text-rose-400">*</span>
                </label>
                <select
                  value={formAccId}
                  onChange={(e) => setFormAccId(e.target.value)}
                  required
                  className="w-full bg-slate-950 border border-slate-700/80 rounded-xl px-3.5 py-2.5 text-xs text-slate-100 focus:border-indigo-500 focus:outline-none [color-scheme:dark]"
                >
                  {uniqueAccounts.map((acc) => (
                    <option key={acc.id} value={acc.id}>
                      {acc.name} (UID: {acc.uid})
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block font-bold text-slate-300 uppercase tracking-wider mb-1.5">
                  Page ID hoặc Link Fanpage <span className="text-rose-400">*</span>
                </label>
                <input
                  type="text"
                  value={formPageInput}
                  onChange={(e) => setFormPageInput(e.target.value)}
                  placeholder="VD: 61551234567890 hoặc https://www.facebook.com/profile.php?id=6155..."
                  required
                  className="w-full bg-slate-950 border border-slate-700/80 rounded-xl px-3.5 py-2.5 text-xs text-slate-100 font-mono focus:border-indigo-500 focus:outline-none placeholder-slate-600"
                />
                <p className="text-[11px] text-slate-500 mt-1">
                  Nên dùng <b>Page ID dạng số</b> (615... hoặc 1000...) để tool tự động chuyển nhanh qua cookie <code className="text-amber-300">i_user</code> chuẩn xác nhất.
                </p>
              </div>

              <div>
                <label className="block font-bold text-slate-300 uppercase tracking-wider mb-1.5">
                  Tên Fanpage
                </label>
                <input
                  type="text"
                  value={formName}
                  onChange={(e) => setFormName(e.target.value)}
                  placeholder="VD: Joanna 1"
                  className="w-full bg-slate-950 border border-slate-700/80 rounded-xl px-3.5 py-2.5 text-xs text-slate-100 focus:border-indigo-500 focus:outline-none placeholder-slate-600"
                />
              </div>

              <div>
                <label className="block font-bold text-slate-300 uppercase tracking-wider mb-1.5">
                  Ghi chú (tùy chọn)
                </label>
                <input
                  type="text"
                  value={formNote}
                  onChange={(e) => setFormNote(e.target.value)}
                  placeholder="VD: Page chuyên đi nhóm Mèo Xấu..."
                  className="w-full bg-slate-950 border border-slate-700/80 rounded-xl px-3.5 py-2.5 text-xs text-slate-100 focus:border-indigo-500 focus:outline-none placeholder-slate-600"
                />
              </div>

              <div className="flex items-center justify-end gap-2 pt-3 border-t border-slate-800">
                <button
                  type="button"
                  onClick={() => setShowModal(false)}
                  className="px-4 py-2 rounded-xl text-slate-400 hover:text-white font-semibold cursor-pointer"
                >
                  Hủy
                </button>
                <button
                  type="submit"
                  className="px-5 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white font-bold shadow-md shadow-indigo-600/30 transition cursor-pointer"
                >
                  {editingFp ? 'Lưu Thay Đổi' : 'Thêm Fanpage'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
