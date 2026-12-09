import React, { useState, useEffect } from 'react';
import {
  Calendar,
  Layers,
  Zap,
  Clock,
  History,
  Tag,
  Search,
  CheckSquare,
  Square,
  Trash2,
  Settings,
  FolderOpen,
  Film,
  Image as ImageIcon,
  Copy,
  ExternalLink,
  Edit,
  X,
  Plus,
  RotateCcw,
  Sparkles,
  Check,
  ChevronLeft,
  ChevronRight,
  ChevronsLeft,
  ChevronsRight,
  LayoutGrid,
  Maximize2,
} from 'lucide-react';
import { api } from '../../services/api';
import { Category, VaultItem, VaultDatesResponse } from '../../types';
import { CustomDatePickerPopover } from './CustomDatePickerPopover';

interface VaultTabProps {
  categories: Category[];
  onRefreshCategories: () => void;
  showToast: (msg: string, type?: 'success' | 'error' | 'info') => void;
  onOpenCleanup?: () => void;
}

export const VaultTab: React.FC<VaultTabProps> = ({
  categories,
  onRefreshCategories,
  showToast,
  onOpenCleanup,
}) => {
  const [items, setItems] = useState<VaultItem[]>([]);
  const [total, setTotal] = useState(0);
  const [currentPage, setCurrentPage] = useState(1);
  const [pageSize, setPageSize] = useState(100);
  const [jumpPageInput, setJumpPageInput] = useState('');
  const [isLoadingItems, setIsLoadingItems] = useState(false);
  const latestLoadReqRef = React.useRef(0);
  const [allCategoryCount, setAllCategoryCount] = useState(0);
  const [selectedDate, setSelectedDate] = useState('all');
  const [selectedCategory, setSelectedCategory] = useState('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [dateStats, setDateStats] = useState<VaultDatesResponse | null>(null);

  // Modals
  const [detailItem, setDetailItem] = useState<VaultItem | null>(null);
  const [activeMediaIndex, setActiveMediaIndex] = useState(0);
  const [detailMediaMode, setDetailMediaMode] = useState<'slider' | 'grid'>('slider');
  const [editCaption, setEditCaption] = useState('');
  const [editCatId, setEditCatId] = useState('');
  const [showCatManager, setShowCatManager] = useState(false);
  const [newCatName, setNewCatName] = useState('');
  const [newCatColor, setNewCatColor] = useState('#6366f1');
  const [editingCatId, setEditingCatId] = useState<string | null>(null);
  const [editingCatName, setEditingCatName] = useState('');
  const [editingCatColor, setEditingCatColor] = useState('#6366f1');

  // Dragging state
  const [draggedIds, setDraggedIds] = useState<string[]>([]);
  const [isDragging, setIsDragging] = useState(false);
  const [hoveredCatId, setHoveredCatId] = useState<string | null>(null);
  const [isTrashHovered, setIsTrashHovered] = useState(false);
  const [trashConfirmOpen, setTrashConfirmOpen] = useState(false);
  const [pendingTrashIds, setPendingTrashIds] = useState<string[]>([]);

  const totalPages = Math.max(1, Math.ceil(total / pageSize));
  const startItemIndex = total === 0 ? 0 : (currentPage - 1) * pageSize + 1;
  const endItemIndex = total === 0 ? 0 : Math.min(currentPage * pageSize, total);

  useEffect(() => {
    setCurrentPage(1);
    setSelectedIds(new Set());
  }, [selectedDate, selectedCategory, searchQuery, pageSize]);

  useEffect(() => {
    loadDates();
    onRefreshCategories();
  }, [selectedDate, selectedCategory, searchQuery]);

  useEffect(() => {
    loadItems(currentPage, pageSize);
  }, [selectedDate, selectedCategory, searchQuery, currentPage, pageSize]);

  const loadDates = async () => {
    try {
      const d = await api.getVaultDates();
      setDateStats(d);
    } catch (e) {}
  };

  const loadItems = async (page: number = currentPage, limit: number = pageSize) => {
    const reqId = ++latestLoadReqRef.current;
    setIsLoadingItems(true);
    try {
      const res = await api.getVaultItems({
        category_id: selectedCategory,
        date: selectedDate,
        media_type: 'all',
        search: searchQuery,
        page,
        limit,
      });
      if (reqId !== latestLoadReqRef.current) return;
      const maxPage = Math.max(1, Math.ceil(res.total / limit));
      if (page > maxPage) {
        setCurrentPage(maxPage);
        return;
      }
      setItems(res.items);
      setTotal(res.total);
      if (selectedCategory === 'all') {
        setAllCategoryCount(res.total);
      }
    } catch (e: any) {
      if (reqId === latestLoadReqRef.current) {
        showToast(e.message, 'error');
      }
    } finally {
      if (reqId === latestLoadReqRef.current) {
        setIsLoadingItems(false);
      }
    }
  };

  const handlePageChange = (nextPage: number) => {
    const clamped = Math.min(Math.max(1, nextPage), totalPages);
    if (clamped === currentPage) return;
    setCurrentPage(clamped);
    setSelectedIds(new Set());
    const gridEl = document.getElementById('vault-items-grid');
    if (gridEl) {
      gridEl.scrollIntoView({ behavior: 'smooth', block: 'start' });
    } else {
      const mainEl = document.getElementById('main-content');
      if (mainEl) mainEl.scrollTo({ top: 0, behavior: 'smooth' });
    }
  };

  const getVisiblePageNumbers = (): (number | 'ellipsis-left' | 'ellipsis-right')[] => {
    if (totalPages <= 7) {
      return Array.from({ length: totalPages }, (_, i) => i + 1);
    }
    const pages: (number | 'ellipsis-left' | 'ellipsis-right')[] = [1];
    const left = Math.max(2, currentPage - 1);
    const right = Math.min(totalPages - 1, currentPage + 1);
    if (left > 2) pages.push('ellipsis-left');
    for (let i = left; i <= right; i++) pages.push(i);
    if (right < totalPages - 1) pages.push('ellipsis-right');
    pages.push(totalPages);
    return pages;
  };

  // Tổng số lượng bài viết của mốc thời gian đang chọn (tất cả các nhóm)
  const allCountForSelectedDate = React.useMemo(() => {
    if (allCategoryCount > 0) return allCategoryCount;
    if (!dateStats) return total;
    if (selectedDate === 'all') return dateStats.total;
    if (selectedDate === 'today') return dateStats.today_count;
    if (selectedDate === 'yesterday') return dateStats.yesterday_count;
    if (selectedDate === 'hom_kia') return dateStats.hom_kia_count;
    const match = dateStats.dates?.find((d) => d.date === selectedDate);
    return match ? match.count : dateStats.total;
  }, [dateStats, selectedDate, total, allCategoryCount]);

  const uncategorizedCount = React.useMemo(() => {
    const categorizedSum = categories.reduce((sum, c) => sum + (c.count ?? c.item_count ?? 0), 0);
    return Math.max(0, (dateStats?.total ?? allCountForSelectedDate) - categorizedSum);
  }, [categories, dateStats, allCountForSelectedDate]);

  const handleSelectAll = (checked: boolean) => {
    if (checked) {
      setSelectedIds(new Set(items.map((i) => i.id)));
    } else {
      setSelectedIds(new Set());
    }
  };

  const handleToggleOne = (id: string) => {
    const s = new Set(selectedIds);
    if (s.has(id)) s.delete(id);
    else s.add(id);
    setSelectedIds(s);
  };

  const handleBatchDelete = async () => {
    if (selectedIds.size === 0) return;
    if (!confirm(`Bạn có chắc chắn muốn xóa ${selectedIds.size} bài viết đã chọn?`)) return;
    try {
      const res = await api.batchDeleteVault([...selectedIds]);
      showToast(`Đã xóa ${res.deleted_count} bài viết!`, 'success');
      setSelectedIds(new Set());
      loadItems();
      loadDates();
      onRefreshCategories();
    } catch (err: any) {
      showToast(err.message, 'error');
    }
  };

  const handleDeleteOne = async (id: string) => {
    if (!confirm('Bạn có chắc chắn muốn xóa bài viết này?')) return;
    try {
      await api.deleteVaultItem(id);
      showToast('Đã xóa bài viết!', 'success');
      loadItems();
      loadDates();
      onRefreshCategories();
    } catch (err: any) {
      showToast(err.message, 'error');
    }
  };

  const handleOpenDetail = (it: VaultItem) => {
    setDetailItem(it);
    setActiveMediaIndex(0);
    setDetailMediaMode('slider');
    setEditCaption(it.caption || it.title || '');
    setEditCatId(it.category_id || '');
  };

  const handleSaveDetail = async () => {
    if (!detailItem) return;
    try {
      await api.updateVaultItem(detailItem.id, {
        caption: editCaption,
        category_id: editCatId || undefined,
      });
      showToast('Đã cập nhật bài viết!', 'success');
      setDetailItem(null);
      loadItems();
      onRefreshCategories();
    } catch (e: any) {
      showToast(e.message, 'error');
    }
  };

  const handleCopyCaption = (text: string) => {
    navigator.clipboard.writeText(text);
    showToast('Đã copy caption!', 'success');
  };

  const handleAddCategory = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newCatName.trim()) return;
    try {
      await api.createCategory(newCatName.trim(), newCatColor);
      showToast('Đã thêm danh mục nhóm bài!', 'success');
      setNewCatName('');
      onRefreshCategories();
    } catch (err: any) {
      showToast(err.message, 'error');
    }
  };

  const startEditCategory = (c: Category) => {
    setEditingCatId(c.id);
    setEditingCatName(c.name);
    setEditingCatColor(c.color || '#6366f1');
  };

  const cancelEditCategory = () => {
    setEditingCatId(null);
    setEditingCatName('');
    setEditingCatColor('#6366f1');
  };

  const handleUpdateCategory = async (id: string) => {
    if (!editingCatName.trim()) {
      showToast('Tên nhóm không được để trống!', 'error');
      return;
    }
    try {
      await api.updateCategory(id, editingCatName.trim(), editingCatColor);
      showToast(`Đã cập nhật nhóm "${editingCatName.trim()}" thành công!`, 'success');
      setEditingCatId(null);
      onRefreshCategories();
      loadItems();
    } catch (err: any) {
      showToast(err.message || 'Lỗi khi cập nhật nhóm', 'error');
    }
  };

  const handleDeleteCategory = async (id: string) => {
    if (!confirm('Bạn có chắc chắn muốn xóa nhóm này? Các bài viết sẽ chuyển về Chưa phân loại.')) return;
    try {
      await api.deleteCategory(id);
      showToast('Đã xóa nhóm bài!', 'success');
      onRefreshCategories();
      loadItems();
    } catch (e: any) {
      showToast(e.message, 'error');
    }
  };

  // Drag & drop handlers
  const createDragGhost = (item?: VaultItem, count: number = 1): HTMLElement => {
    const ghost = document.createElement('div');
    ghost.style.position = 'fixed';
    ghost.style.top = '-9999px';
    ghost.style.left = '-9999px';
    ghost.style.zIndex = '99999';
    ghost.style.pointerEvents = 'none';
    ghost.style.display = 'flex';
    ghost.style.alignItems = 'center';
    ghost.style.gap = '8px';
    ghost.style.padding = '6px 12px 6px 6px';
    ghost.style.background = '#0f172a';
    ghost.style.border = '2px solid #6366f1';
    ghost.style.borderRadius = '14px';
    ghost.style.boxShadow = '0 10px 25px rgba(0, 0, 0, 0.7), 0 0 16px rgba(99, 102, 241, 0.4)';
    ghost.style.maxWidth = '210px';
    ghost.style.width = 'max-content';

    if (item?.thumbnail) {
      const img = document.createElement('img');
      img.src = item.thumbnail;
      img.style.width = '36px';
      img.style.height = '36px';
      img.style.borderRadius = '8px';
      img.style.objectFit = 'cover';
      img.style.flexShrink = '0';
      ghost.appendChild(img);
    } else {
      const ph = document.createElement('div');
      ph.style.width = '36px';
      ph.style.height = '36px';
      ph.style.borderRadius = '8px';
      ph.style.background = '#1e293b';
      ph.style.display = 'flex';
      ph.style.alignItems = 'center';
      ph.style.justifyContent = 'center';
      ph.style.fontSize = '16px';
      ph.style.flexShrink = '0';
      ph.innerText = '📄';
      ghost.appendChild(ph);
    }

    const textCol = document.createElement('div');
    textCol.style.display = 'flex';
    textCol.style.flexDirection = 'column';
    textCol.style.overflow = 'hidden';

    const titleEl = document.createElement('span');
    titleEl.style.fontSize = '11px';
    titleEl.style.fontWeight = '700';
    titleEl.style.color = '#ffffff';
    titleEl.style.whiteSpace = 'nowrap';
    titleEl.style.overflow = 'hidden';
    titleEl.style.textOverflow = 'ellipsis';
    titleEl.style.maxWidth = '140px';
    titleEl.innerText = count > 1 ? `Đang kéo ${count} bài viết` : (item?.author || 'Bài viết');
    textCol.appendChild(titleEl);

    const descEl = document.createElement('span');
    descEl.style.fontSize = '10px';
    descEl.style.color = '#94a3b8';
    descEl.style.whiteSpace = 'nowrap';
    descEl.style.overflow = 'hidden';
    descEl.style.textOverflow = 'ellipsis';
    descEl.style.maxWidth = '140px';
    descEl.innerText = count > 1 ? 'Thả vào nhóm để đổi' : (item?.caption || 'Kéo vào nhóm');
    textCol.appendChild(descEl);

    ghost.appendChild(textCol);
    return ghost;
  };

  const handleButtonDragLeave = (e: React.DragEvent<HTMLElement>, targetId: string) => {
    // Ignore synthetic dragleave events from Chrome (clientX/Y == 0)
    if (e.clientX === 0 && e.clientY === 0) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const buffer = 8;
    if (
      e.clientX < rect.left - buffer ||
      e.clientX > rect.right + buffer ||
      e.clientY < rect.top - buffer ||
      e.clientY > rect.bottom + buffer
    ) {
      if (hoveredCatId === targetId) {
        setHoveredCatId(null);
      }
    }
  };

  const onDragStart = (e: React.DragEvent, id: string) => {
    // If the card being dragged is selected, and there are multiple selected cards: drag all of them!
    const idsToDrag = selectedIds.has(id) && selectedIds.size > 1 ? Array.from(selectedIds) : [id];
    e.dataTransfer.setData('text/plain', JSON.stringify(idsToDrag));
    e.dataTransfer.effectAllowed = 'move';

    // Set compact, small custom drag preview
    const targetItem = items.find((i) => i.id === id);
    if (e.dataTransfer && typeof e.dataTransfer.setDragImage === 'function') {
      const ghost = createDragGhost(targetItem, idsToDrag.length);
      document.body.appendChild(ghost);
      e.dataTransfer.setDragImage(ghost, 20, 24);
      setTimeout(() => {
        if (ghost && ghost.parentNode) {
          ghost.parentNode.removeChild(ghost);
        }
      }, 0);
    }

    setDraggedIds(idsToDrag);
    setIsDragging(true);
  };

  const onDragEnd = () => {
    setIsDragging(false);
    setHoveredCatId(null);
    setIsTrashHovered(false);
  };

  const onDropCategory = async (e: React.DragEvent, catId: string, catName: string = '') => {
    e.preventDefault();
    setIsDragging(false);
    setHoveredCatId(null);
    let ids: string[] = [];
    try {
      const raw = e.dataTransfer.getData('text/plain');
      if (raw) {
        if (raw.startsWith('[')) {
          ids = JSON.parse(raw);
        } else {
          ids = [raw];
        }
      }
    } catch {}
    if (!ids || ids.length === 0) {
      ids = draggedIds;
    }
    if (!ids || ids.length === 0) return;

    try {
      await api.batchCategoryVault(ids, catId);
      const targetName = catName || categories.find((c) => c.id === catId)?.name || 'mới';
      showToast(`Đã chuyển ${ids.length} bài viết sang nhóm "${targetName}"!`, 'success');
      setSelectedIds(new Set());
      setDraggedIds([]);
      loadItems();
      onRefreshCategories();
    } catch (err: any) {
      showToast(err.message || 'Lỗi khi chuyển nhóm bài viết', 'error');
    }
  };

  const onDropTrash = (e: React.DragEvent) => {
    e.preventDefault();
    setIsDragging(false);
    setIsTrashHovered(false);
    setHoveredCatId(null);
    let ids: string[] = [];
    try {
      const raw = e.dataTransfer.getData('text/plain');
      if (raw) {
        if (raw.startsWith('[')) ids = JSON.parse(raw);
        else ids = [raw];
      }
    } catch {}
    if (!ids || ids.length === 0) ids = draggedIds;
    if (!ids || ids.length === 0) return;

    setPendingTrashIds(ids);
    setTrashConfirmOpen(true);
  };

  const confirmDropTrash = async () => {
    if (!pendingTrashIds || pendingTrashIds.length === 0) return;
    try {
      if (pendingTrashIds.length === 1) {
        await api.deleteVaultItem(pendingTrashIds[0]);
      } else {
        await api.batchDeleteVault(pendingTrashIds);
      }
      showToast(`Đã xóa ${pendingTrashIds.length} bài viết!`, 'success');
      setSelectedIds(new Set());
      loadItems();
      loadDates();
      onRefreshCategories();
    } catch (e: any) {
      showToast(e.message, 'error');
    } finally {
      setTrashConfirmOpen(false);
      setPendingTrashIds([]);
    }
  };

  const formatSavedAt = (ts: number) => {
    const d = new Date(ts * 1000);
    const time = `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
    const date = `${String(d.getDate()).padStart(2, '0')}/${String(d.getMonth() + 1).padStart(2, '0')}/${d.getFullYear()}`;
    return `${time} • ${date}`;
  };

  return (
    <div className="space-y-4">
      {/* Filters Card */}
      <div className="glass-panel rounded-2xl p-5 border border-slate-800 space-y-4 shadow-lg relative z-40">
        {/* Row 1: Time Filters */}
        <div className="space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2.5">
            <div className="flex items-center gap-2">
              <Calendar className="w-4 h-4 text-indigo-400" />
              <span className="text-xs font-bold text-white uppercase tracking-wider">Thời Gian:</span>
            </div>
            <CustomDatePickerPopover
              selectedDate={selectedDate}
              onSelectDate={(d) => setSelectedDate(d)}
              datesList={dateStats?.dates || []}
            />
          </div>

          {/* Date Pills */}
          <div className="flex gap-2 overflow-x-auto no-scrollbar p-1">
            {[
              { id: 'all', label: 'Tất Cả', count: dateStats?.total || 0, icon: Layers },
              { id: 'today', label: 'Hôm Nay', count: dateStats?.today_count || 0, icon: Zap },
              { id: 'yesterday', label: 'Hôm Qua', count: dateStats?.yesterday_count || 0, icon: Clock },
              { id: 'hom_kia', label: 'Hôm Kia', count: dateStats?.hom_kia_count || 0, icon: History },
            ].map((p) => {
              const Icon = p.icon;
              const active = selectedDate === p.id;
              return (
                <button
                  key={p.id}
                  onClick={() => setSelectedDate(p.id)}
                  className={`px-3.5 py-2 rounded-xl text-xs sm:text-sm font-bold shrink-0 transition-all flex items-center gap-2 border ${
                    active
                      ? 'bg-gradient-to-r from-indigo-600 to-violet-600 text-white shadow-md shadow-indigo-600/30 border-indigo-400/80 ring-1 ring-indigo-400/50'
                      : 'bg-slate-900 border-slate-700/80 text-slate-300 hover:text-white hover:border-slate-500'
                  }`}
                >
                  <Icon className="w-3.5 h-3.5" />
                  <span>{p.label}</span>
                  <span
                    className={`text-[11px] px-2 py-0.5 rounded-lg font-mono font-bold ${
                      active ? 'bg-black/30 text-white' : 'bg-slate-800 text-slate-400'
                    }`}
                  >
                    {p.count}
                  </span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Row 2: Category Filter Pills */}
        <div className="space-y-2 pt-2 border-t border-slate-800/80">
          <div className="flex flex-wrap items-center justify-between gap-2.5">
            <div className="flex items-center gap-2">
              <Tag className="w-4 h-4 text-indigo-400" />
              <span className="text-xs font-bold text-white uppercase tracking-wider">Nhóm Bài Viết:</span>
              <span className="text-[11px] text-slate-500 hidden sm:inline">(Kéo bài thả vào nhóm để đổi)</span>
            </div>
            <div className="flex items-center gap-2">
              <button
                onClick={() => setShowCatManager(true)}
                className="px-3 py-1.5 rounded-xl bg-slate-900 border border-slate-700/80 hover:border-indigo-400 text-slate-300 hover:text-white text-xs font-semibold flex items-center gap-1.5 transition"
              >
                <Settings className="w-3.5 h-3.5" /> Quản Lý Nhóm
              </button>
              <button
                onClick={() => api.openStorageFolder()}
                className="px-3 py-1.5 rounded-xl bg-slate-900 border border-slate-700/80 hover:border-indigo-400 text-slate-300 hover:text-white text-xs font-semibold flex items-center gap-1.5 transition"
                title="Mở thư mục storage trong Finder"
              >
                <FolderOpen className="w-3.5 h-3.5" /> Thư Mục Kho
              </button>
            </div>
          </div>

          <div
            onDragLeave={(e) => {
              if (e.clientX === 0 && e.clientY === 0) return;
              const rect = e.currentTarget.getBoundingClientRect();
              if (
                e.clientX < rect.left - 10 ||
                e.clientX > rect.right + 10 ||
                e.clientY < rect.top - 10 ||
                e.clientY > rect.bottom + 10
              ) {
                setHoveredCatId(null);
              }
            }}
            className="flex flex-wrap items-center gap-2.5 py-3 px-1"
          >
            {/* Tất Cả */}
            <button
              onClick={() => setSelectedCategory('all')}
              onDragOver={(e) => {
                e.preventDefault();
                e.dataTransfer.dropEffect = 'move';
                if (hoveredCatId !== 'all') setHoveredCatId('all');
              }}
              onDragEnter={(e) => {
                e.preventDefault();
                if (hoveredCatId !== 'all') setHoveredCatId('all');
              }}
              onDragLeave={(e) => handleButtonDragLeave(e, 'all')}
              onDrop={(e) => {
                setHoveredCatId(null);
                onDropCategory(e, 'cat_default', 'Chưa Phân Loại');
              }}
              className={`relative px-3.5 py-1.5 rounded-xl text-xs font-bold shrink-0 transition-all duration-150 border cursor-pointer select-none ${
                hoveredCatId === 'all'
                  ? 'scale-[1.03] ring-2 ring-indigo-300 shadow-[0_0_20px_rgba(99,102,241,0.8)] bg-indigo-600 border-indigo-200 text-white z-30 transform-gpu'
                  : isDragging
                  ? 'border-dashed border-indigo-400/80 bg-indigo-950/30 text-indigo-200'
                  : selectedCategory === 'all'
                  ? 'bg-indigo-600 text-white shadow-md shadow-indigo-600/30 border-indigo-400/80 ring-1 ring-indigo-400/50'
                  : 'bg-slate-900 border-slate-700/80 text-slate-300 hover:text-white hover:border-slate-500'
              }`}
            >
              <span className="relative z-10 pointer-events-none">Tất Cả ({allCountForSelectedDate})</span>
            </button>

            {/* Chưa Phân Loại */}
            <button
              onClick={() => setSelectedCategory('uncategorized')}
              onDragOver={(e) => {
                e.preventDefault();
                e.dataTransfer.dropEffect = 'move';
                if (hoveredCatId !== 'uncategorized') setHoveredCatId('uncategorized');
              }}
              onDragEnter={(e) => {
                e.preventDefault();
                if (hoveredCatId !== 'uncategorized') setHoveredCatId('uncategorized');
              }}
              onDragLeave={(e) => handleButtonDragLeave(e, 'uncategorized')}
              onDrop={(e) => {
                setHoveredCatId(null);
                onDropCategory(e, 'cat_default', 'Chưa Phân Loại');
              }}
              className={`relative px-3.5 py-1.5 rounded-xl text-xs font-bold shrink-0 transition-all duration-150 border flex items-center gap-1.5 cursor-pointer select-none ${
                hoveredCatId === 'uncategorized'
                  ? 'scale-[1.03] ring-2 ring-slate-300 shadow-[0_0_20px_rgba(148,163,184,0.7)] bg-slate-700 border-slate-200 text-white z-30 transform-gpu'
                  : isDragging
                  ? 'border-dashed border-slate-400/80 bg-slate-900/60 text-slate-200'
                  : selectedCategory === 'uncategorized'
                  ? 'bg-slate-700 text-white border-slate-500'
                  : 'bg-slate-900 border-slate-700/80 text-slate-400 hover:text-white hover:border-slate-500'
              }`}
            >
              <span className="relative z-10 flex items-center gap-1.5 pointer-events-none">
                <span>Chưa Phân Loại</span>
                <span className="opacity-80 font-mono text-[10px]">({uncategorizedCount})</span>
              </span>
            </button>

            {/* Danh mục tùy chỉnh */}
            {categories.map((c) => {
              const isHovered = hoveredCatId === c.id;
              const catCount = c.count ?? c.item_count ?? 0;
              const catColor = c.color || '#6366f1';
              return (
                <button
                  key={c.id}
                  onClick={() => setSelectedCategory(c.id)}
                  onDragOver={(e) => {
                    e.preventDefault();
                    e.dataTransfer.dropEffect = 'move';
                    if (hoveredCatId !== c.id) setHoveredCatId(c.id);
                  }}
                  onDragEnter={(e) => {
                    e.preventDefault();
                    if (hoveredCatId !== c.id) setHoveredCatId(c.id);
                  }}
                  onDragLeave={(e) => handleButtonDragLeave(e, c.id)}
                  onDrop={(e) => {
                    setHoveredCatId(null);
                    onDropCategory(e, c.id, c.name);
                  }}
                  className={`relative px-3.5 py-1.5 rounded-xl text-xs font-bold shrink-0 transition-all duration-150 border flex items-center gap-1.5 cursor-pointer select-none ${
                    isHovered
                      ? 'ring-2 ring-white/95 text-white z-30 shadow-lg scale-[1.03] transform-gpu'
                      : isDragging
                      ? 'border-dashed border-indigo-400/80 bg-slate-900/60 text-slate-200'
                      : selectedCategory === c.id
                      ? 'text-white shadow-md'
                      : 'bg-slate-900 text-slate-300 hover:text-white hover:border-slate-500'
                  }`}
                  style={{
                    backgroundColor: isHovered
                      ? catColor
                      : selectedCategory === c.id
                      ? catColor
                      : undefined,
                    borderColor: isHovered
                      ? '#ffffff'
                      : !isDragging
                      ? (selectedCategory === c.id ? catColor : 'rgba(51,65,85,0.8)')
                      : undefined,
                    boxShadow: isHovered
                      ? `0 0 22px 3px ${catColor}cc`
                      : undefined,
                  }}
                >
                  <span
                    className={`w-2 h-2 rounded-full relative z-10 transition-transform duration-150 pointer-events-none ${isHovered ? 'scale-125' : ''}`}
                    style={{ backgroundColor: isHovered ? '#ffffff' : catColor }}
                  />
                  <span className="relative z-10 pointer-events-none">{c.name}</span>
                  <span className="opacity-80 font-mono text-[10px] relative z-10 pointer-events-none">
                    ({catCount})
                  </span>
                </button>
              );
            })}
          </div>
        </div>
      </div>

      {/* Toolbar: Select All, Delete, Trash Dropzone, Search */}
      <div className="glass-panel rounded-2xl p-5 border border-slate-800 flex flex-col sm:flex-row sm:items-center justify-between gap-3 relative z-30">
        <div className="flex flex-wrap items-center gap-3">
          <button
            onClick={() => handleSelectAll(selectedIds.size !== items.length)}
            className="flex items-center gap-2 text-xs font-semibold text-slate-300 hover:text-white bg-slate-900 border border-slate-700/80 rounded-xl px-3 py-2 transition"
          >
            {selectedIds.size > 0 && selectedIds.size === items.length ? (
              <CheckSquare className="w-4 h-4 text-indigo-400" />
            ) : (
              <Square className="w-4 h-4 text-slate-500" />
            )}
            <span>Chọn Tất Cả</span>
          </button>

          {/* Unified Trash Button: Click to delete selected OR Drag to trash */}
          <div
            title={
              selectedIds.size > 0
                ? `Bấm để xóa ${selectedIds.size} bài viết đã chọn (hoặc kéo bài thả vào đây)`
                : "Kéo bài viết vào đây để xóa"
            }
            onClick={() => {
              if (selectedIds.size > 0) {
                handleBatchDelete();
              }
            }}
            onDragOver={(e) => {
              e.preventDefault();
              e.dataTransfer.dropEffect = 'move';
              if (!isTrashHovered) setIsTrashHovered(true);
            }}
            onDragEnter={(e) => {
              e.preventDefault();
              setIsTrashHovered(true);
            }}
            onDragLeave={(e) => {
              if (e.clientX === 0 && e.clientY === 0) return;
              const rect = e.currentTarget.getBoundingClientRect();
              const buffer = 8;
              if (
                e.clientX < rect.left - buffer ||
                e.clientX > rect.right + buffer ||
                e.clientY < rect.top - buffer ||
                e.clientY > rect.bottom + buffer
              ) {
                setIsTrashHovered(false);
              }
            }}
            onDrop={(e) => {
              setIsTrashHovered(false);
              onDropTrash(e);
            }}
            className={`relative flex items-center justify-center rounded-xl transition-all duration-150 cursor-pointer select-none group ${
              isTrashHovered
                ? 'h-10 px-4 bg-rose-600/35 border-2 border-rose-400 ring-4 ring-rose-500/80 shadow-[0_0_30px_rgba(244,63,94,0.75)] scale-105 z-40 text-white font-bold'
                : selectedIds.size > 0
                ? 'h-10 px-3.5 bg-rose-600 hover:bg-rose-500 border border-rose-500 text-white font-bold shadow-md shadow-rose-600/30'
                : isDragging
                ? 'w-10 h-10 bg-rose-950/40 border border-dashed border-rose-400/80 ring-2 ring-rose-500/40 text-rose-300'
                : 'w-10 h-10 bg-slate-900 border border-slate-700/80 hover:border-rose-500/60 hover:bg-rose-500/10 text-slate-400 hover:text-rose-400'
            } ${selectedIds.size > 0 ? 'gap-1.5' : ''}`}
          >
            {/* Magnetic suction field & concentric ripples when hovered */}
            {isTrashHovered && (
              <>
                <span className="absolute -inset-3.5 rounded-2xl bg-rose-500/25 blur-md animate-pulse pointer-events-none" />
                <span className="absolute -inset-2.5 rounded-2xl border-2 border-rose-400/70 animate-ping pointer-events-none duration-700" />
                <span className="absolute -inset-1.5 rounded-xl border border-rose-300 animate-pulse pointer-events-none" />
              </>
            )}

            {/* Trash icon with dynamic suction rotation & bounce */}
            <Trash2
              className={`transition-all duration-200 pointer-events-none shrink-0 ${
                isTrashHovered
                  ? 'w-4 h-4 text-white scale-125 -rotate-12 animate-bounce'
                  : selectedIds.size > 0
                  ? 'w-3.5 h-3.5 text-white'
                  : isDragging
                  ? 'w-4 h-4 text-rose-300 scale-110'
                  : 'w-4 h-4 text-slate-400 group-hover:text-rose-400'
              }`}
            />

            {/* Text label when items are selected */}
            {selectedIds.size > 0 && (
              <span className="text-xs font-bold whitespace-nowrap pointer-events-none">
                Xóa ({selectedIds.size})
              </span>
            )}

            {/* Trash confirmation tooltip */}
            {trashConfirmOpen && (
              <div
                onClick={(e) => e.stopPropagation()}
                className="absolute left-0 top-full mt-2 z-50 bg-slate-900 border border-rose-500/60 rounded-xl p-3 shadow-2xl w-64 text-left space-y-2"
              >
                <p className="text-xs text-white font-bold">
                  Xác nhận xóa {pendingTrashIds.length > 1 ? `${pendingTrashIds.length} bài viết` : 'bài viết này'}?
                </p>
                <div className="flex items-center justify-end gap-2">
                  <button
                    onClick={() => {
                      setTrashConfirmOpen(false);
                      setPendingTrashIds([]);
                    }}
                    className="px-2 py-1 text-slate-400 hover:text-white text-xs cursor-pointer"
                  >
                    Hủy
                  </button>
                  <button
                    onClick={confirmDropTrash}
                    className="px-3 py-1 bg-rose-600 hover:bg-rose-500 text-white rounded-lg text-xs font-bold transition cursor-pointer"
                  >
                    Xác Nhận Xóa
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>

        {/* Right Side: Compact Pagination Info + Search Input */}
        <div className="flex flex-wrap items-center gap-2.5">
          {total > 0 && (
            <div className="flex items-center gap-2 bg-slate-900/90 border border-slate-700/80 rounded-xl px-2.5 py-1.5 text-xs text-slate-300">
              <span className="font-mono text-[11px] text-slate-400">
                <strong className="text-white">{startItemIndex}–{endItemIndex}</strong> / {total}
              </span>
              {totalPages > 1 && (
                <div className="flex items-center gap-1 pl-2 border-l border-slate-700/80">
                  <button
                    type="button"
                    disabled={currentPage <= 1 || isLoadingItems}
                    onClick={() => handlePageChange(currentPage - 1)}
                    className="p-1 rounded-lg hover:bg-slate-800 text-slate-300 hover:text-white disabled:opacity-35 disabled:cursor-not-allowed transition cursor-pointer"
                    title="Trang trước"
                  >
                    <ChevronLeft className="w-3.5 h-3.5" />
                  </button>
                  <span className="font-mono text-[11px] font-bold text-indigo-300 px-1">
                    {currentPage}/{totalPages}
                  </span>
                  <button
                    type="button"
                    disabled={currentPage >= totalPages || isLoadingItems}
                    onClick={() => handlePageChange(currentPage + 1)}
                    className="p-1 rounded-lg hover:bg-slate-800 text-slate-300 hover:text-white disabled:opacity-35 disabled:cursor-not-allowed transition cursor-pointer"
                    title="Trang tiếp theo"
                  >
                    <ChevronRight className="w-3.5 h-3.5" />
                  </button>
                </div>
              )}
            </div>
          )}

          <div className="relative">
            <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-slate-500" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Tìm kiếm caption, tác giả..."
              className="w-full sm:w-64 bg-slate-950/80 border border-slate-700/80 rounded-xl pl-9 pr-3 py-2 text-xs text-slate-200 focus:ring-1 focus:ring-indigo-500 focus:outline-none"
            />
          </div>
        </div>
      </div>

      {/* Grid of Cards */}
      {items.length === 0 ? (
        <div className="glass-panel rounded-2xl p-12 text-center border border-slate-800 space-y-3">
          <Film className="w-12 h-12 text-slate-600 mx-auto" />
          <h4 className="text-sm font-bold text-white">
            {selectedCategory !== 'all'
              ? `Chưa có bài viết nào trong nhóm "${selectedCategory === 'uncategorized' ? 'Chưa Phân Loại' : (categories.find((c) => c.id === selectedCategory)?.name || 'này')}"`
              : 'Chưa có bài viết nào phù hợp'}
          </h4>
          <p className="text-xs text-slate-400">
            {selectedCategory !== 'all'
              ? 'Bạn có thể kéo thả bài viết từ nhóm khác vào đây để đổi nhóm, hoặc chọn nhóm khác.'
              : 'Thử chọn ngày hoặc nhóm khác, hoặc sang tab Cào Bài để tải bài mới.'}
          </p>
          <div className="flex items-center justify-center gap-3 pt-1">
            {selectedDate !== 'all' && (
              <button
                onClick={() => setSelectedDate('all')}
                className="text-xs text-indigo-400 hover:text-indigo-300 font-semibold underline inline-flex items-center gap-1 cursor-pointer"
              >
                <RotateCcw className="w-3.5 h-3.5" /> Xem tất cả các ngày
              </button>
            )}
            {selectedCategory !== 'all' && (
              <button
                onClick={() => setSelectedCategory('all')}
                className="text-xs text-indigo-400 hover:text-indigo-300 font-semibold underline inline-flex items-center gap-1 cursor-pointer"
              >
                <RotateCcw className="w-3.5 h-3.5" /> Xem tất cả các nhóm
              </button>
            )}
          </div>
        </div>
      ) : (
        <div id="vault-items-grid" className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3.5 sm:gap-4">
          {items.map((it) => {
            const isSelected = selectedIds.has(it.id);
            const isVideo = (it.media_files || []).some((f) => f.type === 'video');
            const mediaCount = (it.media_files || []).length;
            const cat = categories.find((c) => c.id === it.category_id);

            return (
              <div
                key={it.id}
                id={`vault-card-${it.id}`}
                data-card-id={it.id}
                draggable
                onDragStart={(e) => onDragStart(e, it.id)}
                onDragEnd={onDragEnd}
                className={`rounded-2xl border transition-all duration-200 overflow-hidden flex flex-col bg-slate-900/80 backdrop-blur-md group relative cursor-grab active:cursor-grabbing select-none ${
                  isDragging && draggedIds.includes(it.id)
                    ? 'opacity-30 scale-90 border-dashed border-indigo-400 ring-2 ring-indigo-400/40'
                    : isSelected
                    ? 'border-indigo-500 ring-2 ring-indigo-500/30'
                    : 'border-slate-800 hover:border-slate-700 hover:shadow-xl hover:shadow-black/50'
                }`}
              >
                {/* Media Thumbnail Container */}
                <div
                  onClick={() => handleOpenDetail(it)}
                  className="aspect-video bg-slate-950 relative overflow-hidden cursor-pointer group/img"
                >
                  {it.thumbnail ? (
                    <img
                      src={it.thumbnail}
                      alt=""
                      className="w-full h-full object-cover group-hover/img:scale-105 transition-transform duration-300"
                      loading="lazy"
                    />
                  ) : (
                    <div className="w-full h-full flex items-center justify-center text-slate-600">
                      <Film className="w-8 h-8" />
                    </div>
                  )}

                  {/* Media Type Badge */}
                  <span className="absolute top-2.5 left-2.5 px-2 py-0.5 rounded-lg bg-black/70 backdrop-blur-md text-white text-[10px] font-bold font-mono border border-white/10 flex items-center gap-1">
                    {isVideo ? <Film className="w-3 h-3 text-indigo-400" /> : <ImageIcon className="w-3 h-3 text-purple-400" />}
                    <span>{isVideo ? 'VIDEO' : `${mediaCount} ẢNH`}</span>
                  </span>

                  {/* Checkbox */}
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      handleToggleOne(it.id);
                    }}
                    className={`absolute top-2.5 right-2.5 w-6 h-6 rounded-lg flex items-center justify-center transition ${
                      isSelected
                        ? 'bg-indigo-600 text-white'
                        : 'bg-black/50 border border-white/30 text-transparent hover:border-white'
                    }`}
                  >
                    <CheckSquare className="w-4 h-4 text-white" />
                  </button>
                </div>

                {/* Card Content */}
                <div className="p-3.5 flex-1 flex flex-col justify-between space-y-2.5">
                  <div className="space-y-1.5">
                    {/* Category & Author */}
                    <div className="flex items-center justify-between text-[11px] gap-2">
                      <span
                        className="px-2 py-0.5 rounded-md font-bold text-[10px] truncate max-w-[140px]"
                        style={{
                          backgroundColor: `${cat?.color || '#6366f1'}20`,
                          color: cat?.color || '#a5b4fc',
                          borderColor: `${cat?.color || '#6366f1'}40`,
                        }}
                      >
                        {cat?.name || 'Chưa phân loại'}
                      </span>
                      <span className="text-slate-400 truncate text-[11px] font-medium">{it.author || 'Facebook'}</span>
                    </div>

                    {/* Caption */}
                    <p className="text-xs text-slate-200 line-clamp-2 font-medium">
                      {it.caption || it.title || '(Không có văn bản)'}
                    </p>
                  </div>

                  {/* Footer Info: Saved timestamp and quick action icons */}
                  <div className="flex items-center justify-between pt-2 border-t border-slate-800/80 text-[11px] text-slate-400">
                    <span className="font-mono text-[11px] text-slate-400">
                      {formatSavedAt(it.created_at)}
                    </span>

                    <div className="flex items-center gap-1.5">
                      <button
                        onClick={() => handleOpenDetail(it)}
                        className="p-1 rounded-md hover:bg-slate-800 text-slate-400 hover:text-white transition cursor-pointer"
                        title="Xem & Sửa bài"
                      >
                        <Edit className="w-3.5 h-3.5" />
                      </button>
                      {it.original_url && (
                        <a
                          href={it.original_url}
                          target="_blank"
                          rel="noreferrer"
                          className="p-1 rounded-md hover:bg-slate-800 text-slate-400 hover:text-white transition"
                          title="Mở link gốc Facebook"
                        >
                          <ExternalLink className="w-3.5 h-3.5" />
                        </a>
                      )}
                    </div>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Pagination Bar */}
      {total > 0 && (
        <div className="glass-panel rounded-2xl px-4 py-3.5 border border-slate-800 flex flex-col lg:flex-row items-center justify-between gap-3 shadow-lg">
          {/* Summary */}
          <div className="text-xs text-slate-400 flex items-center gap-2">
            <span>
              Hiển thị{' '}
              <strong className="text-white font-mono">
                {startItemIndex}–{endItemIndex}
              </strong>{' '}
              trong tổng số <strong className="text-indigo-300 font-mono">{total}</strong> bài viết
            </span>
            <span className="text-slate-600">•</span>
            <span className="font-mono text-slate-300">
              Trang {currentPage}/{totalPages}
            </span>
          </div>

          {/* Page Navigation Buttons */}
          {totalPages > 1 && (
            <div className="flex flex-wrap items-center justify-center gap-1.5">
              <button
                type="button"
                disabled={currentPage <= 1 || isLoadingItems}
                onClick={() => handlePageChange(1)}
                className="p-2 rounded-xl bg-slate-900 border border-slate-700/80 text-slate-300 hover:text-white hover:border-indigo-400 disabled:opacity-35 disabled:cursor-not-allowed transition cursor-pointer"
                title="Trang đầu"
              >
                <ChevronsLeft className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                disabled={currentPage <= 1 || isLoadingItems}
                onClick={() => handlePageChange(currentPage - 1)}
                className="px-2.5 py-1.5 rounded-xl bg-slate-900 border border-slate-700/80 text-slate-300 hover:text-white hover:border-indigo-400 disabled:opacity-35 disabled:cursor-not-allowed transition flex items-center gap-1 text-xs font-semibold cursor-pointer"
              >
                <ChevronLeft className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">Trước</span>
              </button>

              {getVisiblePageNumbers().map((p) => {
                if (typeof p !== 'number') {
                  return (
                    <span key={p} className="px-1.5 text-xs text-slate-500 select-none">
                      ...
                    </span>
                  );
                }
                const isActive = p === currentPage;
                return (
                  <button
                    key={p}
                    type="button"
                    disabled={isLoadingItems}
                    onClick={() => handlePageChange(p)}
                    className={`min-w-[34px] h-[34px] px-2.5 rounded-xl text-xs font-mono font-bold transition border cursor-pointer ${
                      isActive
                        ? 'bg-gradient-to-r from-indigo-600 to-violet-600 text-white border-indigo-400/80 shadow-md shadow-indigo-600/30'
                        : 'bg-slate-900 border-slate-700/80 text-slate-300 hover:text-white hover:border-indigo-400'
                    }`}
                  >
                    {p}
                  </button>
                );
              })}

              <button
                type="button"
                disabled={currentPage >= totalPages || isLoadingItems}
                onClick={() => handlePageChange(currentPage + 1)}
                className="px-2.5 py-1.5 rounded-xl bg-slate-900 border border-slate-700/80 text-slate-300 hover:text-white hover:border-indigo-400 disabled:opacity-35 disabled:cursor-not-allowed transition flex items-center gap-1 text-xs font-semibold cursor-pointer"
              >
                <span className="hidden sm:inline">Sau</span>
                <ChevronRight className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                disabled={currentPage >= totalPages || isLoadingItems}
                onClick={() => handlePageChange(totalPages)}
                className="p-2 rounded-xl bg-slate-900 border border-slate-700/80 text-slate-300 hover:text-white hover:border-indigo-400 disabled:opacity-35 disabled:cursor-not-allowed transition cursor-pointer"
                title="Trang cuối"
              >
                <ChevronsRight className="w-3.5 h-3.5" />
              </button>
            </div>
          )}

          {/* Page Size Selector & Quick Jump */}
          <div className="flex items-center gap-2">
            <label className="text-xs text-slate-400 whitespace-nowrap">Hiển thị:</label>
            <select
              value={pageSize}
              onChange={(e) => setPageSize(Number(e.target.value))}
              className="bg-slate-900 border border-slate-700/80 text-slate-200 text-xs font-semibold rounded-xl px-2.5 py-1.5 focus:ring-1 focus:ring-indigo-500 focus:outline-none cursor-pointer"
            >
              {[30, 60, 100, 200].map((sz) => (
                <option key={sz} value={sz}>
                  {sz} / trang
                </option>
              ))}
            </select>

            {totalPages > 1 && (
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  const num = parseInt(jumpPageInput, 10);
                  if (!isNaN(num)) {
                    handlePageChange(num);
                    setJumpPageInput('');
                  }
                }}
                className="flex items-center gap-1"
              >
                <input
                  type="number"
                  min={1}
                  max={totalPages}
                  value={jumpPageInput}
                  onChange={(e) => setJumpPageInput(e.target.value)}
                  placeholder="Trang..."
                  className="w-16 bg-slate-950/80 border border-slate-700/80 rounded-xl px-2 py-1.5 text-xs text-slate-200 font-mono focus:ring-1 focus:ring-indigo-500 focus:outline-none"
                />
                <button
                  type="submit"
                  className="px-2.5 py-1.5 rounded-xl bg-slate-800 hover:bg-indigo-600 text-slate-200 hover:text-white text-xs font-semibold border border-slate-700 hover:border-indigo-500 transition cursor-pointer"
                >
                  Đi
                </button>
              </form>
            )}
          </div>
        </div>
      )}

      {/* Post Detail Modal */}
      {detailItem && (() => {
        const mediaList =
          detailItem.media_files && detailItem.media_files.length > 0
            ? detailItem.media_files
            : detailItem.thumbnail
            ? [{ type: 'image' as const, url: detailItem.thumbnail, filename: 'thumbnail.jpg' }]
            : [];
        const safeActiveIndex = Math.min(Math.max(0, activeMediaIndex), Math.max(0, mediaList.length - 1));
        const currentMedia = mediaList[safeActiveIndex] || mediaList[0];
        const videoCount = mediaList.filter((m) => m.type === 'video').length;
        const imageCount = mediaList.filter((m) => m.type === 'image').length;

        return (
          <div
            className="fixed inset-0 bg-black/85 backdrop-blur-sm z-50 flex items-center justify-center p-3 sm:p-5 overflow-y-auto"
            onClick={() => setDetailItem(null)}
          >
            <div
              onClick={(e) => e.stopPropagation()}
              className="bg-slate-900 border border-slate-800 rounded-2xl w-full max-w-4xl max-h-[92vh] flex flex-col overflow-hidden shadow-2xl"
            >
              {/* Header */}
              <div className="px-5 py-3.5 border-b border-slate-800 flex items-center justify-between gap-3 bg-slate-900/95 sticky top-0 z-20">
                <div className="flex items-center gap-2.5 min-w-0">
                  <div className="w-8 h-8 rounded-lg bg-indigo-500/20 border border-indigo-500/30 flex items-center justify-center text-indigo-400 shrink-0">
                    {videoCount > 0 ? <Film className="w-4 h-4" /> : <ImageIcon className="w-4 h-4" />}
                  </div>
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <h3 className="font-bold text-sm text-white truncate">Chi Tiết Bài Viết</h3>
                      <div className="flex items-center gap-1.5 shrink-0">
                        {videoCount > 0 && (
                          <span className="text-[10px] font-semibold px-2 py-0.5 rounded-full bg-amber-500/15 text-amber-300 border border-amber-500/20">
                            {videoCount} Video
                          </span>
                        )}
                        {imageCount > 0 && (
                          <span className="text-[10px] font-semibold px-2 py-0.5 rounded-full bg-indigo-500/15 text-indigo-300 border border-indigo-500/20">
                            {imageCount} Ảnh
                          </span>
                        )}
                      </div>
                    </div>
                    <p className="text-[11px] text-slate-400 truncate mt-0.5">
                      Tác giả: <strong className="text-slate-200">{detailItem.author || 'Facebook'}</strong>
                      {detailItem.created_at ? ` • ${formatSavedAt(detailItem.created_at)}` : ''}
                    </p>
                  </div>
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  {detailItem.original_url && (
                    <a
                      href={detailItem.original_url}
                      target="_blank"
                      rel="noreferrer"
                      className="px-2.5 py-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 hover:text-white border border-slate-700 text-xs font-semibold flex items-center gap-1.5 transition"
                      title="Mở bài viết gốc trên Facebook"
                    >
                      <ExternalLink className="w-3.5 h-3.5 text-indigo-400" />
                      <span className="hidden sm:inline">Xem trên Facebook</span>
                    </a>
                  )}
                  <button
                    type="button"
                    onClick={() => setDetailItem(null)}
                    className="p-1.5 rounded-xl hover:bg-slate-800 text-slate-400 hover:text-white transition cursor-pointer"
                    title="Đóng modal"
                  >
                    <X className="w-5 h-5" />
                  </button>
                </div>
              </div>

              {/* Body */}
              <div className="p-4 sm:p-5 overflow-y-auto space-y-4 flex-1">
                {/* Media view controls (if multiple media) */}
                {mediaList.length > 1 && (
                  <div className="flex items-center justify-between gap-2 pb-1">
                    <span className="text-xs font-semibold text-slate-300 flex items-center gap-1.5">
                      <Layers className="w-3.5 h-3.5 text-indigo-400" />
                      Tất cả tệp đính kèm ({mediaList.length} tệp)
                    </span>
                    <div className="flex items-center bg-slate-950 p-0.5 rounded-xl border border-slate-800 text-xs font-medium">
                      <button
                        type="button"
                        onClick={() => setDetailMediaMode('slider')}
                        className={`px-2.5 py-1 rounded-lg transition-all cursor-pointer ${
                          detailMediaMode === 'slider'
                            ? 'bg-indigo-600 text-white shadow-sm font-bold'
                            : 'text-slate-400 hover:text-white'
                        }`}
                      >
                        Trình Chiếu
                      </button>
                      <button
                        type="button"
                        onClick={() => setDetailMediaMode('grid')}
                        className={`px-2.5 py-1 rounded-lg transition-all flex items-center gap-1 cursor-pointer ${
                          detailMediaMode === 'grid'
                            ? 'bg-indigo-600 text-white shadow-sm font-bold'
                            : 'text-slate-400 hover:text-white'
                        }`}
                      >
                        <LayoutGrid className="w-3.5 h-3.5" />
                        Xem Tất Cả ({mediaList.length})
                      </button>
                    </div>
                  </div>
                )}

                {/* Media Presentation */}
                {mediaList.length === 0 ? (
                  <div className="bg-black/40 rounded-xl p-8 text-center border border-slate-800 text-xs text-slate-500">
                    Bài viết không có tệp ảnh hoặc video đính kèm
                  </div>
                ) : detailMediaMode === 'grid' && mediaList.length > 1 ? (
                  /* Grid of all media */
                  <div className="space-y-2">
                    <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5 max-h-[460px] overflow-y-auto p-1 bg-black/40 rounded-xl border border-slate-800/80 scrollbar-thin">
                      {mediaList.map((m, idx) => {
                        const isVid = m.type === 'video';
                        return (
                          <div
                            key={idx}
                            onClick={() => {
                              setActiveMediaIndex(idx);
                              setDetailMediaMode('slider');
                            }}
                            className="group relative aspect-square rounded-xl overflow-hidden bg-slate-950 border border-slate-800 hover:border-indigo-500 transition-all cursor-pointer shadow-sm hover:scale-[1.02]"
                          >
                            {isVid ? (
                              <div className="w-full h-full flex items-center justify-center bg-slate-900 text-amber-400">
                                <Film className="w-8 h-8" />
                                <span className="absolute bottom-2 left-2 text-[10px] font-bold px-1.5 py-0.5 bg-amber-500/20 border border-amber-500/30 text-amber-300 rounded">
                                  Video
                                </span>
                              </div>
                            ) : (
                              <img
                                src={m.url}
                                alt=""
                                className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                              />
                            )}
                            <span className="absolute top-2 right-2 text-[10px] font-mono font-bold text-white bg-black/75 px-1.5 py-0.5 rounded-md border border-white/10">
                              #{idx + 1}
                            </span>
                            <div className="absolute inset-0 bg-indigo-600/10 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center">
                              <span className="px-2.5 py-1 rounded-lg bg-black/80 text-white text-[11px] font-semibold border border-white/20 shadow-lg">
                                Xem kích thước lớn
                              </span>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                ) : (
                  /* Slider / Single viewer mode */
                  <div className="space-y-3">
                    <div className="relative bg-black/80 rounded-2xl overflow-hidden flex items-center justify-center min-h-[260px] max-h-[420px] border border-slate-800/80 shadow-inner group">
                      {currentMedia?.type === 'video' ? (
                        <video
                          key={currentMedia.url}
                          src={currentMedia.url}
                          controls
                          autoPlay
                          className="max-h-[400px] w-auto mx-auto rounded-lg shadow-lg"
                        />
                      ) : currentMedia?.url ? (
                        <img
                          key={currentMedia.url}
                          src={currentMedia.url}
                          alt=""
                          className="max-h-[400px] w-auto object-contain mx-auto rounded-lg shadow-lg"
                        />
                      ) : null}

                      {/* Floating Nav Arrows */}
                      {mediaList.length > 1 && (
                        <>
                          <button
                            type="button"
                            onClick={() =>
                              setActiveMediaIndex((prev) => (prev > 0 ? prev - 1 : mediaList.length - 1))
                            }
                            className="absolute left-3 top-1/2 -translate-y-1/2 w-9 h-9 rounded-full bg-black/60 hover:bg-black/90 text-white flex items-center justify-center transition backdrop-blur-sm border border-white/10 shadow-lg cursor-pointer"
                            title="Ảnh trước"
                          >
                            <ChevronLeft className="w-5 h-5" />
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              setActiveMediaIndex((prev) => (prev < mediaList.length - 1 ? prev + 1 : 0))
                            }
                            className="absolute right-3 top-1/2 -translate-y-1/2 w-9 h-9 rounded-full bg-black/60 hover:bg-black/90 text-white flex items-center justify-center transition backdrop-blur-sm border border-white/10 shadow-lg cursor-pointer"
                            title="Ảnh tiếp theo"
                          >
                            <ChevronRight className="w-5 h-5" />
                          </button>
                        </>
                      )}

                      {/* Index counter & type indicator */}
                      {mediaList.length > 1 && (
                        <div className="absolute top-3 right-3 bg-black/75 backdrop-blur-md px-2.5 py-1 rounded-full text-[11px] font-mono font-bold text-white border border-white/10 shadow flex items-center gap-1.5">
                          {currentMedia?.type === 'video' ? (
                            <Film className="w-3 h-3 text-amber-400" />
                          ) : (
                            <ImageIcon className="w-3 h-3 text-indigo-400" />
                          )}
                          <span>
                            {safeActiveIndex + 1} / {mediaList.length}
                          </span>
                        </div>
                      )}

                      {/* Open raw full media */}
                      {currentMedia?.url && (
                        <a
                          href={currentMedia.url}
                          target="_blank"
                          rel="noreferrer"
                          className="absolute top-3 left-3 bg-black/75 backdrop-blur-md px-2.5 py-1 rounded-full text-[11px] text-slate-200 hover:text-white border border-white/10 flex items-center gap-1.5 transition opacity-80 hover:opacity-100"
                        >
                          <Maximize2 className="w-3 h-3 text-indigo-400" />
                          <span>Xem gốc</span>
                        </a>
                      )}
                    </div>

                    {/* Thumbnail Strip */}
                    {mediaList.length > 1 && (
                      <div className="flex items-center gap-2 overflow-x-auto py-1 px-1 scrollbar-thin">
                        {mediaList.map((m, idx) => {
                          const isSelected = idx === safeActiveIndex;
                          const isVid = m.type === 'video';
                          return (
                            <button
                              key={idx}
                              type="button"
                              onClick={() => setActiveMediaIndex(idx)}
                              className={`relative w-16 h-16 rounded-xl overflow-hidden shrink-0 border-2 transition-all cursor-pointer ${
                                isSelected
                                  ? 'border-indigo-400 ring-2 ring-indigo-500/60 scale-105 shadow-md shadow-indigo-500/20 z-10'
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
                              {isVid && (
                                <span className="absolute top-1 left-1 w-2 h-2 rounded-full bg-amber-400" />
                              )}
                            </button>
                          );
                        })}
                      </div>
                    )}
                  </div>
                )}

                {/* Edit caption & category */}
                <div className="space-y-3 pt-3 border-t border-slate-800">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <span className="text-xs font-semibold text-slate-300">Nhóm lưu trữ:</span>
                      <select
                        value={editCatId}
                        onChange={(e) => setEditCatId(e.target.value)}
                        className="bg-slate-800 border border-slate-700 text-slate-200 text-xs rounded-xl px-3 py-1.5 focus:ring-1 focus:ring-indigo-500 focus:outline-none"
                      >
                        <option value="">Chưa phân loại</option>
                        {categories.map((c) => (
                          <option key={c.id} value={c.id}>
                            {c.name}
                          </option>
                        ))}
                      </select>
                    </div>

                    <button
                      type="button"
                      onClick={() => {
                        if (editCaption) {
                          navigator.clipboard.writeText(editCaption);
                          showToast('Đã sao chép caption vào clipboard!', 'success');
                        }
                      }}
                      className="px-3 py-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 hover:text-white border border-slate-700 text-xs font-semibold flex items-center gap-1.5 transition active:scale-95 cursor-pointer"
                    >
                      <Copy className="w-3.5 h-3.5 text-indigo-400" />
                      <span>Sao chép Caption</span>
                    </button>
                  </div>

                  <div>
                    <div className="flex items-center justify-between mb-1.5">
                      <label className="text-xs font-semibold text-slate-300">
                        Nội dung bài viết (Caption):
                      </label>
                      <span className="text-[10px] text-slate-500 font-mono">
                        {editCaption.length} ký tự
                      </span>
                    </div>
                    <textarea
                      rows={5}
                      value={editCaption}
                      onChange={(e) => setEditCaption(e.target.value)}
                      placeholder="Nhập hoặc chỉnh sửa caption bài viết..."
                      className="w-full bg-slate-950 border border-slate-800 rounded-xl p-3 text-xs text-slate-200 leading-relaxed focus:ring-2 focus:ring-indigo-500 focus:outline-none resize-y"
                    />
                  </div>
                </div>
              </div>

              {/* Footer */}
              <div className="px-5 py-3 border-t border-slate-800 flex items-center justify-end gap-2 bg-slate-900/95">
                <button
                  type="button"
                  onClick={() => setDetailItem(null)}
                  className="px-4 py-2 rounded-xl text-slate-400 hover:text-white text-xs font-semibold cursor-pointer"
                >
                  Hủy
                </button>
                <button
                  type="button"
                  onClick={handleSaveDetail}
                  className="px-5 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-bold shadow-md shadow-indigo-600/30 transition active:scale-95 cursor-pointer"
                >
                  Lưu Thay Đổi
                </button>
              </div>
            </div>
          </div>
        );
      })()}

      {/* Category Manager Modal */}
      {showCatManager && (
        <div
          className="fixed inset-0 bg-black/85 backdrop-blur-sm z-50 flex items-center justify-center p-4 overflow-y-auto"
          onClick={() => setShowCatManager(false)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="bg-slate-900 border border-slate-800 rounded-2xl w-full max-w-lg p-5 space-y-4 shadow-2xl"
          >
            <div className="flex items-center justify-between border-b border-slate-800 pb-3">
              <h3 className="font-bold text-sm text-white flex items-center gap-2">
                <Tag className="w-4 h-4 text-indigo-400" /> Quản Lý Nhóm Bài Viết
              </h3>
              <button onClick={() => setShowCatManager(false)} className="text-slate-400 hover:text-white">
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Add new */}
            <form onSubmit={handleAddCategory} className="flex items-center gap-2">
              <input
                type="text"
                value={newCatName}
                onChange={(e) => setNewCatName(e.target.value)}
                placeholder="Tên nhóm mới (VD: Video Bán Hàng)..."
                className="flex-1 bg-slate-950 border border-slate-800 rounded-xl px-3 py-2 text-xs text-slate-200 focus:ring-1 focus:ring-indigo-500 focus:outline-none"
              />
              <input
                type="color"
                value={newCatColor}
                onChange={(e) => setNewCatColor(e.target.value)}
                className="w-9 h-9 rounded-xl border border-slate-700 bg-transparent cursor-pointer p-0.5"
              />
              <button
                type="submit"
                className="px-3.5 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-bold flex items-center gap-1 shadow-md shadow-indigo-600/30"
              >
                <Plus className="w-3.5 h-3.5" /> Thêm
              </button>
            </form>

            {/* List */}
            <div className="max-h-72 overflow-y-auto divide-y divide-slate-800 border border-slate-800 rounded-xl">
              {categories.map((c) => {
                const isEditing = editingCatId === c.id;
                const catCount = c.count ?? c.item_count ?? 0;

                if (isEditing) {
                  return (
                    <div key={c.id} className="p-2.5 bg-slate-950/80 flex items-center gap-2">
                      <input
                        type="color"
                        value={editingCatColor}
                        onChange={(e) => setEditingCatColor(e.target.value)}
                        className="w-7 h-7 rounded-lg border border-slate-700 bg-transparent cursor-pointer p-0.5 shrink-0"
                        title="Chọn màu nhóm"
                      />
                      <input
                        type="text"
                        value={editingCatName}
                        onChange={(e) => setEditingCatName(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') handleUpdateCategory(c.id);
                          if (e.key === 'Escape') cancelEditCategory();
                        }}
                        autoFocus
                        className="flex-1 bg-slate-900 border border-indigo-500 rounded-lg px-2.5 py-1 text-xs text-white focus:outline-none"
                      />
                      <button
                        type="button"
                        onClick={() => handleUpdateCategory(c.id)}
                        className="p-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white transition cursor-pointer"
                        title="Lưu thay đổi"
                      >
                        <Check className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={cancelEditCategory}
                        className="p-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 transition cursor-pointer"
                        title="Hủy"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  );
                }

                return (
                  <div key={c.id} className="p-2.5 flex items-center justify-between hover:bg-slate-800/40 transition">
                    <div className="flex items-center gap-2 min-w-0">
                      <span className="w-3 h-3 rounded-full shrink-0" style={{ backgroundColor: c.color }} />
                      <span className="text-xs font-bold text-white truncate">{c.name}</span>
                      <span className="text-[10px] text-slate-400 font-mono shrink-0">({catCount} bài)</span>
                    </div>
                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        type="button"
                        onClick={() => startEditCategory(c)}
                        className="p-1.5 rounded-lg text-slate-400 hover:text-indigo-400 hover:bg-indigo-500/10 transition cursor-pointer"
                        title="Sửa tên & màu nhóm"
                      >
                        <Edit className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDeleteCategory(c.id)}
                        disabled={c.id === 'cat_default'}
                        className={`p-1.5 rounded-lg transition ${
                          c.id === 'cat_default'
                            ? 'text-slate-600 cursor-not-allowed opacity-40'
                            : 'text-slate-400 hover:text-rose-400 hover:bg-rose-500/10 cursor-pointer'
                        }`}
                        title={c.id === 'cat_default' ? 'Nhóm mặc định không thể xóa' : 'Xóa nhóm này'}
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>

            <div className="flex justify-end pt-2">
              <button
                onClick={() => setShowCatManager(false)}
                className="px-4 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-semibold"
              >
                Đóng
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
