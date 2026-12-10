import React, { useEffect, useState } from 'react';
import {
  X,
  Eye,
  EyeOff,
  KeyRound,
  Loader2,
  CheckCircle2,
  XCircle,
  Zap,
  Trash2,
} from 'lucide-react';
import {
  getStoredApiKey,
  saveApiKey,
  testApiConnection,
  fetchServerKeyStatus,
  TestResult,
} from '../services/settings.ts';

interface SettingsModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSaved: (message: string) => void;
}

export const SettingsModal: React.FC<SettingsModalProps> = ({ isOpen, onClose, onSaved }) => {
  const [apiKey, setApiKey] = useState('');
  const [showKey, setShowKey] = useState(false);
  const [testing, setTesting] = useState(false);
  const [result, setResult] = useState<TestResult | null>(null);
  const [hasServerKey, setHasServerKey] = useState(false);

  useEffect(() => {
    if (!isOpen) return;
    setApiKey(getStoredApiKey());
    setShowKey(false);
    setResult(null);
    fetchServerKeyStatus().then(setHasServerKey);
  }, [isOpen]);

  useEffect(() => {
    if (!isOpen) return;
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const canTest = !!apiKey.trim() || hasServerKey;

  const handleTest = async () => {
    setTesting(true);
    setResult(null);
    const r = await testApiConnection(apiKey);
    setResult(r);
    setTesting(false);
  };

  const handleSave = () => {
    saveApiKey(apiKey);
    onSaved(apiKey.trim() ? 'Đã lưu API Key!' : 'Đã xóa API Key (dùng key của server).');
    onClose();
  };

  const handleClear = () => {
    setApiKey('');
    setResult(null);
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/60 backdrop-blur-sm animate-in fade-in duration-200"
      onClick={onClose}
    >
      <div
        className="w-full max-w-md bg-white rounded-3xl shadow-2xl border border-slate-200 overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between px-6 py-4 border-b border-slate-100">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-xl bg-blue-50 text-blue-600 flex items-center justify-center">
              <KeyRound className="w-4 h-4" />
            </div>
            <h3 className="text-sm font-bold text-slate-800">Cài đặt API</h3>
          </div>
          <button
            onClick={onClose}
            className="w-8 h-8 rounded-full flex items-center justify-center text-slate-400 hover:text-slate-700 hover:bg-slate-100 transition-colors cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="px-6 py-5 space-y-4">
          <div>
            <label className="block text-xs font-semibold text-slate-600 mb-1.5">
              DeepSeek API Key
            </label>
            <div className="relative">
              <input
                type={showKey ? 'text' : 'password'}
                value={apiKey}
                onChange={(e) => {
                  setApiKey(e.target.value);
                  setResult(null);
                }}
                placeholder="sk-..."
                autoComplete="off"
                spellCheck={false}
                className="w-full pl-3.5 pr-20 py-2.5 rounded-xl border border-slate-200 bg-slate-50 text-sm font-mono text-slate-800 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-500/30 focus:border-blue-400"
              />
              <div className="absolute right-1.5 top-1/2 -translate-y-1/2 flex items-center">
                {apiKey && (
                  <button
                    type="button"
                    onClick={handleClear}
                    title="Xóa key"
                    className="w-8 h-8 rounded-lg flex items-center justify-center text-slate-400 hover:text-red-500 hover:bg-red-50 transition-colors cursor-pointer"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setShowKey((v) => !v)}
                  title={showKey ? 'Ẩn key' : 'Hiện key'}
                  className="w-8 h-8 rounded-lg flex items-center justify-center text-slate-400 hover:text-slate-700 hover:bg-slate-100 transition-colors cursor-pointer"
                >
                  {showKey ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </div>
            <p className="mt-2 text-[11px] leading-relaxed text-slate-400">
              Key được lưu trong trình duyệt của bạn và gửi qua server khi gọi DeepSeek.
              {hasServerKey
                ? ' Server đã có sẵn key trong .env — để trống ô này sẽ dùng key đó.'
                : ' Server chưa có key trong .env nên bạn cần nhập key ở đây.'}
            </p>
          </div>

          {result && (
            <div
              className={`flex items-start gap-2.5 px-3.5 py-3 rounded-xl border text-xs ${
                result.ok
                  ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                  : 'bg-red-50 border-red-200 text-red-700'
              }`}
            >
              {result.ok ? (
                <CheckCircle2 className="w-4 h-4 mt-px shrink-0 text-emerald-500" />
              ) : (
                <XCircle className="w-4 h-4 mt-px shrink-0 text-red-500" />
              )}
              <div className="min-w-0">
                <div className="font-semibold">{result.message}</div>
                {result.ok && (
                  <div className="mt-0.5 text-emerald-700/80">
                    Model: {result.model || '—'} • {result.latencyMs}ms •{' '}
                    {result.source === 'browser' ? 'dùng key đã nhập' : 'dùng key của server'}
                  </div>
                )}
              </div>
            </div>
          )}
        </div>

        <div className="flex items-center justify-between gap-2 px-6 py-4 bg-slate-50 border-t border-slate-100">
          <button
            onClick={handleTest}
            disabled={testing || !canTest}
            className="px-4 py-2 rounded-xl bg-white border border-slate-200 hover:border-blue-300 hover:text-blue-600 text-xs font-semibold text-slate-700 flex items-center gap-1.5 transition-colors cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
          >
            {testing ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <Zap className="w-3.5 h-3.5" />
            )}
            {testing ? 'Đang kiểm tra...' : 'Kiểm tra kết nối'}
          </button>
          <div className="flex items-center gap-2">
            <button
              onClick={onClose}
              className="px-4 py-2 rounded-xl text-xs font-semibold text-slate-500 hover:bg-slate-200/60 transition-colors cursor-pointer"
            >
              Hủy
            </button>
            <button
              onClick={handleSave}
              className="px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-500 text-xs font-semibold text-white transition-colors cursor-pointer"
            >
              Lưu
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
