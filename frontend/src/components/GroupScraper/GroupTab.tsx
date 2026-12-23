import React, { useState, useEffect, useRef, useMemo } from 'react';
import {
  Link2,
  Play,
  Square,
  Copy,
  Check,
  Download,
  ExternalLink,
  Loader2,
  Calendar,
  Users,
  Search,
  Trash2,
  RotateCcw,
  Send,
  Clock,
  ThumbsUp,
  MessageCircle,
  AlertCircle,
  ShieldCheck,
  User,
  Folder
} from 'lucide-react';
import { api } from '../../services/api';
import { GroupJob, GroupPost, Account, SavedGroup } from '../../types';

interface GroupTabProps {
  showToast: (msg: string, type?: 'success' | 'error' | 'info') => void;
  onTransferToBatch: (urls: string) => void;
  onOpenAccounts?: () => void;
}

// Helpers to format dates
const formatDateToDMY = (d: Date): string => {
  const day = String(d.getDate()).padStart(2, '0');
  const month = String(d.getMonth() + 1).padStart(2, '0');
  const year = d.getFullYear();
  return `${day}/${month}/${year}`;
};

const formatDateToYMD = (d: Date): string => {
  const day = String(d.getDate()).padStart(2, '0');
  const month = String(d.getMonth() + 1).padStart(2, '0');
  const year = d.getFullYear();
  return `${year}-${month}-${day}`;
};

const dmyToYmd = (dmy: string): string => {
  const parts = dmy.split('/');
  if (parts.length === 3) {
    return `${parts[2]}-${parts[1].padStart(2, '0')}-${parts[0].padStart(2, '0')}`;
  }
  return '';
};

const ymdToDmy = (ymd: string): string => {
  const parts = ymd.split('-');
  if (parts.length === 3) {
    return `${parts[2]}/${parts[1]}/${parts[0]}`;
  }
  return '';
};

const HOURS = Array.from({ length: 24 }, (_, i) => String(i).padStart(2, '0'));

export const GroupTab: React.FC<GroupTabProps> = ({ showToast, onTransferToBatch, onOpenAccounts }) => {
  const today = new Date();
  const [groupId, setGroupId] = useState<string>(() => {
    return localStorage.getItem('selected_group_target') || '';
  });
  const [startDate, setStartDate] = useState(formatDateToDMY(today));
  const [endDate, setEndDate] = useState(formatDateToDMY(today));

  const [activeJob, setActiveJob] = useState<GroupJob | null>(null);
  const isRunning = activeJob?.status === 'running';
  const [isStarting, setIsStarting] = useState(false);
  const [logs, setLogs] = useState<string[]>([]);
  const [copiedAll, setCopiedAll] = useState(false);
  const [copiedSingleId, setCopiedSingleId] = useState<string | null>(null);
  const [searchFilter, setSearchFilter] = useState('');
  const [minLikes, setMinLikes] = useState<string>('');
  const [maxLikes, setMaxLikes] = useState<string>('');
  const [startTime, setStartTime] = useState('00:00:00');
  const [endTime, setEndTime] = useState('23:59:59');

  const [accounts, setAccounts] = useState<Account[]>([]);
  const [selectedAccount, setSelectedAccount] = useState<string>('');
  const [savedGroups, setSavedGroups] = useState<SavedGroup[]>([]);

  const logEndRef = useRef<HTMLDivElement>(null);
  const startDatePickerRef = useRef<HTMLInputElement>(null);
  const endDatePickerRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    api.getAccounts().then((accs) => {
      setAccounts(accs);
      if (accs.length > 0) {
        const active = accs.find((a) => a.is_active);
        setSelectedAccount(active ? active.id : accs[0].id);
      }
    }).catch(() => {});

    api.getSavedGroups({ purpose: 'scrape' }).then((groups) => {
      setSavedGroups(groups);
      if (groups.length > 0) {
        const stored = localStorage.getItem('selected_group_target');
        const match = stored ? groups.find((g) => g.group_id === stored) : null;
        if (match) {
          setGroupId(match.group_id);
        } else {
          setGroupId((prev) => {
            if (prev && groups.some((g) => g.group_id === prev)) return prev;
            return groups[0].group_id;
          });
        }
      }
    }).catch(() => {});
  }, []);

  // Poll or check active job on mount
  useEffect(() => {
    checkActiveJob();
    const es = new EventSource('/api/group/events');

    es.onmessage = (e) => {
      try {
        const ev = JSON.parse(e.data);
        if (ev.type === 'log') {
          setLogs((prev) => [...prev.slice(-49), ev.data.message]);
        } else if (ev.type === 'progress') {
          setActiveJob((prev) => {
            if (!prev) {
              return {
                id: ev.data.job_id,
                group_id: groupId,
                start_date: startDate,
                end_date: endDate,
                status: 'running',
                total_scanned: ev.data.total_scanned,
                total_found: ev.data.total_found || 0,
                current_date_str: ev.data.current_date_str,
                posts: [],
              };
            }
            return {
              ...prev,
              total_scanned: ev.data.total_scanned,
              total_found: ev.data.total_found !== undefined ? ev.data.total_found : prev.total_found,
              current_date_str: ev.data.current_date_str,
            };
          });
        } else if (ev.type === 'post_found') {
          setActiveJob((prev) => {
            const existing = prev?.posts || [];
            if (existing.some((p) => p.id === ev.data.post.id)) return prev;
            const newPosts = [ev.data.post, ...existing];
            if (!prev) {
              return {
                id: ev.data.job_id,
                group_id: groupId,
                start_date: startDate,
                end_date: endDate,
                status: 'running',
                total_scanned: 1,
                total_found: 1,
                current_date_str: ev.data.post.date_str,
                posts: newPosts,
              };
            }
            return {
              ...prev,
              posts: newPosts,
              total_found: ev.data.total_found || newPosts.length,
            };
          });
        } else if (ev.type === 'completed' || ev.type === 'stopped') {
          setActiveJob((prev) => {
            if (!prev) return prev;
            return {
              ...prev,
              status: ev.data.status,
              total_found: ev.data.total_found,
              total_scanned: ev.data.total_scanned,
              posts: ev.data.posts || prev.posts,
            };
          });
          if (ev.type === 'completed') {
            showToast(ev.data.message || 'Thu thập hoàn tất!', 'success');
          }
        } else if (ev.type === 'error') {
          setActiveJob((prev) => (prev ? { ...prev, status: 'error', error_message: ev.data.message } : null));
          showToast(ev.data.message, 'error');
        }
      } catch (err) {}
    };

    return () => {
      es.close();
    };
  }, []);

  useEffect(() => {
    logEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [logs]);

  const checkActiveJob = async () => {
    try {
      const job = await api.getActiveGroupJob();
      if (job) {
        setActiveJob(job);
        if (job.group_id) setGroupId(job.group_id);
        if (job.start_date) setStartDate(job.start_date);
        if (job.end_date) setEndDate(job.end_date);
        if (job.start_time) setStartTime(job.start_time);
        if (job.end_time) setEndTime(job.end_time);
      }
    } catch (e) {}
  };

  useEffect(() => {
    if (!isRunning) return;
    const interval = setInterval(async () => {
      try {
        const job = await api.getActiveGroupJob();
        if (job) {
          setActiveJob(job);
        }
      } catch (e) {}
    }, 2000);
    return () => clearInterval(interval);
  }, [isRunning]);

  const handleStart = async () => {
    if (!groupId.trim()) {
      showToast('Vui lòng nhập ID hoặc link nhóm Facebook', 'error');
      return;
    }
    if (accounts.length === 0 || !selectedAccount) {
      showToast('Vui lòng thêm tài khoản Facebook ở tab Quản Lý Tài Khoản để quét nhóm', 'error');
      return;
    }
    if (!startDate.trim() || !endDate.trim()) {
      showToast('Vui lòng chọn ngày bắt đầu và kết thúc (ngày/tháng/năm)', 'error');
      return;
    }

    try {
      setIsStarting(true);
      setLogs([`Bắt đầu thu thập link nhóm ${groupId} từ ${startDate} ${startTime} đến ${endDate} ${endTime}...`]);
      const res = await api.startGroupScrape(
        groupId.trim(),
        startDate.trim(),
        endDate.trim(),
        startTime,
        endTime,
        selectedAccount
      );
      setActiveJob(res);
      showToast('Đang tiến hành cào bài viết trong nhóm...', 'info');
    } catch (err: any) {
      showToast(err.message || 'Không thể bắt đầu cào nhóm', 'error');
    } finally {
      setIsStarting(false);
    }
  };

  const handleStop = async () => {
    if (!activeJob) return;
    try {
      await api.stopGroupScrape(activeJob.id);
      showToast('Đã yêu cầu dừng quét nhóm', 'info');
    } catch (err: any) {
      showToast(err.message || 'Không thể dừng tiến trình', 'error');
    }
  };

  const handleRefresh = async () => {
    try {
      await api.clearGroupJob();
      setActiveJob(null);
      setLogs([]);
      setSearchFilter('');
      setMinLikes('');
      setMaxLikes('');
      showToast('Đã làm mới danh sách kết quả!', 'success');
    } catch (e) {
      setActiveJob(null);
      setLogs([]);
      setSearchFilter('');
      setMinLikes('');
      setMaxLikes('');
      showToast('Đã làm mới danh sách kết quả!', 'success');
    }
  };


  // Filter posts
  const allPosts = activeJob?.posts || [];
  const filteredPosts = allPosts.filter((p) => {
    if (minLikes.trim() !== '') {
      const minVal = parseInt(minLikes.trim(), 10);
      if (!isNaN(minVal) && (p.like_count ?? 0) < minVal) {
        return false;
      }
    }
    if (maxLikes.trim() !== '') {
      const maxVal = parseInt(maxLikes.trim(), 10);
      if (!isNaN(maxVal) && (p.like_count ?? 0) > maxVal) {
        return false;
      }
    }
    if (!searchFilter.trim()) return true;
    const q = searchFilter.toLowerCase();
    return (
      (p.author && p.author.toLowerCase().includes(q)) ||
      (p.caption && p.caption.toLowerCase().includes(q)) ||
      p.id.includes(q) ||
      p.url.includes(q)
    );
  });

  // Copy all (filtered) links
  const handleCopyAll = () => {
    if (filteredPosts.length === 0) {
      showToast('Không có link nào phù hợp để sao chép', 'info');
      return;
    }
    const allUrls = filteredPosts.map((p) => p.url).join('\n');
    navigator.clipboard.writeText(allUrls);
    setCopiedAll(true);
    showToast(`Đã sao chép ${filteredPosts.length} link vào clipboard!`, 'success');
    setTimeout(() => setCopiedAll(false), 2500);
  };

  // Copy single link
  const handleCopySingle = (url: string, id: string) => {
    navigator.clipboard.writeText(url);
    setCopiedSingleId(id);
    showToast('Đã sao chép link!', 'success');
    setTimeout(() => setCopiedSingleId(null), 2000);
  };

  // Export to TXT file
  const handleExportTxt = () => {
    if (filteredPosts.length === 0) return;
    const content = filteredPosts.map((p) => p.url).join('\n');
    const blob = new Blob([content], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `fb_links_group_${groupId}_${startDate.replace(/\//g, '-')}_to_${endDate.replace(/\//g, '-')}.txt`;
    a.click();
    URL.revokeObjectURL(url);
    showToast(`Đã tải xuống file .txt (${filteredPosts.length} link)!`, 'success');
  };

  // Transfer to batch tab
  const handleTransferToBatch = () => {
    if (filteredPosts.length === 0) return;
    const allUrls = filteredPosts.map((p) => p.url).join('\n');
    onTransferToBatch(allUrls);
    showToast(`Đã chuyển ${filteredPosts.length} link sang Cào Bài Hàng Loạt!`, 'success');
  };

  return (
    <div className="space-y-5 max-w-7xl mx-auto pb-12">
      {/* Input Configuration Card */}
      <div className="bg-slate-900/90 rounded-2xl border border-slate-800 p-5 shadow-xl space-y-4">
        {/* Row 1: Group ID or URL with Quick Select */}
        <div>
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 mb-2">
            <label className="text-xs font-bold text-slate-300 uppercase tracking-wider flex items-center gap-2">
              <Users className="w-4 h-4 text-indigo-400" />
              ID Hoặc Link Nhóm Facebook
            </label>

            {savedGroups.length > 0 && (
              <div className="flex items-center gap-2">
                <span className="text-xs text-slate-400">Chọn nhóm đã lưu:</span>
                <select
                  value={savedGroups.some((g) => g.group_id === groupId.trim()) ? groupId.trim() : (savedGroups[0]?.group_id || '')}
                  onChange={(e) => {
                    if (e.target.value) {
                      setGroupId(e.target.value);
                      localStorage.setItem('selected_group_target', e.target.value);
                      const g = savedGroups.find((sg) => sg.group_id === e.target.value);
                      if (g) showToast(`Đã chọn: ${g.name || g.group_id}`, 'info');
                    }
                  }}
                  disabled={isRunning}
                  className="bg-slate-900 border border-indigo-500/50 rounded-xl px-3 py-1.5 text-xs text-indigo-200 font-bold focus:outline-none focus:border-indigo-400 cursor-pointer [color-scheme:dark] max-w-[280px] truncate"
                >
                  <option value="" disabled>-- Chọn từ danh sách nhóm --</option>
                  {savedGroups.map((g) => (
                    <option key={g.group_id} value={g.group_id} className="bg-slate-900 text-slate-200">
                      {g.name} ({g.group_id})
                    </option>
                  ))}
                </select>

                {onOpenAccounts && (
                  <button
                    type="button"
                    onClick={onOpenAccounts}
                    className="px-2.5 py-1.5 rounded-xl bg-slate-800/80 hover:bg-slate-700 text-slate-300 hover:text-white text-xs font-medium border border-slate-700/80 transition"
                    title="Mở Quản Lý Nhóm"
                  >
                    Quản lý
                  </button>
                )}
              </div>
            )}
          </div>

          <div className="relative">
            <input
              type="text"
              value={groupId}
              onChange={(e) => {
                setGroupId(e.target.value);
                if (e.target.value.trim()) {
                  localStorage.setItem('selected_group_target', e.target.value.trim());
                }
              }}
              disabled={isRunning}
              placeholder="Ví dụ: yeuchoonghienmeo hoặc https://www.facebook.com/groups/..."
              className="w-full bg-slate-950 border border-slate-700/80 rounded-xl px-4 py-2.5 text-xs text-slate-200 placeholder-slate-500 focus:outline-none focus:border-indigo-500 focus:ring-1 focus:ring-indigo-500 font-mono transition-all disabled:opacity-60"
            />
            {navigator.clipboard && !isRunning && (
              <button
                type="button"
                onClick={async () => {
                  try {
                    const text = await navigator.clipboard.readText();
                    if (text) {
                      setGroupId(text.trim());
                      localStorage.setItem('selected_group_target', text.trim());
                      showToast('Đã dán từ clipboard', 'info');
                    }
                  } catch (e) {}
                }}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 px-2.5 py-1 text-xs font-semibold rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 hover:text-white border border-slate-700 transition-all"
              >
                Dán
              </button>
            )}
          </div>
          <p className="text-[11px] text-slate-500 mt-1">
            Hỗ trợ cả ID thuần (VD: <span className="font-mono text-slate-400">yeuchoonghienmeo</span>) hoặc link đầy đủ (<span className="font-mono text-slate-400">https://www.facebook.com/groups/...</span>).
          </p>
        </div>

        {/* Row: Account Selector for Group Scanning */}
        <div>
          <label className="block text-xs font-bold text-slate-300 uppercase tracking-wider mb-1.5 flex items-center justify-between">
            <span className="flex items-center gap-2">
              <User className="w-4 h-4 text-indigo-400" />
              Tài Khoản Quét Nhóm
            </span>
            <span className="text-[11px] font-medium text-emerald-400 flex items-center gap-1">
              <ShieldCheck className="w-3.5 h-3.5 text-emerald-400" />
              Dùng Cookie Nick Clone để quét bài
            </span>
          </label>
          <div className="relative">
            <select
              value={selectedAccount}
              onChange={(e) => setSelectedAccount(e.target.value)}
              disabled={isRunning || accounts.length === 0}
              className="w-full bg-slate-950 border border-slate-700/80 rounded-xl px-4 py-3 text-sm text-slate-200 focus:outline-none focus:border-indigo-500 focus:ring-1 focus:ring-indigo-500 font-medium transition-all disabled:opacity-60 cursor-pointer appearance-none"
            >
              {accounts.length === 0 ? (
                <option value="" className="bg-slate-900 text-slate-400">
                  Chưa có tài khoản Facebook nào (Vui lòng thêm nick ở tab Quản Lý Tài Khoản)
                </option>
              ) : (
                accounts.map((acc) => (
                  <option key={acc.id} value={acc.id} className="bg-slate-900 text-slate-200">
                    👤 {acc.name || 'Nick Facebook'} (UID: {acc.uid}){acc.status ? ` — [${acc.status}]` : ''}
                  </option>
                ))
              )}
            </select>
            <div className="absolute right-3.5 top-1/2 -translate-y-1/2 pointer-events-none text-slate-400 text-xs">
              ▼
            </div>
          </div>
          {accounts.length === 0 && (
            <p className="text-[11px] text-amber-400 mt-1.5 flex items-center gap-1.5">
              <AlertCircle className="w-3.5 h-3.5 shrink-0" />
              <span>Chưa có nick nào. Vui lòng chuyển sang tab <b>Quản Lý Tài Khoản</b> để thêm Nick Clone quét nhóm.</span>
            </p>
          )}
        </div>

        {/* Row 2: Date Range Pickers & Min Likes Filter */}
        <div className="grid grid-cols-1 md:grid-cols-[1fr_1fr_160px] gap-3.5 pt-1">
          {/* Start Date & Hour */}
          <div>
            <label className="block text-xs font-bold text-slate-300 uppercase tracking-wider mb-1.5 flex items-center justify-between">
              <span className="flex items-center gap-1.5">
                <Calendar className="w-3.5 h-3.5 text-indigo-400" />
                Ngày Bắt Đầu
              </span>
              <span className="text-[11px] font-mono text-indigo-400 flex items-center gap-1">
                <Clock className="w-3 h-3 text-indigo-400" />
                {startTime.slice(0, 5) || '00:00'}
              </span>
            </label>
            <div className="flex items-center gap-2">
              <div className="relative flex-1">
                <input
                  type="text"
                  value={startDate}
                  onChange={(e) => setStartDate(e.target.value)}
                  disabled={isRunning}
                  placeholder="dd/mm/yyyy"
                  className="w-full bg-slate-950 border border-slate-700/80 rounded-xl pl-3 pr-8 py-2.5 text-xs text-slate-200 placeholder-slate-500 focus:outline-none focus:border-indigo-500 font-mono transition-all disabled:opacity-60"
                />
                <button
                  type="button"
                  disabled={isRunning}
                  onClick={() => {
                    try {
                      startDatePickerRef.current?.showPicker();
                    } catch (e) {
                      startDatePickerRef.current?.focus();
                    }
                  }}
                  className="absolute right-2 top-1/2 -translate-y-1/2 p-1 text-slate-400 hover:text-indigo-400 disabled:opacity-50 transition-colors"
                  title="Mở lịch chọn ngày"
                >
                  <Calendar className="w-3.5 h-3.5" />
                </button>
                <input
                  ref={startDatePickerRef}
                  type="date"
                  value={dmyToYmd(startDate)}
                  onChange={(e) => {
                    if (e.target.value) {
                      setStartDate(ymdToDmy(e.target.value));
                    }
                  }}
                  disabled={isRunning}
                  tabIndex={-1}
                  aria-hidden="true"
                  className="sr-only"
                />
              </div>

              {/* Hour Dropdown - Start */}
              <div className="relative w-24 shrink-0">
                <select
                  value={startTime.split(':')[0] || '00'}
                  onChange={(e) => setStartTime(`${e.target.value}:00:00`)}
                  disabled={isRunning}
                  className="w-full bg-slate-950 border border-slate-700/80 rounded-xl pl-2.5 pr-6 py-2.5 text-xs text-slate-200 focus:outline-none focus:border-indigo-500 font-mono transition-all disabled:opacity-60 cursor-pointer appearance-none text-center"
                  title="Chọn giờ bắt đầu (00h - 23h)"
                >
                  {HOURS.map((h) => (
                    <option key={h} value={h} className="bg-slate-900 text-slate-200">
                      {h}:00
                    </option>
                  ))}
                </select>
                <Clock className="w-3.5 h-3.5 text-slate-400 absolute right-2 top-1/2 -translate-y-1/2 pointer-events-none" />
              </div>
            </div>
          </div>

          {/* End Date & Hour */}
          <div>
            <label className="block text-xs font-bold text-slate-300 uppercase tracking-wider mb-1.5 flex items-center justify-between">
              <span className="flex items-center gap-1.5">
                <Calendar className="w-3.5 h-3.5 text-indigo-400" />
                Ngày Kết Thúc
              </span>
              <span className="text-[11px] font-mono text-indigo-400 flex items-center gap-1">
                <Clock className="w-3 h-3 text-indigo-400" />
                {endTime.slice(0, 5) || '23:59'}
              </span>
            </label>
            <div className="flex items-center gap-2">
              <div className="relative flex-1">
                <input
                  type="text"
                  value={endDate}
                  onChange={(e) => setEndDate(e.target.value)}
                  disabled={isRunning}
                  placeholder="dd/mm/yyyy"
                  className="w-full bg-slate-950 border border-slate-700/80 rounded-xl pl-3 pr-8 py-2.5 text-xs text-slate-200 placeholder-slate-500 focus:outline-none focus:border-indigo-500 font-mono transition-all disabled:opacity-60"
                />
                <button
                  type="button"
                  disabled={isRunning}
                  onClick={() => {
                    try {
                      endDatePickerRef.current?.showPicker();
                    } catch (e) {
                      endDatePickerRef.current?.focus();
                    }
                  }}
                  className="absolute right-2 top-1/2 -translate-y-1/2 p-1 text-slate-400 hover:text-indigo-400 disabled:opacity-50 transition-colors"
                  title="Mở lịch chọn ngày"
                >
                  <Calendar className="w-3.5 h-3.5" />
                </button>
                <input
                  ref={endDatePickerRef}
                  type="date"
                  value={dmyToYmd(endDate)}
                  onChange={(e) => {
                    if (e.target.value) {
                      setEndDate(ymdToDmy(e.target.value));
                    }
                  }}
                  disabled={isRunning}
                  tabIndex={-1}
                  aria-hidden="true"
                  className="sr-only"
                />
              </div>

              {/* Hour Dropdown - End */}
              <div className="relative w-24 shrink-0">
                <select
                  value={endTime.split(':')[0] || '23'}
                  onChange={(e) => setEndTime(`${e.target.value}:59:59`)}
                  disabled={isRunning}
                  className="w-full bg-slate-950 border border-slate-700/80 rounded-xl pl-2.5 pr-6 py-2.5 text-xs text-slate-200 focus:outline-none focus:border-indigo-500 font-mono transition-all disabled:opacity-60 cursor-pointer appearance-none text-center"
                  title="Chọn giờ kết thúc (00h - 23h)"
                >
                  {HOURS.map((h) => (
                    <option key={h} value={h} className="bg-slate-900 text-slate-200">
                      {h === '23' ? '23:59' : `${h}:59`}
                    </option>
                  ))}
                </select>
                <Clock className="w-3.5 h-3.5 text-slate-400 absolute right-2 top-1/2 -translate-y-1/2 pointer-events-none" />
              </div>
            </div>
          </div>

          {/* Min-Max Likes Filter - Compact Box */}
          <div>
            <label className="block text-xs font-bold text-slate-300 uppercase tracking-wider mb-1.5 flex items-center justify-between">
              <span className="flex items-center gap-1.5 truncate">
                <ThumbsUp className="w-3.5 h-3.5 text-rose-400 shrink-0" />
                Lọc Like
              </span>
              <span className="text-[10px] font-mono text-slate-400 shrink-0">từ – đến</span>
            </label>
            <div className="flex items-center gap-1.5">
              <input
                type="number"
                min="0"
                value={minLikes}
                onChange={(e) => setMinLikes(e.target.value)}
                disabled={isRunning}
                placeholder="Từ"
                className="w-full bg-slate-950 border border-slate-700/80 rounded-xl px-2 py-2.5 text-xs text-slate-200 placeholder-slate-500 focus:outline-none focus:border-indigo-500 font-mono transition-all disabled:opacity-60 text-center"
                title="Số like tối thiểu (để trống nếu không giới hạn dưới)"
              />
              <span className="text-slate-500 text-xs shrink-0">–</span>
              <input
                type="number"
                min="0"
                value={maxLikes}
                onChange={(e) => setMaxLikes(e.target.value)}
                disabled={isRunning}
                placeholder="Đến"
                className="w-full bg-slate-950 border border-slate-700/80 rounded-xl px-2 py-2.5 text-xs text-slate-200 placeholder-slate-500 focus:outline-none focus:border-indigo-500 font-mono transition-all disabled:opacity-60 text-center"
                title="Số like tối đa (để trống nếu không giới hạn trên)"
              />
              {(minLikes || maxLikes) && !isRunning && (
                <button
                  type="button"
                  onClick={() => {
                    setMinLikes('');
                    setMaxLikes('');
                  }}
                  className="text-xs text-slate-400 hover:text-white px-1 shrink-0"
                  title="Xoá điều kiện like"
                >
                  ✕
                </button>
              )}
            </div>
          </div>
        </div>

        {/* Start / Stop Button Bar */}
        <div className="pt-2 flex items-center justify-end">
          <div className="flex items-center gap-3">
            {isRunning ? (
              <button
                type="button"
                onClick={handleStop}
                className="px-6 py-2.5 rounded-xl font-bold text-sm bg-gradient-to-r from-rose-600 to-red-600 hover:from-rose-500 hover:to-red-500 text-white shadow-lg shadow-rose-600/30 flex items-center gap-2 transition-all active:scale-95"
              >
                <Square className="w-4 h-4 fill-white" />
                Dừng Lại
              </button>
            ) : (
              <button
                type="button"
                onClick={handleStart}
                disabled={isStarting}
                className="px-7 py-2.5 rounded-xl font-bold text-sm bg-gradient-to-r from-indigo-600 via-indigo-500 to-violet-600 hover:from-indigo-500 hover:to-violet-500 text-white shadow-lg shadow-indigo-600/30 flex items-center gap-2 transition-all active:scale-95 disabled:opacity-60"
              >
                {isStarting ? <Loader2 className="w-4 h-4 animate-spin" /> : <Play className="w-4 h-4 fill-white" />}
                Bắt Đầu
              </button>
            )}
          </div>
        </div>
      </div>

      {/* Progress & Live Logs Strip */}
      {(isRunning || logs.length > 0) && (
        <div className="bg-slate-900/90 rounded-2xl border border-slate-800 p-4 shadow-xl space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-3 text-xs">
            <div className="flex items-center gap-4">
              <span className="font-bold text-slate-300 flex items-center gap-1.5">
                {isRunning && <span className="w-2.5 h-2.5 rounded-full bg-emerald-500 animate-ping inline-block" />}
                Tiến độ:
              </span>
              <span className="px-2.5 py-1 rounded-lg bg-indigo-500/10 text-indigo-300 border border-indigo-500/20 font-bold">
                Tìm thấy: {allPosts.length} link
              </span>
              {activeJob?.total_scanned !== undefined && (
                <span className="text-slate-400">
                  Đã duyệt qua: <b className="text-slate-200">{activeJob.total_scanned}</b> bài
                </span>
              )}
              {activeJob?.current_date_str && (
                <span className="text-slate-400">
                  Đang duyệt bài ngày: <b className="text-indigo-300">{activeJob.current_date_str}</b>
                </span>
              )}
            </div>

            {logs.length > 0 && (
              <button
                type="button"
                onClick={() => setLogs([])}
                className="text-[11px] text-slate-400 hover:text-slate-200 underline"
              >
                Xoá log
              </button>
            )}
          </div>

          {/* Terminal Box */}
          <div className="bg-slate-950 rounded-xl p-3 border border-slate-800 font-mono text-[11px] text-slate-300 max-h-36 overflow-y-auto space-y-1">
            {logs.map((msg, i) => (
              <div key={i} className="leading-relaxed flex items-start gap-1.5">
                <span className="text-indigo-400 shrink-0">›</span>
                <span className="break-all">{msg}</span>
              </div>
            ))}
            <div ref={logEndRef} />
          </div>
        </div>
      )}

      {/* Collected Links Results Section */}
      <div className="bg-slate-900/90 rounded-2xl border border-slate-800 p-5 shadow-xl space-y-4">
        {/* Results Header */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-slate-800">
          <div className="flex items-center gap-2.5">
            <h2 className="font-bold text-base text-white">Danh Sách Link Thu Thập Được</h2>
            <span className="text-xs font-mono font-bold px-2.5 py-0.5 rounded-full bg-indigo-600/30 text-indigo-300 border border-indigo-500/40">
              {(minLikes || maxLikes) ? `${filteredPosts.length} / ${allPosts.length} link` : `${allPosts.length} link`}
            </span>
          </div>

          {/* Action Buttons */}
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={filteredPosts.length === 0}
              onClick={handleCopyAll}
              className={`px-3 py-1.5 rounded-xl font-bold text-xs flex items-center gap-1.5 border transition-all ${
                copiedAll
                  ? 'bg-emerald-600 text-white border-emerald-500'
                  : 'bg-indigo-600 hover:bg-indigo-500 text-white border-indigo-500 shadow-sm disabled:opacity-40'
              }`}
            >
              {copiedAll ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
              {copiedAll ? 'Đã Sao Chép!' : `Sao Chép Tất Cả (${filteredPosts.length})`}
            </button>

            <button
              type="button"
              disabled={filteredPosts.length === 0}
              onClick={handleTransferToBatch}
              className="px-3 py-1.5 rounded-xl font-bold text-xs bg-violet-600 hover:bg-violet-500 text-white border border-violet-500 shadow-sm flex items-center gap-1.5 transition-all disabled:opacity-40"
              title="Đưa toàn bộ link đang hiển thị sang tab Cào Bài Hàng Loạt để tải ảnh/video và lưu vào kho"
            >
              <Send className="w-3.5 h-3.5" />
              Cào Hàng Loạt ({filteredPosts.length})
            </button>

            <button
              type="button"
              disabled={filteredPosts.length === 0}
              onClick={handleExportTxt}
              className="px-3 py-1.5 rounded-xl font-semibold text-xs bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 flex items-center gap-1.5 transition-all disabled:opacity-40"
              title="Tải về máy file .txt chứa danh sách link"
            >
              <Download className="w-3.5 h-3.5" />
              Tải TXT ({filteredPosts.length})
            </button>

            {allPosts.length > 0 && !isRunning && (
              <button
                type="button"
                onClick={handleRefresh}
                className="px-2.5 py-1.5 rounded-xl font-semibold text-xs bg-slate-800 hover:bg-slate-700 text-slate-300 hover:text-white border border-slate-700 flex items-center gap-1.5 transition-all shadow-sm active:scale-95"
                title="Làm mới danh sách (xóa kết quả cũ để sẵn sàng cào mới)"
              >
                <RotateCcw className="w-3.5 h-3.5 text-indigo-400" />
                <span>Làm mới</span>
              </button>
            )}
          </div>
        </div>

        {/* Filter bar if items exist */}
        {allPosts.length > 0 && (
          <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5">
            <div className="relative flex-1">
              <Search className="w-4 h-4 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={searchFilter}
                onChange={(e) => setSearchFilter(e.target.value)}
                placeholder="Tìm kiếm tác giả, nội dung bài viết hoặc mã ID..."
                className="w-full bg-slate-950 border border-slate-800 rounded-xl pl-9 pr-4 py-2 text-xs text-slate-200 placeholder-slate-500 focus:outline-none focus:border-indigo-500"
              />
            </div>

            <div className="flex items-center gap-1.5 bg-slate-950 border border-slate-800 rounded-xl px-3 py-1.5 focus-within:border-indigo-500 shrink-0">
              <ThumbsUp className="w-3.5 h-3.5 text-rose-400 shrink-0" />
              <span className="text-xs text-slate-400 font-medium whitespace-nowrap">Lọc từ:</span>
              <input
                type="number"
                min="0"
                value={minLikes}
                onChange={(e) => setMinLikes(e.target.value)}
                placeholder="0"
                title="Số like tối thiểu"
                className="w-16 bg-slate-900 border border-slate-700/80 rounded px-1.5 py-0.5 text-xs text-slate-200 placeholder-slate-600 focus:outline-none focus:border-indigo-500 text-center font-mono"
              />
              <span className="text-xs text-slate-400 whitespace-nowrap">đến</span>
              <input
                type="number"
                min="0"
                value={maxLikes}
                onChange={(e) => setMaxLikes(e.target.value)}
                placeholder="∞"
                title="Số like tối đa (để trống = không giới hạn)"
                className="w-16 bg-slate-900 border border-slate-700/80 rounded px-1.5 py-0.5 text-xs text-slate-200 placeholder-slate-600 focus:outline-none focus:border-indigo-500 text-center font-mono"
              />
              <span className="text-xs text-slate-400 whitespace-nowrap">like</span>
              {(minLikes || maxLikes) && (
                <button
                  type="button"
                  onClick={() => {
                    setMinLikes('');
                    setMaxLikes('');
                  }}
                  className="text-slate-500 hover:text-slate-300 text-xs px-1 ml-0.5"
                  title="Xoá lọc like"
                >
                  ✕
                </button>
              )}
            </div>
          </div>
        )}

        {/* Filtered empty state */}
        {allPosts.length > 0 && filteredPosts.length === 0 && (
          <div className="py-10 text-center space-y-2 border border-dashed border-slate-800 rounded-xl bg-slate-950/20">
            <p className="text-xs font-semibold text-slate-300">
              Không có bài viết nào phù hợp với điều kiện lọc
            </p>
            <p className="text-[11px] text-slate-500">
              {minLikes && maxLikes
                ? `(Không có bài viết nào trong khoảng ${minLikes} – ${maxLikes} like)`
                : minLikes
                  ? `(Không có bài viết nào từ ${minLikes} like trở lên)`
                  : maxLikes
                    ? `(Không có bài viết nào từ ${maxLikes} like trở xuống)`
                    : ''}
            </p>
            <button
              type="button"
              onClick={() => {
                setMinLikes('');
                setMaxLikes('');
                setSearchFilter('');
              }}
              className="text-xs text-indigo-400 hover:underline pt-1 inline-block"
            >
              Xoá bộ lọc để xem toàn bộ {allPosts.length} bài viết
            </button>
          </div>
        )}

        {/* Empty State */}
        {allPosts.length === 0 && (
          <div className="py-14 text-center space-y-3">
            <div className="w-14 h-14 rounded-2xl bg-slate-800/60 border border-slate-700/60 flex items-center justify-center mx-auto text-slate-500">
              <Link2 className="w-7 h-7" />
            </div>
            <div>
              <p className="text-sm font-semibold text-slate-300">Chưa có link bài viết nào</p>
              <p className="text-xs text-slate-500 max-w-md mx-auto mt-1">
                Nhập ID nhóm Facebook, chọn ngày bắt đầu và kết thúc rồi nhấn <b>“Bắt Đầu”</b> để hệ thống tự động quét và thu thập link.
              </p>
            </div>
          </div>
        )}

        {/* List of Posts */}
        {allPosts.length > 0 && (
          <div className="divide-y divide-slate-800/80 border border-slate-800 rounded-xl overflow-hidden bg-slate-950/40">
            {filteredPosts.map((post, idx) => (
              <div
                key={post.id}
                className="p-3.5 hover:bg-slate-900/60 transition-colors flex flex-col sm:flex-row sm:items-center justify-between gap-3"
              >
                {/* Left side: Index, Date, Author, Caption snippet */}
                <div className="flex items-start gap-3 min-w-0 flex-1">
                  <span className="text-xs font-mono font-bold text-slate-500 w-7 shrink-0 pt-0.5">
                    #{allPosts.length - idx}
                  </span>

                  <div className="min-w-0 flex-1 space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-xs font-mono font-semibold px-2 py-0.5 rounded-md bg-slate-800 text-slate-300 border border-slate-700/80 flex items-center gap-1 shrink-0">
                        <Clock className="w-3 h-3 text-indigo-400" />
                        {post.date_str}
                      </span>
                      {post.author && (
                        <span className="text-xs font-bold text-slate-200 truncate">
                          {post.author}
                        </span>
                      )}
                      {typeof post.like_count === 'number' && (
                        <span className="text-[11px] font-bold px-2 py-0.5 rounded-md bg-rose-500/10 text-rose-300 border border-rose-500/20 flex items-center gap-1 shrink-0" title="Lượt thích / Cảm xúc">
                          <ThumbsUp className="w-3 h-3 text-rose-400" />
                          {post.like_count.toLocaleString()}
                        </span>
                      )}
                      {typeof post.comment_count === 'number' && (
                        <span className="text-[11px] font-bold px-2 py-0.5 rounded-md bg-sky-500/10 text-sky-300 border border-sky-500/20 flex items-center gap-1 shrink-0" title="Bình luận">
                          <MessageCircle className="w-3 h-3 text-sky-400" />
                          {post.comment_count.toLocaleString()}
                        </span>
                      )}
                    </div>

                    {post.caption && (
                      <p className="text-xs text-slate-400 line-clamp-2 leading-relaxed">
                        {post.caption}
                      </p>
                    )}

                    <div className="font-mono text-[11px] text-indigo-400/90 truncate max-w-xl">
                      {post.url}
                    </div>
                  </div>
                </div>

                {/* Right side: Action buttons */}
                <div className="flex items-center gap-2 self-end sm:self-center shrink-0">
                  <button
                    type="button"
                    onClick={() => handleCopySingle(post.url, post.id)}
                    className="px-2.5 py-1.5 rounded-lg text-xs font-semibold bg-slate-800 hover:bg-slate-700 text-slate-300 hover:text-white border border-slate-700 flex items-center gap-1 transition-all"
                    title="Sao chép link"
                  >
                    {copiedSingleId === post.id ? (
                      <>
                        <Check className="w-3.5 h-3.5 text-emerald-400" />
                        <span className="text-emerald-400">Đã chép</span>
                      </>
                    ) : (
                      <>
                        <Copy className="w-3.5 h-3.5" />
                        <span>Chép link</span>
                      </>
                    )}
                  </button>

                  <a
                    href={post.url}
                    target="_blank"
                    rel="noreferrer"
                    className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 border border-transparent hover:border-slate-700 transition-all"
                    title="Mở bài viết trên Facebook"
                  >
                    <ExternalLink className="w-4 h-4" />
                  </a>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};
