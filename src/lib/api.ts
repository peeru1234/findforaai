import { isSupabaseConfigured, supabase } from './supabase';

export const API_BASE_URL = (
  (import.meta.env.VITE_API_BASE_URL as string | undefined) || 'http://localhost:8000'
).replace(/\/+$/, '');

const STORAGE_BUCKET =
  (import.meta.env.VITE_SUPABASE_STORAGE_BUCKET as string | undefined) || 'item-images';
const DEFAULT_TIMEOUT_MS = 25000;

export interface ApiErrorPayload {
  error?: {
    code: string;
    message: string;
    details?: unknown;
  };
}

export class ApiRequestError extends Error {
  status: number;
  code: string;

  constructor(status: number, code: string, message: string) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

async function getAccessToken(): Promise<string | null> {
  if (!supabase) return null;
  const { data } = await supabase.auth.getSession();
  return data.session?.access_token ?? null;
}

export async function apiFetch<T>(
  path: string,
  init: RequestInit = {},
  timeoutMs: number = DEFAULT_TIMEOUT_MS
): Promise<T> {
  const token = await getAccessToken();
  const headers = new Headers(init.headers);
  if (token) {
    headers.set('Authorization', `Bearer ${token}`);
  }
  if (!(init.body instanceof FormData) && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }

  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), timeoutMs);

  let res: Response;
  try {
    res = await fetch(`${API_BASE_URL}${path}`, {
      ...init,
      headers,
      signal: init.signal ?? controller.signal,
    });
  } catch (err) {
    if (err instanceof DOMException && err.name === 'AbortError') {
      throw new ApiRequestError(408, 'REQUEST_TIMEOUT', 'Backend request timed out.');
    }
    throw err;
  } finally {
    window.clearTimeout(timer);
  }

  if (!res.ok) {
    let code = `HTTP_${res.status}`;
    let message = res.statusText || 'Backend request failed';
    try {
      const payload = (await res.json()) as ApiErrorPayload;
      if (payload?.error) {
        code = payload.error.code;
        message = payload.error.message;
      }
    } catch {
      // ignore non-JSON body
    }
    throw new ApiRequestError(res.status, code, message);
  }

  return (await res.json()) as T;
}

export interface UploadedImageRef {
  image_url: string;
  storage_path: string;
}

/**
 * Uploads an image File to Supabase Storage bucket `item-images` (under `<userId>/...`)
 * or falls back to FastAPI `/api/storage/upload` if direct Storage upload is unavailable.
 */
export async function uploadEvidenceImage(
  file: File,
  userId: string
): Promise<UploadedImageRef> {
  if (isSupabaseConfigured && supabase) {
    const ext = file.name.split('.').pop() || 'png';
    const path = `${userId}/${Date.now()}-${Math.random().toString(36).slice(2, 8)}.${ext}`;
    const { error } = await supabase.storage
      .from(STORAGE_BUCKET)
      .upload(path, file, { contentType: file.type, upsert: false });

    if (!error) {
      const { data: signed } = await supabase.storage
        .from(STORAGE_BUCKET)
        .createSignedUrl(path, 60 * 60 * 24 * 7);
      if (signed?.signedUrl) {
        return { image_url: signed.signedUrl, storage_path: path };
      }
    }
  }

  const form = new FormData();
  form.append('file', file);
  return apiFetch<UploadedImageRef>('/api/storage/upload', {
    method: 'POST',
    body: form,
  });
}

export interface BackendItemImage {
  id: string;
  item_id: string;
  image_url: string;
  storage_path: string;
  created_at: string;
}

export interface BackendPublicItem {
  id: string;
  case_code: string;
  reporter_id: string;
  reporter_name?: string | null;
  item_type: 'lost' | 'found';
  item_name: string;
  category: string;
  brand: string;
  colour: string;
  description: string;
  location: string;
  zone_id?: string | null;
  latitude?: number | null;
  longitude?: number | null;
  event_time: string;
  unique_characteristics?: string | null;
  contact_preference: string;
  status: 'searching' | 'match_found' | 'verifying' | 'recovered' | 'archived';
  has_private_clues_locked: boolean;
  images: BackendItemImage[];
  created_at: string;
}

export interface BackendMatch {
  id: string;
  lost_item_id: string;
  found_item_id: string;
  image_score: number | null;
  description_score: number | null;
  location_score: number | null;
  time_score: number | null;
  overall_score: number;
  match_status:
    | 'awaiting_claim'
    | 'challenge_pending'
    | 'pending_admin_approval'
    | 'verified'
    | 'rejected'
    | 'handoff_scheduled';
  evidence_summary: string;
  evidence_details?: {
    matching_characteristics: string[];
    differing_characteristics: string[];
    uncertainties: string[];
    ranking_rationale: string;
    weights_applied: Record<string, number>;
    is_ownership_proof: boolean;
  } | null;
  created_at: string;
  lost_item?: BackendPublicItem | null;
  found_item?: BackendPublicItem | null;
}

export interface GeminiImageAnalysis {
  category: string;
  item: string;
  brand: string;
  colour: string;
  shape_appearance: string;
  visible_accessories: string[];
  visible_features: string[];
  damage: string[];
  image_quality: string;
  uncertainty_level: 'low' | 'medium' | 'high';
  confidence: number;
  model_used: string;
  is_gemini_output: boolean;
}

export interface DescriptionAnalysis {
  canonical_category: string;
  canonical_item: string;
  brand: string;
  normalized_colour: string;
  visible_features: string[];
  damage_indicators: string[];
  synonyms: string[];
  uncertainty_notes: string[];
  confidence: number;
  provider: string;
  is_gemini_output: boolean;
}

export interface BackendVerificationQuestion {
  id: string;
  match_id: string;
  question: string;
  created_at: string;
}

export interface BackendRecovery {
  id: string;
  match_id: string;
  item_name?: string | null;
  recovery_status: 'scheduled' | 'ready_for_pickup' | 'completed' | 'expired' | 'cancelled';
  recovery_code_status?: string | null;
  verification_status?: string | null;
  verified_owner_name?: string | null;
  finder_contact_display?: string | null;
  pickup_location?: string | null;
  scheduled_window?: string | null;
  instructions?: string | null;
  expires_at?: string | null;
  confirmed_at?: string | null;
  created_at: string;
}

export interface BackendAdminOverview {
  operator: string;
  stats: {
    total_profiles: number;
    total_items: number;
    total_matches: number;
    total_recoveries: number;
    storage_mode: string;
  };
  pending_claims: BackendMatch[];
  disputed_investigations: BackendInvestigation[];
  items: BackendPublicItem[];
  users: {
    id: string;
    full_name: string;
    email: string;
    role: string;
    university: string;
    is_suspended: boolean;
    suspended_reason?: string | null;
  }[];
  audit_logs: {
    id: string;
    event_type: string;
    summary: string;
    created_at: string;
  }[];
}

export interface BackendNotification {
  id: string;
  user_id: string;
  title: string;
  message: string;
  type: 'match' | 'verification' | 'recovery' | 'reminder' | 'security' | 'system';
  read_status: boolean;
  action_url?: string | null;
  created_at: string;
}

export interface BackendAdminAnalytics {
  lost_by_category: Record<string, number>;
  found_by_category: Record<string, number>;
  total_lost: number;
  total_found: number;
  recovered_count: number;
  recovery_rate_percent: number;
  avg_recovery_time_hours: number | null;
  active_investigations: number;
  campus_hotspots: {
    zone_id: string;
    location_label: string;
    total_reports: number;
    lost_count: number;
    found_count: number;
  }[];
  is_demo_data: boolean;
}

export interface AgentExecutionLogOut {
  agent_name: string;
  step_key: string;
  status: 'completed' | 'waiting' | 'skipped' | 'retrying' | 'failed';
  attempts: number;
  started_at: string;
  completed_at: string;
  duration_ms: number;
  summary: string;
  output: Record<string, unknown>;
  error?: string | null;
}

export interface BackendInvestigation {
  id: string;
  report_id: string;
  report_type: 'lost' | 'found';
  workflow_stage: string;
  extracted_attributes: Record<string, unknown>;
  image_features: Record<string, unknown>;
  candidate_matches: Record<string, unknown>[];
  evidence: Record<string, unknown>[];
  verification_status: string;
  notification_status: string;
  recovery_status: string;
  agent_execution_logs: AgentExecutionLogOut[];
  disputed: boolean;
  requires_admin_review: boolean;
  closed: boolean;
  target_match_id?: string | null;
  recovery_id?: string | null;
  issued_recovery_code?: string | null;
  created_at: string;
  updated_at: string;
}

export const backendApi = {
  health: () =>
    apiFetch<{ status: string; supabase_configured: boolean; repository: string }>(
      '/api/health'
    ),
  getMe: () =>
    apiFetch<{
      id: string;
      email: string;
      full_name: string;
      role: 'student' | 'finder' | 'admin';
      university: string;
    }>('/api/auth/me'),
  listItems: (params?: {
    item_type?: string;
    category?: string;
    status?: string;
    search?: string;
  }) => {
    const qs = new URLSearchParams();
    if (params?.item_type) qs.set('item_type', params.item_type);
    if (params?.category) qs.set('category', params.category);
    if (params?.status) qs.set('status', params.status);
    if (params?.search) qs.set('search', params.search);
    const suffix = qs.toString() ? `?${qs.toString()}` : '';
    return apiFetch<BackendPublicItem[]>(`/api/items${suffix}`);
  },
  getItem: (id: string) => apiFetch<BackendPublicItem>(`/api/items/${id}`),
  createLostItem: (payload: {
    item_name: string;
    category: string;
    brand: string;
    colour: string;
    description: string;
    location: string;
    zone_id?: string;
    latitude?: number;
    longitude?: number;
    event_time: string;
    unique_characteristics?: string;
    contact_preference: string;
    images: UploadedImageRef[];
  }) =>
    apiFetch<BackendPublicItem>('/api/items/lost', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  createFoundItem: (payload: {
    item_name: string;
    category: string;
    brand: string;
    colour: string;
    description: string;
    location: string;
    zone_id?: string;
    latitude?: number;
    longitude?: number;
    event_time: string;
    private_clues: string;
    contact_preference: string;
    images: UploadedImageRef[];
  }) =>
    apiFetch<BackendPublicItem>('/api/items/found', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  runMatches: (payload: { lost_item_id?: string; found_item_id?: string; min_score?: number }) =>
    apiFetch<BackendMatch[]>('/api/matches/run', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  listMatches: () => apiFetch<BackendMatch[]>('/api/matches'),
  getMatch: (id: string) => apiFetch<BackendMatch>(`/api/matches/${id}`),
  startVerification: (match_id: string) =>
    apiFetch<{
      match_id: string;
      match_status: BackendMatch['match_status'];
      questions: BackendVerificationQuestion[];
    }>('/api/verification/start', {
      method: 'POST',
      body: JSON.stringify({ match_id }),
    }),
  answerVerification: (
    match_id: string,
    answers: { question_id: string; answer: string }[]
  ) =>
    apiFetch<{
      match_id: string;
      result: 'passed' | 'failed';
      attempt_count: number;
      match_status: BackendMatch['match_status'];
      requires_admin_approval?: boolean;
      locked_until?: string | null;
      recovery_id?: string | null;
      recovery_code?: string | null;
      expires_at?: string | null;
      pickup_location?: string | null;
      message: string;
    }>('/api/verification/answer', {
      method: 'POST',
      body: JSON.stringify({ match_id, answers }),
    }),
  confirmRecovery: (match_id: string, recovery_code: string) =>
    apiFetch<BackendRecovery>('/api/recovery/confirm', {
      method: 'POST',
      body: JSON.stringify({ match_id, recovery_code }),
    }),
  listRecoveries: () => apiFetch<BackendRecovery[]>('/api/recoveries'),
  listNotifications: () => apiFetch<BackendNotification[]>('/api/notifications'),
  markNotificationRead: (id: string) =>
    apiFetch<BackendNotification>(`/api/notifications/${id}/read`, { method: 'PATCH' }),
  getAdminOverview: () => apiFetch<BackendAdminOverview>('/api/admin/overview'),
  getAdminAnalytics: () => apiFetch<BackendAdminAnalytics>('/api/admin/analytics'),
  runReminderJob: () =>
    apiFetch<{ job_id: string; reminders_sent: number }>('/api/jobs/reminders/run', {
      method: 'POST',
    }),
  adminApproveClaim: (matchId: string, reason?: string) =>
    apiFetch<{ match_id: string; recovery_code: string; expires_at: string }>(
      `/api/admin/claims/${matchId}/approve`,
      { method: 'POST', body: JSON.stringify({ reason }) }
    ),
  adminRejectClaim: (matchId: string, reason?: string) =>
    apiFetch<{ match_id: string; match_status: string }>(
      `/api/admin/claims/${matchId}/reject`,
      { method: 'POST', body: JSON.stringify({ reason }) }
    ),
  adminUpdateItemStatus: (itemId: string, status: string) =>
    apiFetch<BackendPublicItem>(`/api/admin/items/${itemId}/status`, {
      method: 'PATCH',
      body: JSON.stringify({ status }),
    }),
  adminSuspendUser: (userId: string, reason: string) =>
    apiFetch<{ user_id: string; is_suspended: boolean }>(`/api/admin/users/${userId}/suspend`, {
      method: 'POST',
      body: JSON.stringify({ reason }),
    }),
  adminUnsuspendUser: (userId: string) =>
    apiFetch<{ user_id: string; is_suspended: boolean }>(`/api/admin/users/${userId}/unsuspend`, {
      method: 'POST',
    }),
  analyzeImage: (file: File, itemId?: string) => {
    const form = new FormData();
    form.append('file', file);
    if (itemId) form.append('item_id', itemId);
    return apiFetch<GeminiImageAnalysis>('/api/ai/analyze-image', {
      method: 'POST',
      body: form,
    });
  },
  analyzeDescription: (payload: {
    description: string;
    item_name?: string;
    category?: string;
    item_id?: string;
    allow_fallback?: boolean;
  }) =>
    apiFetch<DescriptionAnalysis>('/api/ai/analyze-description', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  generateEmbeddings: (itemId: string) =>
    apiFetch<{
      item_id: string;
      text_dimensions: number;
      image_dimensions: number;
      text_model: string;
      image_model: string | null;
      is_fallback: boolean;
    }>('/api/ai/generate-embeddings', {
      method: 'POST',
      body: JSON.stringify({ item_id: itemId }),
    }),
  listInvestigations: () => apiFetch<BackendInvestigation[]>('/api/agents/investigations'),
  getInvestigation: (reportId: string) =>
    apiFetch<BackendInvestigation>(`/api/agents/investigations/${reportId}`),
  runInvestigation: (reportId: string, force = false) =>
    apiFetch<BackendInvestigation>('/api/agents/investigations/run', {
      method: 'POST',
      body: JSON.stringify({ report_id: reportId, force }),
    }),
};
