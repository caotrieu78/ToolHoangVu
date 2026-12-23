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
  Play,
  ExternalLink,
  AlertTriangle,
  CheckCircle,
  Loader2,
  Power,
  Folder,
  Flag,
} from 'lucide-react';
import { api } from '../../services/api';
import { Account, ScheduleItem, VaultItem, Category, VaultDatesResponse, SavedGroup, Fanpage, PublishLogItem } from '../../types';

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
  const [publishTab, setPublishTab] = useState<'nick' | 'fanpage'>(() => {
    const params = new URLSearchParams(window.location.search);
    const urlMode = params.get('mode');
    if (urlMode === 'nick' || urlMode === 'fanpage') return urlMode;
    const saved = localStorage.getItem('publish_active_mode');
    if (saved === 'nick' || saved === 'fanpage') return saved;
    return 'nick';
  });
  const [accounts, setAccounts] = useState<Account[]>([]);
  const [selectedAccId, setSelectedAccId] = useState<string | null>(() => {
    return localStorage.getItem('publish_selected_acc_id') || null;
  });
  const [scheduleCounts, setScheduleCounts] = useState<Record<string, number>>({});
  const [allFanpages, setAllFanpages] = useState<Fanpage[]>([]);
  const [selectedFanpageId, setSelectedFanpageId] = useState<string | null>(() => {
    return localStorage.getItem('publish_selected_fanpage_id') || null;
  });
  const [pageScheduleCounts, setPageScheduleCounts] = useState<Record<string, number>>({});
  const [fanpageAccountTab, setFanpageAccountTab] = useState<string>(() => {
    return localStorage.getItem('publish_fanpage_account_tab') || '';
  });

  useEffect(() => {
    localStorage.setItem('publish_active_mode', publishTab);
    const url = new URL(window.location.href);
    if (url.pathname.replace(/^\/+|\/+$/g, '').toLowerCase() === 'publish') {
      if (url.searchParams.get('mode') !== publishTab) {
        url.searchParams.set('mode', publishTab);
        window.history.replaceState(window.history.state, '', `${url.pathname}${url.search}`);
      }
    }
  }, [publishTab]);

  useEffect(() => {
    if (selectedAccId) localStorage.setItem('publish_selected_acc_id', selectedAccId);
  }, [selectedAccId]);

  useEffect(() => {
    if (selectedFanpageId) localStorage.setItem('publish_selected_fanpage_id', selectedFanpageId);
  }, [selectedFanpageId]);

  useEffect(() => {
    if (fanpageAccountTab) localStorage.setItem('publish_fanpage_account_tab', fanpageAccountTab);
  }, [fanpageAccountTab]);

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
  const [allTargetSchedules, setAllTargetSchedules] = useState<ScheduleItem[]>([]);
  const [calendarTargetFilter, setCalendarTargetFilter] = useState<'all' | 'fanpage' | 'group' | 'profile'>('all');
  const [autoAvoidConflict, setAutoAvoidConflict] = useState<boolean>(true);
  const [staggeringDay, setStaggeringDay] = useState<boolean>(false);

  // Schedule Config Popup Modal (tick multiple destinations + stagger times)
  const [showScheduleConfigModal, setShowScheduleConfigModal] = useState<boolean>(false);
  const [cfgPostToFanpage, setCfgPostToFanpage] = useState<boolean>(true);
  const [cfgPostToProfile, setCfgPostToProfile] = useState<boolean>(false);
  const [cfgSelectedGroupIds, setCfgSelectedGroupIds] = useState<string[]>([]);
  const [destGapMinutes, setDestGapMinutes] = useState<number>(5);
  const [isSubmittingSchedule, setIsSubmittingSchedule] = useState<boolean>(false);

  const schedulesByDate = useMemo(() => {
    const map: Record<string, ScheduleItem[]> = {};
    schedules.forEach((s) => {
      if (!map[s.date]) map[s.date] = [];
      map[s.date].push(s);
    });
    return map;
  }, [schedules]);

  const calendarStats = useMemo(() => {
    let fanpage = 0;
    let group = 0;
    let profile = 0;
    schedules.forEach((s) => {
      if (s.target_type === 'fanpage') fanpage += 1;
      else if (s.target_type === 'profile') profile += 1;
      else group += 1;
    });
    return { all: schedules.length, fanpage, group, profile };
  }, [schedules]);

  const filteredCalendarSchedulesByDate = useMemo(() => {
    if (calendarTargetFilter === 'all') return schedulesByDate;
    const map: Record<string, ScheduleItem[]> = {};
    schedules.forEach((s) => {
      const kind = s.target_type === 'fanpage' ? 'fanpage' : s.target_type === 'profile' ? 'profile' : 'group';
      if (kind !== calendarTargetFilter) return;
      if (!map[s.date]) map[s.date] = [];
      map[s.date].push(s);
    });
    return map;
  }, [schedules, schedulesByDate, calendarTargetFilter]);

  // Modal Day Selection
  const [activeDayIso, setActiveDayIso] = useState<string | null>(null);
  const [daySchedules, setDaySchedules] = useState<ScheduleItem[]>([]);
  const [scheduledFilterTab, setScheduledFilterTab] = useState<string>('');
  const [vaultItems, setVaultItems] = useState<VaultItem[]>([]);
  const [pickerTotal, setPickerTotal] = useState<number>(0);
  const [pickerPage, setPickerPage] = useState<number>(1);
  const [pickerPageSize, setPickerPageSize] = useState<number>(20);
  const [pickerJumpInput, setPickerJumpInput] = useState<string>('');
  const [pickerLoading, setPickerLoading] = useState<boolean>(false);
  const pickerGridScrollRef = useRef<HTMLDivElement | null>(null);
  const pickerReqIdRef = useRef<number>(0);
  const [selectedVaultIds, setSelectedVaultIds] = useState<string[]>([]);
  const [intervalMinutes, setIntervalMinutes] = useState<number>(30);
  const [pickerSearch, setPickerSearch] = useState('');
  const [pickerCategories, setPickerCategories] = useState<string[]>([]);
  const pickerCategory = useMemo(
    () => (pickerCategories.length === 0 ? 'all' : pickerCategories.join(',')),
    [pickerCategories]
  );
  const [showCategoryFilterModal, setShowCategoryFilterModal] = useState<boolean>(false);
  const [categoryFilterSearch, setCategoryFilterSearch] = useState<string>('');
  const [pickerDate, setPickerDate] = useState('all');
  const [pickerMediaType, setPickerMediaType] = useState<'all' | 'photo' | 'video'>('all');
  const [pickerStatus, setPickerStatus] = useState<'all' | 'unscheduled' | 'scheduled'>('all');
  const [vaultDates, setVaultDates] = useState<VaultDatesResponse | null>(null);
  const [scheduleTime, setScheduleTime] = useState('08:00');

  // Target Destination / Facebook Group & Fanpage
  const [savedGroups, setSavedGroups] = useState<SavedGroup[]>([]);
  const [accountFanpages, setAccountFanpages] = useState<Fanpage[]>([]);
  const [targetType, setTargetType] = useState<'group' | 'fanpage' | 'profile'>('group');
  const [targetGroupId, setTargetGroupId] = useState<string>(() => {
    return localStorage.getItem('selected_group_publish') || '';
  });
  const [targetGroupName, setTargetGroupName] = useState<string>('');
  const [targetPageId, setTargetPageId] = useState<string>('');
  const [targetPageName, setTargetPageName] = useState<string>('');
  const [postAsPageId, setPostAsPageId] = useState<string>(''); // '' = Nick cá nhân, else page_id
  const [postAsPageName, setPostAsPageName] = useState<string>('');

  // Auto-sync targetPageId with accountFanpages
  useEffect(() => {
    if (accountFanpages.length > 0) {
      const match = accountFanpages.find((fp) => fp.page_id === targetPageId);
      if (match) {
        if (targetPageName !== match.name) setTargetPageName(match.name);
      } else {
        setTargetPageId(accountFanpages[0].page_id);
        setTargetPageName(accountFanpages[0].name);
      }
      if (postAsPageId && !accountFanpages.some((fp) => fp.page_id === postAsPageId)) {
        setPostAsPageId('');
        setPostAsPageName('');
      }
    } else {
      setTargetPageId('');
      setTargetPageName('');
      setPostAsPageId('');
      setPostAsPageName('');
    }
  }, [accountFanpages, targetPageId, targetPageName, postAsPageId]);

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
    if (publishTab === 'nick') {
      if (selectedAccId) {
        loadSchedules();
        loadAccountFanpages(selectedAccId);
      }
    } else {
      const fp = allFanpages.find((f) => f.id === selectedFanpageId);
      if (fp) {
        loadSchedules();
        if (fp.account_id) loadAccountFanpages(fp.account_id);
      } else {
        setSchedules([]);
      }
    }
  }, [publishTab, selectedAccId, selectedFanpageId, allFanpages, year, month]);

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (showCategoryFilterModal) {
          setShowCategoryFilterModal(false);
        } else if (showScheduleConfigModal) {
          setShowScheduleConfigModal(false);
        } else if (activeDayIso) {
          closeDayModal();
        }
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [activeDayIso, showScheduleConfigModal, showCategoryFilterModal]);

  const loadAccounts = async () => {
    try {
      const [accs, counts, fps, pageCounts] = await Promise.all([
        api.getAccounts(),
        api.getScheduleCounts(),
        api.getFanpages(),
        api.getSchedulePageCounts(),
      ]);
      // Assure created_at ascending (tạo trước nằm đầu)
      accs.sort((a, b) => (a.created_at || 0) - (b.created_at || 0));
      setAccounts(accs);
      setScheduleCounts(counts);
      setAllFanpages(fps);
      setPageScheduleCounts(pageCounts);

      if (!accs.find((a) => a.id === selectedAccId)) {
        setSelectedAccId(accs[0]?.id || null);
      }
      if (!fps.find((f) => f.id === selectedFanpageId)) {
        setSelectedFanpageId(fps[0]?.id || null);
      }
    } catch (e: any) {
      showToast(e.message, 'error');
    }
  };

  const loadSchedules = async () => {
    const monthStr = `${year}-${String(month + 1).padStart(2, '0')}`;
    try {
      if (publishTab === 'fanpage') {
        const fp = allFanpages.find((f) => f.id === selectedFanpageId);
        if (!fp) {
          setSchedules([]);
          setAllTargetSchedules([]);
          return;
        }
        const allList = await api.getSchedules(undefined, undefined, fp.page_id, 'fanpage');
        setAllTargetSchedules(allList);
        setSchedules(allList.filter((s) => (s.date || '').startsWith(monthStr)));
      } else {
        if (!selectedAccId) return;
        const allList = await api.getSchedules(selectedAccId, undefined, undefined, 'nick');
        setAllTargetSchedules(allList);
        setSchedules(allList.filter((s) => (s.date || '').startsWith(monthStr)));
      }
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

  const getFanpageAccountKey = (fp: Fanpage): string => {
    return fp.account_id || fp.account_uid || fp.account_name || 'unknown';
  };

  const fanpageAccountTabs = useMemo(() => {
    type AccTab = {
      key: string;
      label: string;
      uid?: string;
      pageCount: number;
      scheduledCount: number;
      order: number;
    };
    const accOrderMap = new Map<string, number>();
    accounts.forEach((a, idx) => {
      accOrderMap.set(a.id, idx);
      if (a.uid) accOrderMap.set(a.uid, idx);
    });

    const map = new Map<string, AccTab>();

    for (const fp of allFanpages) {
      const key = getFanpageAccountKey(fp);
      const cnt = pageScheduleCounts[fp.page_id] || 0;
      const existing = map.get(key);
      if (existing) {
        existing.pageCount += 1;
        existing.scheduledCount += cnt;
      } else {
        const matchedAcc = accounts.find(
          (a) => (fp.account_id && a.id === fp.account_id) || (fp.account_uid && a.uid === fp.account_uid)
        );
        const order =
          (fp.account_id && accOrderMap.has(fp.account_id) ? accOrderMap.get(fp.account_id)! : undefined) ??
          (fp.account_uid && accOrderMap.has(fp.account_uid) ? accOrderMap.get(fp.account_uid)! : 9999);
        map.set(key, {
          key,
          label: fp.account_name || matchedAcc?.name || fp.account_uid || 'Chưa rõ nick',
          uid: fp.account_uid || matchedAcc?.uid,
          pageCount: 1,
          scheduledCount: cnt,
          order,
        });
      }
    }

    return Array.from(map.values()).sort((a, b) => {
      if (a.order !== b.order) return a.order - b.order;
      return a.label.localeCompare(b.label, 'vi');
    });
  }, [allFanpages, accounts, pageScheduleCounts]);

  const effectiveFanpageAccountTab = useMemo(() => {
    if (fanpageAccountTabs.some((t) => t.key === fanpageAccountTab)) {
      return fanpageAccountTab;
    }
    const activeFp = allFanpages.find((f) => f.id === selectedFanpageId);
    if (activeFp) {
      const activeKey = getFanpageAccountKey(activeFp);
      if (fanpageAccountTabs.some((t) => t.key === activeKey)) {
        return activeKey;
      }
    }
    return fanpageAccountTabs[0]?.key || '';
  }, [fanpageAccountTabs, fanpageAccountTab, allFanpages, selectedFanpageId]);

  const visibleFanpages = useMemo(() => {
    if (!effectiveFanpageAccountTab) return allFanpages;
    return allFanpages.filter((fp) => getFanpageAccountKey(fp) === effectiveFanpageAccountTab);
  }, [allFanpages, effectiveFanpageAccountTab]);

  const handleSelectFanpageAccountTab = (tabKey: string) => {
    setFanpageAccountTab(tabKey);
    const matching = allFanpages.filter((fp) => getFanpageAccountKey(fp) === tabKey);
    if (matching.length > 0 && !matching.some((fp) => fp.id === selectedFanpageId)) {
      setSelectedFanpageId(matching[0].id);
    }
  };

  const timeToMinutes = (timeStr: string): number => {
    const [hStr, mStr] = (timeStr || '08:00').split(':');
    return (parseInt(hStr, 10) || 0) * 60 + (parseInt(mStr, 10) || 0);
  };

  const minutesToTime = (totalMinutes: number): string => {
    const wrapped = ((totalMinutes % (24 * 60)) + (24 * 60)) % (24 * 60);
    const h = Math.floor(wrapped / 60);
    const m = wrapped % 60;
    return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
  };

  const findConflictFreeTime = (
    baseTime: string,
    occupiedMinutes: number[],
    minGap: number = 3
  ): string => {
    let cand = timeToMinutes(baseTime);
    for (let guard = 0; guard < 480; guard++) {
      const hasConflict = occupiedMinutes.some((occ) => Math.abs(cand - occ) < minGap);
      if (!hasConflict) {
        return minutesToTime(cand);
      }
      cand = (cand + minGap) % (24 * 60);
    }
    return baseTime;
  };

  const countPendingConflicts = (list: ScheduleItem[], minGap: number = 3): number => {
    const pendingMins = list
      .filter((s) => s.status === 'pending')
      .map((s) => timeToMinutes(s.time))
      .sort((a, b) => a - b);
    let conflicts = 0;
    for (let i = 1; i < pendingMins.length; i++) {
      if (pendingMins[i] - pendingMins[i - 1] < minGap) {
        conflicts += 1;
      }
    }
    return conflicts;
  };

  const activeDaySchedules = useMemo(() => {
    return schedulesByDate[activeDayIso || ''] || [];
  }, [schedulesByDate, activeDayIso]);

  const getScheduleTargetKey = (s: ScheduleItem): string => {
    if (s.target_type === 'profile') return 'profile';
    if (s.target_type === 'fanpage') {
      return `fanpage:${s.target_page_id || s.target_page_name || 'default'}`;
    }
    return `group:${s.target_group_id || s.target_group_name || 'default'}`;
  };

  const scheduledTargetTabs = useMemo(() => {
    type TabEntry = {
      key: string;
      label: string;
      kind: 'profile' | 'fanpage' | 'group';
      count: number;
    };

    const map = new Map<string, TabEntry>();
    for (const s of activeDaySchedules) {
      const key = getScheduleTargetKey(s);
      const existing = map.get(key);
      if (existing) {
        existing.count += 1;
      } else if (s.target_type === 'profile') {
        map.set(key, { key, label: 'Trang cá nhân', kind: 'profile', count: 1 });
      } else if (s.target_type === 'fanpage') {
        map.set(key, {
          key,
          label: s.target_page_name || s.target_page_id || 'Fanpage',
          kind: 'fanpage',
          count: 1,
        });
      } else {
        map.set(key, {
          key,
          label: s.target_group_name || s.target_group_id || 'Nhóm FB',
          kind: 'group',
          count: 1,
        });
      }
    }

    const kindOrder: Record<TabEntry['kind'], number> = {
      profile: 1,
      fanpage: 2,
      group: 3,
    };

    return Array.from(map.values()).sort((a, b) => {
      if (kindOrder[a.kind] !== kindOrder[b.kind]) {
        return kindOrder[a.kind] - kindOrder[b.kind];
      }
      return a.label.localeCompare(b.label, 'vi');
    });
  }, [activeDaySchedules]);

  const effectiveScheduledTab = useMemo(() => {
    if (scheduledTargetTabs.some((t) => t.key === scheduledFilterTab)) {
      return scheduledFilterTab;
    }
    return scheduledTargetTabs[0]?.key || '';
  }, [scheduledTargetTabs, scheduledFilterTab]);

  const filteredDaySchedules = useMemo(() => {
    if (!effectiveScheduledTab) return activeDaySchedules;
    return activeDaySchedules.filter((s) => getScheduleTargetKey(s) === effectiveScheduledTab);
  }, [activeDaySchedules, effectiveScheduledTab]);

  const scheduledDatesByVaultId = useMemo(() => {
    const map = new Map<string, string[]>();
    for (const s of allTargetSchedules) {
      if (!s.vault_item_id || !s.date) continue;
      const arr = map.get(s.vault_item_id) || [];
      if (!arr.includes(s.date)) {
        arr.push(s.date);
        map.set(s.vault_item_id, arr);
      }
    }
    map.forEach((arr) => arr.sort());
    return map;
  }, [allTargetSchedules]);

  const scheduledIdSet = useMemo(() => {
    return new Set(scheduledDatesByVaultId.keys());
  }, [scheduledDatesByVaultId]);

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
    setPickerCategories([]);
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

  const loadAccountFanpages = async (accId: string) => {
    try {
      const list = await api.getFanpages({ account_id: accId });
      setAccountFanpages(list);
    } catch (e) {
      setAccountFanpages([]);
    }
  };

  const loadSavedGroups = async () => {
    try {
      const list = await api.getSavedGroups({ purpose: 'publish' });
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
    setShowScheduleConfigModal(false);
    setScheduledFilterTab('');
    setSelectedVaultIds([]);
    setIntervalMinutes(30);
    setPickerSearch('');
    setPickerCategories([]);
    setPickerDate('all');
    setPickerMediaType('all');
    setPickerStatus('all');
    setPickerPage(1);
    setPickerJumpInput('');
    setScheduleTime(getNextValidTime(iso));
    loadSavedGroups();
    if (publishTab === 'fanpage') {
      const fp = allFanpages.find((f) => f.id === selectedFanpageId);
      setCfgPostToFanpage(true);
      setCfgPostToProfile(false);
      if (fp) {
        setTargetType('fanpage');
        setTargetPageId(fp.page_id);
        setTargetPageName(fp.name);
        setPostAsPageId(fp.page_id);
        setPostAsPageName(fp.name);
        if (fp.account_id) loadAccountFanpages(fp.account_id);
      }
    } else {
      setCfgPostToFanpage(false);
      setCfgPostToProfile(false);
      if (targetGroupId) {
        setCfgSelectedGroupIds((prev) => (prev.length > 0 ? prev : [targetGroupId]));
      }
      setTargetType('group');
      setPostAsPageId('');
      setPostAsPageName('');
      if (selectedAccId) loadAccountFanpages(selectedAccId);
    }
    loadPickerVaultDates();
  };

  const closeDayModal = () => {
    setShowScheduleConfigModal(false);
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

  const activeFanpage = allFanpages.find((f) => f.id === selectedFanpageId) || null;
  const effectiveAccId =
    publishTab === 'fanpage'
      ? activeFanpage?.account_id || accounts.find((a) => a.uid === activeFanpage?.account_uid)?.id || selectedAccId
      : selectedAccId;

  // Quick 1-click schedule
  const handleQuickSchedule = async (vaultItemId: string) => {
    if (!effectiveAccId || !activeDayIso) return;
    if (targetType === 'group' && !targetGroupId) {
      showToast('Vui lòng chọn nhóm Facebook để đăng bài!', 'error');
      return;
    }
    if (targetType === 'fanpage' && !targetPageId) {
      showToast('Chưa có Fanpage nào trong nick này. Hãy vào Tài Khoản → Fanpage để thêm hoặc quét Fanpage!', 'error');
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
      let chosenTime = scheduleTime;
      if (autoAvoidConflict) {
        const occupied = activeDaySchedules.map((s) => timeToMinutes(s.time));
        chosenTime = findConflictFreeTime(scheduleTime, occupied, 3);
      }
      await api.createSchedules({
        account_id: effectiveAccId,
        date: activeDayIso,
        time: chosenTime,
        vault_item_ids: [vaultItemId],
        target_type: targetType,
        target_group_id: targetType === 'group' ? targetGroupId : undefined,
        target_group_name: targetType === 'group' ? targetGroupName : undefined,
        target_page_id: targetType === 'fanpage' ? targetPageId : undefined,
        target_page_name: targetType === 'fanpage' ? targetPageName : undefined,
        post_as_page_id:
          targetType === 'fanpage'
            ? targetPageId
            : targetType === 'group' && postAsPageId
              ? postAsPageId
              : undefined,
        post_as_page_name:
          targetType === 'fanpage'
            ? targetPageName
            : targetType === 'group' && postAsPageId
              ? postAsPageName
              : undefined,
      });
      const targetLabel =
        targetType === 'fanpage'
          ? `Fanpage ${targetPageName || targetPageId}`
          : targetType === 'group'
            ? `nhóm ${targetGroupName || targetGroupId}${postAsPageId ? ` (bằng Page ${postAsPageName || postAsPageId})` : ''}`
            : 'trang cá nhân';
      showToast(`Đã thêm vào lịch lúc ${scheduleTime} lên ${targetLabel}`, 'success');
      loadSchedules();
      loadAccounts();
    } catch (e: any) {
      showToast(e.message, 'error');
    }
  };

  const toggleCfgGroup = (groupId: string) => {
    setCfgSelectedGroupIds((prev) =>
      prev.includes(groupId) ? prev.filter((id) => id !== groupId) : [...prev, groupId]
    );
  };

  const multiSchedulePreview = useMemo(() => {
    type DestPlan = {
      key: string;
      kind: 'fanpage' | 'profile' | 'group';
      label: string;
      groupId?: string;
      groupName?: string;
      pageId?: string;
      pageName?: string;
      times: string[];
    };
    const dests: Omit<DestPlan, 'times'>[] = [];
    if (publishTab === 'fanpage') {
      if (cfgPostToFanpage && activeFanpage) {
        dests.push({
          key: `fanpage:${activeFanpage.page_id}`,
          kind: 'fanpage',
          label: `Fanpage: ${activeFanpage.name}`,
          pageId: activeFanpage.page_id,
          pageName: activeFanpage.name,
        });
      }
    } else {
      if (cfgPostToProfile) {
        dests.push({
          key: 'profile',
          kind: 'profile',
          label: 'Trang cá nhân (Profile)',
        });
      }
    }
    for (const gid of cfgSelectedGroupIds) {
      const g = savedGroups.find((sg) => sg.group_id === gid);
      if (g) {
        dests.push({
          key: `group:${g.group_id}`,
          kind: 'group',
          label: g.name,
          groupId: g.group_id,
          groupName: g.name,
          pageId: publishTab === 'fanpage' && activeFanpage ? activeFanpage.page_id : undefined,
          pageName: publishTab === 'fanpage' && activeFanpage ? activeFanpage.name : undefined,
        });
      }
    }

    const occupied = activeDaySchedules.map((s) => timeToMinutes(s.time));
    const minGap = Math.max(3, Math.min(destGapMinutes, 5));
    const plans: DestPlan[] = [];
    let shiftedAny = false;

    dests.forEach((d, dIdx) => {
      const times: string[] = [];
      for (let i = 0; i < selectedVaultIds.length; i++) {
        const rawTime = addMinutesToTime(scheduleTime, dIdx * destGapMinutes + i * intervalMinutes);
        let finalTime = rawTime;
        if (autoAvoidConflict) {
          finalTime = findConflictFreeTime(rawTime, occupied, minGap);
          if (finalTime !== rawTime) shiftedAny = true;
          occupied.push(timeToMinutes(finalTime));
        }
        times.push(finalTime);
      }
      plans.push({ ...d, times });
    });

    return {
      plans,
      totalSchedules: plans.reduce((acc, p) => acc + p.times.length, 0),
      shiftedAny,
    };
  }, [
    publishTab,
    cfgPostToFanpage,
    cfgPostToProfile,
    cfgSelectedGroupIds,
    activeFanpage,
    savedGroups,
    activeDaySchedules,
    selectedVaultIds,
    scheduleTime,
    intervalMinutes,
    destGapMinutes,
    autoAvoidConflict,
  ]);

  const handleConfirmMultiSchedule = async () => {
    if (!effectiveAccId || !activeDayIso || selectedVaultIds.length === 0 || isSubmittingSchedule) return;
    if (multiSchedulePreview.plans.length === 0) {
      showToast('Vui lòng tick chọn ít nhất 1 nơi đăng (Fanpage hoặc Nhóm)!', 'error');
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

    setIsSubmittingSchedule(true);
    try {
      for (const plan of multiSchedulePreview.plans) {
        const isPageTarget = plan.kind === 'fanpage';
        const isGroupTarget = plan.kind === 'group';
        const itemsPayload = selectedVaultIds.map((vid, idx) => ({
          vault_item_id: vid,
          time: plan.times[idx] || scheduleTime,
          target_type: plan.kind,
          target_group_id: isGroupTarget ? plan.groupId : undefined,
          target_group_name: isGroupTarget ? plan.groupName : undefined,
          target_page_id: isPageTarget ? plan.pageId : undefined,
          target_page_name: isPageTarget ? plan.pageName : undefined,
          post_as_page_id: plan.pageId,
          post_as_page_name: plan.pageName,
        }));
        await api.createSchedules({
          account_id: effectiveAccId,
          date: activeDayIso,
          target_type: plan.kind,
          target_group_id: isGroupTarget ? plan.groupId : undefined,
          target_group_name: isGroupTarget ? plan.groupName : undefined,
          target_page_id: isPageTarget ? plan.pageId : undefined,
          target_page_name: isPageTarget ? plan.pageName : undefined,
          post_as_page_id: plan.pageId,
          post_as_page_name: plan.pageName,
          items: itemsPayload,
        });
      }
      const shiftNote = multiSchedulePreview.shiftedAny ? ' (đã tự giãn tránh trùng giờ)' : '';
      showToast(
        `Đã lên lịch thành công ${multiSchedulePreview.totalSchedules} bài cho ${multiSchedulePreview.plans.length} nơi đăng${shiftNote}!`,
        'success'
      );
      setSelectedVaultIds([]);
      setShowScheduleConfigModal(false);
      loadSchedules();
      loadAccounts();
    } catch (e: any) {
      showToast(e.message || 'Lỗi khi lên lịch đăng bài', 'error');
    } finally {
      setIsSubmittingSchedule(false);
    }
  };

  // Multi schedule with staggered intervals and target group / fanpage
  const handleBatchSchedule = async () => {
    if (!effectiveAccId || !activeDayIso || selectedVaultIds.length === 0) return;
    if (targetType === 'group' && !targetGroupId) {
      showToast('Vui lòng chọn nhóm Facebook để đăng bài!', 'error');
      return;
    }
    if (targetType === 'fanpage' && !targetPageId) {
      showToast('Chưa có Fanpage nào trong nick này. Hãy vào Tài Khoản → Fanpage để thêm hoặc quét Fanpage!', 'error');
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
      const resolvedPostAsId =
        targetType === 'fanpage'
          ? targetPageId
          : targetType === 'group' && postAsPageId
            ? postAsPageId
            : undefined;
      const resolvedPostAsName =
        targetType === 'fanpage'
          ? targetPageName
          : targetType === 'group' && postAsPageId
            ? postAsPageName
            : undefined;

      const occupied = activeDaySchedules.map((s) => timeToMinutes(s.time));
      let shiftedAny = false;
      const itemsPayload = selectedVaultIds.map((id, index) => {
        const rawTime = addMinutesToTime(scheduleTime, index * intervalMinutes);
        let finalTime = rawTime;
        if (autoAvoidConflict) {
          finalTime = findConflictFreeTime(rawTime, occupied, 3);
          if (finalTime !== rawTime) shiftedAny = true;
          occupied.push(timeToMinutes(finalTime));
        }
        return {
          vault_item_id: id,
          time: finalTime,
          target_type: targetType,
          target_group_id: targetType === 'group' ? targetGroupId : undefined,
          target_group_name: targetType === 'group' ? targetGroupName : undefined,
          target_page_id: targetType === 'fanpage' ? targetPageId : undefined,
          target_page_name: targetType === 'fanpage' ? targetPageName : undefined,
          post_as_page_id: resolvedPostAsId,
          post_as_page_name: resolvedPostAsName,
        };
      });
      await api.createSchedules({
        account_id: effectiveAccId,
        date: activeDayIso,
        target_type: targetType,
        target_group_id: targetType === 'group' ? targetGroupId : undefined,
        target_group_name: targetType === 'group' ? targetGroupName : undefined,
        target_page_id: targetType === 'fanpage' ? targetPageId : undefined,
        target_page_name: targetType === 'fanpage' ? targetPageName : undefined,
        post_as_page_id: resolvedPostAsId,
        post_as_page_name: resolvedPostAsName,
        items: itemsPayload,
      });
      const firstTime = itemsPayload[0]?.time || scheduleTime;
      const lastTime = itemsPayload[itemsPayload.length - 1]?.time || scheduleTime;
      const targetLabel =
        targetType === 'fanpage'
          ? `Fanpage ${targetPageName || targetPageId}`
          : targetType === 'group'
            ? `nhóm ${targetGroupName || targetGroupId}${postAsPageId ? ` (bằng Page ${postAsPageName || postAsPageId})` : ''}`
            : 'trang cá nhân';
      const shiftNote = shiftedAny ? ' (đã tự giãn tránh trùng giờ)' : '';
      showToast(
        selectedVaultIds.length === 1
          ? `Đã lên lịch 1 bài lúc ${firstTime} lên ${targetLabel}${shiftNote}!`
          : `Đã lên lịch ${selectedVaultIds.length} bài (${firstTime} → ${lastTime}) lên ${targetLabel}${shiftNote}!`,
        'success'
      );
      setSelectedVaultIds([]);
      loadSchedules();
      loadAccounts();
    } catch (e: any) {
      showToast(e.message, 'error');
    }
  };

  const handleStaggerDayConflicts = async () => {
    if (!activeDayIso || staggeringDay) return;
    const pending = activeDaySchedules
      .filter((s) => s.status === 'pending')
      .slice()
      .sort((a, b) => {
        const diff = timeToMinutes(a.time) - timeToMinutes(b.time);
        if (diff !== 0) return diff;
        const typeOrd = (s: ScheduleItem) => (s.target_type === 'fanpage' ? 0 : s.target_type === 'profile' ? 1 : 2);
        if (typeOrd(a) !== typeOrd(b)) return typeOrd(a) - typeOrd(b);
        return (a.target_group_name || '').localeCompare(b.target_group_name || '', 'vi');
      });

    if (pending.length < 2) return;
    setStaggeringDay(true);
    try {
      const used: number[] = [];
      const updates: { id: string; time: string }[] = [];
      for (const s of pending) {
        const origMin = timeToMinutes(s.time);
        const safeTime = findConflictFreeTime(s.time, used, 3);
        const safeMin = timeToMinutes(safeTime);
        used.push(safeMin);
        if (safeMin !== origMin) {
          updates.push({ id: s.id, time: safeTime });
        }
      }
      if (updates.length === 0) {
        showToast('Không có bài nào bị trùng giờ!', 'info');
        return;
      }
      for (const u of updates) {
        await api.updateSchedule(u.id, { time: u.time });
      }
      showToast(`Đã tự động giãn lệch ${updates.length} bài trùng giờ (cách nhau tối thiểu 3 phút)!`, 'success');
      loadSchedules();
    } catch (e: any) {
      showToast(e.message || 'Lỗi khi giãn giờ trùng', 'error');
    } finally {
      setStaggeringDay(false);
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
      {/* Main Top Switcher: 2 Tabs (Nick Facebook vs Fanpage) */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2 p-1.5 rounded-2xl bg-slate-900/90 border border-slate-800 w-fit backdrop-blur-md shadow-lg">
          <button
            type="button"
            onClick={() => setPublishTab('nick')}
            className={`flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-bold transition-all cursor-pointer ${publishTab === 'nick'
              ? 'bg-gradient-to-r from-indigo-600 to-violet-600 text-white shadow-md shadow-indigo-600/30'
              : 'text-slate-400 hover:text-white hover:bg-slate-800/60'
              }`}
          >
            <User className="w-4 h-4" />
            <span>Nick Facebook</span>
            <span
              className={`text-[10px] px-1.5 py-0.5 rounded-full font-mono ${publishTab === 'nick' ? 'bg-white/20 text-white' : 'bg-slate-800 text-slate-400'
                }`}
            >
              {accounts.length}
            </span>
          </button>

          <button
            type="button"
            onClick={() => setPublishTab('fanpage')}
            className={`flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-bold transition-all cursor-pointer ${publishTab === 'fanpage'
              ? 'bg-gradient-to-r from-amber-500 to-orange-600 text-white shadow-md shadow-amber-600/30'
              : 'text-slate-400 hover:text-white hover:bg-slate-800/60'
              }`}
          >
            <Flag className="w-4 h-4" />
            <span>Fanpage</span>
            <span
              className={`text-[10px] px-1.5 py-0.5 rounded-full font-mono ${publishTab === 'fanpage' ? 'bg-white/20 text-white' : 'bg-slate-800 text-slate-400'
                }`}
            >
              {allFanpages.length}
            </span>
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {/* Manage Fanpages shortcut (in Fanpage tab) */}
          {publishTab === 'fanpage' && (
            <button
              type="button"
              onClick={onOpenAccounts}
              className="px-3 py-1.5 rounded-xl bg-amber-500/15 hover:bg-amber-500/25 border border-amber-500/40 text-amber-200 hover:text-white text-xs font-semibold flex items-center gap-1.5 transition cursor-pointer"
              title="Mở Tài Khoản → Fanpage để quét hoặc thêm Fanpage mới"
            >
              <Flag className="w-3.5 h-3.5 text-amber-400" />
              <span>Quản lý / Quét Fanpage</span>
            </button>
          )}

          {/* Auto publish toggle */}
          <button
            onClick={handleToggleAutoPublish}
            className={`px-3 py-1.5 rounded-xl border text-xs font-semibold flex items-center gap-1.5 transition cursor-pointer ${autoPublishEnabled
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
              className={`w-3.5 h-3.5 ${autoPublishEnabled ? 'text-emerald-400 animate-pulse' : 'text-slate-500'
                }`}
            />
            <span>
              Tự động đăng: <b>{autoPublishEnabled ? 'BẬT' : 'TẮT'}</b>
            </span>
          </button>

          {/* Logs button */}
          <button
            onClick={handleOpenLogsModal}
            className="px-3 py-1.5 rounded-xl bg-slate-900 border border-slate-700/80 hover:border-indigo-400 text-slate-300 hover:text-white text-xs font-semibold flex items-center gap-1.5 transition cursor-pointer"
            title="Xem lịch sử và nhật ký đăng bài BeanTool"
          >
            <Clipboard className="w-3.5 h-3.5 text-indigo-400" />
            <span>Nhật ký đăng</span>
          </button>

          {/* Reload accounts & fanpages */}
          <button
            onClick={() => {
              loadAccounts();
              loadSchedules();
            }}
            className="p-2 rounded-xl bg-slate-900 border border-slate-700/80 hover:border-indigo-400 text-slate-300 hover:text-white transition cursor-pointer"
            title="Tải lại danh sách nick & Fanpage"
          >
            <RefreshCw className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* Selector Panel: Nick OR Fanpage */}
      {publishTab === 'nick' ? (
        <div className="glass-panel rounded-2xl p-5 border border-slate-800 space-y-3">
          <div className="flex items-center gap-2">
            <CalendarDays className="w-4 h-4 text-indigo-400" />
            <span className="text-xs font-bold text-white uppercase tracking-wider">Chọn Nick Đăng:</span>
          </div>

          <div className="flex items-center gap-2 overflow-x-auto no-scrollbar pb-0.5">
            {accounts.map((acc) => {
              const isSelected = acc.id === selectedAccId;
              const dotColor =
                acc.status === 'Live' ? 'bg-emerald-400' : acc.status === 'Die' ? 'bg-rose-500' : 'bg-slate-500';
              const initial = (acc.name || '?').trim().charAt(0).toUpperCase();
              const cnt = scheduleCounts[acc.id] || 0;

              return (
                <button
                  key={acc.id}
                  type="button"
                  onClick={() => setSelectedAccId(acc.id)}
                  className={`shrink-0 flex items-center gap-2.5 pl-2 pr-3.5 py-2 rounded-xl border transition text-left cursor-pointer select-none ${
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
                      className={`ml-1 text-[11px] px-2 py-0.5 rounded-lg font-mono font-bold ${
                        isSelected ? 'bg-black/30 text-white' : 'bg-emerald-500/15 text-emerald-300'
                      }`}
                      title="Bài chờ đăng"
                    >
                      {cnt}
                    </span>
                  )}
                </button>
              );
            })}
          </div>
        </div>
      ) : (
        <div className="glass-panel rounded-2xl p-5 border border-slate-800 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Flag className="w-4 h-4 text-amber-400" />
              <span className="text-xs font-bold text-white uppercase tracking-wider">Chọn Fanpage Đăng:</span>
              <span className="text-[11px] text-slate-500 hidden sm:inline">
                (Hỗ trợ đăng trực tiếp lên Fanpage hoặc dùng Fanpage đăng vào Nhóm)
              </span>
            </div>
          </div>

          {allFanpages.length === 0 ? (
            <div className="rounded-xl border border-dashed border-slate-700/80 p-5 flex flex-col sm:flex-row items-center justify-between gap-3 bg-slate-950/40">
                  <div className="text-xs text-slate-400">
                Chưa có Fanpage nào. Hãy vào <b className="text-amber-300">Tài Khoản → Fanpage</b> để bấm <b>Quét Fanpage</b> từ nick hoặc thêm Page ID thủ công.
              </div>
              <button
                type="button"
                onClick={onOpenAccounts}
                className="px-4 py-2 rounded-xl bg-amber-600 hover:bg-amber-500 text-white text-xs font-bold transition flex items-center gap-1.5 shrink-0 cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Thêm / Quét Fanpage</span>
              </button>
            </div>
          ) : (
            <div className="space-y-3">
              {/* Nick Tabs to filter Fanpages by Account */}
              <div className="flex items-center gap-1.5 flex-wrap pb-2 border-b border-slate-800/80">
                {fanpageAccountTabs.map((tab) => {
                  const isActive = effectiveFanpageAccountTab === tab.key;
                  return (
                    <button
                      key={tab.key}
                      type="button"
                      onClick={() => handleSelectFanpageAccountTab(tab.key)}
                      title={tab.uid ? `${tab.label} (${tab.uid}) — ${tab.pageCount} Fanpage` : `${tab.label} — ${tab.pageCount} Fanpage`}
                      className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-semibold border transition cursor-pointer select-none ${
                        isActive
                          ? 'bg-amber-500/20 text-amber-200 border-amber-400/70 shadow-sm shadow-amber-500/20'
                          : 'bg-slate-900/80 text-slate-400 border-slate-800 hover:border-slate-700 hover:text-slate-200'
                      }`}
                    >
                      <User className="w-3.5 h-3.5 shrink-0" />
                      <span className="whitespace-nowrap">{tab.label}</span>
                      <span
                        className={`text-[10px] font-mono px-1.5 py-0.5 rounded-md ${
                          isActive ? 'bg-black/25 text-current' : 'bg-slate-800 text-slate-400'
                        }`}
                      >
                        {tab.pageCount} page
                      </span>
                      {tab.scheduledCount > 0 && (
                        <span
                          className={`text-[10px] font-mono font-bold px-1.5 py-0.5 rounded-md ${
                            isActive
                              ? 'bg-emerald-500/30 text-emerald-200 border border-emerald-400/40'
                              : 'bg-emerald-500/15 text-emerald-300'
                          }`}
                          title={`Tổng ${tab.scheduledCount} bài chờ đăng của các Fanpage thuộc ${tab.label}`}
                        >
                          {tab.scheduledCount}
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>

              <div className="flex items-center gap-2 overflow-x-auto no-scrollbar pb-0.5">
                {visibleFanpages.map((fp) => {
                const isSelected = fp.id === selectedFanpageId;
                const initial = (fp.name || 'P').trim().charAt(0).toUpperCase();
                const cnt = pageScheduleCounts[fp.page_id] || 0;

                return (
                  <button
                    key={fp.id}
                    type="button"
                    onClick={() => setSelectedFanpageId(fp.id)}
                    className={`shrink-0 flex items-center gap-2.5 pl-2 pr-3.5 py-2 rounded-xl border transition text-left cursor-pointer select-none ${isSelected
                      ? 'bg-gradient-to-r from-amber-500 to-orange-600 border-amber-300 text-white shadow-md shadow-amber-600/30'
                      : 'bg-slate-900 border-slate-700/80 text-slate-300 hover:border-amber-400 hover:text-white'
                      }`}
                  >
                    {fp.avatar ? (
                      <img
                        src={fp.avatar}
                        alt=""
                        className="w-8 h-8 rounded-lg object-cover shrink-0 border border-white/20"
                      />
                    ) : (
                      <span
                        className={`w-8 h-8 rounded-lg flex items-center justify-center font-bold text-sm shrink-0 ${isSelected ? 'bg-white/20' : 'bg-amber-500/15 text-amber-400'
                          }`}
                      >
                        {initial}
                      </span>
                    )}
                    <span className="flex flex-col leading-tight">
                      <span className="text-sm font-bold whitespace-nowrap">{fp.name}</span>
                      <span
                        className={`text-[10px] font-mono ${isSelected ? 'text-amber-100' : 'text-slate-500'}`}
                      >
                        {fp.page_id} • Nick: {fp.account_name}
                      </span>
                    </span>
                    {cnt > 0 && (
                      <span
                        className={`ml-1 text-[11px] px-2 py-0.5 rounded-lg font-mono font-bold ${isSelected ? 'bg-black/30 text-white' : 'bg-emerald-500/15 text-emerald-300'
                          }`}
                        title="Bài chờ đăng của Fanpage này"
                      >
                        {cnt}
                      </span>
                    )}
                  </button>
                );
              })}

              <button
                type="button"
                onClick={onOpenAccounts}
                className="shrink-0 flex items-center gap-1.5 px-3.5 py-2.5 rounded-xl border border-dashed border-slate-700 hover:border-amber-400 bg-slate-900/50 hover:bg-amber-500/10 text-slate-400 hover:text-amber-200 text-xs font-semibold transition cursor-pointer"
              >
                <Plus className="w-4 h-4 text-amber-400" />
                <span>Thêm / Quét Page</span>
              </button>
              </div>
            </div>
          )}
        </div>
      )}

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

          {/* Quick Filter: All vs Page vs Group */}
          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={() => setCalendarTargetFilter('all')}
              className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold border transition cursor-pointer flex items-center gap-1 ${
                calendarTargetFilter === 'all'
                  ? 'bg-indigo-600 text-white border-indigo-400 shadow-sm'
                  : 'bg-slate-900/80 text-slate-400 border-slate-800 hover:text-white hover:border-slate-700'
              }`}
            >
              <Layers className="w-3 h-3" />
              <span>Tất cả</span>
              <span className="font-mono text-[10px] opacity-80">({calendarStats.all})</span>
            </button>
            {publishTab === 'fanpage' && (
              <button
                type="button"
                onClick={() => setCalendarTargetFilter('fanpage')}
                className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold border transition cursor-pointer flex items-center gap-1 ${
                  calendarTargetFilter === 'fanpage'
                    ? 'bg-amber-500/25 text-amber-200 border-amber-400/70 shadow-sm'
                    : 'bg-slate-900/80 text-slate-400 border-slate-800 hover:text-amber-200 hover:border-amber-500/40'
                }`}
              >
                <Flag className="w-3 h-3" />
                <span>Lên Page</span>
                <span className="font-mono text-[10px] opacity-80">({calendarStats.fanpage})</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => setCalendarTargetFilter('group')}
              className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold border transition cursor-pointer flex items-center gap-1 ${
                calendarTargetFilter === 'group'
                  ? 'bg-purple-500/25 text-purple-200 border-purple-400/70 shadow-sm'
                  : 'bg-slate-900/80 text-slate-400 border-slate-800 hover:text-purple-200 hover:border-purple-500/40'
              }`}
            >
              <Users className="w-3 h-3" />
              <span>Vào Nhóm</span>
              <span className="font-mono text-[10px] opacity-80">({calendarStats.group})</span>
            </button>
            {publishTab === 'nick' && calendarStats.profile > 0 && (
              <button
                type="button"
                onClick={() => setCalendarTargetFilter('profile')}
                className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold border transition cursor-pointer flex items-center gap-1 ${
                  calendarTargetFilter === 'profile'
                    ? 'bg-blue-500/25 text-blue-200 border-blue-400/70 shadow-sm'
                    : 'bg-slate-900/80 text-slate-400 border-slate-800 hover:text-blue-200 hover:border-blue-500/40'
                }`}
              >
                <User className="w-3 h-3" />
                <span>Profile</span>
                <span className="font-mono text-[10px] opacity-80">({calendarStats.profile})</span>
              </button>
            )}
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
            const allDayList = schedulesByDate[iso] || [];
            const list = filteredCalendarSchedulesByDate[iso] || [];
            const dayConflicts = countPendingConflicts(allDayList, 3);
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
                className={`group min-h-[120px] rounded-xl border p-2 flex flex-col gap-1.5 cursor-pointer transition select-none ${isToday
                  ? 'bg-indigo-500/10 border-indigo-500/50 shadow-sm'
                  : list.length > 0
                    ? 'bg-slate-900/70 border-emerald-500/25 hover:border-emerald-400/60'
                    : 'bg-slate-900/50 border-slate-800 hover:border-indigo-500/50 hover:bg-slate-900/80'
                  } ${isPast ? 'opacity-70' : ''}`}
              >
                {/* Day Header */}
                <div className="flex items-center justify-between">
                  <span
                    className={`text-xs font-bold ${isToday
                      ? 'w-6 h-6 rounded-lg bg-indigo-600 text-white flex items-center justify-center shadow-sm'
                      : 'text-slate-300'
                      }`}
                  >
                    {dayNum}
                  </span>
                  {list.length > 0 ? (
                    <div className="flex items-center gap-1">
                      {dayConflicts > 0 && (
                        <span
                          className="text-[10px] font-bold px-1 py-0.5 rounded-md bg-amber-500/20 text-amber-300 border border-amber-500/40 flex items-center"
                          title={`Có ${dayConflicts} bài chờ đăng trùng giờ — bấm vào ngày để giãn giờ 1-click`}
                        >
                          <AlertTriangle className="w-2.5 h-2.5" />
                        </span>
                      )}
                      <span className="text-[10px] font-bold font-mono px-1.5 py-0.5 rounded-md bg-emerald-500/20 text-emerald-300 border border-emerald-500/40">
                        {list.length} bài
                      </span>
                    </div>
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
                          title={`${s.time} • ${s.target_type === 'fanpage' ? `Page: ${s.target_page_name || 'Fanpage'}` : s.target_type === 'profile' ? 'Trang cá nhân' : `Nhóm: ${s.target_group_name || s.target_group_id || 'Group'}`} • ${s.item?.caption || 'Bài viết'}`}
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
                          {s.target_type === 'fanpage' ? (
                            <Flag className="w-2.5 h-2.5 text-amber-400 shrink-0" />
                          ) : s.target_type === 'profile' ? (
                            <User className="w-2.5 h-2.5 text-blue-400 shrink-0" />
                          ) : (
                            <Users className="w-2.5 h-2.5 text-purple-400 shrink-0" />
                          )}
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
                  {publishTab === 'fanpage' && activeFanpage ? (
                    <>
                      <span>Fanpage lên lịch:</span>
                      <b className="text-amber-300">{activeFanpage.name}</b>
                      <span className="font-mono text-slate-500 text-[11px]">
                        ({activeFanpage.page_id} • Nick: {activeFanpage.account_name})
                      </span>
                    </>
                  ) : (
                    <>
                      <span>Tài khoản lên lịch:</span>
                      <b className="text-indigo-300">{activeAcc?.name || 'Chưa chọn'}</b>
                      <span className="font-mono text-slate-500 text-[11px]">({activeAcc?.uid})</span>
                    </>
                  )}
                  <span className="text-slate-600">•</span>
                  <span>Nơi đăng:</span>
                  {targetType === 'group' ? (
                    <span className="inline-flex items-center gap-1 font-semibold text-purple-300 bg-purple-500/15 border border-purple-500/30 px-2 py-0.5 rounded-md text-[11px]">
                      <Users className="w-3 h-3 text-purple-400" />
                      {targetGroupName || (savedGroups.find((g) => g.group_id === targetGroupId)?.name) || 'Nhóm FB'}
                      {targetGroupId && (
                        <span className="font-mono text-purple-400/90 text-[10px]">({targetGroupId})</span>
                      )}
                      {postAsPageId && (
                        <span className="ml-1 px-1.5 py-0.2 rounded bg-amber-500/20 text-amber-300 border border-amber-500/30 text-[10px]">
                          bằng Page: {postAsPageName || postAsPageId}
                        </span>
                      )}
                    </span>
                  ) : targetType === 'fanpage' ? (
                    <span className="inline-flex items-center gap-1 font-semibold text-amber-300 bg-amber-500/15 border border-amber-500/30 px-2 py-0.5 rounded-md text-[11px]">
                      <Flag className="w-3 h-3 text-amber-400" />
                      Fanpage: {targetPageName || targetPageId || 'Chưa chọn'}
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
                      {scheduledTargetTabs.length > 1
                        ? `${filteredDaySchedules.length}/${activeDaySchedules.length} bài`
                        : `${activeDaySchedules.length} bài`}
                    </span>
                  </div>
                  <div className="flex items-center gap-1.5">
                    {(() => {
                      const conflictCnt = countPendingConflicts(activeDaySchedules, 3);
                      if (conflictCnt === 0) return null;
                      return (
                        <button
                          type="button"
                          onClick={handleStaggerDayConflicts}
                          disabled={staggeringDay}
                          className="text-[10px] px-2 py-0.5 rounded-md font-semibold bg-amber-500/20 hover:bg-amber-500 text-amber-200 hover:text-white border border-amber-500/50 transition cursor-pointer flex items-center gap-1 disabled:opacity-50"
                          title="Tự động giãn cách các bài chờ đăng bị trùng/sát giờ tối thiểu 3 phút"
                        >
                          <Clock className="w-2.5 h-2.5" />
                          <span>{staggeringDay ? 'Đang giãn...' : `Giãn giờ trùng (${conflictCnt})`}</span>
                        </button>
                      );
                    })()}
                  {targetType === 'group' && targetGroupId && (
                    (() => {
                      const mismatched = activeDaySchedules.filter(
                        (s) =>
                          s.status === 'pending' &&
                          s.target_type === 'group' &&
                          s.target_group_id !== targetGroupId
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
                                  post_as_page_id: publishTab === 'fanpage' && activeFanpage ? activeFanpage.page_id : m.post_as_page_id,
                                  post_as_page_name: publishTab === 'fanpage' && activeFanpage ? activeFanpage.name : m.post_as_page_name,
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
                </div>

                {/* Filter Tabs by Destination (Page / Profile / Each Group) */}
                {activeDaySchedules.length > 0 && (
                  <div className="flex flex-wrap gap-1.5 shrink-0 max-h-[88px] overflow-y-auto pr-0.5">
                    {scheduledTargetTabs.map((tab) => {
                      const isActive = effectiveScheduledTab === tab.key;
                      const activeClass =
                        tab.kind === 'fanpage'
                          ? 'bg-amber-500/25 text-amber-200 border-amber-400/60 shadow-sm shadow-amber-500/20'
                          : tab.kind === 'profile'
                            ? 'bg-blue-500/25 text-blue-200 border-blue-400/60 shadow-sm shadow-blue-500/20'
                            : tab.kind === 'group'
                              ? 'bg-purple-500/25 text-purple-200 border-purple-400/60 shadow-sm shadow-purple-500/20'
                              : 'bg-indigo-600 text-white border-indigo-500 shadow-sm shadow-indigo-600/30';
                      const inactiveClass =
                        'bg-slate-900/80 text-slate-400 border-slate-800 hover:border-slate-700 hover:text-slate-200';
                      return (
                        <button
                          key={tab.key}
                          type="button"
                          onClick={() => setScheduledFilterTab(tab.key)}
                          title={`${tab.label} (${tab.count} bài)`}
                          className={`inline-flex items-center gap-1 px-2 py-1 rounded-lg text-[11px] font-semibold border transition cursor-pointer ${
                            isActive ? activeClass : inactiveClass
                          }`}
                        >
                          {tab.kind === 'fanpage' ? (
                            <Flag className="w-3 h-3 shrink-0" />
                          ) : tab.kind === 'profile' ? (
                            <User className="w-3 h-3 shrink-0" />
                          ) : tab.kind === 'group' ? (
                            <Users className="w-3 h-3 shrink-0" />
                          ) : (
                            <Layers className="w-3 h-3 shrink-0" />
                          )}
                          <span className="truncate max-w-[125px]">{tab.label}</span>
                          <span
                            className={`text-[10px] font-mono px-1 rounded ${
                              isActive ? 'bg-black/25 text-current' : 'bg-slate-800 text-slate-400'
                            }`}
                          >
                            {tab.count}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                )}

                <div className="flex-1 overflow-y-auto space-y-2 pr-1 min-h-0">
                  {filteredDaySchedules.length === 0 ? (
                    <div className="rounded-xl border border-dashed border-slate-700 p-6 text-center text-xs text-slate-500">
                      Chưa có bài nào.
                      <br />
                      Chọn bài ở bên cạnh để lên lịch.
                    </div>
                  ) : (
                    filteredDaySchedules.map((s) => (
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
                            ) : s.target_type === 'fanpage' ? (
                              <span
                                className="text-[10px] px-1.5 py-0.5 rounded-md font-medium bg-amber-500/15 text-amber-300 flex items-center gap-1 max-w-[140px] truncate border border-amber-500/25"
                                title={`Đăng lên Fanpage: ${s.target_page_name || s.target_page_id || 'Fanpage'}`}
                              >
                                <Flag className="w-2.5 h-2.5 shrink-0" />
                                <span className="truncate">{s.target_page_name || s.target_page_id || 'Fanpage'}</span>
                              </span>
                            ) : (
                              <>
                                <span
                                  className="text-[10px] px-1.5 py-0.5 rounded-md font-medium bg-purple-500/15 text-purple-300 flex items-center gap-1 max-w-[130px] truncate"
                                  title={`Đăng lên nhóm: ${s.target_group_name || s.target_group_id || 'Nhóm FB'}`}
                                >
                                  <Users className="w-2.5 h-2.5 shrink-0" />
                                  <span className="truncate">{s.target_group_name || s.target_group_id || 'Nhóm'}</span>
                                </span>
                                {s.post_as_page_id && (
                                  <span
                                    className="text-[10px] px-1.5 py-0.5 rounded-md font-medium bg-amber-500/15 text-amber-300 flex items-center gap-1 max-w-[115px] truncate border border-amber-500/25"
                                    title={`Dùng Fanpage '${s.post_as_page_name || s.post_as_page_id}' để đăng vào nhóm`}
                                  >
                                    <Flag className="w-2.5 h-2.5 shrink-0" />
                                    <span className="truncate">{s.post_as_page_name || s.post_as_page_id}</span>
                                  </span>
                                )}
                              </>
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

                  {/* Filter by Category -> Opens Multi-Select Popup Modal */}
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() => {
                        setCategoryFilterSearch('');
                        setShowCategoryFilterModal(true);
                      }}
                      className={`flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-medium border transition cursor-pointer ${
                        pickerCategories.length > 0
                          ? 'bg-violet-500/20 border-violet-400/70 text-violet-200 shadow-sm'
                          : 'bg-slate-900 border-slate-700/80 text-slate-200 hover:border-violet-400/60'
                      }`}
                      title="Mở popup chọn lọc 1 hoặc nhiều nhóm"
                    >
                      <Tag className="w-3.5 h-3.5 text-violet-400 shrink-0" />
                      <span className="max-w-[150px] truncate">
                        {pickerCategories.length === 0
                          ? 'Tất cả nhóm'
                          : pickerCategories.length === 1
                            ? (categories.find((c) => c.id === pickerCategories[0])?.name || '1 nhóm')
                            : `Đã chọn ${pickerCategories.length} nhóm`}
                      </span>
                      <Filter className="w-3 h-3 opacity-70 shrink-0" />
                    </button>
                    {pickerCategories.length > 0 && (
                      <button
                        type="button"
                        onClick={() => setPickerCategories([])}
                        className="p-1 rounded-lg bg-slate-900 border border-slate-700/80 text-slate-400 hover:text-white hover:border-slate-600 transition cursor-pointer"
                        title="Xóa lọc nhóm"
                      >
                        <X className="w-3 h-3" />
                      </button>
                    )}
                  </div>

                  {/* Filter by Media Type */}
                  <div className="flex items-center bg-slate-900 border border-slate-700/80 rounded-lg p-0.5">
                    <button
                      type="button"
                      onClick={() => setPickerMediaType('all')}
                      className={`px-2 py-1 rounded-md text-[11px] font-medium transition ${pickerMediaType === 'all'
                        ? 'bg-indigo-600 text-white shadow'
                        : 'text-slate-400 hover:text-slate-200'
                        }`}
                    >
                      Tất cả
                    </button>
                    <button
                      type="button"
                      onClick={() => setPickerMediaType('photo')}
                      className={`px-2 py-1 rounded-md text-[11px] font-medium transition flex items-center gap-1 ${pickerMediaType === 'photo'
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
                      className={`px-2 py-1 rounded-md text-[11px] font-medium transition flex items-center gap-1 ${pickerMediaType === 'video'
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
                      className={`px-2 py-1 rounded-md text-[11px] font-medium transition ${pickerStatus === 'all'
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
                      className={`px-2 py-1 rounded-md text-[11px] font-medium transition ${pickerStatus === 'unscheduled'
                        ? 'bg-emerald-600 text-white shadow'
                        : 'text-slate-400 hover:text-slate-200'
                        }`}
                      title="Chưa lên lịch ở bất kỳ ngày nào (của Page/Nick này)"
                    >
                      Chưa lên lịch
                    </button>
                    <button
                      type="button"
                      onClick={() => setPickerStatus('scheduled')}
                      className={`px-2 py-1 rounded-md text-[11px] font-medium transition ${pickerStatus === 'scheduled'
                        ? 'bg-amber-600 text-white shadow'
                        : 'text-slate-400 hover:text-slate-200'
                        }`}
                      title="Đã lên lịch trong ngày này hoặc các ngày khác"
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
                        const itemDates = scheduledDatesByVaultId.get(it.id) || [];
                        const isInActiveDay = Boolean(activeDayIso && itemDates.includes(activeDayIso));
                        const otherDates = itemDates.filter((d) => d !== activeDayIso);
                        const formatShortDate = (iso: string) => {
                          const parts = iso.split('-');
                          return parts.length === 3 ? `${parts[2]}/${parts[1]}` : iso;
                        };
                        const isVideo = (it.media_files || []).some((f) => f.type === 'video');

                        return (
                          <div
                            key={it.id}
                            onClick={() => toggleSelectVault(it.id)}
                            className={`group/card relative flex flex-col text-left rounded-xl overflow-hidden border-2 transition bg-slate-950 cursor-pointer select-none ${isSel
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
                                className={`absolute top-1.5 right-1.5 min-w-[22px] h-[22px] px-1 rounded-md flex items-center justify-center font-mono text-[11px] font-bold transition shadow ${isSel
                                  ? 'bg-indigo-600 text-white border border-indigo-400 shadow-indigo-500/50'
                                  : 'bg-black/60 border border-white/30 text-transparent group-hover/card:border-white'
                                  }`}
                              >
                                {isSel ? `#${selIndex + 1}` : ''}
                              </span>

                              {isInActiveDay ? (
                                <span
                                  className="absolute bottom-1.5 left-1.5 text-[9px] font-bold px-1.5 py-0.5 rounded-md bg-emerald-600/90 text-white shadow"
                                  title={
                                    otherDates.length > 0
                                      ? `Đã có trong ngày này và các ngày: ${otherDates.map(formatShortDate).join(', ')}`
                                      : 'Đã có trong ngày này'
                                  }
                                >
                                  Đã có trong ngày{otherDates.length > 0 ? ` (+${otherDates.length})` : ''}
                                </span>
                              ) : otherDates.length > 0 ? (
                                <span
                                  className="absolute bottom-1.5 left-1.5 text-[9px] font-bold px-1.5 py-0.5 rounded-md bg-amber-600/90 text-white shadow"
                                  title={`Đã lên lịch ở ngày khác: ${otherDates.map(formatShortDate).join(', ')}`}
                                >
                                  Đã lịch: {formatShortDate(otherDates[0])}
                                  {otherDates.length > 1 ? ` (+${otherDates.length - 1})` : ''}
                                </span>
                              ) : null}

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
                              className={`min-w-[28px] h-[28px] px-2 rounded-lg text-[11px] font-mono font-bold transition border cursor-pointer ${isActive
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
                        {[20, 40, 60, 100].map((sz) => (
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

            {/* Compact Footer Bar -> Opens spacious Schedule Config Popup Modal */}
            <div className="border-t border-slate-800 px-6 py-3.5 flex flex-wrap items-center justify-between gap-3 bg-slate-900/95 shrink-0">
              <div className="flex flex-wrap items-center gap-2.5 text-xs">
                {selectedVaultIds.length === 0 ? (
                  <span className="text-slate-400">
                    Tick chọn bài ở danh sách kho phía trên, sau đó bấm <b className="text-indigo-300">Cấu hình & Lên lịch</b>.
                  </span>
                ) : (
                  <>
                    <span className="px-2.5 py-1 rounded-lg bg-indigo-500/20 border border-indigo-500/40 text-indigo-200 font-bold font-mono">
                      Đã chọn {selectedVaultIds.length} bài
                    </span>
                    <button
                      type="button"
                      onClick={() => setShowScheduleConfigModal(true)}
                      className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-slate-950 border border-slate-700/80 hover:border-indigo-400 text-slate-300 hover:text-white transition cursor-pointer"
                      title="Bấm để chỉnh nơi đăng và khung giờ"
                    >
                      <Share2 className="w-3.5 h-3.5 text-indigo-400" />
                      <span>
                        {multiSchedulePreview.plans.length > 0
                          ? `${multiSchedulePreview.plans.length} nơi đăng (${multiSchedulePreview.totalSchedules} lịch)`
                          : 'Chưa tick nơi đăng'}
                      </span>
                      <span className="text-slate-600">•</span>
                      <Clock className="w-3 h-3 text-emerald-400" />
                      <span className="font-mono text-white">{scheduleTime}</span>
                      <span className="text-slate-400">(cách {intervalMinutes}p)</span>
                    </button>
                  </>
                )}
              </div>

              {/* Action buttons */}
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={closeDayModal}
                  className="px-4 py-2 rounded-xl text-slate-300 hover:text-white hover:bg-slate-800 text-xs font-semibold transition cursor-pointer"
                >
                  Đóng
                </button>
                <button
                  type="button"
                  onClick={() => {
                    if (activeDayIso && activeDayIso < todayStr) {
                      showToast('Không thể lên lịch cho ngày trong quá khứ!', 'error');
                      return;
                    }
                    setShowScheduleConfigModal(true);
                  }}
                  disabled={
                    selectedVaultIds.length === 0 ||
                    (activeDayIso ? activeDayIso < todayStr : false)
                  }
                  className="px-5 py-2 rounded-xl bg-gradient-to-r from-indigo-600 to-violet-600 hover:from-indigo-500 hover:to-violet-500 text-white text-xs font-bold shadow-lg shadow-indigo-600/30 disabled:opacity-40 disabled:cursor-not-allowed inline-flex items-center gap-1.5 transition cursor-pointer"
                >
                  <CalendarPlus className="w-4 h-4" />
                  <span>
                    {activeDayIso && activeDayIso < todayStr
                      ? 'Ngày đã qua'
                      : selectedVaultIds.length > 0
                        ? `Cấu hình & Lên lịch (${selectedVaultIds.length} bài)`
                        : 'Cấu hình & Lên lịch'}
                  </span>
                </button>
              </div>
            </div>
          </div>

          {/* Multi-Select Category Filter Popup Modal */}
          {showCategoryFilterModal && (
            <div
              className="fixed inset-0 z-[60] bg-black/75 backdrop-blur-sm flex items-center justify-center p-4"
              onClick={() => setShowCategoryFilterModal(false)}
            >
              <div
                className="w-full max-w-lg max-h-[85vh] rounded-2xl bg-slate-900 border border-slate-700/90 shadow-2xl flex flex-col overflow-hidden"
                onClick={(e) => e.stopPropagation()}
              >
                <div className="flex items-center justify-between px-5 py-3.5 border-b border-slate-800 bg-slate-950/60">
                  <div>
                    <h3 className="text-sm font-bold text-white flex items-center gap-2">
                      <Tag className="w-4 h-4 text-violet-400" />
                      <span>Chọn Nhóm / Danh Mục Lọc</span>
                      {pickerCategories.length > 0 && (
                        <span className="text-[11px] font-mono px-2 py-0.5 rounded-md bg-violet-500/20 text-violet-300 border border-violet-500/40">
                          {pickerCategories.length} đã chọn
                        </span>
                      )}
                    </h3>
                    <p className="text-[11px] text-slate-400 mt-0.5">
                      Tick chọn 1 hoặc nhiều nhóm cùng lúc (bỏ chọn hết để xem tất cả).
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setShowCategoryFilterModal(false)}
                    className="p-1.5 rounded-xl text-slate-400 hover:text-white hover:bg-slate-800 transition cursor-pointer"
                    title="Đóng"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>

                <div className="p-4 space-y-3 flex-1 overflow-hidden flex flex-col">
                  {/* Search + Quick Actions */}
                  <div className="flex items-center gap-2 shrink-0">
                    <div className="relative flex-1">
                      <Search className="w-3.5 h-3.5 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2" />
                      <input
                        type="text"
                        value={categoryFilterSearch}
                        onChange={(e) => setCategoryFilterSearch(e.target.value)}
                        placeholder="Tìm tên nhóm..."
                        autoFocus
                        className="w-full bg-slate-950 border border-slate-800 rounded-xl pl-8 pr-3 py-1.5 text-xs text-slate-200 placeholder-slate-500 focus:outline-none focus:border-violet-500"
                      />
                    </div>
                    <button
                      type="button"
                      onClick={() => setPickerCategories([])}
                      className="px-2.5 py-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 hover:text-white text-[11px] font-semibold transition cursor-pointer shrink-0"
                    >
                      Tất cả
                    </button>
                    <button
                      type="button"
                      onClick={() => setPickerCategories(categories.map((c) => c.id))}
                      className="px-2.5 py-1.5 rounded-xl bg-violet-500/15 hover:bg-violet-500/25 text-violet-300 border border-violet-500/30 text-[11px] font-semibold transition cursor-pointer shrink-0"
                    >
                      Chọn hết
                    </button>
                  </div>

                  {/* Category Grid */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 overflow-y-auto pr-1 flex-1">
                    {categories
                      .filter((c) =>
                        !categoryFilterSearch.trim() ||
                        c.name.toLowerCase().includes(categoryFilterSearch.trim().toLowerCase())
                      )
                      .map((c) => {
                        const checked = pickerCategories.includes(c.id);
                        const cnt = c.count ?? c.item_count ?? 0;
                        return (
                          <button
                            key={c.id}
                            type="button"
                            onClick={() =>
                              setPickerCategories((prev) =>
                                prev.includes(c.id) ? prev.filter((id) => id !== c.id) : [...prev, c.id]
                              )
                            }
                            className={`flex items-center justify-between gap-2 px-3 py-2.5 rounded-xl border text-left transition cursor-pointer ${
                              checked
                                ? 'bg-violet-500/20 border-violet-400/70 text-violet-100 shadow-sm shadow-violet-500/10'
                                : 'bg-slate-950/70 border-slate-800 text-slate-300 hover:border-slate-700'
                            }`}
                          >
                            <div className="flex items-center gap-2 min-w-0">
                              {checked ? (
                                <CheckSquare className="w-4 h-4 text-violet-400 shrink-0" />
                              ) : (
                                <Square className="w-4 h-4 text-slate-500 shrink-0" />
                              )}
                              <span
                                className="w-2 h-2 rounded-full shrink-0"
                                style={{ backgroundColor: c.color || '#8b5cf6' }}
                              />
                              <span className="text-xs font-semibold truncate">{c.name}</span>
                            </div>
                            <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-slate-900 text-slate-400 shrink-0">
                              {cnt}
                            </span>
                          </button>
                        );
                      })}
                  </div>
                </div>

                <div className="flex items-center justify-between px-5 py-3 border-t border-slate-800 bg-slate-950/60">
                  <span className="text-xs text-slate-400">
                    {pickerCategories.length === 0
                      ? 'Đang hiển thị tất cả nhóm'
                      : `Đang lọc theo ${pickerCategories.length} nhóm`}
                  </span>
                  <button
                    type="button"
                    onClick={() => setShowCategoryFilterModal(false)}
                    className="px-4 py-1.5 rounded-xl bg-violet-600 hover:bg-violet-500 text-white text-xs font-bold transition cursor-pointer"
                  >
                    Áp dụng
                  </button>
                </div>
              </div>
            </div>
          )}

          {/* Spacious Schedule Config Popup Modal (Tick multiple destinations + stagger times) */}
          {showScheduleConfigModal && (
            <div
              className="fixed inset-0 z-[60] bg-black/75 backdrop-blur-sm flex items-center justify-center p-4"
              onClick={() => setShowScheduleConfigModal(false)}
            >
              <div
                className="w-full max-w-2xl max-h-[90vh] rounded-2xl bg-slate-900 border border-slate-700/90 shadow-2xl flex flex-col overflow-hidden"
                onClick={(e) => e.stopPropagation()}
              >
                {/* Popup Header */}
                <div className="flex items-center justify-between px-5 py-4 border-b border-slate-800 bg-slate-950/60">
                  <div>
                    <h3 className="text-sm font-bold text-white flex items-center gap-2">
                      <CalendarPlus className="w-4 h-4 text-indigo-400" />
                      <span>Cấu Hình Nơi Đăng & Giãn Giờ Tự Động</span>
                      <span className="text-[11px] font-mono px-2 py-0.5 rounded-md bg-indigo-500/20 text-indigo-300 border border-indigo-500/40">
                        {selectedVaultIds.length} bài đã chọn
                      </span>
                    </h3>
                    <p className="text-[11px] text-slate-400 mt-0.5">
                      Tick chọn 1 hoặc nhiều nơi đăng cùng lúc — hệ thống tự động giãn lệch thời gian để không trùng giờ.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setShowScheduleConfigModal(false)}
                    className="p-1.5 rounded-xl text-slate-400 hover:text-white hover:bg-slate-800 transition cursor-pointer"
                    title="Đóng"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>

                {/* Popup Body */}
                <div className="flex-1 overflow-y-auto p-5 space-y-5">
                  {/* Section 1: Multi-select Destinations */}
                  <div className="space-y-3">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-bold text-white uppercase tracking-wider flex items-center gap-1.5">
                        <Share2 className="w-3.5 h-3.5 text-indigo-400" />
                        1. Tick chọn nơi đăng
                      </span>
                      {savedGroups.length > 0 && (
                        <button
                          type="button"
                          onClick={() => {
                            if (cfgSelectedGroupIds.length === savedGroups.length) {
                              setCfgSelectedGroupIds([]);
                            } else {
                              setCfgSelectedGroupIds(savedGroups.map((g) => g.group_id));
                            }
                          }}
                          className="text-[11px] font-semibold text-indigo-300 hover:text-indigo-200 transition cursor-pointer"
                        >
                          {cfgSelectedGroupIds.length === savedGroups.length ? 'Bỏ chọn tất cả nhóm' : `Chọn tất cả nhóm (${savedGroups.length})`}
                        </button>
                      )}
                    </div>

                    {/* Direct Fanpage / Profile Checkbox */}
                    {publishTab === 'fanpage' ? (
                      activeFanpage ? (
                        <button
                          type="button"
                          onClick={() => setCfgPostToFanpage((v) => !v)}
                          className={`w-full flex items-center justify-between gap-3 px-3.5 py-2.5 rounded-xl border text-left transition cursor-pointer ${
                            cfgPostToFanpage
                              ? 'bg-amber-500/15 border-amber-400/70 text-amber-100 shadow-sm shadow-amber-500/10'
                              : 'bg-slate-950/70 border-slate-800 text-slate-300 hover:border-slate-700'
                          }`}
                        >
                          <div className="flex items-center gap-2.5 min-w-0">
                            {cfgPostToFanpage ? (
                              <CheckSquare className="w-4 h-4 text-amber-400 shrink-0" />
                            ) : (
                              <Square className="w-4 h-4 text-slate-500 shrink-0" />
                            )}
                            <Flag className="w-4 h-4 text-amber-400 shrink-0" />
                            <div className="min-w-0">
                              <div className="text-xs font-bold truncate">
                                Đăng trực tiếp lên Fanpage: {activeFanpage.name}
                              </div>
                              <div className="text-[10px] font-mono text-slate-400">
                                Page ID: {activeFanpage.page_id}
                              </div>
                            </div>
                          </div>
                          <span className="text-[10px] px-2 py-0.5 rounded-md font-semibold bg-amber-500/20 text-amber-300 border border-amber-500/30 shrink-0">
                            Fanpage
                          </span>
                        </button>
                      ) : (
                        <div className="text-xs text-amber-300 bg-amber-500/10 border border-amber-500/30 rounded-xl p-3">
                          Chưa chọn Fanpage — hãy chọn Fanpage ở màn hình chính trước.
                        </div>
                      )
                    ) : (
                      <button
                        type="button"
                        onClick={() => setCfgPostToProfile((v) => !v)}
                        className={`w-full flex items-center justify-between gap-3 px-3.5 py-2.5 rounded-xl border text-left transition cursor-pointer ${
                          cfgPostToProfile
                            ? 'bg-blue-500/15 border-blue-400/70 text-blue-100 shadow-sm'
                            : 'bg-slate-950/70 border-slate-800 text-slate-300 hover:border-slate-700'
                        }`}
                      >
                        <div className="flex items-center gap-2.5">
                          {cfgPostToProfile ? (
                            <CheckSquare className="w-4 h-4 text-blue-400 shrink-0" />
                          ) : (
                            <Square className="w-4 h-4 text-slate-500 shrink-0" />
                          )}
                          <User className="w-4 h-4 text-blue-400 shrink-0" />
                          <span className="text-xs font-bold">Đăng lên Trang cá nhân (Profile)</span>
                        </div>
                        <span className="text-[10px] px-2 py-0.5 rounded-md font-semibold bg-blue-500/20 text-blue-300 border border-blue-500/30">
                          Profile
                        </span>
                      </button>
                    )}

                    {/* Saved Groups Multi-Select Grid */}
                    <div className="space-y-2">
                      <div className="text-[11px] font-semibold text-slate-400 flex items-center gap-1.5">
                        <Users className="w-3.5 h-3.5 text-purple-400" />
                        <span>
                          {publishTab === 'fanpage' && activeFanpage
                            ? `Dùng Page "${activeFanpage.name}" đăng vào các Nhóm Facebook:`
                            : 'Đăng vào các Nhóm Facebook:'}
                        </span>
                      </div>
                      {savedGroups.length === 0 ? (
                        <div className="text-xs text-slate-500 italic bg-slate-950/50 border border-dashed border-slate-800 rounded-xl p-3 text-center">
                          Chưa có nhóm Facebook nào được lưu.
                        </div>
                      ) : (
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 max-h-[180px] overflow-y-auto pr-1">
                          {savedGroups.map((g) => {
                            const checked = cfgSelectedGroupIds.includes(g.group_id);
                            return (
                              <button
                                key={g.id || g.group_id}
                                type="button"
                                onClick={() => toggleCfgGroup(g.group_id)}
                                className={`flex items-center gap-2.5 px-3 py-2 rounded-xl border text-left transition cursor-pointer ${
                                  checked
                                    ? 'bg-purple-500/15 border-purple-400/70 text-purple-100 shadow-sm shadow-purple-500/10'
                                    : 'bg-slate-950/70 border-slate-800 text-slate-300 hover:border-slate-700'
                                }`}
                              >
                                {checked ? (
                                  <CheckSquare className="w-4 h-4 text-purple-400 shrink-0" />
                                ) : (
                                  <Square className="w-4 h-4 text-slate-500 shrink-0" />
                                )}
                                <div className="min-w-0 flex-1">
                                  <div className="text-xs font-semibold truncate">{g.name}</div>
                                  <div className="text-[10px] font-mono text-slate-500 truncate">{g.group_id}</div>
                                </div>
                              </button>
                            );
                          })}
                        </div>
                      )}
                    </div>
                  </div>

                  {/* Section 2: Time & Stagger Settings */}
                  <div className="space-y-3 pt-3 border-t border-slate-800">
                    <span className="text-xs font-bold text-white uppercase tracking-wider flex items-center gap-1.5">
                      <Clock className="w-3.5 h-3.5 text-emerald-400" />
                      2. Cài đặt thời gian & Giãn giờ chống trùng
                    </span>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 bg-slate-950/70 border border-slate-800 rounded-xl p-3.5">
                      {/* Giờ bắt đầu */}
                      <div className="space-y-1.5">
                        <label className="text-[11px] text-slate-400 font-semibold block">Giờ bắt đầu:</label>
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
                          className={`w-full bg-slate-900 border rounded-lg px-3 py-1.5 text-xs font-mono focus:ring-1 focus:outline-none [color-scheme:dark] ${
                            activeDayIso === todayStr && scheduleTime < getCurrentHourMin()
                              ? 'border-rose-500 text-rose-300'
                              : 'border-slate-700 text-white focus:ring-indigo-500'
                          }`}
                        />
                      </div>

                      {/* Mỗi bài cách */}
                      <div className="space-y-1.5">
                        <label className="text-[11px] text-slate-400 font-semibold block">Mỗi bài cách (phút):</label>
                        <div className="flex items-center gap-1.5">
                          <input
                            type="number"
                            min={1}
                            max={720}
                            value={intervalMinutes}
                            onChange={(e) => setIntervalMinutes(Math.max(1, parseInt(e.target.value) || 1))}
                            className="w-16 bg-slate-900 border border-slate-700 rounded-lg px-2 py-1.5 text-xs text-white font-mono text-center focus:ring-1 focus:ring-indigo-500 focus:outline-none"
                          />
                          <div className="flex items-center gap-1 flex-wrap">
                            {[15, 30, 45, 60, 120].map((mins) => (
                              <button
                                key={mins}
                                type="button"
                                onClick={() => setIntervalMinutes(mins)}
                                className={`px-2 py-1 rounded-md text-[11px] font-mono transition border cursor-pointer ${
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
                      </div>

                      {/* Giãn cách giữa các nơi đăng */}
                      <div className="space-y-1.5">
                        <label className="text-[11px] text-slate-400 font-semibold block">
                          Giãn lệch giữa mỗi nơi đăng (Page / từng Nhóm):
                        </label>
                        <div className="flex items-center gap-1.5">
                          <input
                            type="number"
                            min={1}
                            max={60}
                            value={destGapMinutes}
                            onChange={(e) => setDestGapMinutes(Math.max(1, parseInt(e.target.value) || 1))}
                            className="w-16 bg-slate-900 border border-slate-700 rounded-lg px-2 py-1.5 text-xs text-white font-mono text-center focus:ring-1 focus:ring-emerald-500 focus:outline-none"
                          />
                          <div className="flex items-center gap-1">
                            {[3, 5, 10, 15].map((mins) => (
                              <button
                                key={mins}
                                type="button"
                                onClick={() => setDestGapMinutes(mins)}
                                className={`px-2 py-1 rounded-md text-[11px] font-mono transition border cursor-pointer ${
                                  destGapMinutes === mins
                                    ? 'bg-emerald-600/30 border-emerald-500 text-emerald-300 font-bold'
                                    : 'bg-slate-800/80 border-slate-700 text-slate-400 hover:text-slate-200'
                                }`}
                              >
                                +{mins}p
                              </button>
                            ))}
                          </div>
                        </div>
                      </div>

                      {/* Auto-avoid existing schedule conflicts */}
                      <div className="flex items-end">
                        <button
                          type="button"
                          onClick={() => setAutoAvoidConflict((v) => !v)}
                          className={`w-full px-3 py-2 rounded-lg text-xs font-semibold border transition cursor-pointer flex items-center justify-center gap-1.5 ${
                            autoAvoidConflict
                              ? 'bg-emerald-500/15 text-emerald-300 border-emerald-500/50 hover:bg-emerald-500/25'
                              : 'bg-slate-900 text-slate-400 border-slate-700 hover:text-slate-200'
                          }`}
                        >
                          <CheckCircle className="w-3.5 h-3.5 shrink-0" />
                          <span>Tự tránh trùng với lịch đã có</span>
                        </button>
                      </div>
                    </div>
                  </div>

                  {/* Section 3: Live Preview */}
                  <div className="space-y-2 pt-3 border-t border-slate-800">
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-bold text-white uppercase tracking-wider">3. Xem trước lịch sẽ tạo</span>
                      <span className="font-mono font-bold text-emerald-300">
                        Tổng: {multiSchedulePreview.totalSchedules} lịch đăng
                      </span>
                    </div>
                    {multiSchedulePreview.plans.length === 0 ? (
                      <div className="text-xs text-amber-300/90 bg-amber-500/10 border border-amber-500/30 rounded-xl p-3 text-center">
                        Hãy tick chọn ít nhất 1 nơi đăng ở mục 1.
                      </div>
                    ) : (
                      <div className="space-y-1.5 bg-slate-950/70 border border-slate-800 rounded-xl p-3 max-h-[150px] overflow-y-auto">
                        {multiSchedulePreview.plans.map((p) => (
                          <div key={p.key} className="flex items-center justify-between gap-2 text-xs">
                            <span className="flex items-center gap-1.5 font-semibold truncate">
                              {p.kind === 'fanpage' ? (
                                <Flag className="w-3.5 h-3.5 text-amber-400 shrink-0" />
                              ) : p.kind === 'profile' ? (
                                <User className="w-3.5 h-3.5 text-blue-400 shrink-0" />
                              ) : (
                                <Users className="w-3.5 h-3.5 text-purple-400 shrink-0" />
                              )}
                              <span className="text-slate-200 truncate">{p.label}</span>
                            </span>
                            <span className="font-mono text-[11px] text-indigo-300 shrink-0">
                              {p.times.length === 1
                                ? p.times[0]
                                : `${p.times[0]} → ${p.times[p.times.length - 1]}`}{' '}
                              <span className="text-slate-500">({p.times.length} bài)</span>
                            </span>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                </div>

                {/* Popup Footer */}
                <div className="flex items-center justify-end gap-2 px-5 py-3.5 border-t border-slate-800 bg-slate-950/60">
                  <button
                    type="button"
                    onClick={() => setShowScheduleConfigModal(false)}
                    className="px-4 py-2 rounded-xl text-slate-300 hover:text-white hover:bg-slate-800 text-xs font-semibold transition cursor-pointer"
                  >
                    Quay lại
                  </button>
                  <button
                    type="button"
                    onClick={handleConfirmMultiSchedule}
                    disabled={
                      isSubmittingSchedule ||
                      multiSchedulePreview.totalSchedules === 0 ||
                      (activeDayIso === todayStr && scheduleTime < getCurrentHourMin())
                    }
                    className="px-5 py-2 rounded-xl bg-gradient-to-r from-indigo-600 to-violet-600 hover:from-indigo-500 hover:to-violet-500 text-white text-xs font-bold shadow-lg shadow-indigo-600/30 disabled:opacity-40 disabled:cursor-not-allowed inline-flex items-center gap-1.5 transition cursor-pointer"
                  >
                    {isSubmittingSchedule ? (
                      <Loader2 className="w-4 h-4 animate-spin" />
                    ) : (
                      <CalendarPlus className="w-4 h-4" />
                    )}
                    <span>
                      {isSubmittingSchedule
                        ? 'Đang lên lịch...'
                        : `Xác nhận Lên lịch (${multiSchedulePreview.totalSchedules} lịch)`}
                    </span>
                  </button>
                </div>
              </div>
            </div>
          )}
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
                  className={`px-3 py-1.5 rounded-xl text-xs font-bold transition flex items-center gap-1.5 ${logsModalTab === 'all'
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
                  className={`px-3 py-1.5 rounded-xl text-xs font-bold transition flex items-center gap-1.5 ${logsModalTab === 'posted'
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
                          className={`flex-1 min-w-0 break-all leading-relaxed text-xs ${isSuccess ? 'text-emerald-300 font-medium' : isError ? 'text-rose-300' : 'text-slate-300'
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
