import React, { useState, useEffect, useMemo, useRef } from 'react';
import {
  CalendarDays,
  ChevronLeft,
  ChevronRight,
  ChevronsLeft,
  ChevronsRight,
  Clock,
  Plus,
  Trash2,
  Search,
  Check,
  CheckSquare,
  Square,
  CalendarPlus,
  FileX,
  RefreshCw,
  Film,
  Image as ImageIcon,
  UserPlus,
  Info,
  X,
  Filter,
  Tag,
  Calendar,
  RotateCcw,
  Layers,
  Users,
  User,
  Share2,
  Clipboard,
  Copy,
  Play,
  ExternalLink,
  AlertTriangle,
  CheckCircle,
  Loader2,
  Power,
  Folder,
} from 'lucide-react';
import { api } from '../../services/api';
import { Account, ScheduleItem, VaultItem, Category, VaultDatesResponse, SavedGroup, PublishLogItem } from '../../types';

interface PublishTabProps {
  categories: Category[];
  onOpenAccounts: () => void;
  showToast: (msg: string, type?: 'success' | 'error' | 'info') => void;
}

export const PublishTab: React.FC<PublishTabProps> = ({
  categories,
  onOpenAccounts,
  showToast,
}) => {
  const [accounts, setAccounts] = useState<Account[]>([]);
  const [selectedAccId, setSelectedAccId] = useState<string | null>(null);
  const [duplicatingAccId, setDuplicatingAccId] = useState<string | null>(null);
  const [scheduleCounts, setScheduleCounts] = useState<Record<string, number>>({});

  const now = new Date();
  const todayStr = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;

  const getCurrentHourMin = () => {
    const d = new Date();
    return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
  };

  const getNextValidTime = (iso: string): string => {
    const d = new Date();
    const currentIso = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
    if (iso > currentIso) {
      return '08:00';
    }
    // Round up to next 5 minutes for today
    const nextMinutes = Math.ceil((d.getMinutes() + 5) / 5) * 5;
    const futureDate = new Date(d.getTime());
    futureDate.setMinutes(nextMinutes);
    const h = String(futureDate.getHours()).padStart(2, '0');
    const m = String(futureDate.getMinutes()).padStart(2, '0');
    return `${h}:${m}`;
  };

  const [year, setYear] = useState(now.getFullYear());
  const [month, setMonth] = useState(now.getMonth());
  const [schedules, setSchedules] = useState<ScheduleItem[]>([]);

  const schedulesByDate = useMemo(() => {
    const map: Record<string, ScheduleItem[]> = {};
    schedules.forEach((s) => {
      if (!map[s.date]) map[s.date] = [];
      map[s.date].push(s);
    });
    return map;
  }, [schedules]);

  // Modal Day Selection
  const [activeDayIso, setActiveDayIso] = useState<string | null>(null);
  const [daySchedules, setDaySchedules] = useState<ScheduleItem[]>([]);
  const [vaultItems, setVaultItems] = useState<VaultItem[]>([]);
  const [pickerTotal, setPickerTotal] = useState<number>(0);
  const [pickerPage, setPickerPage] = useState<number>(1);
  const [pickerPageSize, setPickerPageSize] = useState<number>(36);
  const [pickerJumpInput, setPickerJumpInput] = useState<string>('');
  const [pickerLoading, setPickerLoading] = useState<boolean>(false);
  const pickerGridScrollRef = useRef<HTMLDivElement | null>(null);
  const pickerReqIdRef = useRef<number>(0);
  const [selectedVaultIds, setSelectedVaultIds] = useState<string[]>([]);
  const [intervalMinutes, setIntervalMinutes] = useState<number>(30);
  const [pickerSearch, setPickerSearch] = useState('');
  const [pickerCategory, setPickerCategory] = useState('all');
  const [pickerDate, setPickerDate] = useState('all');
  const [pickerMediaType, setPickerMediaType] = useState<'all' | 'photo' | 'video'>('all');
  const [pickerStatus, setPickerStatus] = useState<'all' | 'unscheduled' | 'scheduled'>('all');
  const [vaultDates, setVaultDates] = useState<VaultDatesResponse | null>(null);
  const [scheduleTime, setScheduleTime] = useState('08:00');

  // Target Destination / Facebook Group
  const [savedGroups, setSavedGroups] = useState<SavedGroup[]>([]);
  const [targetType, setTargetType] = useState<'group' | 'profile'>('group');
  const [targetGroupId, setTargetGroupId] = useState<string>(() => {
    return localStorage.getItem('selected_group_publish') || '';
  });
  const [targetGroupName, setTargetGroupName] = useState<string>('');

  // Auto-sync targetGroupId with savedGroups when loaded or changed
  useEffect(() => {
    if (savedGroups.length > 0) {
      const match = savedGroups.find((g) => g.group_id === targetGroupId);
      if (match) {
        if (targetGroupName !== match.name) setTargetGroupName(match.name);
      } else {
        const fallback = savedGroups[0];
        setTargetGroupId(fallback.group_id);
        setTargetGroupName(fallback.name);
        localStorage.setItem('selected_group_publish', fallback.group_id);
      }
    }
  }, [savedGroups, targetGroupId, targetGroupName]);

  // Real Publishing & Auto-Scheduler
  const [publishingId, setPublishingId] = useState<string | null>(null);
  const [autoPublishEnabled, setAutoPublishEnabled] = useState<boolean>(true);
  const [showLogsModal, setShowLogsModal] = useState<boolean>(false);
  const [publishLogs, setPublishLogs] = useState<PublishLogItem[]>([]);
  const [logsModalTab, setLogsModalTab] = useState<'all' | 'posted'>('all');
  const [postedHistory, setPostedHistory] = useState<ScheduleItem[]>([]);

  useEffect(() => {
    loadAccounts();
    loadSavedGroups();
    loadPublishStatus();
  }, []);

  useEffect(() => {
    if (selectedAccId) {
      loadSchedules();
    }
  }, [selectedAccId, year, month]);

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && activeDayIso) {
        closeDayModal();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [activeDayIso]);

  const loadAccounts = async () => {
    try {
      const [accs, counts] = await Promise.all([api.getAccounts(), api.getScheduleCounts()]);
      // Assure created_at ascending (tạo trước nằm đầu)
      accs.sort((a, b) => (a.created_at || 0) - (b.created_at || 0));
      setAccounts(accs);
      setScheduleCounts(counts);

      if (!accs.find((a) => a.id === selectedAccId)) {
        setSelectedAccId(accs[0]?.id || null);
      }
    } catch (e: any) {
      showToast(e.message, 'error');
    }
  };

  const handleDuplicateAccount = async (accId: string) => {
    if (!accId || duplicatingAccId) return;
    setDuplicatingAccId(accId);
    try {
      const newAcc = await api.duplicateAccount(accId);
      const [accs, counts] = await Promise.all([api.getAccounts(), api.getScheduleCounts()]);
      accs.sort((a, b) => (a.created_at || 0) - (b.created_at || 0));
      setAccounts(accs);
      setScheduleCounts(counts);
      setSelectedAccId(newAcc.id);
      showToast(
        `Đã nhân bản "${newAcc.name}" (profile Chromium tách biệt) — bạn có thể lên lịch đăng song song 2 luồng ngay!`,
        'success'
      );
    } catch (e: any) {
      showToast(e.message || 'Không thể nhân bản nick', 'error');
    } finally {
      setDuplicatingAccId(null);
    }
  };

  const handleDeleteDuplicateAccount = async (acc: Account) => {
    if (!confirm(`Xóa luồng nhân bản "${acc.name}"? (Nick gốc vẫn được giữ nguyên)`)) return;
    try {
      await api.deleteAccount(acc.id);
      showToast(`Đã xóa luồng "${acc.name}"`, 'success');
      const [accs, counts] = await Promise.all([api.getAccounts(), api.getScheduleCounts()]);
      accs.sort((a, b) => (a.created_at || 0) - (b.created_at || 0));
      setAccounts(accs);
      setScheduleCounts(counts);
      if (selectedAccId === acc.id) {
        setSelectedAccId(accs[0]?.id || null);
      }
    } catch (e: any) {
      showToast(e.message || 'Lỗi khi xóa luồng nhân bản', 'error');
    }
  };

  const loadSchedules = async () => {
    if (!selectedAccId) return;
    const monthStr = `${year}-${String(month + 1).padStart(2, '0')}`;
    try {
      const list = await api.getSchedules(selectedAccId, monthStr);
      setSchedules(list);
    } catch (e: any) {
      showToast(e.message, 'error');
    }
  };

  const changeMonth = (delta: number) => {
    let nm = month + delta;
    let ny = year;
    if (nm < 0) {
      nm = 11;
      ny--;
    } else if (nm > 11) {
      nm = 0;
      ny++;
    }
    setMonth(nm);
    setYear(ny);
  };

  const goToday = () => {
    const n = new Date();
    setYear(n.getFullYear());
    setMonth(n.getMonth());
  };

  const addMinutesToTime = (timeStr: string, minutes: number): string => {
    const [hStr, mStr] = (timeStr || '08:00').split(':');
    const h = parseInt(hStr, 10) || 0;
    const m = parseInt(mStr, 10) || 0;
    const totalMinutes = ((h * 60 + m + minutes) % (24 * 60) + (24 * 60)) % (24 * 60);
    const newH = Math.floor(totalMinutes / 60);
    const newM = totalMinutes % 60;
    return `${String(newH).padStart(2, '0')}:${String(newM).padStart(2, '0')}`;
  };

  const scheduledIdSet = useMemo(() => {
    return new Set((schedulesByDate[activeDayIso || ''] || []).map((s) => s.vault_item_id));
  }, [schedulesByDate, activeDayIso]);

  const filteredItems = useMemo(() => {
    if (pickerStatus === 'unscheduled') {
      return vaultItems.filter((it) => !scheduledIdSet.has(it.id));
    }
    if (pickerStatus === 'scheduled') {
      return vaultItems.filter((it) => scheduledIdSet.has(it.id));
    }
    return vaultItems;
  }, [vaultItems, pickerStatus, scheduledIdSet]);

  const pickerEffectiveTotal = pickerStatus === 'all' ? pickerTotal : filteredItems.length;
  const pickerTotalPages = Math.max(1, Math.ceil(pickerEffectiveTotal / pickerPageSize));
  const safePickerPage = Math.min(pickerPage, pickerTotalPages);

  const displayedPickerItems = useMemo(() => {
    if (pickerStatus === 'all') {
      return filteredItems;
    }
    const start = (safePickerPage - 1) * pickerPageSize;
    return filteredItems.slice(start, start + pickerPageSize);
  }, [filteredItems, pickerStatus, safePickerPage, pickerPageSize]);

  const pickerStartIdx = pickerEffectiveTotal === 0 ? 0 : (safePickerPage - 1) * pickerPageSize + 1;
  const pickerEndIdx = pickerEffectiveTotal === 0 ? 0 : Math.min(safePickerPage * pickerPageSize, pickerEffectiveTotal);

  const handlePickerPageChange = (nextPage: number) => {
    const clamped = Math.min(Math.max(1, nextPage), pickerTotalPages);
    if (clamped === pickerPage) return;
    setPickerPage(clamped);
    if (pickerGridScrollRef.current) {
      pickerGridScrollRef.current.scrollTo({ top: 0, behavior: 'smooth' });
    }
  };

  const getPickerVisiblePages = (): (number | 'ellipsis-left' | 'ellipsis-right')[] => {
    if (pickerTotalPages <= 7) {
      return Array.from({ length: pickerTotalPages }, (_, i) => i + 1);
    }
    const pages: (number | 'ellipsis-left' | 'ellipsis-right')[] = [1];
    const left = Math.max(2, safePickerPage - 1);
    const right = Math.min(pickerTotalPages - 1, safePickerPage + 1);
    if (left > 2) pages.push('ellipsis-left');
    for (let i = left; i <= right; i++) pages.push(i);
    if (right < pickerTotalPages - 1) pages.push('ellipsis-right');
    pages.push(pickerTotalPages);
    return pages;
  };

  const isAnyFilterActive = useMemo(() => {
    return (
      pickerCategory !== 'all' ||
      pickerDate !== 'all' ||
      pickerMediaType !== 'all' ||
      pickerStatus !== 'all' ||
      pickerSearch.trim() !== ''
    );
  }, [pickerCategory, pickerDate, pickerMediaType, pickerStatus, pickerSearch]);

  const handleResetFilters = () => {
    setPickerCategory('all');
    setPickerDate('all');
    setPickerMediaType('all');
    setPickerStatus('all');
    setPickerSearch('');
  };

  const loadPublishStatus = async () => {
    try {
      const res = await api.getPublishStatus();
      setAutoPublishEnabled(res.auto_publish_enabled);
    } catch (e) {
      // fallback
    }
  };

  const handleToggleAutoPublish = async () => {
    const nextVal = !autoPublishEnabled;
    try {
      await api.togglePublishScheduler(nextVal);
      setAutoPublishEnabled(nextVal);
      showToast(
        nextVal ? 'Đã BẬT tự động đăng bài theo lịch!' : 'Đã TẮT tự động đăng bài theo lịch.',
        nextVal ? 'success' : 'info'
      );
    } catch (e: any) {
      showToast(e.message, 'error');
    }
  };

  const handleRunPublishNow = async (schId: string) => {
    if (publishingId) {
      showToast('Đang có bài viết đang được đăng, vui lòng đợi!', 'info');
      return;
    }
    setPublishingId(schId);
    showToast('Đang mở trình duyệt đăng bài thật lên Facebook theo cơ chế BeanTool...', 'info');
    try {
      const res = await api.runPublishSchedule(schId, true);
      showToast(`Đăng bài thành công! Link: ${res.post_url}`, 'success');
      loadSchedules();
      loadAccounts();
    } catch (e: any) {
      showToast(`Đăng bài thất bại: ${e.message}`, 'error');
      loadSchedules();
    } finally {
      setPublishingId(null);
    }
  };

  const handleOpenLogsModal = async () => {
    setShowLogsModal(true);
    try {
      const [logs, history] = await Promise.all([api.getPublishLogs(), api.getPublishHistory()]);
      setPublishLogs(logs);
      setPostedHistory(history);
    } catch (e) {
      setPublishLogs([]);
      setPostedHistory([]);
    }
  };

  const handleRefreshLogs = async () => {
    try {
      const [logs, history] = await Promise.all([api.getPublishLogs(), api.getPublishHistory()]);
      setPublishLogs(logs);
      setPostedHistory(history);
      showToast('Đã làm mới nhật ký và danh sách bài đăng', 'info');
    } catch (e) {
      setPublishLogs([]);
      setPostedHistory([]);
    }
  };

  const loadPickerVaultDates = async () => {
    try {
      const d = await api.getVaultDates();
      setVaultDates(d);
    } catch (e) {
      setVaultDates(null);
    }
  };

  const loadPickerVaultItems = async (
    cat: string,
    dt: string,
    med: string,
    q: string,
    page: number,
    limit: number,
    statusFilter: 'all' | 'unscheduled' | 'scheduled'
  ) => {
    const reqId = ++pickerReqIdRef.current;
    setPickerLoading(true);
    try {
      if (statusFilter === 'all') {
        const res = await api.getVaultItems({
          category_id: cat,
          date: dt,
          media_type: med,
          search: q,
          page,
          limit,
        });
        if (reqId !== pickerReqIdRef.current) return;
        const maxPage = Math.max(1, Math.ceil(res.total / limit));
        if (page > maxPage) {
          setPickerPage(maxPage);
          return;
        }
        setVaultItems(res.items);
        setPickerTotal(res.total);
      } else {
        // Fetch all matching items across pages so client-side status filtering & pagination stay accurate
        const batchSize = 500;
        const first = await api.getVaultItems({
          category_id: cat,
          date: dt,
          media_type: med,
          search: q,
          page: 1,
          limit: batchSize,
        });
        if (reqId !== pickerReqIdRef.current) return;
        let allItems = [...first.items];
        const totalBatches = Math.ceil(first.total / batchSize);
        for (let p = 2; p <= totalBatches; p++) {
          const nextRes = await api.getVaultItems({
            category_id: cat,
            date: dt,
            media_type: med,
            search: q,
            page: p,
            limit: batchSize,
          });
          if (reqId !== pickerReqIdRef.current) return;
          allItems = allItems.concat(nextRes.items);
        }
        setVaultItems(allItems);
        setPickerTotal(first.total);
      }
    } catch (e) {
      if (reqId === pickerReqIdRef.current) {
        setVaultItems([]);
        setPickerTotal(0);
      }
    } finally {
      if (reqId === pickerReqIdRef.current) {
        setPickerLoading(false);
      }
    }
  };

  const loadSavedGroups = async () => {
    try {
      const list = await api.getSavedGroups();
      setSavedGroups(list);
      if (list.length > 0) {
        const stored = localStorage.getItem('selected_group_publish');
        const matchStored = stored ? list.find((g) => g.group_id === stored) : null;

        setTargetGroupId((prev) => {
          if (matchStored) return matchStored.group_id;
          const matchPrev = prev ? list.find((g) => g.group_id === prev) : null;
          if (matchPrev) return matchPrev.group_id;
          return list[0].group_id;
        });

        setTargetGroupName((prev) => {
          if (matchStored) return matchStored.name;
          const matchPrev = prev ? list.find((g) => g.group_id === prev || g.name === prev) : null;
          if (matchPrev) return matchPrev.name;
          return list[0].name;
        });
      } else {
        setTargetGroupId('');
        setTargetGroupName('');
      }
    } catch (e) {
      setSavedGroups([]);
    }
  };

  // Reset picker page to 1 when filters or page size change
  useEffect(() => {
    setPickerPage(1);
    if (pickerGridScrollRef.current) {
      pickerGridScrollRef.current.scrollTop = 0;
    }
  }, [pickerCategory, pickerDate, pickerMediaType, pickerStatus, pickerSearch, pickerPageSize]);

  // Re-fetch when API filters or pagination change
  useEffect(() => {
    if (activeDayIso) {
      loadPickerVaultItems(
        pickerCategory,
        pickerDate,
        pickerMediaType,
        pickerSearch,
        pickerPage,
        pickerPageSize,
        pickerStatus
      );
    }
  }, [pickerCategory, pickerDate, pickerMediaType, pickerSearch, pickerPage, pickerPageSize, pickerStatus, activeDayIso]);

  // Open modal for a day
  const openDayModal = async (iso: string) => {
    setActiveDayIso(iso);
    setSelectedVaultIds([]);
    setIntervalMinutes(30);
    setPickerSearch('');
    setPickerCategory('all');
    setPickerDate('all');
    setPickerMediaType('all');
    setPickerStatus('all');
    setPickerPage(1);
    setPickerJumpInput('');
    setScheduleTime(getNextValidTime(iso));
    loadSavedGroups();
    loadPickerVaultDates();
  };

  const closeDayModal = () => {
    setActiveDayIso(null);
  };

  const toggleSelectVault = (id: string) => {
    setSelectedVaultIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
    );
  };

  const handleSelectAllToggle = () => {
    if (displayedPickerItems.length === 0) return;
    const allPageSelected = displayedPickerItems.every((it) => selectedVaultIds.includes(it.id));
    if (allPageSelected) {
      const pageIdSet = new Set(displayedPickerItems.map((it) => it.id));
      setSelectedVaultIds((prev) => prev.filter((id) => !pageIdSet.has(id)));
    } else {
      const currentSet = new Set(selectedVaultIds);
      const toAdd = displayedPickerItems.map((it) => it.id).filter((id) => !currentSet.has(id));
      setSelectedVaultIds((prev) => [...prev, ...toAdd]);
    }
  };

  // Quick 1-click schedule
  const handleQuickSchedule = async (vaultItemId: string) => {
    if (!selectedAccId || !activeDayIso) return;
    if (targetType === 'group' && !targetGroupId) {
      showToast('Vui lòng chọn nhóm Facebook để đăng bài!', 'error');
      return;
    }
    if (activeDayIso < todayStr) {
      showToast('Không thể lên lịch cho ngày trong quá khứ!', 'error');
      return;
    }
    const currentHourMin = getCurrentHourMin();
    if (activeDayIso === todayStr && scheduleTime < currentHourMin) {
      showToast(`Không thể chọn giờ (${scheduleTime}) trong quá khứ! Giờ hiện tại là ${currentHourMin}`, 'error');
      return;
    }
    try {
      await api.createSchedules({
        account_id: selectedAccId,
        date: activeDayIso,
        time: scheduleTime,
        vault_item_ids: [vaultItemId],
        target_type: targetType,
        target_group_id: targetType === 'group' ? targetGroupId : undefined,
        target_group_name: targetType === 'group' ? targetGroupName : undefined,
      });
      const targetLabel = targetType === 'group' ? `nhóm ${targetGroupName || targetGroupId}` : 'trang cá nhân';
      showToast(`Đã thêm vào lịch lúc ${scheduleTime} lên ${targetLabel}`, 'success');
      loadSchedules();
      loadAccounts();
    } catch (e: any) {
      showToast(e.message, 'error');
    }
  };

  // Multi schedule with staggered intervals and target group
  const handleBatchSchedule = async () => {
    if (!selectedAccId || !activeDayIso || selectedVaultIds.length === 0) return;
    if (targetType === 'group' && !targetGroupId) {
      showToast('Vui lòng chọn nhóm Facebook để đăng bài!', 'error');
      return;
    }
    if (activeDayIso < todayStr) {
      showToast('Không thể lên lịch cho ngày trong quá khứ!', 'error');
      return;
    }
    const currentHourMin = getCurrentHourMin();
    if (activeDayIso === todayStr && scheduleTime < currentHourMin) {
      showToast(`Không thể chọn giờ bắt đầu (${scheduleTime}) trong quá khứ! Giờ hiện tại là ${currentHourMin}`, 'error');
      return;
    }
    try {
      const itemsPayload = selectedVaultIds.map((id, index) => ({
        vault_item_id: id,
        time: addMinutesToTime(scheduleTime, index * intervalMinutes),
        target_type: targetType,
        target_group_id: targetType === 'group' ? targetGroupId : undefined,
        target_group_name: targetType === 'group' ? targetGroupName : undefined,
      }));
      await api.createSchedules({
        account_id: selectedAccId,
        date: activeDayIso,
        target_type: targetType,
        target_group_id: targetType === 'group' ? targetGroupId : undefined,
        target_group_name: targetType === 'group' ? targetGroupName : undefined,
        items: itemsPayload,
      });
      const lastTime = addMinutesToTime(
        scheduleTime,
        (selectedVaultIds.length - 1) * intervalMinutes
      );
      const targetLabel = targetType === 'group' ? `nhóm ${targetGroupName || targetGroupId}` : 'trang cá nhân';
      showToast(
        selectedVaultIds.length === 1
          ? `Đã lên lịch 1 bài lúc ${scheduleTime} lên ${targetLabel}!`
          : `Đã lên lịch ${selectedVaultIds.length} bài (${scheduleTime} → ${lastTime}) lên ${targetLabel}!`,
        'success'
      );
      setSelectedVaultIds([]);
      loadSchedules();
      loadAccounts();
    } catch (e: any) {
      showToast(e.message, 'error');
    }
  };

  const handleUpdateScheduleTime = async (schId: string, time: string) => {
    if (activeDayIso && activeDayIso === todayStr) {
      const currentHourMin = getCurrentHourMin();
      if (time < currentHourMin) {
        showToast(`Không thể chọn giờ (${time}) trong quá khứ! Giờ hiện tại là ${currentHourMin}`, 'error');
        return;
      }
    }
    try {
      await api.updateSchedule(schId, { time });
      showToast(`Đã đổi giờ đăng thành ${time}`, 'success');
      loadSchedules();
    } catch (e: any) {
      showToast(e.message, 'error');
    }
  };

  const handleDeleteSchedule = async (schId: string) => {
    try {
      await api.deleteSchedule(schId);
      showToast('Đã bỏ bài khỏi lịch', 'success');
      loadSchedules();
      loadAccounts();
    } catch (e: any) {
      showToast(e.message, 'error');
    }
  };

  // Drag and drop reschedule
  const onDragStartSch = (e: React.DragEvent, schId: string) => {
    e.dataTransfer.setData('text/plain', schId);
  };

  const onDropDay = async (e: React.DragEvent, targetIso: string) => {
    e.preventDefault();
    const schId = e.dataTransfer.getData('text/plain');
    if (!schId || !schId.startsWith('sch_')) return;
    if (targetIso < todayStr) {
      showToast('Không thể dời bài sang ngày trong quá khứ!', 'error');
      return;
    }
    try {
      await api.updateSchedule(schId, { date: targetIso });
      const [y, m, d] = targetIso.split('-');
      showToast(`Đã dời bài sang ${d}/${m}/${y}`, 'success');
      loadSchedules();
    } catch (e: any) {
      showToast(e.message, 'error');
    }
  };

  // Compute month layout
  const firstDow = (new Date(year, month, 1).getDay() + 6) % 7;
  const daysInMonth = new Date(year, month + 1, 0).getDate();
  const totalCells = firstDow + daysInMonth <= 35 ? 35 : 42;

  const activeAcc = accounts.find((a) => a.id === selectedAccId);
  const scheduledCountThisMonth = schedules.length;
  const scheduledDaysCount = Object.keys(schedulesByDate).length;

  if (accounts.length === 0) {
    return (
      <div className="glass-panel rounded-2xl p-10 border border-dashed border-slate-700 text-center space-y-3">
        <div className="w-14 h-14 mx-auto rounded-2xl bg-slate-800/80 flex items-center justify-center">
          <UserPlus className="w-7 h-7 text-indigo-400" />
        </div>
        <h4 className="text-sm font-bold text-white">Chưa có nick nào</h4>
        <p className="text-xs text-slate-400">Thêm tài khoản Facebook trước để bắt đầu lên lịch đăng bài.</p>
        <button
          onClick={onOpenAccounts}
          className="px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-bold transition inline-flex items-center gap-1.5 shadow-md shadow-indigo-600/30"
        >
          <Plus className="w-3.5 h-3.5" /> Thêm Tài Khoản
        </button>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {/* Nick Tabs Header (Tạo trước nằm đầu) */}
      <div className="glass-panel rounded-2xl p-5 border border-slate-800 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <CalendarDays className="w-4 h-4 text-indigo-400" />
            <span className="text-xs font-bold text-white uppercase tracking-wider">Chọn Nick Đăng:</span>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {/* Duplicate active nick for multi-stream publishing */}
            {selectedAccId && (
              <button
                type="button"
                onClick={() => handleDuplicateAccount(selectedAccId)}
                disabled={duplicatingAccId !== null}
                className="px-3 py-1.5 rounded-xl bg-indigo-500/15 hover:bg-indigo-500/25 border border-indigo-500/40 text-indigo-200 hover:text-white text-xs font-semibold flex items-center gap-1.5 transition disabled:opacity-50 cursor-pointer"
                title="Nhân bản nick đang chọn thành một luồng đăng song song độc lập (tách profile Chromium riêng)"
              >
                {duplicatingAccId ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin text-indigo-300" />
                ) : (
                  <Copy className="w-3.5 h-3.5 text-indigo-400" />
                )}
                <span>Nhân bản nick</span>
              </button>
            )}

            {/* Auto publish toggle */}
            <button
              onClick={handleToggleAutoPublish}
              className={`px-3 py-1.5 rounded-xl border text-xs font-semibold flex items-center gap-1.5 transition ${
                autoPublishEnabled
                  ? 'bg-emerald-500/15 border-emerald-500/40 text-emerald-300 hover:bg-emerald-500/25'
                  : 'bg-slate-900 border-slate-700 text-slate-400 hover:text-slate-300'
              }`}
              title={
                autoPublishEnabled
                  ? 'Hệ thống đang tự động đăng bài khi đến giờ (chuẩn BeanTool)'
                  : 'Bật để hệ thống tự động quét và đăng bài theo lịch'
              }
            >
              <Power
                className={`w-3.5 h-3.5 ${
                  autoPublishEnabled ? 'text-emerald-400 animate-pulse' : 'text-slate-500'
                }`}
              />
              <span>
                Tự động đăng: <b>{autoPublishEnabled ? 'BẬT' : 'TẮT'}</b>
              </span>
            </button>

            {/* Logs button */}
            <button
              onClick={handleOpenLogsModal}
              className="px-3 py-1.5 rounded-xl bg-slate-900 border border-slate-700/80 hover:border-indigo-400 text-slate-300 hover:text-white text-xs font-semibold flex items-center gap-1.5 transition"
              title="Xem lịch sử và nhật ký đăng bài BeanTool"
            >
              <Clipboard className="w-3.5 h-3.5 text-indigo-400" />
              <span>Nhật ký đăng</span>
            </button>

            {/* Reload accounts */}
            <button
              onClick={loadAccounts}
              className="p-2 rounded-xl bg-slate-900 border border-slate-700/80 hover:border-indigo-400 text-slate-300 hover:text-white transition"
              title="Tải lại danh sách nick"
            >
              <RefreshCw className="w-4 h-4" />
            </button>
          </div>
        </div>

        <div className="flex items-center gap-2 overflow-x-auto no-scrollbar pb-0.5">
          {accounts.map((acc) => {
            const isSelected = acc.id === selectedAccId;
            const dotColor =
              acc.status === 'Live' ? 'bg-emerald-400' : acc.status === 'Die' ? 'bg-rose-500' : 'bg-slate-500';
            const initial = (acc.name || '?').trim().charAt(0).toUpperCase();
            const cnt = scheduleCounts[acc.id] || 0;

            return (
              <div
                key={acc.id}
                onClick={() => setSelectedAccId(acc.id)}
                role="button"
                tabIndex={0}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    setSelectedAccId(acc.id);
                  }
                }}
                className={`group/nick shrink-0 flex items-center gap-2.5 pl-2 pr-2.5 py-2 rounded-xl border transition text-left cursor-pointer select-none ${
                  isSelected
                    ? 'bg-gradient-to-r from-indigo-600 to-violet-600 border-indigo-400 text-white shadow-md shadow-indigo-600/30'
                    : 'bg-slate-900 border-slate-700/80 text-slate-300 hover:border-indigo-400 hover:text-white'
                }`}
              >
                <span
                  className={`relative w-8 h-8 rounded-lg flex items-center justify-center font-bold text-sm shrink-0 ${
                    isSelected ? 'bg-white/20' : 'bg-slate-800'
                  }`}
                >
                  {initial}
                  <span
                    className={`absolute -bottom-0.5 -right-0.5 w-2.5 h-2.5 rounded-full ring-2 ${
                      isSelected ? 'ring-indigo-600' : 'ring-slate-900'
                    } ${dotColor}`}
                  />
                </span>
                <span className="flex flex-col leading-tight">
                  <span className="text-sm font-bold whitespace-nowrap">{acc.name}</span>
                  <span
                    className={`text-[10px] font-mono ${isSelected ? 'text-indigo-100' : 'text-slate-500'}`}
                  >
                    {acc.uid}
                  </span>
                </span>
                {cnt > 0 && (
                  <span
                    className={`ml-0.5 text-[11px] px-2 py-0.5 rounded-lg font-mono font-bold ${
                      isSelected ? 'bg-black/30 text-white' : 'bg-emerald-500/15 text-emerald-300'
                    }`}
                    title="Bài chờ đăng"
                  >
                    {cnt}
                  </span>
                )}
                <div className="flex items-center gap-0.5 ml-1 pl-1.5 border-l border-white/15">
                  <button
                    type="button"
                    disabled={duplicatingAccId !== null}
                    onClick={(e) => {
                      e.stopPropagation();
                      handleDuplicateAccount(acc.id);
                    }}
                    className={`p-1.5 rounded-lg transition cursor-pointer disabled:opacity-40 ${
                      isSelected
                        ? 'hover:bg-white/20 text-indigo-100 hover:text-white'
                        : 'hover:bg-slate-800 text-slate-400 hover:text-indigo-300'
                    }`}
                    title={`Nhân bản "${acc.name}" thành luồng đăng mới`}
                  >
                    {duplicatingAccId === acc.id ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <Copy className="w-3.5 h-3.5" />
                    )}
                  </button>
                  {acc.is_duplicate && (
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        handleDeleteDuplicateAccount(acc);
                      }}
                      className={`p-1.5 rounded-lg transition cursor-pointer ${
                        isSelected
                          ? 'hover:bg-rose-500/40 text-indigo-100 hover:text-white'
                          : 'hover:bg-rose-500/15 text-slate-400 hover:text-rose-400'
                      }`}
                      title={`Xóa luồng nhân bản "${acc.name}"`}
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
              </div>
            );
          })}

          {/* Quick Duplicate Stream Button */}
          {accounts.length > 0 && (
            <button
              type="button"
              disabled={duplicatingAccId !== null}
              onClick={() => handleDuplicateAccount(selectedAccId || accounts[0].id)}
              className="shrink-0 flex items-center gap-2 px-3.5 py-2.5 rounded-xl border border-dashed border-slate-700 hover:border-indigo-400 bg-slate-900/50 hover:bg-indigo-500/10 text-slate-400 hover:text-indigo-200 text-xs font-semibold transition disabled:opacity-50 cursor-pointer"
              title="Nhân bản nhanh nick đang chọn để chạy song song nhiều luồng đăng"
            >
              {duplicatingAccId ? (
                <Loader2 className="w-4 h-4 animate-spin text-indigo-400" />
              ) : (
                <Copy className="w-4 h-4 text-indigo-400" />
              )}
              <span>+ Nhân bản luồng</span>
            </button>
          )}
        </div>
      </div>

      {/* Calendar Card */}
      <div className="glass-panel rounded-2xl p-5 border border-slate-800 space-y-3">
        {/* Navigation & Summary */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <button
              onClick={() => changeMonth(-1)}
              className="p-2 rounded-xl hover:bg-slate-800 text-slate-300 hover:text-white transition"
            >
              <ChevronLeft className="w-4 h-4" />
            </button>
            <h3 className="text-base font-bold text-white min-w-[150px] text-center">
              Tháng {month + 1} / {year}
            </h3>
            <button
              onClick={() => changeMonth(1)}
              className="p-2 rounded-xl hover:bg-slate-800 text-slate-300 hover:text-white transition"
            >
              <ChevronRight className="w-4 h-4" />
            </button>
            <button
              onClick={goToday}
              className="ml-1 px-3 py-1.5 rounded-xl bg-indigo-500/15 hover:bg-indigo-500/25 text-indigo-300 text-xs font-bold border border-indigo-500/30 transition"
            >
              Hôm nay
            </button>
          </div>

          <div className="text-xs text-slate-400">
            {scheduledCountThisMonth > 0 ? (
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2 h-2 rounded-full bg-emerald-400" />
                Tháng này: <b className="text-emerald-300 font-mono">{scheduledCountThisMonth} bài</b> trong{' '}
                <b className="text-white font-mono">{scheduledDaysCount} ngày</b>
              </span>
            ) : (
              <span className="text-slate-500">Tháng này chưa lên lịch bài nào</span>
            )}
          </div>
        </div>

        {/* Weekday Labels */}
        <div className="grid grid-cols-7 gap-2 text-center text-[11px] font-bold text-slate-400 uppercase select-none">
          <span>Thứ 2</span>
          <span>Thứ 3</span>
          <span>Thứ 4</span>
          <span>Thứ 5</span>
          <span>Thứ 6</span>
          <span className="text-indigo-300">Thứ 7</span>
          <span className="text-rose-400">CN</span>
        </div>

        {/* Calendar Days Grid */}
        <div className="grid grid-cols-7 gap-2">
          {Array.from({ length: totalCells }).map((_, i) => {
            const dayNum = i - firstDow + 1;
            if (dayNum < 1 || dayNum > daysInMonth) {
              return (
                <div
                  key={`empty-${i}`}
                  className="min-h-[120px] rounded-xl bg-slate-900/20 border border-slate-800/40"
                />
              );
            }

            const iso = `${year}-${String(month + 1).padStart(2, '0')}-${String(dayNum).padStart(2, '0')}`;
            const list = schedulesByDate[iso] || [];
            const isToday = iso === todayStr;
            const isPast = iso < todayStr;
            const shown = list.slice(0, 3);
            const more = list.length - shown.length;

            return (
              <div
                key={iso}
                onClick={() => openDayModal(iso)}
                onDragOver={(e) => {
                  e.preventDefault();
                  e.currentTarget.classList.add('ring-2', 'ring-indigo-400');
                }}
                onDragLeave={(e) => {
                  e.currentTarget.classList.remove('ring-2', 'ring-indigo-400');
                }}
                onDrop={(e) => {
                  e.currentTarget.classList.remove('ring-2', 'ring-indigo-400');
                  onDropDay(e, iso);
                }}
                className={`group min-h-[120px] rounded-xl border p-2 flex flex-col gap-1.5 cursor-pointer transition select-none ${
                  isToday
                    ? 'bg-indigo-500/10 border-indigo-500/50 shadow-sm'
                    : list.length > 0
                    ? 'bg-slate-900/70 border-emerald-500/25 hover:border-emerald-400/60'
                    : 'bg-slate-900/50 border-slate-800 hover:border-indigo-500/50 hover:bg-slate-900/80'
                } ${isPast ? 'opacity-70' : ''}`}
              >
                {/* Day Header */}
                <div className="flex items-center justify-between">
                  <span
                    className={`text-xs font-bold ${
                      isToday
                        ? 'w-6 h-6 rounded-lg bg-indigo-600 text-white flex items-center justify-center shadow-sm'
                        : 'text-slate-300'
                    }`}
                  >
                    {dayNum}
                  </span>
                  {list.length > 0 ? (
                    <span className="text-[10px] font-bold font-mono px-1.5 py-0.5 rounded-md bg-emerald-500/20 text-emerald-300 border border-emerald-500/40">
                      {list.length} bài
                    </span>
                  ) : (
                    <span className="text-[10px] text-slate-500 group-hover:text-indigo-300 font-semibold flex items-center gap-0.5 transition">
                      <Plus className="w-3 h-3" /> Thêm
                    </span>
                  )}
                </div>

                {/* Day Body */}
                {list.length === 0 ? (
                  <div className="flex-1 flex flex-col items-center justify-center text-slate-600 group-hover:text-indigo-300 py-3 transition">
                    <div className="w-8 h-8 rounded-xl bg-slate-800/40 group-hover:bg-indigo-600/20 group-hover:text-indigo-300 border border-slate-800 group-hover:border-indigo-500/40 flex items-center justify-center transition mb-1 shadow-sm">
                      <CalendarPlus className="w-4 h-4" />
                    </div>
                    <span className="text-[11px] font-semibold text-slate-500 group-hover:text-indigo-300 transition">
                      Bấm chọn bài
                    </span>
                  </div>
                ) : (
                  <>
                    <div className="space-y-1 flex-1">
                      {shown.map((s) => (
                        <div
                          key={s.id}
                          draggable
                          onDragStart={(e) => {
                            e.stopPropagation();
                            onDragStartSch(e, s.id);
                          }}
                          onClick={(e) => {
                            e.stopPropagation();
                            openDayModal(iso);
                          }}
                          className="flex items-center gap-1.5 rounded-lg bg-slate-800/80 hover:bg-slate-700/80 border border-slate-700/60 p-1 cursor-grab active:cursor-grabbing"
                          title={`${s.time} • ${s.item?.caption || 'Bài viết'}`}
                        >
                          {s.item?.thumbnail ? (
                            <img
                              src={s.item.thumbnail}
                              alt=""
                              className="w-6 h-6 rounded-md object-cover shrink-0"
                              loading="lazy"
                            />
                          ) : (
                            <span className="w-6 h-6 rounded-md bg-slate-700 shrink-0 flex items-center justify-center">
                              <FileX className="w-3 h-3 text-slate-400" />
                            </span>
                          )}
                            <span className="text-[10px] font-mono font-bold text-indigo-300 shrink-0">{s.time}</span>
                            {s.status === 'posted' ? (
                              <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 shrink-0" title="Đã đăng" />
                            ) : s.status === 'failed' ? (
                              <span className="w-1.5 h-1.5 rounded-full bg-rose-500 shrink-0" title="Đăng thất bại" />
                            ) : s.status === 'posting' || publishingId === s.id ? (
                              <span className="w-1.5 h-1.5 rounded-full bg-amber-400 shrink-0 animate-ping" title="Đang đăng..." />
                            ) : (
                              <span className="w-1.5 h-1.5 rounded-full bg-slate-500 shrink-0" title="Chờ đăng" />
                            )}
                            <span className="text-[10px] text-slate-300 truncate flex-1">{s.item?.caption || '—'}</span>
                            {s.status === 'posted' && s.post_url && (
                              <a
                                href={s.post_url}
                                target="_blank"
                                rel="noreferrer"
                                onClick={(e) => e.stopPropagation()}
                                className="text-emerald-400 hover:text-emerald-200 p-0.5 hover:bg-emerald-500/20 rounded transition shrink-0"
                                title="Xem bài viết đã đăng trên Facebook"
                              >
                                <ExternalLink className="w-2.5 h-2.5" />
                              </a>
                            )}
                        </div>
                      ))}
                      {more > 0 && (
                        <span className="text-[10px] text-slate-400 font-semibold px-1 block">+{more} bài nữa</span>
                      )}
                    </div>
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        openDayModal(iso);
                      }}
                      className="mt-auto text-[10px] font-semibold text-slate-500 hover:text-indigo-300 py-0.5 flex items-center justify-center gap-1 hover:bg-indigo-500/10 rounded-lg transition"
                    >
                      <Plus className="w-3 h-3" /> Thêm bài khác
                    </button>
                  </>
                )}
              </div>
            );
          })}
        </div>

        <p className="text-[11px] text-slate-500 flex items-center gap-1.5 pt-1">
          <Info className="w-3.5 h-3.5" /> Bấm vào ô ngày để chọn bài đăng. Kéo thả bài giữa các ngày để dời lịch nhanh.
        </p>
      </div>

      {/* Day Selection Bottom-Sheet Modal */}
      {activeDayIso && (
        <div
          className="fixed inset-0 bg-black/80 backdrop-blur-sm z-50 flex items-end justify-center overflow-hidden animate-in fade-in duration-200"
          onClick={closeDayModal}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="bg-slate-900 border-t border-slate-700/80 rounded-t-2xl sm:rounded-t-3xl w-full h-[94vh] max-h-[95vh] flex flex-col shadow-2xl overflow-hidden animate-in slide-in-from-bottom duration-300 ease-out"
          >
            {/* Top Drag Indicator Pill */}
            <div className="pt-2.5 pb-1 flex justify-center shrink-0">
              <div
                className="w-12 h-1.5 rounded-full bg-slate-700 hover:bg-slate-500 transition cursor-pointer"
                onClick={closeDayModal}
                title="Kéo hoặc nhấn để đóng"
              />
            </div>

            {/* Header */}
            <div className="flex items-center justify-between border-b border-slate-800 px-6 py-3 shrink-0">
              <div>
                <h3 className="font-bold text-base text-white flex items-center gap-2">
                  <CalendarDays className="w-5 h-5 text-indigo-400" />
                  {(() => {
                    const [y, m, d] = activeDayIso.split('-').map(Number);
                    const dow = ['Chủ Nhật', 'Thứ 2', 'Thứ 3', 'Thứ 4', 'Thứ 5', 'Thứ 6', 'Thứ 7'][
                      new Date(y, m - 1, d).getDay()
                    ];
                    return `${dow}, ngày ${d}/${m}/${y}`;
                  })()}
                </h3>
                <p className="text-xs text-slate-400 mt-0.5 flex flex-wrap items-center gap-2">
                  <span>Tài khoản lên lịch:</span>
                  <b className="text-indigo-300">{activeAcc?.name || 'Chưa chọn'}</b>
                  <span className="font-mono text-slate-500 text-[11px]">({activeAcc?.uid})</span>
                  <span className="text-slate-600">•</span>
                  <span>Nơi đăng:</span>
                  {targetType === 'group' ? (
                    <span className="inline-flex items-center gap-1 font-semibold text-purple-300 bg-purple-500/15 border border-purple-500/30 px-2 py-0.5 rounded-md text-[11px]">
                      <Users className="w-3 h-3 text-purple-400" />
                      {targetGroupName || (savedGroups.find((g) => g.group_id === targetGroupId)?.name) || 'Nhóm FB'}
                      {targetGroupId && (
                        <span className="font-mono text-purple-400/90 text-[10px]">({targetGroupId})</span>
                      )}
                    </span>
                  ) : (
                    <span className="inline-flex items-center gap-1 font-semibold text-blue-300 bg-blue-500/15 border border-blue-500/30 px-2 py-0.5 rounded-md text-[11px]">
                      <User className="w-3 h-3 text-blue-400" />
                      Trang cá nhân
                    </span>
                  )}
                </p>
              </div>
              <button
                onClick={closeDayModal}
                className="p-1.5 rounded-xl text-slate-400 hover:text-white hover:bg-slate-800 transition"
                title="Đóng"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Body: 2 Columns */}
            <div className="flex-1 overflow-hidden p-5 grid grid-cols-1 lg:grid-cols-[340px_1fr] xl:grid-cols-[360px_1fr] gap-5 min-h-0">
              {/* Left Column: Scheduled for this day */}
              <div className="flex flex-col min-h-0 space-y-3">
                <div className="flex items-center justify-between shrink-0">
                  <div className="flex items-center gap-1.5">
                    <span className="text-xs font-bold text-white uppercase tracking-wider">Đã lên lịch</span>
                    <span className="text-xs px-2 py-0.5 rounded-lg font-mono font-bold bg-emerald-500/15 text-emerald-300 border border-emerald-500/30">
                      {(schedulesByDate[activeDayIso] || []).length} bài
                    </span>
                  </div>
                  {targetType === 'group' && targetGroupId && (
                    (() => {
                      const mismatched = (schedulesByDate[activeDayIso] || []).filter(
                        (s) => s.status === 'pending' && s.target_group_id !== targetGroupId
                      );
                      if (mismatched.length === 0) return null;
                      return (
                        <button
                          type="button"
                          onClick={async () => {
                            try {
                              for (const m of mismatched) {
                                await api.updateSchedule(m.id, {
                                  target_type: 'group',
                                  target_group_id: targetGroupId,
                                  target_group_name: targetGroupName || targetGroupId,
                                });
                              }
                              showToast(`Đã chuyển ${mismatched.length} bài chờ đăng sang nhóm ${targetGroupName || targetGroupId}!`, 'success');
                              loadSchedules();
                            } catch (e: any) {
                              showToast(e.message || 'Lỗi khi đồng bộ nhóm', 'error');
                            }
                          }}
                          className="text-[10px] px-2 py-0.5 rounded-md font-semibold bg-purple-600/30 hover:bg-purple-600 text-purple-200 hover:text-white border border-purple-500/40 transition cursor-pointer"
                          title={`Chuyển ${mismatched.length} bài chưa đăng sang nhóm ${targetGroupName || targetGroupId}`}
                        >
                          Đổi nhóm ({mismatched.length})
                        </button>
                      );
                    })()
                  )}
                </div>

                <div className="flex-1 overflow-y-auto space-y-2 pr-1 min-h-0">
                  {(schedulesByDate[activeDayIso] || []).length === 0 ? (
                    <div className="rounded-xl border border-dashed border-slate-700 p-6 text-center text-xs text-slate-500">
                      Chưa có bài nào.
                      <br />
                      Chọn bài ở bên cạnh để lên lịch.
                    </div>
                  ) : (
                    (schedulesByDate[activeDayIso] || []).map((s) => (
                      <div
                        key={s.id}
                        className="flex items-center gap-2.5 rounded-xl bg-slate-950/60 border border-slate-800 p-2"
                      >
                        {s.item?.thumbnail ? (
                          <img
                            src={s.item.thumbnail}
                            alt=""
                            className="w-11 h-11 rounded-lg object-cover shrink-0"
                          />
                        ) : (
                          <span className="w-11 h-11 rounded-lg bg-slate-800 shrink-0 flex items-center justify-center">
                            <FileX className="w-4 h-4 text-slate-500" />
                          </span>
                        )}
                        <div className="flex-1 min-w-0 space-y-1">
                          <p className="text-xs text-slate-200 truncate">{s.item?.caption || 'Bài viết'}</p>
                          <div className="flex flex-wrap items-center gap-1.5">
                            <input
                              type="time"
                              value={s.time}
                              onChange={(e) => handleUpdateScheduleTime(s.id, e.target.value)}
                              className="bg-slate-900 border border-slate-700 rounded-md px-1.5 py-0.5 text-[11px] text-indigo-300 font-mono focus:ring-1 focus:ring-indigo-500 focus:outline-none [color-scheme:dark]"
                            />
                            {/* Status badge & publish action (BeanTool Auto-Post) */}
                            {s.status === 'posted' ? (
                              <>
                                <span className="text-[10px] px-1.5 py-0.5 rounded-md font-semibold bg-emerald-500/15 text-emerald-300 flex items-center gap-1 border border-emerald-500/30">
                                  <CheckCircle className="w-2.5 h-2.5 text-emerald-400" />
                                  Đã đăng
                                </span>
                                {s.post_url && (
                                  <div className="flex items-center gap-1">
                                    <a
                                      href={s.post_url}
                                      target="_blank"
                                      rel="noreferrer"
                                      className="text-[10px] px-2 py-0.5 rounded-md font-bold bg-emerald-600 hover:bg-emerald-500 text-white flex items-center gap-1 shadow-sm shadow-emerald-600/30 transition hover:scale-105"
                                      title="Mở bài viết trên Facebook"
                                    >
                                      <ExternalLink className="w-2.5 h-2.5" />
                                      Xem bài ↗
                                    </a>
                                    <button
                                      type="button"
                                      onClick={() => {
                                        navigator.clipboard.writeText(s.post_url!);
                                        showToast('Đã sao chép link bài viết Facebook!', 'success');
                                      }}
                                      className="p-1 rounded-md bg-slate-800 hover:bg-slate-700 text-slate-300 hover:text-white transition"
                                      title="Sao chép link bài viết"
                                    >
                                      <Clipboard className="w-2.5 h-2.5" />
                                    </button>
                                  </div>
                                )}
                              </>
                            ) : s.status === 'posting' || publishingId === s.id ? (
                              <span className="text-[10px] px-1.5 py-0.5 rounded-md font-semibold bg-amber-500/20 text-amber-300 flex items-center gap-1 border border-amber-500/30 animate-pulse">
                                <Loader2 className="w-2.5 h-2.5 animate-spin text-amber-400" />
                                Đang đăng...
                              </span>
                            ) : s.status === 'failed' ? (
                              <>
                                <span
                                  className="text-[10px] px-1.5 py-0.5 rounded-md font-semibold bg-rose-500/20 text-rose-300 flex items-center gap-1 border border-rose-500/30 cursor-help"
                                  title={s.error_message || 'Đăng thất bại'}
                                >
                                  <AlertTriangle className="w-2.5 h-2.5 text-rose-400" />
                                  Thất bại
                                </span>
                                <button
                                  onClick={() => handleRunPublishNow(s.id)}
                                  disabled={publishingId !== null}
                                  className="text-[10px] px-1.5 py-0.5 rounded-md font-semibold bg-slate-800 hover:bg-slate-700 text-slate-200 flex items-center gap-1 border border-slate-700 transition"
                                  title="Thử đăng lại ngay"
                                >
                                  <RotateCcw className="w-2.5 h-2.5" />
                                  Thử lại
                                </button>
                              </>
                            ) : (
                              <>
                                <span className="text-[10px] px-1.5 py-0.5 rounded-md font-semibold bg-amber-500/15 text-amber-300">
                                  Chờ đăng
                                </span>
                                <button
                                  onClick={() => handleRunPublishNow(s.id)}
                                  disabled={publishingId !== null}
                                  className="text-[10px] px-2 py-0.5 rounded-md font-semibold bg-emerald-600 hover:bg-emerald-500 text-white flex items-center gap-1 transition shadow-sm shadow-emerald-600/30 active:scale-95 disabled:opacity-50"
                                  title="Đăng thật ngay lập tức lên Facebook"
                                >
                                  <Play className="w-2.5 h-2.5 fill-current" />
                                  Đăng ngay
                                </button>
                              </>
                            )}
                            {s.target_type === 'profile' ? (
                              <span
                                className="text-[10px] px-1.5 py-0.5 rounded-md font-medium bg-blue-500/15 text-blue-300 flex items-center gap-1"
                                title="Đăng lên trang cá nhân"
                              >
                                <User className="w-2.5 h-2.5" />
                                Profile
                              </span>
                            ) : (
                              <span
                                className="text-[10px] px-1.5 py-0.5 rounded-md font-medium bg-purple-500/15 text-purple-300 flex items-center gap-1 max-w-[130px] truncate"
                                title={`Đăng lên nhóm: ${s.target_group_name || s.target_group_id || 'Nhóm FB'}`}
                              >
                                <Users className="w-2.5 h-2.5 shrink-0" />
                                <span className="truncate">{s.target_group_name || s.target_group_id || 'Nhóm'}</span>
                              </span>
                            )}
                          </div>
                        </div>
                        <button
                          onClick={() => handleDeleteSchedule(s.id)}
                          className="p-1.5 rounded-lg text-slate-500 hover:text-rose-400 hover:bg-rose-500/10 transition"
                          title="Bỏ khỏi lịch"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    ))
                  )}
                </div>
              </div>

              {/* Right Column: Vault Picker */}
              <div className="flex flex-col min-h-0 lg:border-l lg:border-slate-800 lg:pl-5 space-y-3">
                {/* Top Toolbar: Title, Stats & Batch Select */}
                <div className="flex flex-wrap items-center justify-between gap-2 shrink-0">
                  <div className="flex items-center gap-2">
                    <span className="text-xs font-bold text-white uppercase tracking-wider flex items-center gap-1.5">
                      <Layers className="w-3.5 h-3.5 text-indigo-400" />
                      Chọn bài từ kho
                    </span>
                    <span className="text-xs px-2 py-0.5 rounded-lg font-mono font-bold bg-indigo-500/15 text-indigo-300 border border-indigo-500/30">
                      {pickerEffectiveTotal > 0
                        ? `${pickerStartIdx}–${pickerEndIdx} / ${pickerEffectiveTotal} bài`
                        : '0 bài'}
                    </span>
                    {pickerTotalPages > 1 && (
                      <span className="text-[11px] font-mono text-slate-400">
                        Trang {safePickerPage}/{pickerTotalPages}
                      </span>
                    )}
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={handleSelectAllToggle}
                      disabled={displayedPickerItems.length === 0}
                      className="px-2.5 py-1 rounded-lg text-xs font-medium border border-slate-700/80 bg-slate-800/70 hover:bg-slate-700 text-slate-300 hover:text-white transition flex items-center gap-1.5 disabled:opacity-40 cursor-pointer"
                    >
                      {displayedPickerItems.length > 0 &&
                      displayedPickerItems.every((it) => selectedVaultIds.includes(it.id)) ? (
                        <>
                          <CheckSquare className="w-3.5 h-3.5 text-indigo-400" />
                          <span>Bỏ chọn trang này ({displayedPickerItems.length})</span>
                        </>
                      ) : (
                        <>
                          <Square className="w-3.5 h-3.5 text-slate-400" />
                          <span>Chọn trang này ({displayedPickerItems.length})</span>
                        </>
                      )}
                    </button>

                    {selectedVaultIds.length > 0 && (
                      <button
                        type="button"
                        onClick={() => setSelectedVaultIds([])}
                        className="px-2 py-1 rounded-lg text-xs text-slate-300 hover:text-white bg-slate-800 hover:bg-slate-700 border border-slate-700 transition flex items-center gap-1 cursor-pointer"
                        title="Bỏ chọn tất cả bài đã chọn"
                      >
                        <X className="w-3 h-3" />
                        <span>Bỏ chọn ({selectedVaultIds.length})</span>
                      </button>
                    )}

                    {isAnyFilterActive && (
                      <button
                        type="button"
                        onClick={handleResetFilters}
                        className="px-2 py-1 rounded-lg text-xs text-rose-300 hover:text-rose-200 bg-rose-500/10 hover:bg-rose-500/20 border border-rose-500/30 transition flex items-center gap-1 cursor-pointer"
                        title="Đặt lại tất cả bộ lọc"
                      >
                        <RotateCcw className="w-3 h-3" />
                        <span>Xóa lọc</span>
                      </button>
                    )}
                  </div>
                </div>

                {/* Filter Controls Bar */}
                <div className="bg-slate-950/70 border border-slate-800/80 rounded-xl p-2.5 flex flex-wrap items-center gap-2.5 shrink-0">
                  {/* Filter by Date */}
                  <div className="flex items-center gap-1.5 bg-slate-900 border border-slate-700/80 rounded-lg px-2.5 py-1.5">
                    <Calendar className="w-3.5 h-3.5 text-indigo-400 shrink-0" />
                    <select
                      value={pickerDate}
                      onChange={(e) => setPickerDate(e.target.value)}
                      className="bg-transparent text-xs text-slate-200 focus:outline-none cursor-pointer [color-scheme:dark]"
                    >
                      <option value="all">
                        Tất cả ngày ({vaultDates?.total ?? vaultItems.length})
                      </option>
                      {vaultDates && vaultDates.today_count > 0 && (
                        <option value="today">Hôm nay ({vaultDates.today_count})</option>
                      )}
                      {vaultDates && vaultDates.yesterday_count > 0 && (
                        <option value="yesterday">Hôm qua ({vaultDates.yesterday_count})</option>
                      )}
                      {vaultDates && vaultDates.hom_kia_count > 0 && (
                        <option value="hom_kia">Hôm kia ({vaultDates.hom_kia_count})</option>
                      )}
                      {vaultDates?.dates?.map((d) => (
                        <option key={d.date} value={d.date}>
                          Ngày {d.full_display} ({d.count})
                        </option>
                      ))}
                    </select>
                  </div>

                  {/* Filter by Category */}
                  <div className="flex items-center gap-1.5 bg-slate-900 border border-slate-700/80 rounded-lg px-2.5 py-1.5">
                    <Tag className="w-3.5 h-3.5 text-violet-400 shrink-0" />
                    <select
                      value={pickerCategory}
                      onChange={(e) => setPickerCategory(e.target.value)}
                      className="bg-transparent text-xs text-slate-200 focus:outline-none cursor-pointer [color-scheme:dark]"
                    >
                      <option value="all">Tất cả nhóm</option>
                      {categories.map((c) => (
                        <option key={c.id} value={c.id}>
                          {c.name}
                        </option>
                      ))}
                    </select>
                  </div>

                  {/* Filter by Media Type */}
                  <div className="flex items-center bg-slate-900 border border-slate-700/80 rounded-lg p-0.5">
                    <button
                      type="button"
                      onClick={() => setPickerMediaType('all')}
                      className={`px-2 py-1 rounded-md text-[11px] font-medium transition ${
                        pickerMediaType === 'all'
                          ? 'bg-indigo-600 text-white shadow'
                          : 'text-slate-400 hover:text-slate-200'
                      }`}
                    >
                      Tất cả
                    </button>
                    <button
                      type="button"
                      onClick={() => setPickerMediaType('photo')}
                      className={`px-2 py-1 rounded-md text-[11px] font-medium transition flex items-center gap-1 ${
                        pickerMediaType === 'photo'
                          ? 'bg-indigo-600 text-white shadow'
                          : 'text-slate-400 hover:text-slate-200'
                      }`}
                    >
                      <ImageIcon className="w-3 h-3" />
                      <span>Ảnh</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setPickerMediaType('video')}
                      className={`px-2 py-1 rounded-md text-[11px] font-medium transition flex items-center gap-1 ${
                        pickerMediaType === 'video'
                          ? 'bg-indigo-600 text-white shadow'
                          : 'text-slate-400 hover:text-slate-200'
                      }`}
                    >
                      <Film className="w-3 h-3" />
                      <span>Video</span>
                    </button>
                  </div>

                  {/* Filter by Status in this Day */}
                  <div className="flex items-center bg-slate-900 border border-slate-700/80 rounded-lg p-0.5">
                    <button
                      type="button"
                      onClick={() => setPickerStatus('all')}
                      className={`px-2 py-1 rounded-md text-[11px] font-medium transition ${
                        pickerStatus === 'all'
                          ? 'bg-slate-700 text-white'
                          : 'text-slate-400 hover:text-slate-200'
                      }`}
                      title="Tất cả bài trong kho"
                    >
                      Tất cả
                    </button>
                    <button
                      type="button"
                      onClick={() => setPickerStatus('unscheduled')}
                      className={`px-2 py-1 rounded-md text-[11px] font-medium transition ${
                        pickerStatus === 'unscheduled'
                          ? 'bg-emerald-600 text-white shadow'
                          : 'text-slate-400 hover:text-slate-200'
                      }`}
                      title="Chưa lên lịch trong ngày này"
                    >
                      Chưa lên lịch
                    </button>
                    <button
                      type="button"
                      onClick={() => setPickerStatus('scheduled')}
                      className={`px-2 py-1 rounded-md text-[11px] font-medium transition ${
                        pickerStatus === 'scheduled'
                          ? 'bg-amber-600 text-white shadow'
                          : 'text-slate-400 hover:text-slate-200'
                      }`}
                      title="Đã lên lịch trong ngày này"
                    >
                      Đã lên lịch
                    </button>
                  </div>

                  {/* Search input with Clear button */}
                  <div className="relative flex-1 min-w-[170px]">
                    <Search className="w-3.5 h-3.5 absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-500" />
                    <input
                      type="text"
                      value={pickerSearch}
                      onChange={(e) => setPickerSearch(e.target.value)}
                      placeholder="Tìm bài viết, tác giả..."
                      className="w-full bg-slate-900 border border-slate-700/80 rounded-lg pl-7 pr-7 py-1.5 text-xs text-slate-200 placeholder-slate-500 focus:ring-1 focus:ring-indigo-500 focus:outline-none"
                    />
                    {pickerSearch && (
                      <button
                        type="button"
                        onClick={() => setPickerSearch('')}
                        className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-500 hover:text-slate-300 p-0.5"
                      >
                        <X className="w-3 h-3" />
                      </button>
                    )}
                  </div>
                </div>

                {/* Cards Grid */}
                <div
                  ref={pickerGridScrollRef}
                  className="flex-1 overflow-y-auto pr-1 min-h-0"
                >
                  {pickerLoading && displayedPickerItems.length === 0 ? (
                    <div className="h-full min-h-[200px] flex items-center justify-center text-xs text-slate-400 gap-2">
                      <Loader2 className="w-4 h-4 animate-spin text-indigo-400" />
                      <span>Đang tải bài viết từ kho...</span>
                    </div>
                  ) : displayedPickerItems.length === 0 ? (
                    <div className="rounded-xl border border-dashed border-slate-700/80 p-8 text-center text-xs text-slate-500 space-y-2.5">
                      <p>Không tìm thấy bài viết nào phù hợp với bộ lọc hiện tại.</p>
                      {isAnyFilterActive && (
                        <button
                          type="button"
                          onClick={handleResetFilters}
                          className="px-3 py-1.5 rounded-lg bg-indigo-600/20 hover:bg-indigo-600/30 text-indigo-300 border border-indigo-500/30 text-xs font-medium transition inline-flex items-center gap-1.5"
                        >
                          <RotateCcw className="w-3.5 h-3.5" />
                          <span>Xóa bộ lọc để xem tất cả</span>
                        </button>
                      )}
                    </div>
                  ) : (
                    <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 xl:grid-cols-5 2xl:grid-cols-6 gap-3.5 content-start pb-2">
                      {displayedPickerItems.map((it) => {
                        const selIndex = selectedVaultIds.indexOf(it.id);
                        const isSel = selIndex !== -1;
                        const isAlready = scheduledIdSet.has(it.id);
                        const isVideo = (it.media_files || []).some((f) => f.type === 'video');

                        return (
                          <div
                            key={it.id}
                            onClick={() => toggleSelectVault(it.id)}
                            className={`group/card relative flex flex-col text-left rounded-xl overflow-hidden border-2 transition bg-slate-950 cursor-pointer select-none ${
                              isSel
                                ? 'border-indigo-500 shadow-lg shadow-indigo-600/30 ring-2 ring-indigo-400/40'
                                : 'border-slate-800 hover:border-slate-600'
                            }`}
                          >
                            <div className="aspect-[4/3] w-full shrink-0 bg-slate-800 relative overflow-hidden">
                              {it.thumbnail ? (
                                <img
                                  src={it.thumbnail}
                                  alt=""
                                  className="w-full h-full object-cover"
                                  loading="lazy"
                                />
                              ) : (
                                <div className="w-full h-full flex items-center justify-center text-slate-600">
                                  {isVideo ? <Film className="w-6 h-6" /> : <ImageIcon className="w-6 h-6" />}
                                </div>
                              )}
                              <span className="absolute top-1.5 left-1.5 text-[9px] font-bold font-mono px-1.5 py-0.5 rounded-md bg-black/70 text-white flex items-center gap-1">
                                {isVideo ? <Film className="w-2.5 h-2.5" /> : <ImageIcon className="w-2.5 h-2.5" />}
                                {isVideo ? 'VIDEO' : `${(it.media_files || []).length} ẢNH`}
                              </span>

                              {/* Badge order & selection */}
                              <span
                                className={`absolute top-1.5 right-1.5 min-w-[22px] h-[22px] px-1 rounded-md flex items-center justify-center font-mono text-[11px] font-bold transition shadow ${
                                  isSel
                                    ? 'bg-indigo-600 text-white border border-indigo-400 shadow-indigo-500/50'
                                    : 'bg-black/60 border border-white/30 text-transparent group-hover/card:border-white'
                                }`}
                              >
                                {isSel ? `#${selIndex + 1}` : ''}
                              </span>

                              {isAlready && (
                                <span className="absolute bottom-1.5 left-1.5 text-[9px] font-bold px-1.5 py-0.5 rounded-md bg-emerald-600/90 text-white shadow">
                                  Đã có trong ngày
                                </span>
                              )}

                              {/* 1-click select button on hover */}
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  handleQuickSchedule(it.id);
                                }}
                                className="absolute bottom-1.5 right-1.5 px-2 py-1 rounded-md bg-indigo-600 hover:bg-indigo-500 text-white font-bold text-[10px] shadow-lg shadow-indigo-600/50 flex items-center gap-1 transition opacity-0 group-hover/card:opacity-100"
                                title="Lên lịch ngay bài này"
                              >
                                <CalendarPlus className="w-3 h-3" />
                                <span>Chọn ngay</span>
                              </button>
                            </div>

                            <p className="p-2 text-[11px] text-slate-300 line-clamp-2 min-h-[2.75rem] leading-snug">
                              {it.caption || it.title || '(Không có caption)'}
                            </p>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>

                {/* Picker Pagination Bar */}
                {pickerEffectiveTotal > 0 && (
                  <div className="shrink-0 bg-slate-950/80 border border-slate-800/80 rounded-xl px-3 py-2 flex flex-wrap items-center justify-between gap-2">
                    <div className="text-[11px] text-slate-400 flex items-center gap-1.5">
                      <span>
                        Hiển thị <strong className="text-white font-mono">{pickerStartIdx}–{pickerEndIdx}</strong> /{' '}
                        <strong className="text-indigo-300 font-mono">{pickerEffectiveTotal}</strong> bài
                      </span>
                    </div>

                    {pickerTotalPages > 1 && (
                      <div className="flex flex-wrap items-center gap-1">
                        <button
                          type="button"
                          disabled={safePickerPage <= 1 || pickerLoading}
                          onClick={() => handlePickerPageChange(1)}
                          className="p-1.5 rounded-lg bg-slate-900 border border-slate-700/80 text-slate-300 hover:text-white hover:border-indigo-400 disabled:opacity-35 disabled:cursor-not-allowed transition cursor-pointer"
                          title="Trang đầu"
                        >
                          <ChevronsLeft className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          disabled={safePickerPage <= 1 || pickerLoading}
                          onClick={() => handlePickerPageChange(safePickerPage - 1)}
                          className="px-2 py-1 rounded-lg bg-slate-900 border border-slate-700/80 text-slate-300 hover:text-white hover:border-indigo-400 disabled:opacity-35 disabled:cursor-not-allowed transition flex items-center gap-0.5 text-[11px] font-semibold cursor-pointer"
                        >
                          <ChevronLeft className="w-3.5 h-3.5" />
                          <span>Trước</span>
                        </button>

                        {getPickerVisiblePages().map((p) => {
                          if (typeof p !== 'number') {
                            return (
                              <span key={p} className="px-1 text-[11px] text-slate-500 select-none">
                                ...
                              </span>
                            );
                          }
                          const isActive = p === safePickerPage;
                          return (
                            <button
                              key={p}
                              type="button"
                              disabled={pickerLoading}
                              onClick={() => handlePickerPageChange(p)}
                              className={`min-w-[28px] h-[28px] px-2 rounded-lg text-[11px] font-mono font-bold transition border cursor-pointer ${
                                isActive
                                  ? 'bg-gradient-to-r from-indigo-600 to-violet-600 text-white border-indigo-400/80 shadow-sm shadow-indigo-600/30'
                                  : 'bg-slate-900 border-slate-700/80 text-slate-300 hover:text-white hover:border-indigo-400'
                              }`}
                            >
                              {p}
                            </button>
                          );
                        })}

                        <button
                          type="button"
                          disabled={safePickerPage >= pickerTotalPages || pickerLoading}
                          onClick={() => handlePickerPageChange(safePickerPage + 1)}
                          className="px-2 py-1 rounded-lg bg-slate-900 border border-slate-700/80 text-slate-300 hover:text-white hover:border-indigo-400 disabled:opacity-35 disabled:cursor-not-allowed transition flex items-center gap-0.5 text-[11px] font-semibold cursor-pointer"
                        >
                          <span>Sau</span>
                          <ChevronRight className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          disabled={safePickerPage >= pickerTotalPages || pickerLoading}
                          onClick={() => handlePickerPageChange(pickerTotalPages)}
                          className="p-1.5 rounded-lg bg-slate-900 border border-slate-700/80 text-slate-300 hover:text-white hover:border-indigo-400 disabled:opacity-35 disabled:cursor-not-allowed transition cursor-pointer"
                          title="Trang cuối"
                        >
                          <ChevronsRight className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    )}

                    <div className="flex items-center gap-1.5">
                      <select
                        value={pickerPageSize}
                        onChange={(e) => setPickerPageSize(Number(e.target.value))}
                        className="bg-slate-900 border border-slate-700/80 text-slate-200 text-[11px] font-semibold rounded-lg px-2 py-1 focus:ring-1 focus:ring-indigo-500 focus:outline-none cursor-pointer"
                        title="Số bài hiển thị mỗi trang"
                      >
                        {[24, 36, 60, 100].map((sz) => (
                          <option key={sz} value={sz}>
                            {sz} / trang
                          </option>
                        ))}
                      </select>

                      {pickerTotalPages > 1 && (
                        <form
                          onSubmit={(e) => {
                            e.preventDefault();
                            const num = parseInt(pickerJumpInput, 10);
                            if (!isNaN(num)) {
                              handlePickerPageChange(num);
                              setPickerJumpInput('');
                            }
                          }}
                          className="flex items-center gap-1"
                        >
                          <input
                            type="number"
                            min={1}
                            max={pickerTotalPages}
                            value={pickerJumpInput}
                            onChange={(e) => setPickerJumpInput(e.target.value)}
                            placeholder="Trang"
                            className="w-14 bg-slate-900 border border-slate-700/80 rounded-lg px-1.5 py-1 text-[11px] text-slate-200 font-mono focus:ring-1 focus:ring-indigo-500 focus:outline-none"
                          />
                          <button
                            type="submit"
                            className="px-2 py-1 rounded-lg bg-slate-800 hover:bg-indigo-600 text-slate-200 hover:text-white text-[11px] font-semibold border border-slate-700 hover:border-indigo-500 transition cursor-pointer"
                          >
                            Đi
                          </button>
                        </form>
                      )}
                    </div>
                  </div>
                )}
              </div>
            </div>

            {/* Footer with Group Selection & Interval Controls */}
            <div className="border-t border-slate-800 p-4 px-6 flex flex-col gap-3 bg-slate-900/95 shrink-0">
              {/* Row 1: Target Destination & Facebook Group Selection */}
              <div className="flex flex-wrap items-center justify-between gap-3 bg-slate-950/80 border border-slate-800 rounded-xl px-3.5 py-2">
                <div className="flex flex-wrap items-center gap-3">
                  <div className="flex items-center gap-1.5 text-xs text-slate-300">
                    <Share2 className="w-3.5 h-3.5 text-indigo-400" />
                    <span className="font-semibold text-white">Nơi đăng:</span>
                  </div>

                  {/* Destination Mode: Group vs Profile */}
                  <div className="flex items-center bg-slate-900 border border-slate-700/80 rounded-lg p-0.5">
                    <button
                      type="button"
                      onClick={() => setTargetType('group')}
                      className={`px-2.5 py-1 rounded-md text-xs font-medium transition flex items-center gap-1.5 ${
                        targetType === 'group'
                          ? 'bg-purple-600 text-white shadow shadow-purple-600/30'
                          : 'text-slate-400 hover:text-slate-200'
                      }`}
                    >
                      <Users className="w-3.5 h-3.5" />
                      <span>Nhóm Facebook (Group)</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setTargetType('profile')}
                      className={`px-2.5 py-1 rounded-md text-xs font-medium transition flex items-center gap-1.5 ${
                        targetType === 'profile'
                          ? 'bg-blue-600 text-white shadow shadow-blue-600/30'
                          : 'text-slate-400 hover:text-slate-200'
                      }`}
                    >
                      <User className="w-3.5 h-3.5" />
                      <span>Trang cá nhân (Profile)</span>
                    </button>
                  </div>

                  {/* Group Selection */}
                  {targetType === 'group' && (
                    <div className="flex flex-wrap items-center gap-2">
                      <div className="flex items-center gap-1.5 bg-slate-900 border border-slate-700/80 rounded-xl px-2.5 py-1.5 shadow-sm">
                        <Users className="w-3.5 h-3.5 text-purple-400 shrink-0" />
                        <select
                          value={savedGroups.some((g) => g.group_id === targetGroupId) ? targetGroupId : (savedGroups[0]?.group_id || '')}
                          onChange={(e) => {
                            const val = e.target.value;
                            setTargetGroupId(val);
                            localStorage.setItem('selected_group_publish', val);
                            const found = savedGroups.find((g) => g.group_id === val);
                            if (found) setTargetGroupName(found.name);
                          }}
                          className="bg-transparent text-xs text-slate-200 font-semibold focus:outline-none cursor-pointer [color-scheme:dark] max-w-[240px] truncate"
                          title="Chọn nhóm Facebook đăng bài"
                        >
                          {savedGroups.map((g) => (
                            <option key={g.id || g.group_id} value={g.group_id} className="bg-slate-900 text-slate-200">
                              {g.name} ({g.group_id})
                            </option>
                          ))}
                        </select>
                      </div>

                      <button
                        type="button"
                        onClick={onOpenAccounts}
                        className="px-2.5 py-1.5 rounded-xl text-[11px] font-medium text-slate-400 hover:text-indigo-300 bg-slate-800/80 hover:bg-slate-700 border border-slate-700 transition flex items-center gap-1 cursor-pointer"
                        title="Mở Quản Lý Nhóm Facebook"
                      >
                        <span>Quản lý</span>
                      </button>
                    </div>
                  )}
                </div>

                {targetType === 'group' && targetGroupId && (
                  <span className="text-[11px] font-mono text-purple-300/80 bg-purple-500/10 border border-purple-500/20 px-2 py-0.5 rounded-md hidden sm:inline-block">
                    ID: {targetGroupId}
                  </span>
                )}
              </div>

              {/* Row 2: Time Settings, Live Preview & Action Buttons */}
              <div className="flex flex-wrap items-center justify-between gap-4">
                <div className="flex flex-wrap items-center gap-4 text-xs">
                  {/* Giờ bắt đầu */}
                  <div className="flex items-center gap-2">
                    <span className="text-slate-400 font-medium flex items-center gap-1">
                      <Clock className="w-3.5 h-3.5 text-indigo-400" />
                      Giờ bắt đầu:
                    </span>
                    <input
                      type="time"
                      value={scheduleTime}
                      min={activeDayIso === todayStr ? getCurrentHourMin() : undefined}
                      onChange={(e) => {
                        const val = e.target.value;
                        if (activeDayIso === todayStr) {
                          const cur = getCurrentHourMin();
                          if (val < cur) {
                            showToast(`Không thể chọn giờ trong quá khứ! Giờ hiện tại là ${cur}`, 'error');
                            setScheduleTime(getNextValidTime(activeDayIso));
                            return;
                          }
                        }
                        setScheduleTime(val);
                      }}
                      className={`bg-slate-950 border rounded-lg px-2 py-1 text-xs font-mono focus:ring-1 focus:outline-none [color-scheme:dark] transition ${
                        activeDayIso === todayStr && scheduleTime < getCurrentHourMin()
                          ? 'border-rose-500 text-rose-300 ring-1 ring-rose-500'
                          : 'border-slate-700 text-white focus:ring-indigo-500'
                      }`}
                    />
                    {activeDayIso === todayStr && scheduleTime < getCurrentHourMin() && (
                      <span className="text-[10px] text-rose-400 font-semibold bg-rose-500/10 border border-rose-500/30 px-2 py-0.5 rounded-md flex items-center gap-1">
                        <AlertTriangle className="w-3 h-3" />
                        Giờ đã qua ({getCurrentHourMin()})
                      </span>
                    )}
                    {activeDayIso && activeDayIso < todayStr && (
                      <span className="text-[10px] text-amber-400 font-semibold bg-amber-500/10 border border-amber-500/30 px-2 py-0.5 rounded-md flex items-center gap-1">
                        <AlertTriangle className="w-3 h-3" />
                        Ngày trong quá khứ
                      </span>
                    )}
                  </div>

                  {/* Khoảng cách mỗi bài */}
                  <div className="flex items-center gap-2">
                    <span className="text-slate-400 font-medium">Mỗi bài cách:</span>
                    <div className="flex items-center gap-1">
                      <input
                        type="number"
                        min={1}
                        max={720}
                        value={intervalMinutes}
                        onChange={(e) => setIntervalMinutes(Math.max(1, parseInt(e.target.value) || 1))}
                        className="w-16 bg-slate-950 border border-slate-700 rounded-lg px-2 py-1 text-xs text-white font-mono text-center focus:ring-1 focus:ring-indigo-500 focus:outline-none"
                      />
                      <span className="text-slate-400">phút</span>
                    </div>

                    {/* Quick pills */}
                    <div className="flex items-center gap-1 ml-1">
                      {[15, 30, 45, 60, 120].map((mins) => (
                        <button
                          key={mins}
                          type="button"
                          onClick={() => setIntervalMinutes(mins)}
                          className={`px-2 py-0.5 rounded-md text-[11px] font-mono transition border ${
                            intervalMinutes === mins
                              ? 'bg-indigo-600/30 border-indigo-500 text-indigo-300 font-bold'
                              : 'bg-slate-800/80 border-slate-700 text-slate-400 hover:text-slate-200'
                          }`}
                        >
                          {mins}p
                        </button>
                      ))}
                    </div>
                  </div>

                  {/* Preview text */}
                  <div className="text-xs text-slate-300">
                    {selectedVaultIds.length === 0 ? (
                      <span className="text-slate-500 italic">Chưa chọn bài nào</span>
                    ) : selectedVaultIds.length === 1 ? (
                      <span>
                        Lên lịch <b className="text-indigo-400 font-mono">1</b> bài lúc{' '}
                        <b className="text-white font-mono">{scheduleTime}</b> → Đăng lên{' '}
                        <b className="text-purple-300">
                          {targetType === 'group'
                            ? (targetGroupName || targetGroupId || 'Nhóm FB')
                            : 'Trang cá nhân'}
                        </b>
                      </span>
                    ) : (
                      <span>
                        Lên lịch <b className="text-indigo-400 font-mono">{selectedVaultIds.length}</b> bài:{' '}
                        <b className="text-white font-mono">{scheduleTime}</b> →{' '}
                        <b className="text-white font-mono">
                          {addMinutesToTime(scheduleTime, (selectedVaultIds.length - 1) * intervalMinutes)}
                        </b>{' '}
                        <span className="text-slate-400">(mỗi bài cách {intervalMinutes}p)</span> → Đăng lên{' '}
                        <b className="text-purple-300">
                          {targetType === 'group'
                            ? (targetGroupName || targetGroupId || 'Nhóm FB')
                            : 'Trang cá nhân'}
                        </b>
                      </span>
                    )}
                  </div>
                </div>

                {/* Action buttons */}
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={closeDayModal}
                    className="px-4 py-2 rounded-xl text-slate-300 hover:text-white hover:bg-slate-800 text-xs font-semibold transition"
                  >
                    Đóng
                  </button>
                  <button
                    type="button"
                    onClick={handleBatchSchedule}
                    disabled={
                      selectedVaultIds.length === 0 ||
                      (activeDayIso ? activeDayIso < todayStr : false) ||
                      (activeDayIso === todayStr && scheduleTime < getCurrentHourMin())
                    }
                    className="px-5 py-2 rounded-xl bg-gradient-to-r from-indigo-600 to-violet-600 hover:from-indigo-500 hover:to-violet-500 text-white text-xs font-bold shadow-lg shadow-indigo-600/30 disabled:opacity-40 disabled:cursor-not-allowed inline-flex items-center gap-1.5 transition"
                  >
                    <CalendarPlus className="w-4 h-4" />
                    <span>
                      {activeDayIso && activeDayIso < todayStr
                        ? 'Ngày đã qua'
                        : activeDayIso === todayStr && scheduleTime < getCurrentHourMin()
                        ? 'Giờ đã qua'
                        : selectedVaultIds.length > 0
                        ? `Lên lịch (${selectedVaultIds.length} bài)`
                        : 'Lên lịch'}
                    </span>
                  </button>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Logs Modal Drawer (BeanTool Auto-Post Activity & Direct Post Links) */}
      {showLogsModal && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-sm animate-fadeIn"
          onClick={() => setShowLogsModal(false)}
        >
          <div
            className="glass-panel w-full max-w-4xl rounded-2xl border border-slate-700 bg-slate-950 p-6 shadow-2xl space-y-4 max-h-[88vh] flex flex-col"
            onClick={(e) => e.stopPropagation()}
          >
            {/* Modal Header */}
            <div className="flex flex-col gap-3 border-b border-slate-800 pb-3">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2.5">
                  <div className="w-8 h-8 rounded-lg bg-indigo-500/15 border border-indigo-500/30 flex items-center justify-center">
                    <Clipboard className="w-4 h-4 text-indigo-400" />
                  </div>
                  <div>
                    <h3 className="text-base font-bold text-white">Nhật Ký & Link Bài Đã Đăng (BeanTool Auto-Post)</h3>
                    <p className="text-xs text-slate-400">
                      Ghi lại quá trình tự động mở Chromium, cookie, upload ảnh/video và bắt link Facebook thật.
                    </p>
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    onClick={handleRefreshLogs}
                    className="p-2 rounded-xl bg-slate-900 border border-slate-700/80 hover:border-indigo-400 text-slate-300 hover:text-white transition"
                    title="Làm mới nhật ký"
                  >
                    <RefreshCw className="w-4 h-4" />
                  </button>
                  <button
                    onClick={() => setShowLogsModal(false)}
                    className="p-2 rounded-xl hover:bg-slate-800 text-slate-400 hover:text-white transition"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>
              </div>

              {/* Sub-tabs: Toàn bộ nhật ký vs Bài đã đăng thành công */}
              <div className="flex items-center gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => setLogsModalTab('all')}
                  className={`px-3 py-1.5 rounded-xl text-xs font-bold transition flex items-center gap-1.5 ${
                    logsModalTab === 'all'
                      ? 'bg-indigo-600 text-white shadow-md shadow-indigo-600/30'
                      : 'bg-slate-900 text-slate-400 hover:text-white border border-slate-800'
                  }`}
                >
                  <Clipboard className="w-3.5 h-3.5" />
                  <span>Toàn bộ nhật ký ({publishLogs.length})</span>
                </button>
                <button
                  type="button"
                  onClick={() => setLogsModalTab('posted')}
                  className={`px-3 py-1.5 rounded-xl text-xs font-bold transition flex items-center gap-1.5 ${
                    logsModalTab === 'posted'
                      ? 'bg-emerald-600 text-white shadow-md shadow-emerald-600/30'
                      : 'bg-slate-900 text-slate-400 hover:text-white border border-slate-800'
                  }`}
                >
                  <CheckCircle className="w-3.5 h-3.5 text-emerald-300" />
                  <span>Bài đã đăng thành công ({postedHistory.length})</span>
                </button>
              </div>
            </div>

            {/* Modal Body */}
            <div className="flex-1 overflow-y-auto space-y-2.5 pr-2 min-h-[350px] overflow-x-hidden">
              {logsModalTab === 'all' ? (
                publishLogs.length === 0 ? (
                  <div className="h-full flex flex-col items-center justify-center text-slate-500 py-12">
                    <Info className="w-8 h-8 text-slate-600 mb-2" />
                    <span>Chưa có nhật ký đăng bài nào.</span>
                    <span className="text-[11px] text-slate-600 mt-1">
                      Khi bạn bấm "Đăng ngay" hoặc lịch tự động chạy, log sẽ hiển thị tại đây.
                    </span>
                  </div>
                ) : (
                  publishLogs.map((lg, idx) => {
                    const isSuccess = lg.level === 'SUCCESS';
                    const isError = lg.level === 'ERROR';
                    const isWarn = lg.level === 'WARN';
                    const badgeColor = isSuccess
                      ? 'bg-emerald-500/20 text-emerald-300 border-emerald-500/40'
                      : isError
                      ? 'bg-rose-500/20 text-rose-300 border-rose-500/40'
                      : isWarn
                      ? 'bg-amber-500/20 text-amber-300 border-amber-500/40'
                      : 'bg-slate-800 text-slate-400 border-slate-700';

                    // Extract link URL if present
                    const linkMatch =
                      lg.link ||
                      (lg.message.match(/(https?:\/\/[^\s"<>]+)/)
                        ? lg.message.match(/(https?:\/\/[^\s"<>]+)/)![0].replace(/[),.;]$/, '')
                        : null);

                    return (
                      <div
                        key={idx}
                        className="p-3 rounded-xl bg-slate-900/80 border border-slate-800/80 flex items-start gap-2.5 hover:border-slate-700 transition w-full"
                      >
                        <span className="text-slate-500 shrink-0 text-[11px] font-mono pt-0.5">{lg.time}</span>
                        <span
                          className={`text-[10px] font-bold px-1.5 py-0.5 rounded-md border shrink-0 font-mono ${badgeColor}`}
                        >
                          {lg.level}
                        </span>
                        {lg.sch_id && (
                          <span className="text-[10px] font-mono text-indigo-400 bg-indigo-500/10 px-1 rounded shrink-0">
                            {lg.sch_id}
                          </span>
                        )}
                        <div
                          className={`flex-1 min-w-0 break-all leading-relaxed text-xs ${
                            isSuccess ? 'text-emerald-300 font-medium' : isError ? 'text-rose-300' : 'text-slate-300'
                          }`}
                        >
                          {lg.message}
                        </div>

                        {/* Direct action button to view post if link exists */}
                        {linkMatch && (
                          <div className="flex items-center gap-1.5 shrink-0 ml-2">
                            <a
                              href={linkMatch}
                              target="_blank"
                              rel="noreferrer"
                              className="px-2.5 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-[11px] flex items-center gap-1 shadow-sm shadow-emerald-600/30 transition hover:scale-105 active:scale-95 whitespace-nowrap shrink-0"
                              title="Mở bài viết trực tiếp trên Facebook"
                            >
                              <ExternalLink className="w-3 h-3 shrink-0" />
                              <span>Xem bài ↗</span>
                            </a>
                            <button
                              type="button"
                              onClick={() => {
                                navigator.clipboard.writeText(linkMatch);
                                showToast('Đã sao chép link bài viết Facebook!', 'success');
                              }}
                              className="p-1 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 hover:text-white transition shrink-0"
                              title="Sao chép link bài viết"
                            >
                              <Clipboard className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        )}
                      </div>
                    );
                  })
                )
              ) : (
                /* Tab 2: Danh sách bài đã đăng thành công kèm link xem */
                postedHistory.length === 0 ? (
                  <div className="h-full flex flex-col items-center justify-center text-slate-500 py-12">
                    <Info className="w-8 h-8 text-slate-600 mb-2" />
                    <span>Chưa có bài viết nào được đăng thành công.</span>
                    <span className="text-[11px] text-slate-600 mt-1">
                      Khi bài đăng thành công lên Facebook, danh sách kèm link xem trực tiếp sẽ xuất hiện ở đây.
                    </span>
                  </div>
                ) : (
                  postedHistory.map((item) => {
                    const acc = accounts.find((a) => a.id === item.account_id);
                    return (
                      <div
                        key={item.id}
                        className="p-3 rounded-xl bg-slate-900/90 border border-slate-800 flex items-center gap-3.5 hover:border-emerald-500/40 transition"
                      >
                        {item.item?.thumbnail ? (
                          <img
                            src={item.item.thumbnail}
                            alt=""
                            className="w-14 h-14 rounded-lg object-cover shrink-0 border border-slate-800"
                          />
                        ) : (
                          <div className="w-14 h-14 rounded-lg bg-slate-800 shrink-0 flex items-center justify-center border border-slate-700">
                            <FileX className="w-5 h-5 text-slate-500" />
                          </div>
                        )}

                        <div className="flex-1 min-w-0 space-y-1">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="text-xs font-bold text-white">
                              {acc ? acc.name : 'Nick FB'}
                            </span>
                            <span className="text-[10px] font-mono text-slate-400">
                              {item.date} {item.time}
                            </span>
                            {item.target_type === 'profile' ? (
                              <span className="text-[10px] px-1.5 py-0.5 rounded-md font-medium bg-blue-500/15 text-blue-300 flex items-center gap-1">
                                <User className="w-2.5 h-2.5" />
                                Profile
                              </span>
                            ) : (
                              <span className="text-[10px] px-1.5 py-0.5 rounded-md font-medium bg-purple-500/15 text-purple-300 flex items-center gap-1 max-w-[150px] truncate">
                                <Users className="w-2.5 h-2.5 shrink-0" />
                                <span className="truncate">
                                  {item.target_group_name || item.target_group_id || 'Nhóm FB'}
                                </span>
                              </span>
                            )}
                            <span className="text-[10px] px-1.5 py-0.5 rounded-md font-bold bg-emerald-500/15 text-emerald-300 border border-emerald-500/30 flex items-center gap-1">
                              <CheckCircle className="w-2.5 h-2.5 text-emerald-400" />
                              Đã đăng thành công
                            </span>
                          </div>

                          <p className="text-xs text-slate-300 line-clamp-1">{item.item?.caption || 'Bài viết kho'}</p>

                          {item.post_url && (
                            <p className="text-[11px] font-mono text-indigo-400 truncate max-w-md">
                              {item.post_url}
                            </p>
                          )}
                        </div>

                        {/* Action buttons */}
                        {item.post_url ? (
                          <div className="flex items-center gap-2 shrink-0">
                            <a
                              href={item.post_url}
                              target="_blank"
                              rel="noreferrer"
                              className="px-3.5 py-2 rounded-xl bg-gradient-to-r from-emerald-600 to-teal-600 hover:from-emerald-500 hover:to-teal-500 text-white font-bold text-xs flex items-center gap-1.5 shadow-md shadow-emerald-600/30 transition hover:scale-105 active:scale-95"
                              title="Mở bài viết trực tiếp trên Facebook"
                            >
                              <ExternalLink className="w-3.5 h-3.5" />
                              <span>Xem bài viết ↗</span>
                            </a>
                            <button
                              type="button"
                              onClick={() => {
                                navigator.clipboard.writeText(item.post_url!);
                                showToast('Đã sao chép link bài viết Facebook!', 'success');
                              }}
                              className="p-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 hover:text-white transition"
                              title="Sao chép link bài viết"
                            >
                              <Clipboard className="w-4 h-4" />
                            </button>
                          </div>
                        ) : (
                          <span className="text-xs text-slate-500 italic">Không có URL</span>
                        )}
                      </div>
                    );
                  })
                )
              )}
            </div>

            {/* Modal Footer */}
            <div className="flex items-center justify-between border-t border-slate-800 pt-3 text-xs text-slate-400">
              <span>Đang lưu trữ lịch sử và các bài đăng gần nhất</span>
              <button
                onClick={() => setShowLogsModal(false)}
                className="px-4 py-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-white font-semibold transition"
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
