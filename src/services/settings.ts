const KEY_STORAGE = 'ath_deepseek_api_key';

export function getStoredApiKey(): string {
  try {
    return localStorage.getItem(KEY_STORAGE) || '';
  } catch {
    return '';
  }
}

export function saveApiKey(key: string): void {
  try {
    const k = key.trim();
    if (k) localStorage.setItem(KEY_STORAGE, k);
    else localStorage.removeItem(KEY_STORAGE);
  } catch {
    /* localStorage bị chặn — bỏ qua */
  }
}

export interface TestResult {
  ok: boolean;
  message: string;
  model?: string;
  latencyMs?: number;
  source?: 'browser' | 'server';
}

/** Kiểm tra kết nối. Truyền key đang nhập (chưa cần lưu); để trống = dùng key của server (.env). */
export async function testApiConnection(key: string): Promise<TestResult> {
  const started = performance.now();
  try {
    const res = await fetch('/api/deepseek/test', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...(key.trim() ? { 'x-deepseek-key': key.trim() } : {}),
      },
    });
    const data = await res.json().catch(() => ({}));
    const latencyMs = Math.round(performance.now() - started);
    if (!res.ok || !data.ok) {
      return { ok: false, message: data.error || `Lỗi máy chủ (HTTP ${res.status})`, latencyMs };
    }
    return {
      ok: true,
      message: 'Kết nối thành công!',
      model: data.model,
      source: data.source,
      latencyMs,
    };
  } catch (e: any) {
    return { ok: false, message: e?.message || 'Không thể kết nối tới máy chủ.' };
  }
}

/** Hỏi server xem đã có key trong .env chưa (không trả về key). */
export async function fetchServerKeyStatus(): Promise<boolean> {
  try {
    const res = await fetch('/api/deepseek/status');
    if (!res.ok) return false;
    const data = await res.json();
    return !!data.hasServerKey;
  } catch {
    return false;
  }
}
