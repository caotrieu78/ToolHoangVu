import React, { useState, useEffect } from 'react';
import { Users, UserPlus, Plus, Upload, Copy, CheckCircle2, AlertCircle, X, Edit, Trash2, Zap, RefreshCw, Folder, Flag } from 'lucide-react';
import { api } from '../../services/api';
import { Account, Fanpage } from '../../types';
import { GroupManager } from './GroupManager';
import { FanpageManager } from './FanpageManager';

interface AccountsTabProps {
  showToast: (msg: string, type?: 'success' | 'error' | 'info') => void;
  onNavigateTab?: (tab: 'group' | 'publish') => void;
}

export const AccountsTab: React.FC<AccountsTabProps> = ({ showToast, onNavigateTab }) => {
  const [activeSubTab, setActiveSubTab] = useState<'accounts' | 'fanpages' | 'groups'>(() => {
    const params = new URLSearchParams(window.location.search);
    const urlTab = params.get('tab');
    if (urlTab === 'accounts' || urlTab === 'fanpages' || urlTab === 'groups') {
      return urlTab;
    }
    const saved = localStorage.getItem('accounts_active_subtab');
    if (saved === 'accounts' || saved === 'fanpages' || saved === 'groups') {
      return saved;
    }
    return 'accounts';
  });

  useEffect(() => {
    localStorage.setItem('accounts_active_subtab', activeSubTab);
    const url = new URL(window.location.href);
    if (url.pathname.replace(/^\/+|\/+$/g, '').toLowerCase() === 'accounts') {
      if (url.searchParams.get('tab') !== activeSubTab) {
        url.searchParams.set('tab', activeSubTab);
        window.history.replaceState(window.history.state, '', `${url.pathname}${url.search}`);
      }
    }
  }, [activeSubTab]);
  const [accounts, setAccounts] = useState<Account[]>([]);
  const [fanpages, setFanpages] = useState<Fanpage[]>([]);
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [showImportModal, setShowImportModal] = useState(false);
  const [editingAcc, setEditingAcc] = useState<Account | null>(null);

  // Form states: Account Details
  const [accUid, setAccUid] = useState('');
  const [accName, setAccName] = useState('');
  const [accProxy, setAccProxy] = useState('');

  // BeanTool Cookie states
  const [cookiePasteRaw, setCookiePasteRaw] = useState('');
  const [ckCuser, setCkCuser] = useState('');
  const [ckXs, setCkXs] = useState('');
  const [ckDatr, setCkDatr] = useState('');
  const [ckFr, setCkFr] = useState('');
  const [ckSb, setCkSb] = useState('');

  // Bulk import
  const [rawImportData, setRawImportData] = useState('');
  const [importProxy, setImportProxy] = useState('');
  const [checkingId, setCheckingId] = useState<string | null>(null);
  const [duplicatingId, setDuplicatingId] = useState<string | null>(null);

  useEffect(() => {
    loadAccounts();
    loadFanpages();
  }, []);

  const loadFanpages = async () => {
    try {
      const list = await api.getFanpages();
      setFanpages(list);
    } catch (e) {}
  };

  const loadAccounts = async () => {
    try {
      const list = await api.getAccounts();
      // Assure created_at ascending (tạo trước nằm đầu)
      list.sort((a, b) => (a.created_at || 0) - (b.created_at || 0));
      setAccounts(list);
    } catch (e: any) {
      showToast(e.message, 'error');
    }
  };

  const parseCookieString = (cookieStr: string, currentUid: string = '') => {
    if (!cookieStr) {
      setCkCuser('');
      setCkXs('');
      setCkDatr('');
      setCkFr('');
      setCkSb('');
      return;
    }
    const matchCuser = cookieStr.match(/c_user=([^;]+)/);
    const matchXs = cookieStr.match(/xs=([^;]+)/);
    const matchDatr = cookieStr.match(/datr=([^;]+)/);
    const matchFr = cookieStr.match(/fr=([^;]+)/);
    const matchSb = cookieStr.match(/sb=([^;]+)/);

    const cuser = matchCuser ? matchCuser[1].trim() : '';
    setCkCuser(cuser);
    setCkXs(matchXs ? matchXs[1].trim() : '');
    setCkDatr(matchDatr ? matchDatr[1].trim() : '');
    setCkFr(matchFr ? matchFr[1].trim() : '');
    setCkSb(matchSb ? matchSb[1].trim() : '');

    if (cuser && !currentUid) {
      setAccUid(cuser);
    }
  };

  const onPasteCookieRaw = (raw: string) => {
    setCookiePasteRaw(raw);
    parseCookieString(raw, accUid);
  };

  const buildCookieString = () => {
    const parts: string[] = [];
    if (ckCuser) parts.push(`c_user=${ckCuser}`);
    if (ckXs) parts.push(`xs=${ckXs}`);
    if (ckDatr) parts.push(`datr=${ckDatr}`);
    if (ckFr) parts.push(`fr=${ckFr}`);
    if (ckSb) parts.push(`sb=${ckSb}`);
    return parts.join('; ');
  };

  const handleOpenCreate = (acc?: Account) => {
    setCookiePasteRaw('');
    if (acc) {
      setEditingAcc(acc);
      setAccUid(acc.uid);
      setAccName(acc.name);
      setAccProxy(acc.proxy || '');
      parseCookieString(acc.cookie || '', acc.uid);
    } else {
      setEditingAcc(null);
      setAccUid('');
      setAccName('');
      setAccProxy('');
      parseCookieString('');
    }
    setShowCreateModal(true);
  };

  const handleSaveAccount = async (e: React.FormEvent) => {
    e.preventDefault();
    const uid = accUid.trim();
    if (!uid) {
      showToast('Vui lòng nhập UID Facebook!', 'error');
      return;
    }
    if (!ckCuser || !ckXs || !ckDatr) {
      showToast('Vui lòng nhập đủ cookie bắt buộc: c_user, xs, datr', 'error');
      return;
    }

    const cookie = buildCookieString();
    try {
      if (editingAcc) {
        await api.updateAccount(editingAcc.id, {
          name: accName || `FB ${uid}`,
          cookie,
          proxy: accProxy,
        });
        showToast('Đã cập nhật tài khoản!', 'success');
      } else {
        await api.createAccount({
          uid,
          name: accName || `FB ${uid}`,
          cookie,
          proxy: accProxy,
        });
        showToast('Đã thêm tài khoản Facebook mới!', 'success');
      }
      setShowCreateModal(false);
      loadAccounts();
    } catch (err: any) {
      showToast(err.message, 'error');
    }
  };

  const handleDelete = async (id: string) => {
    if (!confirm('Bạn có chắc chắn muốn xóa tài khoản Facebook này?')) return;
    try {
      await api.deleteAccount(id);
      showToast('Đã xóa tài khoản!', 'success');
      loadAccounts();
    } catch (e: any) {
      showToast(e.message, 'error');
    }
  };

  const handleDuplicate = async (acc: Account) => {
    if (duplicatingId) return;
    try {
      setDuplicatingId(acc.id);
      const newAcc = await api.duplicateAccount(acc.id);
      showToast(`Đã nhân bản "${newAcc.name}" (profile Chromium tách biệt) để chạy đa luồng!`, 'success');
      loadAccounts();
    } catch (e: any) {
      showToast(e.message || 'Không thể nhân bản tài khoản', 'error');
    } finally {
      setDuplicatingId(null);
    }
  };

  const handleCheckLive = async (id: string) => {
    try {
      setCheckingId(id);
      const res = await api.checkLiveAccount(id);
      showToast(
        res.is_live ? 'Tài khoản đang Live!' : `Tài khoản ${res.account_status}`,
        res.is_live ? 'success' : 'error'
      );
      loadAccounts();
    } catch (e: any) {
      showToast(e.message, 'error');
    } finally {
      setCheckingId(null);
    }
  };

  const handleImport = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!rawImportData.trim()) return;
    try {
      const res = await api.importAccounts(rawImportData, importProxy);
      showToast(`Đã nhập thành công ${res.imported} tài khoản!`, 'success');
      setShowImportModal(false);
      setRawImportData('');
      setImportProxy('');
      loadAccounts();
    } catch (e: any) {
      showToast(e.message, 'error');
    }
  };

  const [checkingAll, setCheckingAll] = useState(false);

  const handleCheckLiveAll = async () => {
    if (accounts.length === 0) return;
    try {
      setCheckingAll(true);
      showToast('Đang kiểm tra trạng thái toàn bộ tài khoản (chuẩn BeanTool)...', 'info');
      for (const acc of accounts) {
        await api.checkLiveAccount(acc.id);
      }
      showToast('Đã kiểm tra xong toàn bộ tài khoản!', 'success');
      loadAccounts();
    } catch (e: any) {
      showToast(e.message || 'Lỗi kiểm tra tài khoản', 'error');
    } finally {
      setCheckingAll(false);
    }
  };

  const handleCopy = (txt: string) => {
    navigator.clipboard.writeText(txt);
    showToast('Đã copy cookie vào clipboard!', 'success');
  };

  return (
    <div className="space-y-4">
      {/* Sub-tab Navigation */}
      <div className="flex items-center gap-2 p-1.5 rounded-2xl bg-slate-900/90 border border-slate-800 w-fit backdrop-blur-md shadow-lg">
        <button
          onClick={() => setActiveSubTab('accounts')}
          className={`flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-semibold transition-all ${
            activeSubTab === 'accounts'
              ? 'bg-gradient-to-r from-indigo-600 to-violet-600 text-white shadow-md shadow-indigo-600/30'
              : 'text-slate-400 hover:text-white hover:bg-slate-800/60'
          }`}
        >
          <Users className="w-4 h-4" />
          <span>Tài Khoản Facebook</span>
          <span
            className={`text-[10px] px-1.5 py-0.5 rounded-full font-mono ${
              activeSubTab === 'accounts' ? 'bg-white/20 text-white' : 'bg-slate-800 text-slate-400'
            }`}
          >
            {accounts.length}
          </span>
        </button>

        <button
          onClick={() => setActiveSubTab('fanpages')}
          className={`flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-semibold transition-all ${
            activeSubTab === 'fanpages'
              ? 'bg-gradient-to-r from-amber-500 to-orange-600 text-white shadow-md shadow-amber-600/30'
              : 'text-slate-400 hover:text-white hover:bg-slate-800/60'
          }`}
        >
          <Flag className="w-4 h-4" />
          <span>Fanpage</span>
          <span
            className={`text-[10px] px-1.5 py-0.5 rounded-full font-mono ${
              activeSubTab === 'fanpages' ? 'bg-white/20 text-white' : 'bg-slate-800 text-slate-400'
            }`}
          >
            {fanpages.length}
          </span>
        </button>

        <button
          onClick={() => setActiveSubTab('groups')}
          className={`flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-semibold transition-all ${
            activeSubTab === 'groups'
              ? 'bg-gradient-to-r from-indigo-600 to-violet-600 text-white shadow-md shadow-indigo-600/30'
              : 'text-slate-400 hover:text-white hover:bg-slate-800/60'
          }`}
        >
          <Folder className="w-4 h-4" />
          <span>Nhóm Facebook</span>
        </button>
      </div>

      {activeSubTab === 'groups' ? (
        <GroupManager showToast={showToast} onNavigateTab={onNavigateTab} />
      ) : activeSubTab === 'fanpages' ? (
        <FanpageManager
          accounts={accounts}
          showToast={showToast}
          onFanpagesChanged={loadFanpages}
        />
      ) : (
        <>
          {/* Top Bar */}
          <div className="glass-panel rounded-2xl p-5 border border-slate-800 flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <h3 className="text-base font-bold text-white flex items-center gap-2">
            <Users className="w-4 h-4 text-indigo-400" />
            Quản Lý Tài Khoản Facebook
          </h3>
          <p className="text-xs text-slate-400 mt-0.5">
            Quản lý danh sách tài khoản Facebook để lên lịch đăng bài.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            onClick={handleCheckLiveAll}
            disabled={checkingAll || accounts.length === 0}
            className="px-4 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 border border-slate-700 text-slate-200 text-xs font-bold transition flex items-center gap-1.5 disabled:opacity-50"
            title="Kiểm tra trạng thái Live/Die toàn bộ tài khoản theo chuẩn BeanTool"
          >
            <RefreshCw className={`w-3.5 h-3.5 text-emerald-400 ${checkingAll ? 'animate-spin' : ''}`} />
            <span>Check Live Tất Cả</span>
          </button>
          <button
            onClick={() => setShowImportModal(true)}
            className="px-4 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 border border-slate-700 text-slate-200 text-xs font-bold transition flex items-center gap-1.5"
          >
            <Upload className="w-3.5 h-3.5" />
            <span>Nhập Hàng Loạt</span>
          </button>
          <button
            onClick={() => handleOpenCreate()}
            className="px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-bold transition flex items-center gap-1.5 shadow-md shadow-indigo-600/30"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Thêm Tài Khoản</span>
          </button>
        </div>
      </div>

      {/* Accounts Table Card */}
      <div className="glass-panel rounded-2xl border border-slate-800 overflow-x-auto">
        <table className="w-full text-left border-collapse text-xs min-w-[620px]">
          <thead>
            <tr className="border-b border-slate-800 bg-slate-900/80 text-slate-400 uppercase font-semibold text-[11px]">
              <th className="p-3.5">Tài Khoản (Tên & UID)</th>
              <th className="p-3.5 text-center">Trạng Thái</th>
              <th className="p-3.5">Cookie Facebook</th>
              <th className="p-3.5 text-right">Thao Tác</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-800/60 text-slate-300">
            {accounts.length === 0 ? (
              <tr>
                <td colSpan={4} className="p-8 text-center text-slate-500 text-xs">
                  Chưa có tài khoản Facebook nào. Hãy bấm "Thêm Tài Khoản" hoặc "Nhập Hàng Loạt" để thêm.
                </td>
              </tr>
            ) : (
              accounts.map((acc) => {
                const statusBadge =
                  acc.status === 'Live' ? (
                    <span className="px-2 py-0.5 rounded-full bg-emerald-500/20 text-emerald-400 font-bold border border-emerald-500/30">
                      Live
                    </span>
                  ) : acc.status === 'Die' ? (
                    <span className="px-2 py-0.5 rounded-full bg-rose-500/20 text-rose-400 font-bold border border-rose-500/30">
                      Die / Checkpoint
                    </span>
                  ) : (
                    <span className="px-2 py-0.5 rounded-full bg-slate-800 text-slate-400 font-semibold border border-slate-700">
                      Chưa kiểm tra
                    </span>
                  );

                const shortCookie = acc.cookie ? `${acc.cookie.substring(0, 35)}...` : '(Rỗng)';

                return (
                  <tr key={acc.id} className="hover:bg-slate-900/40 transition">
                    <td className="p-3.5">
                      <div className="font-bold text-white text-xs">{acc.name || 'Facebook User'}</div>
                      <div className="flex items-center gap-2 mt-0.5">
                        <span className="font-mono text-[11px] text-slate-400">UID: {acc.uid}</span>
                        {(() => {
                          const fpCount = fanpages.filter((fp) => fp.account_uid === acc.uid).length;
                          return fpCount > 0 ? (
                            <button
                              type="button"
                              onClick={() => setActiveSubTab('fanpages')}
                              className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md bg-amber-500/15 border border-amber-500/30 text-amber-300 hover:bg-amber-500/25 text-[10px] font-semibold transition cursor-pointer"
                              title="Xem danh sách Fanpage thuộc nick này"
                            >
                              <Flag className="w-2.5 h-2.5" />
                              <span>{fpCount} Fanpage</span>
                            </button>
                          ) : null;
                        })()}
                      </div>
                    </td>
                    <td className="p-3.5 text-center">{statusBadge}</td>
                    <td className="p-3.5">
                      <div className="flex items-center gap-2 max-w-xs">
                        <span className="font-mono text-[11px] text-slate-400 truncate">{shortCookie}</span>
                        {acc.cookie && (
                          <button
                            onClick={() => handleCopy(acc.cookie)}
                            className="text-slate-400 hover:text-white shrink-0"
                            title="Copy Cookie"
                          >
                            <Copy className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                    </td>
                    <td className="p-3.5 text-right whitespace-nowrap">
                      <div className="flex items-center justify-end gap-2">
                        <button
                          type="button"
                          onClick={() => handleCheckLive(acc.id)}
                          disabled={checkingId === acc.id || checkingAll}
                          className="px-2.5 py-1.5 rounded-lg bg-emerald-500/10 hover:bg-emerald-500/20 active:bg-emerald-500/30 border border-emerald-500/30 hover:border-emerald-500/50 text-emerald-400 hover:text-emerald-300 text-xs font-medium flex items-center gap-1.5 transition active:scale-95 shadow-sm disabled:opacity-50 cursor-pointer"
                          title="Kiểm tra trạng thái Live/Die"
                        >
                          <RefreshCw className={`w-3.5 h-3.5 ${checkingId === acc.id ? 'animate-spin' : ''}`} />
                          <span>Check Live</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDuplicate(acc)}
                          disabled={duplicatingId !== null}
                          className="px-2.5 py-1.5 rounded-lg bg-violet-500/10 hover:bg-violet-500/20 active:bg-violet-500/30 border border-violet-500/30 hover:border-violet-500/50 text-violet-300 hover:text-violet-200 text-xs font-medium flex items-center gap-1.5 transition active:scale-95 shadow-sm disabled:opacity-50 cursor-pointer"
                          title="Nhân bản nick thành luồng đăng mới (profile Chromium tách biệt)"
                        >
                          <Copy className="w-3.5 h-3.5" />
                          <span>{duplicatingId === acc.id ? 'Đang nhân bản...' : 'Nhân bản'}</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => handleOpenCreate(acc)}
                          className="px-2.5 py-1.5 rounded-lg bg-indigo-500/10 hover:bg-indigo-500/20 active:bg-indigo-500/30 border border-indigo-500/30 hover:border-indigo-500/50 text-indigo-400 hover:text-indigo-300 text-xs font-medium flex items-center gap-1.5 transition active:scale-95 shadow-sm cursor-pointer"
                          title="Chỉnh sửa tài khoản"
                        >
                          <Edit className="w-3.5 h-3.5" />
                          <span>Sửa</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDelete(acc.id)}
                          className="px-2.5 py-1.5 rounded-lg bg-rose-500/10 hover:bg-rose-500/20 active:bg-rose-500/30 border border-rose-500/30 hover:border-rose-500/50 text-rose-400 hover:text-rose-300 text-xs font-medium flex items-center gap-1.5 transition active:scale-95 shadow-sm"
                          title="Xóa tài khoản"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                          <span>Xóa</span>
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>

      {/* Modal: Create/Edit Account (BeanTool Style) */}
      {showCreateModal && (
        <div
          className="fixed inset-0 bg-black/85 backdrop-blur-sm z-50 flex items-center justify-center p-4 overflow-y-auto"
          onClick={() => setShowCreateModal(false)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="bg-slate-900 border border-slate-800 rounded-2xl w-full max-w-2xl max-h-[92vh] flex flex-col overflow-hidden shadow-2xl my-auto animate-in fade-in zoom-in-95 duration-150"
          >
            {/* Modal Header */}
            <div className="px-6 py-4 border-b border-slate-800 flex items-center justify-between bg-slate-950/40">
              <h3 className="font-bold text-base text-white flex items-center gap-2.5">
                <UserPlus className="w-5 h-5 text-indigo-400" />
                <span>{editingAcc ? 'Chỉnh Sửa Tài Khoản' : 'Thêm Tài Khoản Thủ Công'}</span>
              </h3>
              <button
                type="button"
                onClick={() => setShowCreateModal(false)}
                className="text-slate-400 hover:text-white p-1.5 rounded-xl hover:bg-slate-800 transition"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSaveAccount} className="flex flex-col flex-1 min-h-0">
              <div className="p-6 overflow-y-auto space-y-5 text-sm flex-1">
                {/* Account Details: UID and Name */}
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-xs font-bold text-slate-300 uppercase tracking-wider mb-2">
                      UID Facebook <span className="text-rose-400">*</span>
                    </label>
                    <input
                      type="text"
                      value={accUid}
                      disabled={!!editingAcc}
                      onChange={(e) => setAccUid(e.target.value)}
                      placeholder="10008492817293"
                      required
                      className="w-full bg-slate-950 border border-slate-700/80 rounded-xl px-4 py-3 text-sm text-slate-100 font-mono focus:border-indigo-500 focus:outline-none transition-all placeholder-slate-600 disabled:opacity-50"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-bold text-slate-300 uppercase tracking-wider mb-2">
                      Tên Facebook / Tên gợi nhớ
                    </label>
                    <input
                      type="text"
                      value={accName}
                      onChange={(e) => setAccName(e.target.value)}
                      placeholder="VD: Nick Clone 01"
                      className="w-full bg-slate-950 border border-slate-700/80 rounded-xl px-4 py-3 text-sm text-slate-100 focus:border-indigo-500 focus:outline-none transition-all placeholder-slate-600"
                    />
                  </div>
                </div>

                {/* ===== COOKIE SECTION: CLEAN & SPACIOUS ===== */}
                <div className="space-y-3 pt-3 border-t border-slate-800/80">
                  <div>
                    <div className="flex items-center justify-between mb-2">
                      <label className="text-xs font-bold text-slate-300 uppercase tracking-wider flex items-center gap-1.5">
                        <Zap className="w-4 h-4 text-amber-400" />
                        Cookie Facebook
                      </label>
                      <span className="text-xs text-slate-400 font-normal">
                        Dán chuỗi cookie vào đây (tự động điền UID & các trường)
                      </span>
                    </div>
                    <input
                      type="text"
                      value={cookiePasteRaw}
                      onChange={(e) => onPasteCookieRaw(e.target.value)}
                      placeholder="c_user=...; xs=...; datr=...; fr=...; sb=..."
                      className="w-full bg-slate-950 border border-indigo-500/40 rounded-xl px-4 py-3 font-mono text-sm text-indigo-300 placeholder-slate-600 focus:border-indigo-400 focus:outline-none shadow-sm transition-all"
                    />
                  </div>

                  {/* Discrete Cookie Fields Grid - Clean & Large Inputs */}
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-3 pt-1">
                    {/* c_user */}
                    <div>
                      <label className="block text-xs font-semibold text-slate-300 mb-1.5 font-mono">
                        c_user <span className="text-rose-400 text-[11px] font-sans font-bold">(Bắt buộc)</span>
                      </label>
                      <input
                        type="text"
                        value={ckCuser}
                        onChange={(e) => setCkCuser(e.target.value)}
                        placeholder="100012345678"
                        className="w-full bg-slate-950 border border-slate-700/80 rounded-xl px-3.5 py-2.5 font-mono text-sm text-slate-200 focus:border-indigo-500 focus:outline-none transition-all"
                      />
                    </div>

                    {/* xs */}
                    <div>
                      <label className="block text-xs font-semibold text-slate-300 mb-1.5 font-mono">
                        xs <span className="text-rose-400 text-[11px] font-sans font-bold">(Bắt buộc)</span>
                      </label>
                      <input
                        type="text"
                        value={ckXs}
                        onChange={(e) => setCkXs(e.target.value)}
                        placeholder="22%3AXXxxYYyy..."
                        className="w-full bg-slate-950 border border-slate-700/80 rounded-xl px-3.5 py-2.5 font-mono text-sm text-slate-200 focus:border-indigo-500 focus:outline-none transition-all"
                      />
                    </div>

                    {/* datr */}
                    <div>
                      <label className="block text-xs font-semibold text-slate-300 mb-1.5 font-mono">
                        datr <span className="text-rose-400 text-[11px] font-sans font-bold">(Bắt buộc)</span>
                      </label>
                      <input
                        type="text"
                        value={ckDatr}
                        onChange={(e) => setCkDatr(e.target.value)}
                        placeholder="ABCabc123XYZ..."
                        className="w-full bg-slate-950 border border-slate-700/80 rounded-xl px-3.5 py-2.5 font-mono text-sm text-slate-200 focus:border-indigo-500 focus:outline-none transition-all"
                      />
                    </div>

                    {/* fr */}
                    <div>
                      <label className="block text-xs font-semibold text-slate-400 mb-1.5 font-mono">
                        fr <span className="text-slate-500 text-[11px] font-sans font-normal">(Tùy chọn)</span>
                      </label>
                      <input
                        type="text"
                        value={ckFr}
                        onChange={(e) => setCkFr(e.target.value)}
                        placeholder="0jXXX..."
                        className="w-full bg-slate-950 border border-slate-700/80 rounded-xl px-3.5 py-2.5 font-mono text-sm text-slate-200 focus:border-indigo-500 focus:outline-none transition-all"
                      />
                    </div>

                    {/* sb */}
                    <div className="md:col-span-2">
                      <label className="block text-xs font-semibold text-slate-400 mb-1.5 font-mono">
                        sb <span className="text-slate-500 text-[11px] font-sans font-normal">(Tùy chọn)</span>
                      </label>
                      <input
                        type="text"
                        value={ckSb}
                        onChange={(e) => setCkSb(e.target.value)}
                        placeholder="YYYyyy..."
                        className="w-full bg-slate-950 border border-slate-700/80 rounded-xl px-3.5 py-2.5 font-mono text-sm text-slate-200 focus:border-indigo-500 focus:outline-none transition-all"
                      />
                    </div>
                  </div>
                </div>

                {/* Proxy (Tùy chọn) */}
                <div className="pt-3 border-t border-slate-800/80">
                  <label className="block text-xs font-bold text-slate-300 uppercase tracking-wider mb-2">
                    Proxy <span className="text-slate-500 text-xs font-normal lowercase">(tùy chọn)</span>
                  </label>
                  <input
                    type="text"
                    value={accProxy}
                    onChange={(e) => setAccProxy(e.target.value)}
                    placeholder="http://user:pass@ip:port hoặc IP:Port"
                    className="w-full bg-slate-950 border border-slate-700/80 rounded-xl px-4 py-3 text-sm text-slate-200 font-mono focus:border-indigo-500 focus:outline-none placeholder-slate-600 transition-all"
                  />
                  <span className="text-xs text-slate-500 mt-1 block">
                    Định dạng: IP:Port hoặc IP:Port:User:Pass hoặc http://user:pass@ip:port
                  </span>
                </div>
              </div>

              {/* Modal Footer */}
              <div className="px-6 py-4 border-t border-slate-800 flex items-center justify-end gap-3 bg-slate-950/40">
                <button
                  type="button"
                  onClick={() => setShowCreateModal(false)}
                  className="px-5 py-2.5 rounded-xl text-slate-400 hover:text-white text-sm font-semibold transition"
                >
                  Hủy
                </button>
                <button
                  type="submit"
                  className="px-6 py-2.5 rounded-xl bg-gradient-to-r from-indigo-600 via-indigo-500 to-purple-600 hover:from-indigo-500 hover:to-purple-500 text-white text-sm font-bold shadow-lg shadow-indigo-600/30 transition active:scale-95 cursor-pointer"
                >
                  {editingAcc ? 'Lưu Thay Đổi' : 'Thêm Tài Khoản'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal: Bulk Import */}
      {showImportModal && (
        <div
          className="fixed inset-0 bg-black/85 backdrop-blur-sm z-50 flex items-center justify-center p-4 overflow-y-auto"
          onClick={() => setShowImportModal(false)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="bg-slate-900 border border-slate-800 rounded-2xl w-full max-w-xl p-5 space-y-4 shadow-2xl"
          >
            <div className="flex items-center justify-between border-b border-slate-800 pb-3">
              <h3 className="font-bold text-sm text-white flex items-center gap-2">
                <Upload className="w-4 h-4 text-indigo-400" />
                Nhập Hàng Loạt Tài Khoản Facebook
              </h3>
              <button onClick={() => setShowImportModal(false)} className="text-slate-400 hover:text-white">
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleImport} className="space-y-3 text-xs">
              <div>
                <label className="block font-semibold text-slate-300 mb-1">
                  Dán danh sách tài khoản (Mỗi nick 1 dòng):
                </label>
                <p className="text-[11px] text-slate-400 mb-1.5">
                  Định dạng hỗ trợ: <code className="text-indigo-400 font-mono">UID|Pass|2FA|Cookie</code> hoặc chuỗi <code className="text-indigo-400 font-mono">c_user=...; xs=...;</code>
                </p>
                <textarea
                  rows={6}
                  value={rawImportData}
                  onChange={(e) => setRawImportData(e.target.value)}
                  placeholder={`10008492817293|Password123|JBSWY3DPEHPK3PXP|c_user=10008492817293; xs=...;
10009281928371|Password456|c_user=10009281928371; xs=...;`}
                  className="w-full bg-slate-950 border border-slate-800 rounded-xl p-3 text-xs text-slate-200 font-mono focus:ring-2 focus:ring-indigo-500 focus:outline-none"
                />
              </div>

              <div>
                <label className="block font-semibold text-slate-300 mb-1">Proxy mặc định (Tùy chọn):</label>
                <input
                  type="text"
                  value={importProxy}
                  onChange={(e) => setImportProxy(e.target.value)}
                  placeholder="http://user:pass@ip:port"
                  className="w-full bg-slate-950 border border-slate-800 rounded-xl p-2.5 text-xs text-slate-200 font-mono focus:ring-2 focus:ring-indigo-500 focus:outline-none"
                />
              </div>

              <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-800">
                <button
                  type="button"
                  onClick={() => setShowImportModal(false)}
                  className="px-4 py-2 rounded-xl text-slate-400 hover:text-white"
                >
                  Hủy
                </button>
                <button
                  type="submit"
                  className="px-5 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white font-bold shadow-md shadow-indigo-600/30"
                >
                  Bắt Đầu Nhập
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
        </>
      )}
    </div>
  );
};
