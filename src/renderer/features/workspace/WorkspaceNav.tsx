import React, { useState } from 'react';
import {
  Search,
  SquarePen,
  Terminal,
  Table2,
  GitFork,
  History,
  ChevronDown,
  ChevronRight,
  Plus,
  MoreHorizontal,
  Home,
  HelpCircle,
  Database,
  Eye,
  FunctionSquare,
  ListTree,
  RefreshCw,
  ImagePlus,
  X,
} from 'lucide-react';
import type {
  ConnectionConfig,
  ContextMenuItem,
  DatabaseInfo,
  TableInfo,
} from '@shared/types';

interface WorkspaceNavProps {
  connections: ConnectionConfig[];
  activeConnection: ConnectionConfig | null;
  databases: DatabaseInfo[];
  activeDatabase: string;
  activeSchema: string;
  activeMode: 'sql' | 'table' | 'structure' | 'er-diagram' | 'history';
  selectedTableKey: string | null;
  onGoHome: () => void;
  onOpenHelp: () => void;
  onSelectConnection: (connectionId: string) => void;
  onOpenConnectionManager: (editId?: string) => void;
  onOpenCommandPalette: () => void;
  onNewQuery: () => void;
  onOpenTable: (database: string, schema: string, tableName: string, mode: 'table' | 'structure') => void;
  onOpenErDiagram: (database?: string, schema?: string) => void;
  onOpenHistory: () => void;
  onOpenFunction: (database: string, schema: string, name: string, definition: string) => void;
  onOpenCreateTable: (database: string, schema: string) => void;
  onRefreshExplorer: () => void;
  onShowContextMenu: (x: number, y: number, items: ContextMenuItem[]) => void;
  onRequestDropTable: (table: TableInfo) => void;
  hasCustomBackground?: boolean;
  onUploadBackground?: (dataUrl: string) => void;
  onClearBackground?: () => void;
}

export const WorkspaceNav: React.FC<WorkspaceNavProps> = ({
  connections,
  activeConnection,
  databases,
  activeDatabase,
  activeSchema,
  activeMode,
  selectedTableKey,
  onGoHome,
  onOpenHelp,
  onSelectConnection,
  onOpenConnectionManager,
  onOpenCommandPalette,
  onNewQuery,
  onOpenTable,
  onOpenErDiagram,
  onOpenHistory,
  onOpenFunction,
  onOpenCreateTable,
  onRefreshExplorer,
  onShowContextMenu,
  onRequestDropTable,
  hasCustomBackground,
  onUploadBackground,
  onClearBackground,
}) => {
  const fileInputRef = React.useRef<HTMLInputElement>(null);
  const [connMenuOpen, setConnMenuOpen] = useState(false);
  const [showMoreObjects, setShowMoreObjects] = useState(false);
  const [selectedSchemaName, setSelectedSchemaName] = useState<string>(activeSchema);

  const db = databases.find((d) => d.name === activeDatabase) ?? databases[0];
  const schemas = db?.schemas ?? [];
  const currentSchema =
    schemas.find((s) => s.name === selectedSchemaName) ??
    schemas.find((s) => s.name === activeSchema) ??
    schemas[0];

  const tables = currentSchema?.tables ?? [];
  const views = currentSchema?.views ?? [];
  const functions = currentSchema?.functions ?? [];
  const indexes = currentSchema?.indexes ?? [];

  const isMacElectron = typeof window !== 'undefined' && window.pgStudio?.platform === 'darwin';

  return (
    <aside className="flex h-full w-[228px] shrink-0 flex-col bg-[#08090a] px-2.5 pb-3 select-none">
      {/* Dedicated macOS traffic-light clearance & window drag area */}
      {isMacElectron && <div className="app-drag-region h-[36px] w-full shrink-0" />}

      {/* Top workspace switcher row */}
      <div className="relative flex h-[40px] shrink-0 items-center justify-between gap-1">
        <button
          onClick={() => setConnMenuOpen((v) => !v)}
          className="flex min-w-0 items-center gap-2 rounded-[7px] px-2 py-1.5 text-left hover:bg-white/[0.05] transition-colors cursor-pointer"
          title="Switch database connection"
        >
          <div className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-[#f1f2f4] text-[#08090a]">
            <Database className="h-3 w-3 stroke-[2.2]" />
          </div>
          <span className="truncate text-[13px] font-medium text-[#f1f2f4]">
            {activeConnection ? activeConnection.database : 'Studio'}
          </span>
          <ChevronDown className="h-3.5 w-3.5 text-[#6e737e] shrink-0" />
        </button>

        <div className="flex items-center gap-0.5 shrink-0">
          <button
            onClick={onOpenCommandPalette}
            title="Search (⌘K)"
            className="flex h-7 w-7 items-center justify-center rounded-[7px] text-[#8a8f98] hover:bg-white/[0.06] hover:text-[#f1f2f4] transition-colors cursor-pointer"
          >
            <Search className="h-[14px] w-[14px]" />
          </button>
          <button
            onClick={onNewQuery}
            title="New Query (⌘T)"
            className="flex h-7 w-7 items-center justify-center rounded-[7px] text-[#8a8f98] hover:bg-white/[0.06] hover:text-[#f1f2f4] transition-colors cursor-pointer"
          >
            <SquarePen className="h-[14px] w-[14px]" />
          </button>
        </div>

        {/* Clean Connection Dropdown */}
        {connMenuOpen && (
          <>
            <div className="fixed inset-0 z-40" onClick={() => setConnMenuOpen(false)} />
            <div className="animate-fade-in absolute left-0 top-[42px] z-50 w-[238px] rounded-[10px] border border-white/[0.09] bg-[#141518] p-1.5 shadow-[0_18px_48px_rgba(0,0,0,0.7)]">
              <div className="px-2 py-1 text-[10.5px] font-medium text-[#6c717b]">
                Connections
              </div>
              {connections.map((conn) => (
                <button
                  key={conn.id}
                  onClick={() => {
                    onSelectConnection(conn.id);
                    setConnMenuOpen(false);
                  }}
                  className={`flex w-full items-center gap-2.5 rounded-[6px] px-2 py-1.5 text-left transition-colors cursor-pointer ${
                    activeConnection?.id === conn.id
                      ? 'bg-white/[0.08] text-white'
                      : 'text-[#b6bac3] hover:bg-white/[0.05] hover:text-white'
                  }`}
                >
                  <span
                    className={`h-1.5 w-1.5 rounded-full shrink-0 ${
                      conn.status === 'connected'
                        ? 'bg-[#4ade80]'
                        : conn.status === 'error'
                          ? 'bg-[#f87171]'
                          : 'bg-[#5a5f69]'
                    }`}
                  />
                  <div className="min-w-0 flex-1">
                    <div className="truncate text-[12.5px] font-medium">{conn.name}</div>
                    <div className="truncate font-mono text-[10.5px] text-[#6d727c]">
                      {conn.host}:{conn.port}
                    </div>
                  </div>
                </button>
              ))}
              <div className="my-1 border-t border-white/[0.07]" />
              <button
                onClick={() => {
                  setConnMenuOpen(false);
                  onOpenConnectionManager();
                }}
                className="flex w-full items-center gap-2 rounded-[6px] px-2 py-1.5 text-[12px] text-[#9ea3ad] hover:bg-white/[0.05] hover:text-white cursor-pointer"
              >
                <Plus className="h-3.5 w-3.5" />
                Manage connections
              </button>
            </div>
          </>
        )}
      </div>

      {/* Scrollable clean nav */}
      <div className="mt-2 flex-1 overflow-y-auto space-y-5 px-0.5">
        {/* Primary 4 Destinations */}
        <nav className="space-y-0.5">
          <NavRow
            icon={<Terminal className="h-[15px] w-[15px]" />}
            label="Query"
            active={activeMode === 'sql'}
            onClick={onNewQuery}
          />
          <NavRow
            icon={<Table2 className="h-[15px] w-[15px]" />}
            label="Tables"
            active={activeMode === 'table' || activeMode === 'structure'}
            onClick={() => {
              if (tables[0] && db && currentSchema) {
                onOpenTable(db.name, currentSchema.name, tables[0].name, 'table');
              }
            }}
          />
          <NavRow
            icon={<GitFork className="h-[15px] w-[15px]" />}
            label="Schema"
            active={activeMode === 'er-diagram'}
            onClick={() => onOpenErDiagram(db?.name, currentSchema?.name)}
          />
          <NavRow
            icon={<History className="h-[15px] w-[15px]" />}
            label="History"
            active={activeMode === 'history'}
            onClick={onOpenHistory}
          />
        </nav>

        {/* Flat Tables List */}
        <section>
          <div className="flex items-center justify-between px-2.5 mb-1.5">
            <div className="flex items-center gap-1.5">
              <span className="text-[11.5px] font-medium text-[#6c717b]">Tables</span>
              {schemas.length > 1 && (
                <select
                  value={currentSchema?.name ?? 'public'}
                  onChange={(e) => setSelectedSchemaName(e.target.value)}
                  className="bg-transparent text-[11px] font-mono text-[#7c828d] hover:text-[#d4d7dd] focus:outline-none cursor-pointer"
                >
                  {schemas.map((s) => (
                    <option key={s.name} value={s.name} className="bg-[#141518]">
                      {s.name}
                    </option>
                  ))}
                </select>
              )}
            </div>
            <div className="flex items-center gap-0.5">
              <button
                onClick={onRefreshExplorer}
                title="Refresh"
                className="rounded p-1 text-[#5f646e] hover:text-[#e6e7ea] transition-colors cursor-pointer"
              >
                <RefreshCw className="h-3 w-3" />
              </button>
              {db && currentSchema && (
                <button
                  onClick={() => onOpenCreateTable(db.name, currentSchema.name)}
                  title="New table"
                  className="rounded p-1 text-[#5f646e] hover:text-[#e6e7ea] transition-colors cursor-pointer"
                >
                  <Plus className="h-3 w-3" />
                </button>
              )}
            </div>
          </div>

          {tables.length === 0 ? (
            <div className="px-2.5 py-3 text-[12px] text-[#5a5f69]">
              No tables in this schema
            </div>
          ) : (
            <div className="space-y-0.5">
              {tables.map((t) => {
                const key = `${t.database}.${t.schema}.${t.name}`;
                const active = selectedTableKey === key && (activeMode === 'table' || activeMode === 'structure');
                return (
                  <button
                    key={key}
                    onClick={() => onOpenTable(t.database, t.schema, t.name, 'table')}
                    onContextMenu={(e) => {
                      e.preventDefault();
                      onShowContextMenu(e.clientX, e.clientY, [
                        {
                          id: 'browse',
                          label: 'Open table',
                          onSelect: () => onOpenTable(t.database, t.schema, t.name, 'table'),
                        },
                        {
                          id: 'struct',
                          label: 'Edit structure',
                          dividerAfter: true,
                          onSelect: () => onOpenTable(t.database, t.schema, t.name, 'structure'),
                        },
                        {
                          id: 'drop',
                          label: 'Drop table...',
                          danger: true,
                          onSelect: () => onRequestDropTable(t),
                        },
                      ]);
                    }}
                    className={`flex w-full items-center gap-2.5 rounded-[7px] px-2.5 py-1.5 text-left text-[13px] transition-colors cursor-pointer ${
                      active
                        ? 'bg-white/[0.08] text-[#f4f5f7] font-medium'
                        : 'text-[#9ea3ad] hover:bg-white/[0.04] hover:text-[#e6e7ea]'
                    }`}
                  >
                    <Table2 className="h-3.5 w-3.5 text-[#6e737e] shrink-0" />
                    <span className="truncate">{t.name}</span>
                  </button>
                );
              })}

              {/* Progressive disclosure for Views, Functions, Indexes */}
              {(views.length > 0 || functions.length > 0 || indexes.length > 0) && (
                <div className="pt-1">
                  <button
                    onClick={() => setShowMoreObjects((v) => !v)}
                    className="flex w-full items-center gap-2 rounded-[7px] px-2.5 py-1.5 text-[12px] text-[#6d727c] hover:bg-white/[0.04] hover:text-[#c7cbd3] transition-colors cursor-pointer"
                  >
                    {showMoreObjects ? (
                      <ChevronDown className="h-3.5 w-3.5" />
                    ) : (
                      <MoreHorizontal className="h-3.5 w-3.5" />
                    )}
                    <span>More</span>
                  </button>

                  {showMoreObjects && (
                    <div className="mt-1 space-y-0.5 pl-2">
                      {views.map((v) => (
                        <button
                          key={v.name}
                          onClick={() => onOpenTable(v.database, v.schema, v.name, 'table')}
                          className="flex w-full items-center gap-2 rounded-[6px] px-2 py-1 text-[12px] text-[#8a8f98] hover:bg-white/[0.04] hover:text-[#f1f2f4] cursor-pointer"
                        >
                          <Eye className="h-3 w-3 text-[#6c717b] shrink-0" />
                          <span className="truncate">{v.name}</span>
                        </button>
                      ))}
                      {functions.map((fn) => (
                        <button
                          key={fn.name}
                          onClick={() =>
                            onOpenFunction(fn.database, fn.schema, fn.name, fn.definition)
                          }
                          className="flex w-full items-center gap-2 rounded-[6px] px-2 py-1 text-[12px] text-[#8a8f98] hover:bg-white/[0.04] hover:text-[#f1f2f4] cursor-pointer"
                        >
                          <FunctionSquare className="h-3 w-3 text-[#6c717b] shrink-0" />
                          <span className="truncate font-mono text-[11px]">{fn.name}()</span>
                        </button>
                      ))}
                      {indexes.slice(0, 6).map((idx) => (
                        <div
                          key={`${idx.table}-${idx.name}`}
                          className="flex items-center gap-2 rounded-[6px] px-2 py-1 text-[11px] text-[#626771]"
                          title={idx.definition}
                        >
                          <ListTree className="h-3 w-3 shrink-0" />
                          <span className="truncate font-mono">{idx.name}</span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}
            </div>
          )}
        </section>
      </div>

      {/* Quiet bottom links */}
      <div className="mt-2 pt-2 border-t border-white/[0.05] space-y-0.5">
        {onUploadBackground && (
          <div className="flex items-center gap-0.5">
            <input
              ref={fileInputRef}
              type="file"
              accept="image/*"
              className="hidden"
              onChange={(e) => {
                const file = e.target.files?.[0];
                if (!file) return;
                const reader = new FileReader();
                reader.onload = () => {
                  if (typeof reader.result === 'string') {
                    onUploadBackground(reader.result);
                  }
                };
                reader.readAsDataURL(file);
                e.target.value = '';
              }}
            />
            <button
              onClick={() => fileInputRef.current?.click()}
              className="flex flex-1 items-center gap-2.5 rounded-[7px] px-2.5 py-1.5 text-[12.5px] text-[#7c818c] hover:bg-white/[0.04] hover:text-[#f1f2f4] transition-colors cursor-pointer"
              title="Upload custom tab background image"
            >
              <ImagePlus className="h-3.5 w-3.5" />
              <span className="truncate">
                {hasCustomBackground ? 'Change background' : 'Background'}
              </span>
            </button>
            {hasCustomBackground && onClearBackground && (
              <button
                onClick={onClearBackground}
                title="Remove custom background"
                className="flex h-7 w-7 shrink-0 items-center justify-center rounded-[7px] text-[#6c717b] hover:bg-white/[0.06] hover:text-[#f1f2f4] transition-colors cursor-pointer"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            )}
          </div>
        )}
        <button
          onClick={onOpenHelp}
          className="flex w-full items-center gap-2.5 rounded-[7px] px-2.5 py-1.5 text-[12.5px] text-[#7c818c] hover:bg-white/[0.04] hover:text-[#f1f2f4] transition-colors cursor-pointer"
        >
          <HelpCircle className="h-3.5 w-3.5" />
          <span>Help</span>
        </button>
        <button
          onClick={onGoHome}
          className="flex w-full items-center gap-2.5 rounded-[7px] px-2.5 py-1.5 text-[12.5px] text-[#7c818c] hover:bg-white/[0.04] hover:text-[#f1f2f4] transition-colors cursor-pointer"
        >
          <Home className="h-3.5 w-3.5" />
          <span>Home</span>
        </button>
      </div>
    </aside>
  );
};

const NavRow: React.FC<{
  icon: React.ReactNode;
  label: string;
  active: boolean;
  onClick: () => void;
}> = ({ icon, label, active, onClick }) => (
  <button
    onClick={onClick}
    className={`flex w-full items-center gap-2.5 rounded-[7px] px-2.5 py-[6px] text-left text-[13px] transition-colors cursor-pointer ${
      active
        ? 'bg-white/[0.08] text-[#f4f5f7] font-medium'
        : 'text-[#9ea3ad] hover:bg-white/[0.04] hover:text-[#f1f2f4]'
    }`}
  >
    <span className={active ? 'text-[#f4f5f7]' : 'text-[#6e737e]'}>{icon}</span>
    <span>{label}</span>
  </button>
);
