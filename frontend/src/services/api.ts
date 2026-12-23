import { Category, VaultItem, VaultDatesResponse, VaultStatsResponse, StorageCleanupStats, Account, ScheduleItem, SavedGroup, Fanpage, BatchJob, GroupJob, GroupPost, PublishLogItem } from '../types';

async function req<T>(url: string, options?: RequestInit): Promise<T> {
  const res = await fetch(url, options);
  const json = await res.json();
  if (!res.ok || json.status === 'error') {
    throw new Error(json.detail || json.message || 'Yêu cầu thất bại');
  }
  return json.data !== undefined ? json.data : json;
}

export const api = {
  // Categories
  getCategories: () => req<Category[]>('/api/categories'),
  createCategory: (name: string, color: string) =>
    req<Category>('/api/categories', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name, color }),
    }),
  updateCategory: (id: string, name: string, color: string) =>
    req<Category>(`/api/categories/${id}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name, color }),
    }),
  deleteCategory: (id: string) =>
    req<{ success: boolean }>(`/api/categories/${id}`, { method: 'DELETE' }),

  // Vault
  getVaultDates: () => req<VaultDatesResponse>('/api/vault/dates'),
  getVaultStats: () => req<{ total_items: number; total_size_mb: number; videos_count: number; images_count: number }>('/api/vault/stats'),
  getVaultItems: (params: { category_id?: string; date?: string; media_type?: string; search?: string; page?: number; limit?: number }) => {
    const q = new URLSearchParams();
    if (params.category_id) q.set('category_id', params.category_id);
    if (params.date) q.set('date', params.date);
    if (params.media_type) q.set('media_type', params.media_type);
    if (params.search) q.set('search', params.search);
    if (params.page) q.set('page', String(params.page));
    if (params.limit) q.set('limit', String(params.limit));
    return req<{ total: number; page: number; limit: number; items: VaultItem[] }>(`/api/vault?${q.toString()}`);
  },
  getVaultItem: (id: string) => req<VaultItem>(`/api/vault/${id}`),
  updateVaultItem: (id: string, patch: { caption?: string; category_id?: string }) =>
    req<VaultItem>(`/api/vault/${id}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(patch),
    }),
  deleteVaultItem: (id: string) => req<{ success: boolean }>(`/api/vault/${id}`, { method: 'DELETE' }),
  batchDeleteVault: (item_ids: string[]) =>
    req<{ deleted_count: number }>('/api/vault/batch-delete', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ item_ids }),
    }),
  batchCategoryVault: (item_ids: string[], category_id: string) =>
    req<{ updated_count: number }>('/api/vault/batch-category', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ item_ids, category_id }),
    }),
  openStorageFolder: () => req<{ success: boolean }>('/api/vault/open-folder', { method: 'POST' }),
  getStorageCleanupStats: () => req<StorageCleanupStats>('/api/vault/cleanup-stats'),
  cleanupStorage: () => req<{ deleted_count: number; freed_size_mb: number; message: string }>('/api/vault/cleanup', { method: 'POST' }),

  // Accounts
  getAccounts: async () => {
    const accs = await req<Account[]>('/api/accounts');
    return accs.sort((a, b) => (a.created_at || 0) - (b.created_at || 0));
  },
  createAccount: (data: { uid: string; name?: string; cookie: string; proxy?: string }) =>
    req<Account>('/api/accounts', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(data),
    }),
  updateAccount: (id: string, data: { name?: string; cookie?: string; proxy?: string }) =>
    req<Account>(`/api/accounts/${id}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(data),
    }),
  deleteAccount: (id: string) => req<{ success: boolean }>(`/api/accounts/${id}`, { method: 'DELETE' }),
  duplicateAccount: (id: string) => req<Account>(`/api/accounts/${id}/duplicate`, { method: 'POST' }),
  checkLiveAccount: (id: string) =>
    req<{ status: string; is_live: boolean; account_status: string }>(`/api/accounts/${id}/check-live`, { method: 'POST' }),
  importAccounts: (raw_data: string, proxy?: string) =>
    req<{ imported: number }>('/api/accounts/import', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ raw_data, proxy }),
    }),

  // Schedules (Publish)
  getSchedules: (accountId?: string, month?: string, pageId?: string, mode?: 'nick' | 'fanpage') => {
    const q = new URLSearchParams();
    if (accountId) q.set('account_id', accountId);
    if (month) q.set('month', month);
    if (pageId) q.set('page_id', pageId);
    if (mode) q.set('mode', mode);
    return req<ScheduleItem[]>(`/api/schedules?${q.toString()}`);
  },
  getScheduleCounts: () => req<Record<string, number>>('/api/schedules/counts'),
  getSchedulePageCounts: () => req<Record<string, number>>('/api/schedules/page-counts'),
  createSchedules: (data: {
    account_id: string;
    date: string;
    time?: string;
    vault_item_ids?: string[];
    target_type?: 'profile' | 'group' | 'fanpage';
    target_group_id?: string;
    target_group_name?: string;
    target_page_id?: string;
    target_page_name?: string;
    post_as_page_id?: string;
    post_as_page_name?: string;
    items?: {
      vault_item_id: string;
      time: string;
      target_type?: 'profile' | 'group' | 'fanpage';
      target_group_id?: string;
      target_group_name?: string;
      target_page_id?: string;
      target_page_name?: string;
      post_as_page_id?: string;
      post_as_page_name?: string;
    }[];
  }) =>
    req<ScheduleItem[]>('/api/schedules', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(data),
    }),
  updateSchedule: (
    id: string,
    patch: {
      date?: string;
      time?: string;
      status?: string;
      target_type?: 'profile' | 'group' | 'fanpage';
      target_group_id?: string;
      target_group_name?: string;
      target_page_id?: string;
      target_page_name?: string;
      post_as_page_id?: string;
      post_as_page_name?: string;
    }
  ) =>
    req<ScheduleItem>(`/api/schedules/${id}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(patch),
    }),
  deleteSchedule: (id: string) => req<{ success: boolean }>(`/api/schedules/${id}`, { method: 'DELETE' }),

  // Saved Groups & Categories
  getSavedGroups: (params?: { category?: string; search?: string; purpose?: 'scrape' | 'publish' }) => {
    const q = new URLSearchParams();
    if (params?.category && params.category !== 'all') q.set('category', params.category);
    if (params?.search) q.set('search', params.search);
    if (params?.purpose) q.set('purpose', params.purpose);
    const qs = q.toString() ? `?${q.toString()}` : '';
    return req<SavedGroup[]>(`/api/saved-groups${qs}`);
  },
  addSavedGroup: (data: {
    group_input: string;
    name?: string;
    category?: string;
    note?: string;
    for_scrape?: boolean;
    for_publish?: boolean;
  }) =>
    req<SavedGroup>('/api/saved-groups', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(data),
    }),
  updateSavedGroup: (
    id: string,
    data: {
      name?: string;
      group_input?: string;
      group_id?: string;
      url?: string;
      category?: string;
      note?: string;
      for_scrape?: boolean;
      for_publish?: boolean;
    }
  ) =>
    req<SavedGroup>(`/api/saved-groups/${id}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(data),
    }),
  deleteSavedGroup: (id: string) =>
    req<{ success: boolean }>(`/api/saved-groups/${id}`, { method: 'DELETE' }),
  importBulkSavedGroups: (data: {
    raw_text: string;
    default_category?: string;
    for_scrape?: boolean;
    for_publish?: boolean;
  }) =>
    req<{ imported: number }>('/api/saved-groups/bulk', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(data),
    }),
  getGroupCategories: () => req<string[]>('/api/saved-groups/categories'),
  addGroupCategory: (name: string) =>
    req<string[]>('/api/saved-groups/categories', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name }),
    }),
  deleteGroupCategory: (name: string) =>
    req<string[]>(`/api/saved-groups/categories/${encodeURIComponent(name)}`, {
      method: 'DELETE',
    }),

  // Fanpages (Pages inside Facebook accounts)
  getFanpages: (params?: { account_id?: string; account_uid?: string; search?: string }) => {
    const q = new URLSearchParams();
    if (params?.account_id) q.set('account_id', params.account_id);
    if (params?.account_uid) q.set('account_uid', params.account_uid);
    if (params?.search) q.set('search', params.search);
    const qs = q.toString() ? `?${q.toString()}` : '';
    return req<Fanpage[]>(`/api/fanpages${qs}`);
  },
  createFanpage: (data: { account_id: string; page_input: string; name?: string; note?: string }) =>
    req<Fanpage>('/api/fanpages', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(data),
    }),
  updateFanpage: (
    id: string,
    data: { account_id?: string; page_input?: string; name?: string; note?: string }
  ) =>
    req<Fanpage>(`/api/fanpages/${id}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(data),
    }),
  deleteFanpage: (id: string) => req<{ success: boolean }>(`/api/fanpages/${id}`, { method: 'DELETE' }),
  scanFanpages: (accountId: string) =>
    req<{ found: number; fanpages: Fanpage[]; message: string }>(`/api/fanpages/scan/${accountId}`, {
      method: 'POST',
    }),

  // Publish Automation
  getPublishStatus: () =>
    req<{ auto_publish_enabled: boolean; is_publishing: boolean; current_sch_id?: string }>(
      '/api/publish/status'
    ),
  togglePublishScheduler: (enabled: boolean) =>
    req<{ auto_publish_enabled: boolean; is_publishing: boolean }>(
      '/api/publish/toggle-scheduler',
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ enabled }),
      }
    ),
  runPublishSchedule: (schId: string, headless: boolean = true) =>
    req<{ status: string; sch_id: string; post_url: string; posted_at: number; message: string }>(
      `/api/publish/run/${schId}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ headless }),
      }
    ),
  getPublishLogs: () => req<PublishLogItem[]>('/api/publish/logs'),
  getPublishHistory: () => req<ScheduleItem[]>('/api/publish/history'),

  // Batch Scrape
  getActiveBatch: () => req<BatchJob | null>('/api/batch/active'),
  startBatch: (data: { urls: string[]; category_id?: string; download_media?: boolean; max_scroll?: number; auto_save?: boolean }) =>
    req<{ job_id: string }>('/api/batch/start', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(data),
    }),
  stopBatch: (jobId: string) =>
    req<{ success: boolean }>(`/api/batch/stop/${jobId}`, { method: 'POST' }),
  resumeBatch: (jobId: string) =>
    req<{ success: boolean }>(`/api/batch/${jobId}/resume`, { method: 'POST' }),
  dismissBatch: (jobId: string) =>
    req<{ success: boolean }>(`/api/batch/${jobId}/dismiss`, { method: 'POST' }),
  saveBatchItem: (jobId: string, itemId: string, categoryId: string) =>
    req<{ status: string; data: any; job?: BatchJob; message: string }>(`/api/batch/${jobId}/save-item`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ item_id: itemId, category_id: categoryId }),
    }),
  saveBatchSelected: (jobId: string, itemIds: string[], categoryId: string) =>
    req<{ status: string; saved_count: number; job?: BatchJob; message: string }>(`/api/batch/${jobId}/save-selected`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ item_ids: itemIds, category_id: categoryId }),
    }),
  saveBatchAll: (jobId: string, categoryId: string) =>
    req<{ status: string; saved_count: number; job?: BatchJob; message: string }>(`/api/batch/${jobId}/save-all`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ category_id: categoryId }),
    }),

  // Group Link Scraper
  startGroupScrape: (
    groupId: string,
    startDate: string,
    endDate: string,
    startTime?: string,
    endTime?: string,
    accountId?: string
  ) =>
    req<GroupJob>('/api/group/start', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        group_id: groupId,
        start_date: startDate,
        end_date: endDate,
        start_time: startTime || '00:00:00',
        end_time: endTime || '23:59:59',
        account_id: accountId === 'guest' ? undefined : accountId,
      }),
    }),
  getActiveGroupJob: () => req<GroupJob | null>('/api/group/active'),
  getGroupJob: (jobId: string) => req<GroupJob>(`/api/group/job/${jobId}`),
  stopGroupScrape: (jobId: string) =>
    req<{ success: boolean }>(`/api/group/stop/${jobId}`, { method: 'POST' }),
  clearGroupJob: () =>
    req<{ status: string; message: string }>('/api/group/clear', { method: 'POST' }),
};
