import React, { useEffect, useState } from 'react';
import { HomeView } from './features/home';
import { WorkspaceNav, WorkspaceHeader, InspectorPanel, HelpModal } from './features/workspace';
import { SqlEditorView } from './features/editor';
import { TableDataView, TableStructureView, CreateTableModal } from './features/tables';
import { ErDiagramView } from './features/diagram';
import { QueryHistoryView } from './features/history';
import { ConnectionManagerModal } from './features/connections';
import {
  CommandPalette,
  ConfirmDialog,
  ContextMenu,
  ToastContainer,
} from './components/ui';
import { useToasts, useGlobalShortcuts, useStudioData } from './hooks';
import { isElectronRuntime } from './services/dbClient';
import { copyToClipboard } from './services/exportUtils';
import type { ConfirmDialogState, ContextMenuItem, TableInfo } from '@shared/types';

const CUSTOM_BG_STORAGE_KEY = 'pgstudio:customBackground';

export const App: React.FC = () => {
  const [showHome, setShowHome] = useState(true);
  const [customBackground, setCustomBackground] = useState<string | null>(() => {
    try {
      return typeof window !== 'undefined' ? window.localStorage.getItem(CUSTOM_BG_STORAGE_KEY) : null;
    } catch {
      return null;
    }
  });
  const handleUploadBackground = (dataUrl: string) => {
    setCustomBackground(dataUrl);
    try {
      window.localStorage.setItem(CUSTOM_BG_STORAGE_KEY, dataUrl);
    } catch {
      // Ignore storage quota errors; background still works for the session
    }
  };
  const handleClearBackground = () => {
    setCustomBackground(null);
    try {
      window.localStorage.removeItem(CUSTOM_BG_STORAGE_KEY);
    } catch {
      // Ignore
    }
  };
  const [sidebarOpen, setSidebarOpen] = useState(() =>
    typeof window !== 'undefined' ? window.innerWidth >= 820 : true,
  );
  const [inspectorOpen, setInspectorOpen] = useState(false);

  // Auto-collapse sidebar smoothly when the window is resized down to compact mode
  useEffect(() => {
    const onResize = () => {
      if (window.innerWidth < 820) {
        setSidebarOpen(false);
        setInspectorOpen(false);
      }
    };
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);

  const [connModalState, setConnModalState] = useState<{ open: boolean; editId?: string }>({
    open: false,
  });
  const [createTableModal, setCreateTableModal] = useState<{
    open: boolean;
    database: string;
    schema: string;
  }>({ open: false, database: 'postgres', schema: 'public' });
  const [commandPaletteOpen, setCommandPaletteOpen] = useState(false);
  const [helpOpen, setHelpOpen] = useState(false);
  const [confirmDialog, setConfirmDialog] = useState<ConfirmDialogState | null>(null);
  const [contextMenu, setContextMenu] = useState<{
    x: number;
    y: number;
    items: ContextMenuItem[];
  } | null>(null);

  const { toasts, notify, dismiss } = useToasts();
  const studio = useStudioData(notify);

  useGlobalShortcuts({
    onCommandPalette: () => {
      setShowHome(false);
      setCommandPaletteOpen((v) => !v);
    },
    onToggleSidebar: () => setSidebarOpen((v) => !v),
    onToggleInspector: () => setInspectorOpen((v) => !v),
    onNewQuery: () => {
      setShowHome(false);
      studio.openNewQueryTab();
    },
    onCloseTab: () => {
      if (!showHome) studio.closeTab(studio.activeTabId);
    },
  });

  const handleEnterWorkspace = (view?: 'query' | 'tables' | 'schema' | 'history') => {
    setShowHome(false);
    if (view === 'query') {
      const existing = studio.tabs.find((t) => t.type === 'sql');
      if (existing) studio.setActiveTabId(existing.id);
      else studio.openNewQueryTab();
    } else if (view === 'tables') {
      const existing = studio.tabs.find((t) => t.type === 'table');
      if (existing) studio.setActiveTabId(existing.id);
      else if (studio.allTablesInActiveDb[0]) {
        const tbl = studio.allTablesInActiveDb[0];
        studio.openTableTab(tbl.database, tbl.schema, tbl.name, 'table');
      }
    } else if (view === 'schema') {
      studio.openErDiagramTab();
    } else if (view === 'history') {
      studio.openHistoryTab();
    }
  };

  const confirmDropTable = (table: TableInfo) => {
    setConfirmDialog({
      title: `Drop table "${table.schema}.${table.name}"?`,
      description: 'This permanently deletes the table definition and all stored rows.',
      detail: `DROP TABLE "${table.schema}"."${table.name}" CASCADE;`,
      confirmLabel: 'Drop Table',
      danger: true,
      onConfirm: () => void studio.dropTable(table),
    });
  };

  const showContextMenu = (x: number, y: number, items: ContextMenuItem[]) =>
    setContextMenu({ x, y, items });

  const { activeTab, currentTabTable } = studio;

  return (
    <>
      {showHome ? (
        <HomeView
          connections={studio.connections}
          sampleTables={studio.allTablesInActiveDb}
          onEnterWorkspace={handleEnterWorkspace}
          onSelectConnectionAndEnter={(id) => {
            studio.selectConnection(id);
            setShowHome(false);
          }}
          onOpenConnectModal={() => setConnModalState({ open: true })}
          onOpenHelp={() => setHelpOpen(true)}
        />
      ) : (
        <div className="flex h-screen w-screen overflow-hidden bg-[#08090a] text-[#f1f2f4] p-2 pl-0 gap-2">
          {sidebarOpen && (
            <WorkspaceNav
              connections={studio.connections}
              activeConnection={studio.activeConnection}
              databases={studio.activeDatabases}
              activeDatabase={studio.activeDatabase}
              activeSchema={studio.activeSchema}
              activeMode={activeTab?.type ?? 'sql'}
              selectedTableKey={studio.inspectorTableKey}
              onGoHome={() => setShowHome(true)}
              onOpenHelp={() => setHelpOpen(true)}
              onSelectConnection={studio.selectConnection}
              onOpenConnectionManager={(editId) => setConnModalState({ open: true, editId })}
              onOpenCommandPalette={() => setCommandPaletteOpen(true)}
              onNewQuery={() => {
                const existingSql = studio.tabs.find((t) => t.type === 'sql');
                if (existingSql && activeTab?.type !== 'sql') {
                  studio.setActiveTabId(existingSql.id);
                } else {
                  studio.openNewQueryTab();
                }
              }}
              onOpenTable={(db, schema, tbl, mode) => {
                studio.openTableTab(db, schema, tbl, mode);
                if (mode === 'table' && isElectronRuntime()) {
                  void studio.loadLiveTableRows(db, schema, tbl);
                }
              }}
              onOpenErDiagram={(db, schema) => studio.openErDiagramTab(db, schema)}
              onOpenHistory={studio.openHistoryTab}
              onOpenFunction={(db, schema, name, def) =>
                studio.openNewQueryTab(def, `${name}()`, db, schema)
              }
              onOpenCreateTable={(database, schema) =>
                setCreateTableModal({ open: true, database, schema })
              }
              onRefreshExplorer={() => void studio.refreshExplorer()}
              onShowContextMenu={showContextMenu}
              onRequestDropTable={confirmDropTable}
              hasCustomBackground={Boolean(customBackground)}
              onUploadBackground={(url) => {
                handleUploadBackground(url);
                notify('success', 'Background updated');
              }}
              onClearBackground={() => {
                handleClearBackground();
                notify('info', 'Background removed');
              }}
            />
          )}

          <main className="relative flex flex-1 flex-col min-w-0 min-h-0 rounded-[12px] border border-white/[0.08] bg-[#0f1012] shadow-[0_12px_40px_rgba(0,0,0,0.45)] overflow-hidden">
            {customBackground && (
              <div
                aria-hidden="true"
                className="pointer-events-none absolute inset-0 z-0"
                style={{
                  backgroundImage: `url(${customBackground})`,
                  backgroundSize: 'cover',
                  backgroundPosition: 'center',
                  filter: 'blur(24px)',
                  transform: 'scale(1.08)',
                  opacity: 0.25,
                }}
              />
            )}
            <div className="relative z-10 flex flex-1 flex-col min-w-0 min-h-0 overflow-hidden">
            <WorkspaceHeader
              tabs={studio.tabs}
              activeTab={activeTab}
              activeConnection={studio.activeConnection}
              sidebarOpen={sidebarOpen}
              inspectorOpen={inspectorOpen}
              onToggleSidebar={() => setSidebarOpen((v) => !v)}
              onToggleInspector={() => setInspectorOpen((v) => !v)}
              onSelectTab={(id) => {
                studio.setActiveTabId(id);
                const tab = studio.tabs.find((t) => t.id === id);
                if (tab?.tableName) {
                  studio.setInspectorTableKey(`${tab.database}.${tab.schema}.${tab.tableName}`);
                }
              }}
              onCloseTab={studio.closeTab}
              onNewQuery={() => studio.openNewQueryTab()}
              onOpenConnections={() => setConnModalState({ open: true })}
            />

            <div className="flex-1 min-h-0 overflow-hidden">
              {activeTab?.type === 'sql' && (
                <SqlEditorView
                  sql={activeTab.sqlContent ?? ''}
                  database={activeTab.database}
                  schema={activeTab.schema}
                  databases={studio.activeDatabases}
                  result={activeTab.lastResult ?? null}
                  explainPlan={activeTab.lastExplain ?? null}
                  bottomPaneTab={activeTab.bottomPaneTab ?? 'results'}
                  running={studio.runningTabId === activeTab.id}
                  explaining={studio.explainingTabId === activeTab.id}
                  onChangeSql={(next) =>
                    studio.setTabs((prev) =>
                      prev.map((t) =>
                        t.id === activeTab.id ? { ...t, sqlContent: next, isDirty: true } : t,
                      ),
                    )
                  }
                  onExecute={(sql) => void studio.executeSql(activeTab.id, sql)}
                  onCancel={() => void studio.cancelRunningQuery(activeTab.id)}
                  onExplain={(sql, analyze) => void studio.explainSql(activeTab.id, sql, analyze)}
                  onChangeBottomPaneTab={(tab) =>
                    studio.setTabs((prev) =>
                      prev.map((t) => (t.id === activeTab.id ? { ...t, bottomPaneTab: tab } : t)),
                    )
                  }
                  onShowContextMenu={showContextMenu}
                  onNotify={notify}
                />
              )}

              {activeTab?.type === 'table' && currentTabTable && (
                <TableDataView
                  table={currentTabTable}
                  onRefresh={() => {
                    if (isElectronRuntime()) {
                      void studio.loadLiveTableRows(
                        currentTabTable.database,
                        currentTabTable.schema,
                        currentTabTable.name,
                      );
                    }
                    notify('info', `Refreshed ${currentTabTable.name}`);
                  }}
                  onOpenStructure={() =>
                    studio.openTableTab(
                      currentTabTable.database,
                      currentTabTable.schema,
                      currentTabTable.name,
                      'structure',
                    )
                  }
                  onInsertRow={(row) => void studio.insertRow(currentTabTable, row)}
                  onUpdateCell={(rowIdx, col, val) =>
                    void studio.updateCell(currentTabTable, rowIdx, col, val)
                  }
                  onDeleteRows={(indices) =>
                    setConfirmDialog({
                      title: `Delete ${indices.length} row${indices.length > 1 ? 's' : ''}?`,
                      description: `Selected record${indices.length > 1 ? 's' : ''} will be permanently removed from ${currentTabTable.name}.`,
                      confirmLabel: 'Delete',
                      danger: true,
                      onConfirm: () => void studio.deleteRows(currentTabTable, indices),
                    })
                  }
                  onShowContextMenu={showContextMenu}
                  onNotify={notify}
                />
              )}

              {activeTab?.type === 'structure' && currentTabTable && (
                <TableStructureView
                  key={`${currentTabTable.database}.${currentTabTable.schema}.${currentTabTable.name}`}
                  table={currentTabTable}
                  allTables={studio.allTablesInActiveDb}
                  onSaveStructure={(updated) => void studio.saveStructure(currentTabTable, updated)}
                  onRequestConfirm={(title, description, confirmLabel, onConfirm, detail) =>
                    setConfirmDialog({
                      title,
                      description,
                      confirmLabel,
                      onConfirm,
                      detail,
                      danger: true,
                    })
                  }
                  onNotify={notify}
                />
              )}

              {activeTab?.type === 'er-diagram' && (
                <ErDiagramView
                  database={
                    studio.activeDatabases.find((d) => d.name === activeTab.database) ??
                    studio.activeDatabases[0]
                  }
                  onOpenTable={(tbl) =>
                    studio.openTableTab(tbl.database, tbl.schema, tbl.name, 'table')
                  }
                />
              )}

              {activeTab?.type === 'history' && (
                <QueryHistoryView
                  history={studio.history}
                  onRerun={(entry) =>
                    studio.openAndRunQueryTab(
                      entry.sql,
                      'History Query',
                      entry.database,
                      entry.schema,
                    )
                  }
                  onToggleFavorite={(id) =>
                    studio.setHistory((prev) =>
                      prev.map((h) => (h.id === id ? { ...h, favorite: !h.favorite } : h)),
                    )
                  }
                  onClearHistory={() =>
                    setConfirmDialog({
                      title: 'Clear query history?',
                      description: 'All locally saved query history entries will be removed.',
                      confirmLabel: 'Clear',
                      danger: true,
                      onConfirm: () => {
                        studio.setHistory([]);
                        notify('info', 'History cleared');
                      },
                    })
                  }
                  onNotify={notify}
                />
              )}
            </div>

            {inspectorOpen && (
              <InspectorPanel
                table={studio.inspectorTable}
                onClose={() => setInspectorOpen(false)}
                onOpenStructure={(tbl) => {
                  setInspectorOpen(false);
                  studio.openTableTab(tbl.database, tbl.schema, tbl.name, 'structure');
                }}
                onRunSelectSnippet={(tbl) => {
                  const snippet = `SELECT *\nFROM ${tbl.schema}.${tbl.name}\nLIMIT 50;`;
                  setInspectorOpen(false);
                  studio.openAndRunQueryTab(snippet, tbl.name, tbl.database, tbl.schema);
                }}
                onCopy={async (text, label) => {
                  await copyToClipboard(text);
                  notify('success', `${label} copied`);
                }}
              />
            )}
            </div>
          </main>
        </div>
      )}

      <ConnectionManagerModal
        open={connModalState.open}
        initialEditId={connModalState.editId}
        connections={studio.connections}
        onClose={() => setConnModalState({ open: false })}
        onSaveConnection={(conn) => studio.saveConnection(conn)}
        onDeleteConnection={(id) =>
          setConfirmDialog({
            title: 'Delete connection?',
            description: 'This removes the saved connection from PostgreSQL Studio.',
            confirmLabel: 'Delete',
            danger: true,
            onConfirm: () => studio.deleteConnection(id),
          })
        }
        onSaveAndConnect={async (conn) => {
          const ok = await studio.saveAndConnect(conn);
          if (ok) setShowHome(false);
          return ok;
        }}
      />

      <CreateTableModal
        open={createTableModal.open}
        database={createTableModal.database}
        schema={createTableModal.schema}
        onClose={() => setCreateTableModal((prev) => ({ ...prev, open: false }))}
        onCreate={(table) => void studio.createTable(table)}
      />

      <CommandPalette
        open={commandPaletteOpen}
        onClose={() => setCommandPaletteOpen(false)}
        databases={studio.activeDatabases}
        onOpenTable={studio.openTableTab}
        onNewQuery={() => studio.openNewQueryTab()}
        onOpenErDiagram={() => studio.openErDiagramTab()}
        onOpenHistory={studio.openHistoryTab}
        onOpenConnections={() => setConnModalState({ open: true })}
      />

      <HelpModal
        open={helpOpen}
        onClose={() => setHelpOpen(false)}
        onOpenConnect={() => setConnModalState({ open: true })}
      />

      <ConfirmDialog dialog={confirmDialog} onClose={() => setConfirmDialog(null)} />

      {contextMenu && (
        <ContextMenu
          x={contextMenu.x}
          y={contextMenu.y}
          items={contextMenu.items}
          onClose={() => setContextMenu(null)}
        />
      )}

      <ToastContainer toasts={toasts} onDismiss={dismiss} />
    </>
  );
};
