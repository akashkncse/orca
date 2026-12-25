import React from 'react';
import { Table2, RefreshCw, Columns3, Eye } from 'lucide-react';
import { DataGrid } from './DataGrid';
import { Badge } from '../../components/ui';
import type { ContextMenuItem, TableInfo } from '@shared/types';

interface TableDataViewProps {
  table: TableInfo;
  onRefresh: () => void;
  onOpenStructure: () => void;
  onInsertRow: (row: Record<string, unknown>) => void;
  onUpdateCell: (rowIndex: number, columnName: string, value: unknown) => void;
  onDeleteRows: (rowIndices: number[]) => void;
  onShowContextMenu: (x: number, y: number, items: ContextMenuItem[]) => void;
  onNotify: (type: 'success' | 'info' | 'error', title: string, description?: string) => void;
}

export const TableDataView: React.FC<TableDataViewProps> = ({
  table,
  onRefresh,
  onOpenStructure,
  onInsertRow,
  onUpdateCell,
  onDeleteRows,
  onShowContextMenu,
  onNotify,
}) => {
  const isView = table.kind !== 'table';

  return (
    <div className="flex h-full flex-col min-h-0 bg-transparent">
      {/* Calm Header strip */}
      <div className="flex h-[48px] shrink-0 items-center justify-between border-b border-white/[0.05] px-5">
        <div className="flex items-center gap-2.5 min-w-0">
          <span className="text-[14px] font-medium text-[#f1f2f4] truncate">
            {table.name}
          </span>
          <span className="text-[12px] text-[#6d727c]">
            {isView ? 'View' : `${table.rowCount.toLocaleString()} rows`}
          </span>
        </div>

        <div className="flex items-center gap-2">
          {!isView && (
            <button
              onClick={onOpenStructure}
              className="flex h-7 items-center gap-1.5 rounded-[7px] border border-white/[0.09] bg-white/[0.03] px-2.5 text-[12px] font-medium text-[#c7cbd3] hover:bg-white/[0.08] hover:text-white cursor-pointer"
            >
              <Columns3 className="h-3.5 w-3.5" />
              Structure
            </button>
          )}
          <button
            onClick={onRefresh}
            className="flex h-7 items-center gap-1.5 rounded-[7px] px-2.5 text-[12px] text-[#8a8f98] hover:bg-white/[0.06] hover:text-[#f1f2f4] cursor-pointer"
          >
            <RefreshCw className="h-3.5 w-3.5" />
            Refresh
          </button>
        </div>
      </div>

      <div className="flex-1 min-h-0">
        <DataGrid
          columns={table.columns.map((c) => ({ name: c.name, dataType: c.dataType }))}
          rows={table.rows}
          exportFilename={`${table.schema}_${table.name}`}
          editable={!isView}
          emptyMessage={`Table ${table.schema}.${table.name} is empty`}
          onInsertRow={onInsertRow}
          onUpdateCell={onUpdateCell}
          onDeleteRows={onDeleteRows}
          onShowContextMenu={onShowContextMenu}
          onNotify={onNotify}
        />
      </div>
    </div>
  );
};
