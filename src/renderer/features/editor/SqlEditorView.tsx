import React, { useEffect, useRef, useState } from 'react';
import Editor, { loader, type OnMount } from '@monaco-editor/react';
import * as monaco from 'monaco-editor/esm/vs/editor/editor.api';
import '../../services/monacoSetup';
import {
  Play,
  Sparkles,
  Copy,
  Loader2,
  AlertCircle,
  Terminal,
  Trash2,
  CornerDownLeft,
  Activity,
  Table2,
} from 'lucide-react';
import { DataGrid } from '../tables';
import { ExplainPlanView } from './ExplainPlanView';
import { formatSql, SQL_KEYWORDS } from '../../services/sqlFormatter';
import { copyToClipboard } from '../../services/exportUtils';
import type {
  ContextMenuItem,
  DatabaseInfo,
  ExplainPlanResult,
  QueryExecutionResult,
} from '@shared/types';

// Bundle Monaco locally instead of fetching from a CDN (essential for Electron & offline use)
loader.config({ monaco });

let monacoThemeRegistered = false;
function ensurePgStudioTheme(m: typeof monaco) {
  if (monacoThemeRegistered) return;
  monacoThemeRegistered = true;
  m.editor.defineTheme('pg-studio-dark', {
    base: 'vs-dark',
    inherit: true,
    rules: [
      { token: 'keyword', foreground: '7cb0ff', fontStyle: 'bold' },
      { token: 'operator.sql', foreground: '9aa2b2' },
      { token: 'string.sql', foreground: '86efac' },
      { token: 'number', foreground: 'fcd34d' },
      { token: 'comment', foreground: '5a6375', fontStyle: 'italic' },
      { token: 'predefined', foreground: 'c4b5fd' },
      { token: 'identifier', foreground: 'e2e6ef' },
    ],
    colors: {
      'editor.background': '#0f1012',
      'editor.foreground': '#eceef2',
      'editor.lineHighlightBackground': '#151619',
      'editor.selectionBackground': '#26344a',
      'editorCursor.foreground': '#f1f2f4',
      'editorLineNumber.foreground': '#454952',
      'editorLineNumber.activeForeground': '#8a8f98',
      'editorGutter.background': '#0f1012',
      'editorWidget.background': '#141518',
      'editorWidget.border': 'rgba(255,255,255,0.09)',
      'editorSuggestWidget.background': '#141518',
      'editorSuggestWidget.border': 'rgba(255,255,255,0.09)',
      'editorSuggestWidget.selectedBackground': 'rgba(255,255,255,0.09)',
      'scrollbarSlider.background': 'rgba(255,255,255,0.09)',
      'scrollbarSlider.hoverBackground': 'rgba(255,255,255,0.18)',
    },
  });
}

interface SqlEditorViewProps {
  sql: string;
  database: string;
  schema: string;
  databases: DatabaseInfo[];
  result: QueryExecutionResult | null;
  explainPlan: ExplainPlanResult | null;
  bottomPaneTab: 'results' | 'explain';
  running: boolean;
  explaining: boolean;
  onChangeSql: (next: string) => void;
  onExecute: (sqlToRun: string) => void;
  onCancel?: () => void;
  onExplain: (sqlToRun: string, analyze: boolean) => void;
  onChangeBottomPaneTab: (tab: 'results' | 'explain') => void;
  onShowContextMenu: (x: number, y: number, items: ContextMenuItem[]) => void;
  onNotify: (type: 'success' | 'info' | 'error', title: string, description?: string) => void;
}

export const SqlEditorView: React.FC<SqlEditorViewProps> = ({
  sql,
  database,
  schema,
  databases,
  result,
  explainPlan,
  bottomPaneTab,
  running,
  explaining,
  onChangeSql,
  onExecute,
  onCancel,
  onExplain,
  onChangeBottomPaneTab,
  onShowContextMenu,
  onNotify,
}) => {
  const editorRef = useRef<monaco.editor.IStandaloneCodeEditor | null>(null);
  const onExecuteRef = useRef(onExecute);
  const [splitRatio, setSplitRatio] = useState(0.46);
  const containerRef = useRef<HTMLDivElement>(null);
  const completionRef = useRef<monaco.IDisposable | null>(null);

  onExecuteRef.current = onExecute;

  // Register schema-aware autocomplete for PostgreSQL tables, columns & keywords
  useEffect(() => {
    completionRef.current?.dispose();
    const db = databases.find((d) => d.name === database) ?? databases[0];
    completionRef.current = monaco.languages.registerCompletionItemProvider('sql', {
      provideCompletionItems: (model, position) => {
        const word = model.getWordUntilPosition(position);
        const range = {
          startLineNumber: position.lineNumber,
          endLineNumber: position.lineNumber,
          startColumn: word.startColumn,
          endColumn: word.endColumn,
        };
        const suggestions: monaco.languages.CompletionItem[] = SQL_KEYWORDS.map((kw) => ({
          label: kw,
          kind: monaco.languages.CompletionItemKind.Keyword,
          insertText: kw,
          range,
        }));

        if (db) {
          db.schemas.forEach((s) => {
            [...s.tables, ...s.views].forEach((tbl) => {
              suggestions.push({
                label: `${s.name}.${tbl.name}`,
                kind: monaco.languages.CompletionItemKind.Class,
                detail: `${tbl.kind} · ${tbl.rowCount.toLocaleString()} rows`,
                insertText: `${s.name}.${tbl.name}`,
                range,
              });
              suggestions.push({
                label: tbl.name,
                kind: monaco.languages.CompletionItemKind.Struct,
                detail: `table (${s.name})`,
                insertText: tbl.name,
                range,
              });
              tbl.columns.forEach((col) => {
                suggestions.push({
                  label: col.name,
                  kind: monaco.languages.CompletionItemKind.Field,
                  detail: `${col.dataType} (${tbl.name})`,
                  insertText: col.name,
                  range,
                });
              });
            });
          });
        }
        return { suggestions };
      },
    });

    return () => {
      completionRef.current?.dispose();
    };
  }, [databases, database]);

  // Highlight SQL error markers directly in Monaco editor
  useEffect(() => {
    const editor = editorRef.current;
    const model = editor?.getModel();
    if (!model) return;
    if (result?.error) {
      const line = Math.max(1, Math.min(result.error.line ?? 1, model.getLineCount()));
      monaco.editor.setModelMarkers(model, 'pg-studio', [
        {
          severity: monaco.MarkerSeverity.Error,
          message: result.error.message,
          startLineNumber: line,
          startColumn: result.error.column ?? 1,
          endLineNumber: line,
          endColumn: model.getLineMaxColumn(line),
        },
      ]);
    } else {
      monaco.editor.setModelMarkers(model, 'pg-studio', []);
    }
  }, [result]);

  const handleRun = (selectionOnly = false) => {
    const editor = editorRef.current;
    if (editor) {
      const selection = editor.getSelection();
      if (selection && !selection.isEmpty()) {
        const selectedText = editor.getModel()?.getValueInRange(selection) ?? '';
        if (selectedText.trim()) {
          onExecuteRef.current(selectedText);
          return;
        }
      }
      if (selectionOnly) {
        onNotify('info', 'No SQL selected', 'Highlight a statement to run selection.');
        return;
      }
      onExecuteRef.current(editor.getValue());
    } else {
      onExecuteRef.current(sql);
    }
  };

  const handleEditorMount: OnMount = (editor, m) => {
    editorRef.current = editor;
    ensurePgStudioTheme(m);
    m.editor.setTheme('pg-studio-dark');

    editor.addCommand(m.KeyMod.CtrlCmd | m.KeyCode.Enter, () => {
      handleRun(false);
    });
    editor.addCommand(m.KeyMod.CtrlCmd | m.KeyMod.Shift | m.KeyCode.KeyF, () => {
      const formatted = formatSql(editor.getValue());
      onChangeSql(formatted);
    });
  };

  const handleDragResize = (e: React.MouseEvent) => {
    e.preventDefault();
    const startY = e.clientY;
    const startRatio = splitRatio;
    const height = containerRef.current?.clientHeight ?? 600;

    const onMove = (moveEvt: MouseEvent) => {
      const delta = (moveEvt.clientY - startY) / height;
      setSplitRatio(Math.min(0.78, Math.max(0.22, startRatio + delta)));
    };
    const onUp = () => {
      window.removeEventListener('mousemove', onMove);
      window.removeEventListener('mouseup', onUp);
    };
    window.addEventListener('mousemove', onMove);
    window.addEventListener('mouseup', onUp);
  };

  return (
    <div ref={containerRef} className="flex h-full flex-col min-h-0 bg-transparent">
      {/* Calm Editor Toolbar */}
      <div className="flex h-[46px] shrink-0 items-center justify-between border-b border-white/[0.05] px-4">
        <div className="flex items-center gap-2">
          <button
            onClick={() => handleRun(false)}
            disabled={running}
            className="flex h-[28px] items-center gap-1.5 rounded-[7px] bg-[#f1f2f4] px-3 text-[12px] font-medium text-[#08090a] hover:bg-white disabled:opacity-60 transition-colors cursor-pointer"
          >
            {running ? (
              <Loader2 className="h-3 w-3 animate-spin" />
            ) : (
              <Play className="h-3 w-3 fill-current" />
            )}
            <span>{running ? 'Running' : 'Run'}</span>
            {!running && <kbd className="ml-0.5 text-[10px] font-mono opacity-60">⌘↵</kbd>}
          </button>

          {running && onCancel && (
            <button
              onClick={onCancel}
              title="Cancel running query (pg_cancel_backend)"
              className="flex h-[28px] items-center gap-1 rounded-[7px] border border-[#ef4444]/35 bg-[#ef4444]/12 px-2.5 text-[12px] font-medium text-[#fca5a5] hover:bg-[#ef4444]/22 transition-colors cursor-pointer"
            >
              <span>Cancel</span>
            </button>
          )}

          <button
            onClick={() => {
              const editor = editorRef.current;
              const sel = editor?.getSelection();
              const text =
                sel && !sel.isEmpty()
                  ? editor?.getModel()?.getValueInRange(sel) ?? sql
                  : editor?.getValue() ?? sql;
              onExplain(text, true);
            }}
            disabled={explaining || running}
            title="Run EXPLAIN (ANALYZE, BUFFERS, FORMAT JSON)"
            className="flex h-[28px] items-center gap-1.5 rounded-[7px] border border-white/[0.09] bg-white/[0.03] px-2.5 text-[12px] font-medium text-[#d4d7dd] hover:bg-white/[0.08] disabled:opacity-50 transition-colors cursor-pointer"
          >
            {explaining ? (
              <Loader2 className="h-3 w-3 animate-spin" />
            ) : (
              <Activity className="h-3.5 w-3.5 text-[#9ea9ff]" />
            )}
            <span>Explain</span>
          </button>

          <div className="h-4 w-px bg-white/[0.08] mx-1" />

          <button
            onClick={() => handleRun(true)}
            disabled={running}
            title="Run highlighted SQL"
            className="flex h-[28px] items-center gap-1 rounded-[7px] px-2 text-[12px] text-[#8a8f98] hover:bg-white/[0.05] hover:text-[#f1f2f4] cursor-pointer"
          >
            <CornerDownLeft className="h-3 w-3" />
            <span className="hidden md:inline">Selection</span>
          </button>

          <button
            onClick={() => {
              onChangeSql(formatSql(sql));
              onNotify('info', 'SQL formatted');
            }}
            className="flex h-[28px] items-center gap-1 rounded-[7px] px-2 text-[12px] text-[#8a8f98] hover:bg-white/[0.05] hover:text-[#f1f2f4] cursor-pointer"
          >
            <Sparkles className="h-3 w-3" />
            <span>Format</span>
          </button>

          <button
            onClick={async () => {
              await copyToClipboard(sql);
              onNotify('success', 'SQL copied');
            }}
            className="flex h-[28px] w-[28px] items-center justify-center rounded-[7px] text-[#6d727c] hover:bg-white/[0.05] hover:text-[#f1f2f4] cursor-pointer"
            title="Copy SQL"
          >
            <Copy className="h-3.5 w-3.5" />
          </button>

          <button
            onClick={() => onChangeSql('')}
            title="Clear editor"
            className="flex h-[28px] w-[28px] items-center justify-center rounded-[7px] text-[#6d727c] hover:bg-white/[0.05] hover:text-[#f87171] cursor-pointer"
          >
            <Trash2 className="h-3.5 w-3.5" />
          </button>
        </div>

        <div className="hidden sm:flex items-center gap-1.5 font-mono text-[11px] text-[#6d727c]">
          <span>
            {database}.{schema}
          </span>
        </div>
      </div>

      {/* Top Pane: Monaco SQL Editor */}
      <div style={{ flex: `0 0 ${splitRatio * 100}%` }} className="min-h-[120px] relative overflow-hidden">
        <Editor
          defaultLanguage="sql"
          theme="pg-studio-dark"
          value={sql}
          onChange={(val) => onChangeSql(val ?? '')}
          onMount={handleEditorMount}
          options={{
            fontFamily: '"JetBrains Mono", "SF Mono", Menlo, monospace',
            fontSize: 12.5,
            lineHeight: 20,
            minimap: { enabled: false },
            scrollBeyondLastLine: false,
            automaticLayout: true,
            padding: { top: 12, bottom: 12 },
            renderLineHighlight: 'line',
            tabSize: 2,
            suggestOnTriggerCharacters: true,
            quickSuggestions: true,
            wordWrap: 'on',
            smoothScrolling: true,
          }}
        />
      </div>

      {/* Horizontal Split Resizer */}
      <div
        onMouseDown={handleDragResize}
        className="group relative h-[4px] shrink-0 cursor-row-resize border-y border-white/[0.05] bg-[#0c0d0f] hover:bg-white/[0.1] transition-colors"
      />

      {/* Bottom Pane: Results / Performance Analyzer */}
      <div className="flex-1 min-h-[150px] flex flex-col overflow-hidden">
        {/* Bottom Pane Switcher */}
        <div className="flex h-[36px] shrink-0 items-center justify-between border-b border-white/[0.05] bg-[#0f1012]/50 backdrop-blur-sm px-4">
          <div className="flex h-full items-center gap-4">
            <button
              onClick={() => onChangeBottomPaneTab('results')}
              className={`relative flex h-full items-center gap-1.5 text-[12px] font-medium transition-colors cursor-pointer ${
                bottomPaneTab === 'results'
                  ? 'text-[#f1f2f4]'
                  : 'text-[#6d727c] hover:text-[#c7cbd3]'
              }`}
            >
              <span>Results</span>
              {result && !result.error && (
                <span className="font-mono text-[11px] text-[#6d727c] tabular-nums">
                  {result.rowCount}
                </span>
              )}
              {bottomPaneTab === 'results' && (
                <span className="absolute inset-x-0 bottom-0 h-[1.5px] bg-[#f1f2f4]" />
              )}
            </button>

            <button
              onClick={() => {
                if (!explainPlan && !explaining) {
                  onExplain(sql, true);
                } else {
                  onChangeBottomPaneTab('explain');
                }
              }}
              className={`relative flex h-full items-center gap-1.5 text-[12px] font-medium transition-colors cursor-pointer ${
                bottomPaneTab === 'explain'
                  ? 'text-[#f1f2f4]'
                  : 'text-[#6d727c] hover:text-[#c7cbd3]'
              }`}
            >
              <span>Explain Plan</span>
              {explainPlan && !explainPlan.error && (
                <span className="font-mono text-[11px] text-[#4ade80] tabular-nums">
                  {explainPlan.executionTimeMs}ms
                </span>
              )}
              {bottomPaneTab === 'explain' && (
                <span className="absolute inset-x-0 bottom-0 h-[1.5px] bg-[#f1f2f4]" />
              )}
            </button>
          </div>
          {explaining && (
            <span className="inline-flex items-center gap-1.5 text-[11px] text-[#8a8f98]">
              <Loader2 className="h-3 w-3 animate-spin" />
              Analyzing...
            </span>
          )}
        </div>

        <div className="flex-1 min-h-0 overflow-hidden">
          {bottomPaneTab === 'explain' ? (
            explainPlan ? (
              <ExplainPlanView plan={explainPlan} onNotify={onNotify} />
            ) : (
              <div className="flex h-full flex-col items-center justify-center text-center px-6">
                <Activity className="h-6 w-6 text-[#3e4554] mb-2" />
                <div className="text-[12.5px] font-medium text-[#9aa2b2]">
                  No execution plan yet
                </div>
                <p className="mt-1 text-[11.5px] text-[#5e6678]">
                  Click <strong>Analyze</strong> to run <span className="font-mono">EXPLAIN (ANALYZE, BUFFERS, FORMAT JSON)</span>.
                </p>
              </div>
            )
          ) : result?.error ? (
            <div className="p-4 overflow-auto">
              <div className="max-w-3xl rounded-[8px] border border-[#ef4444]/35 bg-[#ef4444]/8 p-3.5 space-y-2">
                <div className="flex items-center gap-2 text-[12.5px] font-semibold text-[#fca5a5]">
                  <AlertCircle className="h-4 w-4 text-[#f87171] shrink-0" />
                  <span>Query Error</span>
                  {result.error.code && (
                    <span className="rounded bg-[#ef4444]/20 px-1.5 py-[1px] font-mono text-[10px] text-[#fca5a5]">
                      SQLSTATE {result.error.code}
                    </span>
                  )}
                  <span className="ml-auto font-mono text-[10.5px] font-normal text-[#f87171]/80">
                    {result.durationMs} ms
                  </span>
                </div>
                <pre className="font-mono text-[12px] text-[#fecaca] whitespace-pre-wrap break-words">
                  {result.error.message}
                </pre>
                {result.error.hint && (
                  <div className="text-[11.5px] text-[#d4a3a3]">
                    <span className="font-semibold">Hint:</span> {result.error.hint}
                  </div>
                )}
                {result.error.line && (
                  <div className="font-mono text-[10.5px] text-[#f87171]/75">
                    Line {result.error.line}, Column {result.error.column ?? 1}
                  </div>
                )}
              </div>
            </div>
          ) : result ? (
            <DataGrid
              columns={result.columns}
              rows={result.rows}
              executionMs={result.durationMs}
              affectedRows={result.affectedRows}
              command={result.command}
              exportFilename="sql_query_result"
              emptyMessage={`${result.command} completed successfully`}
              onShowContextMenu={onShowContextMenu}
              onNotify={onNotify}
            />
          ) : (
            <div className="flex h-full flex-col items-center justify-center text-center px-6">
              <Terminal className="h-6 w-6 text-[#3e4554] mb-2" />
              <div className="text-[12.5px] font-medium text-[#9aa2b2]">Ready to execute query</div>
              <p className="mt-1 text-[11.5px] text-[#5e6678]">
                Press <kbd className="rounded border border-[#2a2f3d] bg-[#161920] px-1 font-mono text-[10px] text-[#aeb6c7]">Cmd/Ctrl + Enter</kbd> to run SQL against <span className="font-mono text-[#7c8496]">{database}</span>.
              </p>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
