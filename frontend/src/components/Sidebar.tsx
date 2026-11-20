import React from 'react';
import { DownloadCloud, Film, Send, Users, HardDrive, Image as ImageIcon, Video, Sparkles, Link2 } from 'lucide-react';

export type TabType = 'batch' | 'group' | 'vault' | 'publish' | 'accounts';

interface SidebarProps {
  activeTab: TabType;
  onSelectTab: (tab: TabType) => void;
  totalPosts: number;
  storageMb: number;
  videosCount: number;
  imagesCount: number;
  onOpenCleanup?: () => void;
}

export const Sidebar: React.FC<SidebarProps> = ({
  activeTab,
  onSelectTab,
  totalPosts,
  storageMb,
  videosCount,
  imagesCount,
  onOpenCleanup,
}) => {
  const navItems = [
    { id: 'batch' as TabType, label: 'Cào Bài Hàng Loạt', icon: DownloadCloud },
    { id: 'group' as TabType, label: 'Cào link group', icon: Link2 },
    { id: 'vault' as TabType, label: 'Kho Video & Bài Viết', icon: Film, badge: totalPosts },
    { id: 'publish' as TabType, label: 'Đăng Bài', icon: Send },
    { id: 'accounts' as TabType, label: 'Quản Lý Tài Khoản & Group', icon: Users },
  ];

  return (
    <aside className="w-full md:w-64 bg-slate-950/95 border-b md:border-b-0 md:border-r border-slate-800/80 flex flex-col justify-between shrink-0 z-30">
      <div>
        {/* Brand */}
        <div className="p-4 sm:p-5 pb-3 sm:pb-4 flex items-center gap-3 border-b border-slate-800/60">
          <div className="w-10 h-10 rounded-2xl bg-gradient-to-tr from-indigo-600 via-indigo-500 to-violet-500 flex items-center justify-center shadow-lg shadow-indigo-600/30 ring-1 ring-white/20 shrink-0">
            <Video className="w-5 h-5 text-white" />
          </div>
          <div className="min-w-0">
            <div className="flex items-center gap-1.5">
              <h1 className="font-extrabold text-sm sm:text-base tracking-tight text-white truncate">
                Tool Facebook
              </h1>
              <span className="text-[10px] font-bold px-1.5 py-0.5 rounded-md bg-indigo-500/20 text-indigo-400 border border-indigo-500/30 shrink-0">
                PRO
              </span>
            </div>
            <p className="text-[11px] text-slate-400 truncate">Tải & Quản lý bài viết</p>
          </div>
        </div>

        {/* Section Label */}
        <div className="px-4 pt-3 pb-1 hidden md:block">
          <span className="text-[10px] font-bold uppercase tracking-wider text-slate-500">
            Chức Năng Chính
          </span>
        </div>

        {/* Navigation */}
        <nav className="p-2 sm:p-3 flex md:flex-col gap-1.5 overflow-x-auto no-scrollbar">
          {navItems.map((item) => {
            const Icon = item.icon;
            const isActive = activeTab === item.id;
            return (
              <a
                key={item.id}
                href={`/${item.id}`}
                onClick={(e) => {
                  e.preventDefault();
                  onSelectTab(item.id);
                }}
                className={`shrink-0 md:w-full flex items-center gap-3 px-3.5 py-2.5 sm:py-3 rounded-xl text-xs sm:text-sm whitespace-nowrap transition-all text-left cursor-pointer no-underline ${
                  isActive
                    ? 'bg-gradient-to-r from-indigo-600 to-violet-600 text-white font-bold shadow-lg shadow-indigo-600/30 ring-1 ring-indigo-400'
                    : 'text-slate-300 font-semibold hover:text-white hover:bg-slate-800/80'
                }`}
              >
                <Icon className="w-4 h-4 shrink-0" />
                <span className="flex-1 text-left">{item.label}</span>
                {item.badge !== undefined && (
                  <span
                    className={`text-xs px-2 py-0.5 rounded-full font-mono font-bold shrink-0 ${
                      isActive ? 'bg-black/30 text-white' : 'bg-slate-800 text-slate-300'
                    }`}
                  >
                    {item.badge}
                  </span>
                )}
              </a>
            );
          })}
        </nav>
      </div>

      {/* Storage Footer */}
      <div className="hidden md:block p-3.5 border-t border-slate-800/80">
        <div className="bg-slate-900/80 rounded-2xl p-3 border border-slate-800/90 shadow-sm space-y-2">
          <div className="flex items-center justify-between text-xs text-slate-400">
            <span className="flex items-center gap-1.5 font-medium text-slate-300">
              <HardDrive className="w-3.5 h-3.5 text-indigo-400" /> Dung lượng kho
            </span>
            <span className="font-mono font-bold text-indigo-300">{(storageMb || 0).toFixed(2)} MB</span>
          </div>
          <div className="grid grid-cols-2 gap-2 text-[11px] text-slate-400 pt-2 border-t border-slate-800/60 font-mono">
            <div className="flex items-center gap-1">
              <Film className="w-3 h-3 text-indigo-400" />
              <span className="text-white font-bold">{videosCount ?? 0}</span> video
            </div>
            <div className="flex items-center gap-1">
              <ImageIcon className="w-3 h-3 text-purple-400" />
              <span className="text-white font-bold">{imagesCount ?? 0}</span> ảnh
            </div>
          </div>
          {onOpenCleanup && (
            <button
              type="button"
              onClick={onOpenCleanup}
              className="w-full mt-2 py-1.5 px-2 rounded-xl bg-indigo-500/10 hover:bg-indigo-500/20 border border-indigo-500/25 hover:border-indigo-400/50 text-indigo-300 hover:text-white text-[11px] font-semibold flex items-center justify-center gap-1.5 transition cursor-pointer"
              title="Quét và xóa các tệp rác không còn sử dụng"
            >
              <Sparkles className="w-3.5 h-3.5 text-amber-400" />
              <span>Giải phóng dung lượng</span>
            </button>
          )}
        </div>
      </div>
    </aside>
  );
};
