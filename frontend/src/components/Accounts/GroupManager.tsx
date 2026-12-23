import React, { useState, useEffect, useMemo } from 'react';
import {
  Users,
  Plus,
  Upload,
  Search,
  ExternalLink,
  Edit,
  Trash2,
  Copy,
  Check,
  X,
  RefreshCw,
  Send,
  Link2,
  CheckSquare,
  Square,
} from 'lucide-react';
import { api } from '../../services/api';
import { SavedGroup } from '../../types';

interface GroupManagerProps {
  showToast: (msg: string, type?: 'success' | 'error' | 'info') => void;
  onNavigateTab?: (tab: 'group' | 'publish') => void;
}

export const GroupManager: React.FC<GroupManagerProps> = ({ showToast, onNavigateTab }) => {
  const [groups, setGroups] = useState<SavedGroup[]>([]);
  const [loading, setLoading] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [purposeFilter, setPurposeFilter] = useState<'all' | 'scrape' | 'publish'>(() => {
    const saved = localStorage.getItem('group_manager_purpose_filter');
    if (saved === 'all' || saved === 'scrape' || saved === 'publish') return saved;
    return 'all';
  });

  useEffect(() => {
    localStorage.setItem('group_manager_purpose_filter', purposeFilter);
  }, [purposeFilter]);
  const [togglingKey, setTogglingKey] = useState<string | null>(null);

  // Modals
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [showBulkModal, setShowBulkModal] = useState(false);
  const [editingGroup, setEditingGroup] = useState<SavedGroup | null>(null);

  // Single Group Form
  const [inputUrlOrId, setInputUrlOrId] = useState('');
  const [groupName, setGroupName] = useState('');
  const [formForScrape, setFormForScrape] = useState(true);
  const [formForPublish, setFormForPublish] = useState(true);

  // Bulk Import Form
  const [bulkRawText, setBulkRawText] = useState('');
  const [bulkForScrape, setBulkForScrape] = useState(true);
  const [bulkForPublish, setBulkForPublish] = useState(true);

  // Copied state indicator
  const [copiedId, setCopiedId] = useState<string | null>(null);

  useEffect(() => {
    loadData();
  }, []);

  const loadData = async () => {
    setLoading(true);
    try {
      const grpList = await api.getSavedGroups();
      setGroups(grpList);
    } catch (e: any) {
      showToast(e.message || 'Lỗi tải danh sách nhóm', 'error');
    } finally {
      setLoading(false);
    }
  };

  const handleCopy = (text: string, id: string) => {
    navigator.clipboard.writeText(text);
    setCopiedId(id);
    showToast(`Đã sao chép: ${text}`, 'info');
    setTimeout(() => setCopiedId(null), 2000);
  };

  // Inline editing state for Tên & ID directly on table row
  const [inlineEditingId, setInlineEditingId] = useState<string | null>(null);
  const [inlineName, setInlineName] = useState('');
  const [inlineGroupId, setInlineGroupId] = useState('');
  const [savingInlineId, setSavingInlineId] = useState<string | null>(null);

  const handleStartInlineEdit = (g: SavedGroup) => {
    setInlineEditingId(g.id);
    setInlineName(g.name);
    setInlineGroupId(g.group_id);
  };

  const handleCancelInlineEdit = () => {
    setInlineEditingId(null);
    setInlineName('');
    setInlineGroupId('');
  };

  const handleSaveInlineEdit = async (g: SavedGroup) => {
    const trimmedId = inlineGroupId.trim();
    if (!trimmedId) {
      showToast('Vui lòng nhập Link hoặc ID nhóm Facebook!', 'error');
      return;
    }
    const trimmedName = inlineName.trim();
    setSavingInlineId(g.id);
    try {
      await api.updateSavedGroup(g.id, {
        group_input: trimmedId,
        name: trimmedName || undefined,
      });
      showToast('Đã lưu Tên và ID nhóm thành công!', 'success');
      setInlineEditingId(null);
      loadData();
    } catch (e: any) {
      showToast(e.message || 'Lỗi cập nhật nhóm', 'error');
    } finally {
      setSavingInlineId(null);
    }
  };

  const handleTogglePurpose = async (g: SavedGroup, field: 'for_scrape' | 'for_publish') => {
    const key = `${g.id}_${field}`;
    if (togglingKey === key) return;
    const currentScrape = g.for_scrape !== false;
    const currentPublish = g.for_publish !== false;
    const nextVal = field === 'for_scrape' ? !currentScrape : !currentPublish;

    // Optimistic update
    setGroups((prev) =>
      prev.map((item) => (item.id === g.id ? { ...item, [field]: nextVal } : item))
    );
    setTogglingKey(key);
    try {
      await api.updateSavedGroup(g.id, { [field]: nextVal });
    } catch (e: any) {
      // Revert on error
      setGroups((prev) =>
        prev.map((item) => (item.id === g.id ? { ...item, [field]: !nextVal } : item))
      );
      showToast(e.message || 'Lỗi cập nhật mục đích nhóm', 'error');
    } finally {
      setTogglingKey(null);
    }
  };

  const handleOpenCreate = (g?: SavedGroup) => {
    if (g) {
      setEditingGroup(g);
      setInputUrlOrId(g.url || g.group_id);
      setGroupName(g.name);
      setFormForScrape(g.for_scrape !== false);
      setFormForPublish(g.for_publish !== false);
    } else {
      setEditingGroup(null);
      setInputUrlOrId('');
      setGroupName('');
      setFormForScrape(purposeFilter === 'publish' ? false : true);
      setFormForPublish(purposeFilter === 'scrape' ? false : true);
    }
    setShowCreateModal(true);
  };

  const handleSaveGroup = async (e: React.FormEvent) => {
    e.preventDefault();
    const raw = inputUrlOrId.trim();
    if (!raw) {
      showToast('Vui lòng nhập Link hoặc ID nhóm Facebook!', 'error');
      return;
    }
    if (!formForScrape && !formForPublish) {
      showToast('Vui lòng tick chọn ít nhất 1 mục đích (Cào bài hoặc Đăng bài)!', 'error');
      return;
    }

    try {
      if (editingGroup) {
        await api.updateSavedGroup(editingGroup.id, {
          group_input: raw,
          name: groupName.trim() || undefined,
          for_scrape: formForScrape,
          for_publish: formForPublish,
        });
        showToast('Đã cập nhật thông tin nhóm!', 'success');
      } else {
        await api.addSavedGroup({
          group_input: raw,
          name: groupName.trim() || undefined,
          for_scrape: formForScrape,
          for_publish: formForPublish,
        });
        showToast('Đã thêm nhóm Facebook mới!', 'success');
      }
      setShowCreateModal(false);
      loadData();
    } catch (e: any) {
      showToast(e.message, 'error');
    }
  };

  const handleDeleteGroup = async (g: SavedGroup) => {
    if (!confirm(`Bạn có chắc chắn muốn xóa nhóm "${g.name}" (ID: ${g.group_id})?`)) return;
    try {
      await api.deleteSavedGroup(g.id);
      showToast(`Đã xóa nhóm: ${g.name}`, 'success');
      loadData();
    } catch (e: any) {
      showToast(e.message, 'error');
    }
  };

  const handleBulkImport = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!bulkRawText.trim()) {
      showToast('Vui lòng nhập danh sách nhóm!', 'error');
      return;
    }
    if (!bulkForScrape && !bulkForPublish) {
      showToast('Vui lòng tick chọn ít nhất 1 mục đích (Cào bài hoặc Đăng bài)!', 'error');
      return;
    }
    try {
      const res = await api.importBulkSavedGroups({
        raw_text: bulkRawText,
        for_scrape: bulkForScrape,
        for_publish: bulkForPublish,
      });
      showToast(`Đã nhập thành công ${res.imported} nhóm!`, 'success');
      setShowBulkModal(false);
      setBulkRawText('');
      loadData();
    } catch (e: any) {
      showToast(e.message || 'Lỗi khi nhập danh sách nhóm', 'error');
    }
  };

  const scrapeCount = useMemo(() => groups.filter((g) => g.for_scrape !== false).length, [groups]);
  const publishCount = useMemo(() => groups.filter((g) => g.for_publish !== false).length, [groups]);

  const filteredGroups = useMemo(() => {
    let list = groups;
    if (purposeFilter === 'scrape') {
      list = list.filter((g) => g.for_scrape !== false);
    } else if (purposeFilter === 'publish') {
      list = list.filter((g) => g.for_publish !== false);
    }
    if (!searchQuery.trim()) return list;
    const q = searchQuery.toLowerCase().trim();
    return list.filter(
      (g) =>
        g.name.toLowerCase().includes(q) ||
        g.group_id.toLowerCase().includes(q)
    );
  }, [groups, searchQuery, purposeFilter]);

  return (
    <div className="space-y-4">
      {/* Top Banner & Header */}
      <div className="glass-panel rounded-2xl p-6 border border-slate-800 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <div className="w-12 h-12 rounded-2xl bg-gradient-to-tr from-purple-600 to-indigo-600 flex items-center justify-center shadow-lg shadow-purple-600/30">
              <Users className="w-6 h-6 text-white" />
            </div>
            <div>
              <h2 className="text-lg font-bold text-white flex items-center gap-2">
                Quản Lý Nhóm Facebook
                <span className="text-xs px-2.5 py-0.5 rounded-full font-mono bg-purple-500/20 text-purple-300 border border-purple-500/30 font-bold">
                  {groups.length} nhóm
                </span>
              </h2>
              <p className="text-xs text-slate-400">
                Lưu trữ danh sách nhóm Facebook để chọn nhanh khi cào bài và lên lịch đăng bài, không cần nhớ ID.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <button
              onClick={() => handleOpenCreate()}
              className="px-4 py-2 rounded-xl bg-gradient-to-r from-purple-600 to-indigo-600 hover:from-purple-500 hover:to-indigo-500 text-white text-xs font-bold shadow-lg shadow-purple-600/30 transition flex items-center gap-1.5 active:scale-95 cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              Thêm Nhóm Mới
            </button>

            <button
              onClick={() => setShowBulkModal(true)}
              className="px-4 py-2 rounded-xl bg-slate-900 border border-slate-700/80 hover:border-purple-400 text-slate-300 hover:text-white text-xs font-semibold transition flex items-center gap-1.5 active:scale-95 cursor-pointer"
            >
              <Upload className="w-4 h-4 text-purple-400" />
              Nhập Hàng Loạt
            </button>

            <button
              onClick={loadData}
              className="p-2 rounded-xl bg-slate-900 border border-slate-700/80 hover:border-purple-400 text-slate-400 hover:text-white transition"
              title="Tải lại danh sách"
            >
              <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
            </button>
          </div>
        </div>

        {/* Purpose Filter Tabs + Search Filter */}
        <div className="pt-3 border-t border-slate-800/80 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setPurposeFilter('all')}
              className={`px-3 py-1.5 rounded-xl text-xs font-bold border transition flex items-center gap-1.5 cursor-pointer ${
                purposeFilter === 'all'
                  ? 'bg-slate-700 text-white border-slate-500 shadow-sm'
                  : 'bg-slate-900 border-slate-800 text-slate-400 hover:text-white'
              }`}
            >
              <span>Tất cả</span>
              <span className="font-mono text-[10px] px-1.5 py-0.2 rounded bg-black/30">{groups.length}</span>
            </button>

            <button
              type="button"
              onClick={() => setPurposeFilter('scrape')}
              className={`px-3 py-1.5 rounded-xl text-xs font-bold border transition flex items-center gap-1.5 cursor-pointer ${
                purposeFilter === 'scrape'
                  ? 'bg-indigo-600 text-white border-indigo-400 shadow-md shadow-indigo-600/30'
                  : 'bg-slate-900 border-slate-800 text-indigo-300/80 hover:text-indigo-200 hover:border-indigo-500/40'
              }`}
            >
              <Link2 className="w-3.5 h-3.5" />
              <span>Group để Cào</span>
              <span className="font-mono text-[10px] px-1.5 py-0.2 rounded bg-black/30">{scrapeCount}</span>
            </button>

            <button
              type="button"
              onClick={() => setPurposeFilter('publish')}
              className={`px-3 py-1.5 rounded-xl text-xs font-bold border transition flex items-center gap-1.5 cursor-pointer ${
                purposeFilter === 'publish'
                  ? 'bg-purple-600 text-white border-purple-400 shadow-md shadow-purple-600/30'
                  : 'bg-slate-900 border-slate-800 text-purple-300/80 hover:text-purple-200 hover:border-purple-500/40'
              }`}
            >
              <Send className="w-3.5 h-3.5" />
              <span>Group để Đăng</span>
              <span className="font-mono text-[10px] px-1.5 py-0.2 rounded bg-black/30">{publishCount}</span>
            </button>
          </div>

          <div className="flex items-center gap-3">
            <div className="relative w-full sm:w-72">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Tìm theo tên hoặc ID nhóm..."
                className="w-full bg-slate-950 border border-slate-800 rounded-xl pl-9 pr-3 py-2 text-xs text-slate-200 placeholder-slate-500 focus:outline-none focus:border-purple-500 focus:ring-1 focus:ring-purple-500 font-medium"
              />
              {searchQuery && (
                <button
                  onClick={() => setSearchQuery('')}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-500 hover:text-slate-300"
                >
                  <X className="w-3 h-3" />
                </button>
              )}
            </div>

            <span className="text-xs text-slate-500 hidden xl:inline whitespace-nowrap">
              {filteredGroups.length} / {groups.length} nhóm
            </span>
          </div>
        </div>
      </div>

      {/* Group Table */}
      <div className="glass-panel rounded-2xl border border-slate-800 overflow-hidden">
        {filteredGroups.length === 0 ? (
          <div className="p-12 text-center space-y-3">
            <div className="w-14 h-14 mx-auto rounded-2xl bg-slate-900/80 border border-slate-800 flex items-center justify-center">
              <Users className="w-7 h-7 text-slate-600" />
            </div>
            <h4 className="text-sm font-bold text-white">Chưa có nhóm nào</h4>
            <p className="text-xs text-slate-400 max-w-sm mx-auto">
              {searchQuery
                ? 'Không tìm thấy nhóm Facebook nào khớp với từ khóa tìm kiếm.'
                : 'Thêm các nhóm Facebook mục tiêu để dễ dàng chọn khi cào bài hoặc đăng bài tự động.'}
            </p>
            <div className="flex items-center justify-center gap-2 pt-2">
              {searchQuery ? (
                <button
                  onClick={() => setSearchQuery('')}
                  className="px-4 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-white text-xs font-semibold transition"
                >
                  Xóa tìm kiếm
                </button>
              ) : (
                <button
                  onClick={() => handleOpenCreate()}
                  className="px-4 py-2 rounded-xl bg-purple-600 hover:bg-purple-500 text-white text-xs font-bold transition flex items-center gap-1.5 shadow-md shadow-purple-600/30"
                >
                  <Plus className="w-3.5 h-3.5" />
                  Thêm Nhóm Đầu Tiên
                </button>
              )}
            </div>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-800 text-[11px] font-bold text-slate-400 uppercase tracking-wider bg-slate-950/60">
                  <th className="py-3.5 px-5">Tên Nhóm & ID</th>
                  <th className="py-3.5 px-4">Phân Loại (Checklist)</th>
                  <th className="py-3.5 px-4">Đường Dẫn Facebook</th>
                  <th className="py-3.5 px-5 text-right">Thao Tác</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/60 text-xs">
                {filteredGroups.map((g) => {
                  const isCopied = copiedId === g.id;
                  return (
                    <tr key={g.id} className="hover:bg-slate-900/50 transition">
                      {/* Name & ID */}
                      <td className="py-3.5 px-5">
                        {inlineEditingId === g.id ? (
                          <div className="space-y-2 py-1 min-w-[280px] max-w-sm">
                            <div>
                              <div className="text-[10px] text-slate-400 font-semibold mb-0.5">Tên nhóm:</div>
                              <input
                                type="text"
                                autoFocus
                                value={inlineName}
                                onChange={(e) => setInlineName(e.target.value)}
                                onKeyDown={(e) => {
                                  if (e.key === 'Enter') {
                                    e.preventDefault();
                                    handleSaveInlineEdit(g);
                                  } else if (e.key === 'Escape') {
                                    handleCancelInlineEdit();
                                  }
                                }}
                                placeholder="Nhập tên nhóm..."
                                className="w-full bg-slate-900 border border-purple-500 rounded-lg px-2.5 py-1.5 text-xs text-white font-semibold focus:outline-none focus:ring-1 focus:ring-purple-400 shadow-inner"
                              />
                            </div>

                            <div>
                              <div className="text-[10px] text-slate-400 font-semibold mb-0.5">ID hoặc Link Facebook:</div>
                              <input
                                type="text"
                                value={inlineGroupId}
                                onChange={(e) => setInlineGroupId(e.target.value)}
                                onKeyDown={(e) => {
                                  if (e.key === 'Enter') {
                                    e.preventDefault();
                                    handleSaveInlineEdit(g);
                                  } else if (e.key === 'Escape') {
                                    handleCancelInlineEdit();
                                  }
                                }}
                                placeholder="Ví dụ: yeuchoonghienmeo hoặc https://facebook.com/groups/..."
                                className="w-full bg-slate-900 border border-purple-500 rounded-lg px-2.5 py-1.5 text-xs text-purple-200 font-mono focus:outline-none focus:ring-1 focus:ring-purple-400 shadow-inner"
                              />
                            </div>

                            <div className="flex items-center gap-1.5 pt-0.5">
                              <button
                                type="button"
                                onClick={() => handleSaveInlineEdit(g)}
                                disabled={savingInlineId === g.id}
                                className="px-3 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold flex items-center gap-1 transition shadow-sm cursor-pointer disabled:opacity-50"
                                title="Lưu Tên và ID (Enter)"
                              >
                                <Check className="w-3.5 h-3.5" />
                                Lưu Tên & ID
                              </button>
                              <button
                                type="button"
                                onClick={handleCancelInlineEdit}
                                className="px-2 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 hover:text-white text-xs transition cursor-pointer"
                                title="Hủy (Esc)"
                              >
                                Hủy
                              </button>
                            </div>
                          </div>
                        ) : (
                          <div className="space-y-1">
                            <div className="flex items-center gap-2 group/edit">
                              <span
                                onClick={() => handleStartInlineEdit(g)}
                                className="font-bold text-sm text-white hover:text-purple-300 transition cursor-pointer flex items-center gap-1.5"
                                title="Nhấn để sửa Tên & ID nhóm"
                              >
                                {g.name}
                                <span className="opacity-0 group-hover/edit:opacity-100 transition text-[11px] text-purple-400 font-normal flex items-center gap-0.5 ml-1">
                                  <Edit className="w-3 h-3" />
                                  sửa
                                </span>
                              </span>
                            </div>
                            <div className="flex items-center gap-1.5 text-[11px] font-mono text-slate-400">
                              <span
                                onClick={() => handleStartInlineEdit(g)}
                                className="cursor-pointer hover:text-purple-300 transition"
                                title="Nhấn để sửa Tên & ID nhóm"
                              >
                                ID: <b className="text-slate-200">{g.group_id}</b>
                              </span>
                              <button
                                type="button"
                                onClick={() => handleCopy(g.group_id, g.id)}
                                className="p-1 rounded hover:bg-slate-800 text-slate-500 hover:text-slate-300 transition"
                                title="Sao chép ID nhóm"
                              >
                                {isCopied ? <Check className="w-3 h-3 text-emerald-400" /> : <Copy className="w-3 h-3" />}
                              </button>
                            </div>
                          </div>
                        )}
                      </td>

                      {/* Checklist: Scrape vs Publish (can check both) */}
                      <td className="py-3.5 px-4 whitespace-nowrap">
                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() => handleTogglePurpose(g, 'for_scrape')}
                            disabled={togglingKey === `${g.id}_for_scrape`}
                            className={`px-2.5 py-1.5 rounded-lg border text-xs font-semibold transition flex items-center gap-1.5 cursor-pointer select-none ${
                              g.for_scrape !== false
                                ? 'bg-indigo-500/20 border-indigo-500/50 text-indigo-200 hover:bg-indigo-500/30'
                                : 'bg-slate-900/70 border-slate-800 text-slate-500 hover:text-slate-300 hover:border-slate-700'
                            }`}
                            title="Tick để nhóm này hiển thị trong mục Cào bài"
                          >
                            {g.for_scrape !== false ? (
                              <CheckSquare className="w-3.5 h-3.5 text-indigo-400" />
                            ) : (
                              <Square className="w-3.5 h-3.5 text-slate-600" />
                            )}
                            <span>Để Cào</span>
                          </button>

                          <button
                            type="button"
                            onClick={() => handleTogglePurpose(g, 'for_publish')}
                            disabled={togglingKey === `${g.id}_for_publish`}
                            className={`px-2.5 py-1.5 rounded-lg border text-xs font-semibold transition flex items-center gap-1.5 cursor-pointer select-none ${
                              g.for_publish !== false
                                ? 'bg-purple-500/20 border-purple-500/50 text-purple-200 hover:bg-purple-500/30'
                                : 'bg-slate-900/70 border-slate-800 text-slate-500 hover:text-slate-300 hover:border-slate-700'
                            }`}
                            title="Tick để nhóm này hiển thị trong mục Đăng bài"
                          >
                            {g.for_publish !== false ? (
                              <CheckSquare className="w-3.5 h-3.5 text-purple-400" />
                            ) : (
                              <Square className="w-3.5 h-3.5 text-slate-600" />
                            )}
                            <span>Để Đăng</span>
                          </button>
                        </div>
                      </td>

                      {/* URL */}
                      <td className="py-3.5 px-4 max-w-sm">
                        <div className="flex items-center gap-2 truncate">
                          <a
                            href={g.url}
                            target="_blank"
                            rel="noreferrer"
                            className="font-mono text-xs text-indigo-400 hover:text-indigo-300 hover:underline truncate"
                            title={g.url}
                          >
                            {g.url}
                          </a>
                          <a
                            href={g.url}
                            target="_blank"
                            rel="noreferrer"
                            className="p-1 rounded-lg text-slate-500 hover:text-indigo-300 hover:bg-slate-800 transition shrink-0"
                            title="Mở nhóm trên Facebook"
                          >
                            <ExternalLink className="w-3.5 h-3.5" />
                          </a>
                        </div>
                      </td>

                      {/* Actions */}
                      <td className="py-3.5 px-5 text-right whitespace-nowrap">
                        <div className="flex items-center justify-end gap-1.5">
                          {onNavigateTab && (
                            <>
                              {g.for_scrape !== false && (
                                <button
                                  onClick={() => {
                                    localStorage.setItem('selected_group_target', g.group_id);
                                    onNavigateTab('group');
                                  }}
                                  className="px-2.5 py-1 rounded-lg bg-indigo-500/15 hover:bg-indigo-500/25 border border-indigo-500/30 text-indigo-300 text-xs font-semibold transition flex items-center gap-1 cursor-pointer"
                                  title="Chuyển sang tab Cào bài nhóm này"
                                >
                                  <Link2 className="w-3 h-3" />
                                  Cào bài
                                </button>
                              )}

                              {g.for_publish !== false && (
                                <button
                                  onClick={() => {
                                    localStorage.setItem('selected_group_publish', g.group_id);
                                    onNavigateTab('publish');
                                  }}
                                  className="px-2.5 py-1 rounded-lg bg-purple-500/15 hover:bg-purple-500/25 border border-purple-500/30 text-purple-300 text-xs font-semibold transition flex items-center gap-1 cursor-pointer"
                                  title="Chuyển sang tab Đăng bài lên nhóm này"
                                >
                                  <Send className="w-3 h-3" />
                                  Đăng bài
                                </button>
                              )}
                            </>
                          )}

                          <button
                            onClick={() => handleStartInlineEdit(g)}
                            className="px-2.5 py-1 rounded-lg bg-purple-500/15 hover:bg-purple-500/25 border border-purple-500/30 text-purple-300 text-xs font-semibold transition flex items-center gap-1.5 cursor-pointer"
                            title="Sửa Tên & ID nhóm trực tiếp"
                          >
                            <Edit className="w-3.5 h-3.5 text-purple-400" />
                            Sửa Tên & ID
                          </button>

                          <button
                            onClick={() => handleOpenCreate(g)}
                            className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 transition cursor-pointer"
                            title="Mở cửa sổ chỉnh sửa chi tiết"
                          >
                            <ExternalLink className="w-4 h-4" />
                          </button>

                          <button
                            onClick={() => handleDeleteGroup(g)}
                            className="p-1.5 rounded-lg text-slate-500 hover:text-rose-400 hover:bg-rose-500/10 transition cursor-pointer"
                            title="Xóa nhóm"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Modal: Single Group (Add / Edit) - KHÔNG CÓ DANH MỤC & GHI CHÚ */}
      {showCreateModal && (
        <div
          className="fixed inset-0 bg-black/85 backdrop-blur-sm z-50 flex items-center justify-center p-4 animate-fadeIn"
          onClick={() => setShowCreateModal(false)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="glass-panel w-full max-w-md rounded-2xl border border-slate-700 bg-slate-950 p-6 shadow-2xl space-y-4"
          >
            <div className="flex items-center justify-between border-b border-slate-800 pb-3">
              <h3 className="font-bold text-base text-white flex items-center gap-2">
                <Users className="w-5 h-5 text-purple-400" />
                {editingGroup ? 'Chỉnh Sửa Nhóm Facebook' : 'Thêm Nhóm Facebook Mới'}
              </h3>
              <button
                onClick={() => setShowCreateModal(false)}
                className="text-slate-400 hover:text-white p-1 rounded-lg hover:bg-slate-800"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSaveGroup} className="space-y-4 text-xs">
              <div>
                <label className="block font-semibold text-slate-300 mb-1.5">
                  Link hoặc ID Nhóm Facebook: <span className="text-rose-400">*</span>
                </label>
                <input
                  type="text"
                  required
                  value={inputUrlOrId}
                  onChange={(e) => setInputUrlOrId(e.target.value)}
                  placeholder="Ví dụ: yeuchoonghienmeo hoặc https://www.facebook.com/groups/..."
                  className="w-full bg-slate-900 border border-slate-800 rounded-xl px-3.5 py-2.5 text-xs text-white font-mono focus:border-purple-500 focus:ring-1 focus:ring-purple-500 focus:outline-none"
                />
                <p className="text-[11px] text-slate-500 mt-1">
                  Hệ thống tự động trích xuất mã ID từ link Facebook nhóm.
                </p>
              </div>

              <div>
                <label className="block font-semibold text-slate-300 mb-1.5">
                  Tên Gợi Nhớ (Tùy chọn):
                </label>
                <input
                  type="text"
                  value={groupName}
                  onChange={(e) => setGroupName(e.target.value)}
                  placeholder="Ví dụ: Hội Yêu Chó Mèo Hà Nội"
                  className="w-full bg-slate-900 border border-slate-800 rounded-xl px-3.5 py-2.5 text-xs text-white focus:border-purple-500 focus:ring-1 focus:ring-purple-500 focus:outline-none"
                />
              </div>

              <div>
                <label className="block font-semibold text-slate-300 mb-2">
                  Phân loại mục đích (có thể chọn cả 2):
                </label>
                <div className="grid grid-cols-2 gap-2.5">
                  <button
                    type="button"
                    onClick={() => setFormForScrape((v) => !v)}
                    className={`p-3 rounded-xl border text-left transition flex items-center gap-2.5 cursor-pointer ${
                      formForScrape
                        ? 'bg-indigo-500/15 border-indigo-500/60 text-white'
                        : 'bg-slate-900 border-slate-800 text-slate-400 hover:border-slate-700'
                    }`}
                  >
                    {formForScrape ? (
                      <CheckSquare className="w-4 h-4 text-indigo-400 shrink-0" />
                    ) : (
                      <Square className="w-4 h-4 text-slate-600 shrink-0" />
                    )}
                    <div>
                      <div className="font-bold text-xs">Group để Cào</div>
                      <div className="text-[10px] text-slate-400">Hiện ở mục Cào bài</div>
                    </div>
                  </button>

                  <button
                    type="button"
                    onClick={() => setFormForPublish((v) => !v)}
                    className={`p-3 rounded-xl border text-left transition flex items-center gap-2.5 cursor-pointer ${
                      formForPublish
                        ? 'bg-purple-500/15 border-purple-500/60 text-white'
                        : 'bg-slate-900 border-slate-800 text-slate-400 hover:border-slate-700'
                    }`}
                  >
                    {formForPublish ? (
                      <CheckSquare className="w-4 h-4 text-purple-400 shrink-0" />
                    ) : (
                      <Square className="w-4 h-4 text-slate-600 shrink-0" />
                    )}
                    <div>
                      <div className="font-bold text-xs">Group để Đăng</div>
                      <div className="text-[10px] text-slate-400">Hiện ở mục Đăng bài</div>
                    </div>
                  </button>
                </div>
              </div>

              <div className="flex items-center justify-end gap-2 pt-3 border-t border-slate-800">
                <button
                  type="button"
                  onClick={() => setShowCreateModal(false)}
                  className="px-4 py-2 rounded-xl text-slate-400 hover:text-white transition"
                >
                  Hủy
                </button>
                <button
                  type="submit"
                  className="px-5 py-2 rounded-xl bg-gradient-to-r from-purple-600 to-indigo-600 hover:from-purple-500 hover:to-indigo-500 text-white font-bold shadow-md shadow-purple-600/30 transition active:scale-95"
                >
                  {editingGroup ? 'Lưu Thay Đổi' : 'Lưu Nhóm'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal: Bulk Import Groups */}
      {showBulkModal && (
        <div
          className="fixed inset-0 bg-black/85 backdrop-blur-sm z-50 flex items-center justify-center p-4 animate-fadeIn"
          onClick={() => setShowBulkModal(false)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="glass-panel w-full max-w-xl rounded-2xl border border-slate-700 bg-slate-950 p-6 shadow-2xl space-y-4"
          >
            <div className="flex items-center justify-between border-b border-slate-800 pb-3">
              <h3 className="font-bold text-base text-white flex items-center gap-2">
                <Upload className="w-5 h-5 text-purple-400" />
                Nhập Hàng Loạt Nhóm Facebook
              </h3>
              <button
                onClick={() => setShowBulkModal(false)}
                className="text-slate-400 hover:text-white p-1 rounded-lg hover:bg-slate-800"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleBulkImport} className="space-y-4 text-xs">
              <div>
                <label className="block font-semibold text-slate-300 mb-1">
                  Dán danh sách nhóm (Mỗi nhóm 1 dòng):
                </label>
                <p className="text-[11px] text-slate-400 mb-2 leading-relaxed">
                  Định dạng hỗ trợ: <code className="text-purple-400 font-mono">ID hoặc Link</code> hoặc{' '}
                  <code className="text-purple-400 font-mono">Link|Tên gợi nhớ</code>
                </p>
                <textarea
                  rows={8}
                  required
                  value={bulkRawText}
                  onChange={(e) => setBulkRawText(e.target.value)}
                  placeholder={`https://www.facebook.com/groups/yeuchoonghienmeo|Hội Chó Mèo Hà Nội
https://www.facebook.com/groups/yeuthucungvn|Yêu Thú Cưng VN
10928192837192|Chợ Đồ Cũ Sài Gòn`}
                  className="w-full bg-slate-900 border border-slate-800 rounded-xl p-3 text-xs text-white font-mono focus:border-purple-500 focus:ring-1 focus:ring-purple-500 focus:outline-none"
                />
              </div>

              <div>
                <label className="block font-semibold text-slate-300 mb-2">
                  Áp dụng phân loại cho các nhóm nhập (có thể chọn cả 2):
                </label>
                <div className="grid grid-cols-2 gap-2.5">
                  <button
                    type="button"
                    onClick={() => setBulkForScrape((v) => !v)}
                    className={`p-2.5 rounded-xl border text-left transition flex items-center gap-2 cursor-pointer ${
                      bulkForScrape
                        ? 'bg-indigo-500/15 border-indigo-500/60 text-white'
                        : 'bg-slate-900 border-slate-800 text-slate-400 hover:border-slate-700'
                    }`}
                  >
                    {bulkForScrape ? (
                      <CheckSquare className="w-4 h-4 text-indigo-400 shrink-0" />
                    ) : (
                      <Square className="w-4 h-4 text-slate-600 shrink-0" />
                    )}
                    <span className="font-bold text-xs">Group để Cào</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => setBulkForPublish((v) => !v)}
                    className={`p-2.5 rounded-xl border text-left transition flex items-center gap-2 cursor-pointer ${
                      bulkForPublish
                        ? 'bg-purple-500/15 border-purple-500/60 text-white'
                        : 'bg-slate-900 border-slate-800 text-slate-400 hover:border-slate-700'
                    }`}
                  >
                    {bulkForPublish ? (
                      <CheckSquare className="w-4 h-4 text-purple-400 shrink-0" />
                    ) : (
                      <Square className="w-4 h-4 text-slate-600 shrink-0" />
                    )}
                    <span className="font-bold text-xs">Group để Đăng</span>
                  </button>
                </div>
              </div>

              <div className="flex items-center justify-end gap-2 pt-3 border-t border-slate-800">
                <button
                  type="button"
                  onClick={() => setShowBulkModal(false)}
                  className="px-4 py-2 rounded-xl text-slate-400 hover:text-white transition"
                >
                  Hủy
                </button>
                <button
                  type="submit"
                  className="px-5 py-2 rounded-xl bg-gradient-to-r from-purple-600 to-indigo-600 hover:from-purple-500 hover:to-indigo-500 text-white font-bold shadow-md shadow-purple-600/30 transition active:scale-95"
                >
                  Bắt Đầu Nhập
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
