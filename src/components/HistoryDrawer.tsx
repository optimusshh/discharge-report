import React, { useMemo, useState } from 'react';
import {
  Clock,
  FileText,
  RefreshCw,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import type { HistoryItem } from '../types';

interface HistoryDrawerProps {
  open: boolean;
  onClose: () => void;
  items: HistoryItem[];
  activeId: string | null;
  loading: boolean;
  onRefresh: () => void;
  onSelect: (item: HistoryItem) => void;
  onDelete: (id: string) => Promise<void>;
  mode?: 'cloud' | 'shared';
}

function formatDateTime(iso: string): string {
  try {
    return new Date(iso).toLocaleString('en-IN', {
      day: '2-digit',
      month: 'short',
      hour: '2-digit',
      minute: '2-digit',
      hour12: true,
    });
  } catch {
    return '';
  }
}

export const HistoryDrawer: React.FC<HistoryDrawerProps> = ({
  open,
  onClose,
  items,
  activeId,
  loading,
  onRefresh,
  onSelect,
  onDelete,
  mode = 'cloud',
}) => {
  const isCloud = mode === 'cloud';
  const [query, setQuery] = useState('');
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return items;
    return items.filter(
      (item) =>
        item.title.toLowerCase().includes(q) ||
        item.specialty.toLowerCase().includes(q) ||
        item.corrected_transcript.toLowerCase().includes(q)
    );
  }, [items, query]);

  if (!open) return null;

  const handleConfirmDelete = async (id: string) => {
    setDeletingId(id);
    try {
      await onDelete(id);
    } finally {
      setDeletingId(null);
      setConfirmDeleteId(null);
    }
  };

  return (
    <div
      className="no-print fixed inset-0 z-50 flex justify-end bg-[#0F2A2E]/40 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-label={isCloud ? 'Saved discharge summary history' : 'Shared discharge summary history'}
    >
      {/* Clickable backdrop */}
      <button
        type="button"
        aria-label="Close history panel"
        className="flex-1 cursor-default"
        onClick={onClose}
      />

      {/* Slide-over panel */}
      <aside className="flex h-full w-full max-w-md flex-col border-l border-[#DCE5E5] bg-white shadow-2xl">
        <div className="flex items-center justify-between gap-3 border-b border-[#DCE5E5] px-5 py-4">
          <div>
            <h2 className="text-base font-bold text-[#0F2A2E]">
              {isCloud ? 'Saved History' : 'Shared History'}
            </h2>
            <p className="text-xs text-[#667E82]">
              {items.length} {items.length === 1 ? 'summary' : 'summaries'}{' '}
              {isCloud ? 'saved to your Google account' : 'shared across signed-in viewers'}
            </p>
          </div>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={onRefresh}
              disabled={loading}
              aria-label="Refresh shared history"
              className="flex h-10 w-10 items-center justify-center rounded-xl text-[#4B6367] transition-colors hover:bg-[#F6F9F9] hover:text-[#0D7A75] cursor-pointer"
            >
              <RefreshCw
                className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`}
                aria-hidden="true"
              />
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close shared history"
              className="flex h-10 w-10 items-center justify-center rounded-xl text-[#4B6367] transition-colors hover:bg-[#F6F9F9] hover:text-[#0F2A2E] cursor-pointer"
            >
              <X className="h-5 w-5" aria-hidden="true" />
            </button>
          </div>
        </div>

        {/* Search */}
        <div className="border-b border-[#E7EEEE] px-5 py-3">
          <div className="relative">
            <Search
              className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#667E82]"
              aria-hidden="true"
            />
            <input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search diagnosis, drug, or specialty..."
              className="min-h-[42px] w-full rounded-xl border border-[#DCE5E5] bg-[#F6F9F9] pl-9 pr-3 py-2 text-sm text-[#0F2A2E] placeholder:text-[#7D9396] focus:border-[#0D7A75] focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#0D7A75]/20"
            />
          </div>
        </div>

        {/* List */}
        <div className="flex-1 overflow-y-auto px-3 py-3">
          {filtered.length === 0 ? (
            <div className="flex flex-col items-center justify-center px-6 py-16 text-center">
              <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-[#E8F4F3] text-[#0D7A75]">
                <FileText className="h-6 w-6" aria-hidden="true" />
              </div>
              <p className="mt-4 text-sm font-semibold text-[#0F2A2E]">
                {query.trim() ? 'No matching summaries' : 'No saved summaries yet'}
              </p>
              <p className="mt-1 text-xs leading-relaxed text-[#667E82]">
                {query.trim()
                  ? 'Try a different diagnosis, specialty, or medication term.'
                  : isCloud
                    ? 'Every discharge summary you generate is securely saved to your Google account for easy access on any device.'
                    : 'Every discharge summary you generate is automatically saved here for anyone signed in with your admin login.'}
              </p>
            </div>
          ) : (
            <ul className="space-y-2">
              {filtered.map((item) => {
                const isActive = item.id === activeId;
                const isConfirming = confirmDeleteId === item.id;
                const isDeleting = deletingId === item.id;

                return (
                  <li
                    key={item.id}
                    className={`rounded-xl border transition-colors ${
                      isActive
                        ? 'border-[#0D7A75] bg-[#E8F4F3]/50'
                        : 'border-[#E7EEEE] bg-white hover:border-[#C4E0DE] hover:bg-[#F6F9F9]'
                    }`}
                  >
                    <div className="flex items-start gap-2 p-3.5">
                      <button
                        type="button"
                        onClick={() => {
                          onSelect(item);
                          onClose();
                        }}
                        className="min-w-0 flex-1 text-left cursor-pointer"
                      >
                        <p className="truncate text-sm font-semibold text-[#0F2A2E]">
                          {item.title}
                        </p>
                        <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-[#667E82]">
                          <span>{item.specialty}</span>
                          <span aria-hidden="true">·</span>
                          <span className="inline-flex items-center gap-1 tabular-nums">
                            <Clock className="h-3 w-3" aria-hidden="true" />
                            {formatDateTime(item.updatedAt || item.createdAt)}
                          </span>
                        </div>
                        <p className="mt-1.5 line-clamp-2 text-xs leading-relaxed text-[#4B6367]">
                          {item.corrected_transcript}
                        </p>
                      </button>

                      {isConfirming ? (
                        <div className="flex shrink-0 flex-col gap-1">
                          <button
                            type="button"
                            disabled={isDeleting}
                            onClick={() => handleConfirmDelete(item.id)}
                            className="min-h-[32px] rounded-lg bg-[#C93A3A] px-2.5 py-1 text-xs font-semibold text-white hover:bg-[#A82E2E] disabled:opacity-60 cursor-pointer"
                          >
                            {isDeleting ? '...' : 'Delete'}
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteId(null)}
                            className="min-h-[30px] rounded-lg border border-[#DCE5E5] bg-white px-2.5 py-1 text-xs font-medium text-[#4B6367] hover:bg-[#F6F9F9] cursor-pointer"
                          >
                            Cancel
                          </button>
                        </div>
                      ) : (
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteId(item.id)}
                          aria-label={`Delete ${item.title}`}
                          className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg text-[#7D9396] transition-colors hover:bg-white hover:text-[#C93A3A] cursor-pointer"
                        >
                          <Trash2 className="h-4 w-4" aria-hidden="true" />
                        </button>
                      )}
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      </aside>
    </div>
  );
};
