export interface Category {
  id: string;
  name: string;
  color: string;
  count?: number;
  item_count?: number;
  total_size?: number;
}

export interface MediaFile {
  type: 'image' | 'video';
  filename: string;
  path: string;
  url: string;
  size?: number;
}

export interface VaultItem {
  id: string;
  original_url: string;
  canonical_url?: string;
  title?: string;
  caption: string;
  author: string;
  type: string;
  thumbnail: string;
  media_files: MediaFile[];
  created_at: number;
  status: string;
  category_id?: string;
}

export interface VaultDateStat {
  date: string;
  display: string;
  full_display: string;
  is_today: boolean;
  is_yesterday: boolean;
  is_hom_kia: boolean;
  count: number;
}

export interface VaultDatesResponse {
  total: number;
  today_count: number;
  yesterday_count: number;
  hom_kia_count: number;
  dates: VaultDateStat[];
}

export interface VaultStatsResponse {
  total_items: number;
  total_posts?: number;
  total_categories: number;
  video_count?: number;
  videos_count: number;
  image_count?: number;
  images_count: number;
  total_files: number;
  total_size_mb: number;
}

export interface StorageCleanupStats {
  orphan_count: number;
  orphan_size_mb: number;
  orphan_videos: number;
  orphan_images: number;
  active_count: number;
  active_size_mb?: number;
  active_videos?: number;
  active_images?: number;
  active_items?: number;
  total_disk_mb?: number;
}

export interface Account {
  id: string;
  uid: string;
  name: string;
  cookie: string;
  proxy?: string;
  status: string;
  is_active?: boolean;
  is_duplicate?: boolean;
  cloned_from?: string;
  profile_dir?: string;
  created_at: number;
}

export interface SavedGroup {
  id: string;
  group_id: string;
  name: string;
  url: string;
  category?: string;
  note?: string;
  for_scrape?: boolean;
  for_publish?: boolean;
  created_at?: number;
}

export interface Fanpage {
  id: string;
  account_id: string;
  account_uid: string;
  account_name: string;
  page_id: string;
  name: string;
  url: string;
  avatar?: string;
  note?: string;
  created_at?: number;
}

export interface PublishLogItem {
  time: string;
  sch_id?: string;
  message: string;
  level: string;
  link?: string;
}

export interface ScheduleItem {
  id: string;
  account_id: string;
  vault_item_id: string;
  date: string; // YYYY-MM-DD
  time: string; // HH:mm
  status: 'pending' | 'posting' | 'posted' | 'failed';
  target_type?: 'profile' | 'group' | 'fanpage';
  target_group_id?: string;
  target_group_name?: string;
  target_page_id?: string;
  target_page_name?: string;
  post_as_page_id?: string;
  post_as_page_name?: string;
  post_url?: string;
  posted_at?: number;
  error_message?: string;
  created_at: number;
  item?: {
    id: string;
    caption: string;
    author: string;
    type: string;
    thumbnail: string;
    media_count: number;
  };
}

export interface BatchItem {
  id?: string;
  index?: number;
  url: string;
  status: 'pending' | 'processing' | 'success' | 'error' | 'failed';
  title?: string;
  error?: string;
  media_count?: number;
  percent?: number;
  current_log?: string;
  result?: any;
  logs?: string[];
  saved_to_vault?: boolean;
  vault_id?: string;
}

export interface BatchJob {
  id: string;
  status: 'pending' | 'running' | 'completed' | 'stopped' | 'failed';
  category_id?: string;
  auto_save?: boolean;
  total: number;
  completed_count?: number;
  success_count: number;
  failed_count?: number;
  error_count?: number;
  current_index?: number;
  items: BatchItem[];
  created_at: number;
}

export interface GroupPost {
  id: string;
  timestamp: number;
  date_str: string;
  author: string;
  caption: string;
  like_count?: number;
  comment_count?: number;
  url: string;
}

export interface GroupJob {
  id: string;
  group_id: string;
  start_date: string;
  end_date: string;
  start_time?: string;
  end_time?: string;
  account_id?: string;
  status: 'running' | 'completed' | 'stopped' | 'error';
  total_scanned: number;
  total_found: number;
  current_date_str: string;
  error_message?: string;
  posts: GroupPost[];
}
