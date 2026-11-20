import React, { useState, useEffect } from 'react';
import { Sidebar, TabType } from './components/Sidebar';
import { BatchTab } from './components/BatchScraper/BatchTab';
import { GroupTab } from './components/GroupScraper/GroupTab';
import { VaultTab } from './components/MediaVault/VaultTab';
import { PublishTab } from './components/Publish/PublishTab';
import { AccountsTab } from './components/Accounts/AccountsTab';
import { ToastContainer, ToastMessage } from './components/Toast';
import { StorageCleanupModal } from './components/StorageCleanupModal';
import { api } from './services/api';
import { Category } from './types';

const getTabFromUrl = (): TabType => {
  const path = window.location.pathname.replace(/^\/+|\/+$/g, '').toLowerCase();
  const hash = window.location.hash.replace(/^#\/?/, '').toLowerCase();
  const target = path || hash;
  if (target === 'vault') return 'vault';
  if (target === 'group') return 'group';
  if (target === 'publish') return 'publish';
  if (target === 'accounts') return 'accounts';
  return 'batch';
};

export const App: React.FC = () => {
  const [activeTab, setActiveTabState] = useState<TabType>(getTabFromUrl);
  const [batchInitialUrls, setBatchInitialUrls] = useState('');
  const [categories, setCategories] = useState<Category[]>([]);
  const [totalPosts, setTotalPosts] = useState(0);
  const [storageMb, setStorageMb] = useState(0);
  const [videosCount, setVideosCount] = useState(0);
  const [imagesCount, setImagesCount] = useState(0);
  const [showCleanupModal, setShowCleanupModal] = useState(false);
  const [toasts, setToasts] = useState<ToastMessage[]>([]);

  const handleSelectTab = (tab: TabType, pushState: boolean = true) => {
    setActiveTabState(tab);
    if (pushState) {
      const currentPath = window.location.pathname.replace(/^\/+|\/+$/g, '').toLowerCase();
      if (currentPath !== tab) {
        window.history.pushState({ tab }, '', `/${tab}`);
      }
    }
  };

  useEffect(() => {
    // Initial sync of URL if user visited root /
    const initial = getTabFromUrl();
    const currentPath = window.location.pathname.replace(/^\/+|\/+$/g, '').toLowerCase();
    if (!currentPath) {
      window.history.replaceState({ tab: initial }, '', `/${initial}`);
    }

    // Sync on browser Back / Forward buttons
    const handlePopState = () => {
      const poppedTab = getTabFromUrl();
      setActiveTabState(poppedTab);
      loadStats();
    };

    window.addEventListener('popstate', handlePopState);
    loadCategories();
    loadStats();

    return () => {
      window.removeEventListener('popstate', handlePopState);
    };
  }, []);

  const loadCategories = async () => {
    try {
      const cats = await api.getCategories();
      setCategories(cats);
    } catch (e) {}
  };

  const loadStats = async () => {
    try {
      const s = await api.getVaultStats();
      setTotalPosts(s.total_items);
      setStorageMb(s.total_size_mb);
      setVideosCount(s.videos_count);
      setImagesCount(s.images_count);
    } catch (e) {}
  };

  const showToast = (message: string, type: 'success' | 'error' | 'info' = 'info') => {
    const id = `${Date.now()}_${Math.random().toString(36).substring(2, 7)}`;
    setToasts((prev) => [...prev, { id, message, type }]);
    setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 4000);
  };

  const dismissToast = (id: string) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  };

  return (
    <div className="flex flex-col md:flex-row h-screen w-screen overflow-hidden bg-[#0b0f19]">
      {/* Modern Sidebar */}
      <Sidebar
        activeTab={activeTab}
        onSelectTab={(tab) => {
          handleSelectTab(tab);
          loadStats();
        }}
        totalPosts={totalPosts}
        storageMb={storageMb}
        videosCount={videosCount}
        imagesCount={imagesCount}
        onOpenCleanup={() => setShowCleanupModal(true)}
      />

      {/* Main Content Area */}
      <main id="main-content" className="flex-1 flex flex-col min-w-0 h-full overflow-y-auto overflow-x-hidden">
        <div className="p-3 sm:p-4 md:p-5 flex-1">
          {activeTab === 'batch' && (
            <BatchTab
              categories={categories}
              onOpenVault={() => {
                handleSelectTab('vault');
                loadStats();
              }}
              showToast={showToast}
              initialUrls={batchInitialUrls}
            />
          )}

          {activeTab === 'group' && (
            <GroupTab
              showToast={showToast}
              onTransferToBatch={(urls) => {
                setBatchInitialUrls(urls);
                handleSelectTab('batch');
              }}
              onOpenAccounts={() => handleSelectTab('accounts')}
            />
          )}

          {activeTab === 'vault' && (
            <VaultTab
              categories={categories}
              onRefreshCategories={() => {
                loadCategories();
                loadStats();
              }}
              showToast={showToast}
              onOpenCleanup={() => setShowCleanupModal(true)}
            />
          )}

          {activeTab === 'publish' && (
            <PublishTab
              categories={categories}
              onOpenAccounts={() => handleSelectTab('accounts')}
              showToast={showToast}
            />
          )}

          {activeTab === 'accounts' && (
            <AccountsTab showToast={showToast} onNavigateTab={handleSelectTab} />
          )}
        </div>
      </main>

      {/* Storage Cleanup Modal */}
      <StorageCleanupModal
        isOpen={showCleanupModal}
        onClose={() => setShowCleanupModal(false)}
        onSuccess={() => {
          loadStats();
          loadCategories();
        }}
        showToast={showToast}
      />

      {/* Toasts */}
      <ToastContainer toasts={toasts} onDismiss={dismissToast} />
    </div>
  );
};

export default App;
