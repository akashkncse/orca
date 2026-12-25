import React, { useMemo, useState } from 'react';
import {
  Search,
  Play,
  Copy,
  Trash2,
  CheckCircle2,
  AlertCircle,
  Star,
  Clock,
} from 'lucide-react';
import { Badge, Button } from '../../components/ui';
import { copyToClipboard } from '../../services/exportUtils';
import type { QueryHistoryEntry } from '@shared/types';

interface QueryHistoryViewProps {
  history: QueryHistoryEntry[];
  onRerun: (entry: QueryHistoryEntry) => void;
  onToggleFavorite: (id: string) => void;
  onClearHistory: () => void;
  onNotify: (type: 'success' | 'info' | 'error', title: string) => void;
}

export const QueryHistoryView: React.FC<QueryHistoryViewProps> = ({
  history,
  onRerun,
  onToggleFavorite,
  onClearHistory,
  onNotify,
}) => {
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | 'success' | 'error' | 'favorite'>('all');

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return history.filter((h) => {
      if (statusFilter === 'success' && h.status !== 'success') return false;
      if (statusFilter === 'error' && h.status !== 'error') return false;
      if (statusFilter === 'favorite' && !h.favorite) return false;
      if (
        q &&
        !h.sql.toLowerCase().includes(q) &&
        !h.database.toLowerCase().includes(q) &&
        !h.connectionName.toLowerCase().includes(q)
      ) {
        return false;
      }
      return true;
    });
  }, [history, search, statusFilter]);

  return (
    <div className="flex h-full flex-col bg-transparent min-h-0">
      {/* Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#1d2028] bg-[#101116]/60 backdrop-blur-sm px-4 py-2 shrink-0">
        <div className="flex items-center gap-2.5">
          <div className="relative">
            <Search className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-[#626a7c]" />
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search SQL history..."
              className="h-7 w-[240px] rounded-[6px] border border-[#252936] bg-[#0c0d11] pl-8 pr-2.5 text-[12px] text-[#e6e8ed] placeholder-[#5c6475] focus:border-[#3b82f6]/50 focus:outline-none"
            />
          </div>

          <div className="flex items-center rounded-[6px] border border-[#232732] bg-[#14161c] p-0.5 text-[11px]">
            {(
              [
                { id: 'all', label: 'All' },
                { id: 'success', label: 'Success' },
                { id: 'error', label: 'Errors' },
                { id: 'favorite', label: 'Starred' },
              ] as const
            ).map((f) => (
              <button
                key={f.id}
                onClick={() => setStatusFilter(f.id)}
                className={`rounded-[4px] px-2.5 py-0.5 font-medium transition-colors cursor-pointer ${
                  statusFilter === f.id
                    ? 'bg-[#222734] text-white'
                    : 'text-[#7c8496] hover:text-[#cbd2df]'
                }`}
              >
                {f.label}
              </button>
            ))}
          </div>
        </div>

        <Button
          variant="ghost"
          size="xs"
          disabled={history.length === 0}
          onClick={onClearHistory}
          className="text-[#8d95a8] hover:text-[#f87171]"
        >
          <Trash2 className="h-3 w-3" />
          Clear History
        </Button>
      </div>

      {/* History List */}
      <div className="flex-1 overflow-y-auto p-4 space-y-2.5">
        {filtered.length === 0 ? (
          <div className="flex flex-col items-center justify-center py-16 text-[#626a7c]">
            <Clock className="h-6 w-6 mb-2 opacity-40" />
            <div className="text-[12.5px] font-medium text-[#9aa2b2]">No query history entries</div>
            <p className="mt-1 text-[11.5px]">Queries you execute are recorded locally here.</p>
          </div>
        ) : (
          filtered.map((entry) => (
            <div
              key={entry.id}
              className="group rounded-[8px] border border-[#222631] bg-[#13151b] hover:border-[#2e3445] transition-colors overflow-hidden"
            >
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#1c1f28] bg-[#161820] px-3.5 py-1.5">
                <div className="flex items-center gap-2 text-[11px]">
                  {entry.status === 'success' ? (
                    <Badge variant="success">
                      <CheckCircle2 className="h-2.5 w-2.5" />
                      Success
                    </Badge>
                  ) : (
                    <Badge variant="danger">
                      <AlertCircle className="h-2.5 w-2.5" />
                      Error
                    </Badge>
                  )}
                  <span className="font-mono text-[#a7b0c2]">
                    {entry.connectionName} · {entry.database}.{entry.schema}
                  </span>
                  <span className="text-[#5e6678]">·</span>
                  <span className="font-mono text-[#7c8496] tabular-nums">
                    {entry.durationMs} ms
                  </span>
                  {typeof entry.rowCount === 'number' && (
                    <span className="font-mono text-[#7c8496] tabular-nums">
                      · {entry.rowCount} {entry.rowCount === 1 ? 'row' : 'rows'}
                    </span>
                  )}
                </div>

                <div className="flex items-center gap-1">
                  <span className="mr-2 font-mono text-[10.5px] text-[#5e6678] tabular-nums">
                    {new Date(entry.executedAt).toLocaleString()}
                  </span>
                  <button
                    onClick={() => onToggleFavorite(entry.id)}
                    title="Star query"
                    className={`rounded p-1 hover:bg-[#232734] cursor-pointer ${
                      entry.favorite ? 'text-[#fbbf24]' : 'text-[#626a7c]'
                    }`}
                  >
                    <Star className={`h-3.5 w-3.5 ${entry.favorite ? 'fill-current' : ''}`} />
                  </button>
                  <button
                    onClick={async () => {
                      await copyToClipboard(entry.sql);
                      onNotify('success', 'SQL copied');
                    }}
                    title="Copy SQL"
                    className="rounded p-1 text-[#7c8496] hover:bg-[#232734] hover:text-white cursor-pointer"
                  >
                    <Copy className="h-3.5 w-3.5" />
                  </button>
                  <button
                    onClick={() => onRerun(entry)}
                    className="ml-1 flex h-6 items-center gap-1 rounded-[5px] bg-[#3b82f6]/15 border border-[#3b82f6]/30 px-2 text-[11px] font-medium text-[#93c5fd] hover:bg-[#3b82f6]/25 cursor-pointer"
                  >
                    <Play className="h-2.5 w-2.5 fill-current" />
                    Re-run
                  </button>
                </div>
              </div>

              <pre className="px-3.5 py-2.5 font-mono text-[11.5px] leading-relaxed text-[#cfd5e2] overflow-x-auto">
                {entry.sql}
              </pre>

              {entry.errorMessage && (
                <div className="border-t border-[#ef4444]/20 bg-[#ef4444]/8 px-3.5 py-1.5 font-mono text-[11px] text-[#fca5a5]">
                  {entry.errorMessage}
                </div>
              )}
            </div>
          ))
        )}
      </div>
    </div>
  );
};
