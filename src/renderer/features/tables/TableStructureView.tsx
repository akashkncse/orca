import React, { useMemo, useState } from 'react';
import {
  Plus,
  Trash2,
  KeyRound,
  Link2,
  ShieldCheck,
  ListTree,
  Code2,
  Columns3,
  Save,
  Copy,
} from 'lucide-react';
import { Badge, Button } from '../../components/ui';
import { copyToClipboard } from '../../services/exportUtils';
import {
  PG_DATA_TYPES,
  type ColumnDefinition,
  type IndexDefinition,
  type TableInfo,
} from '@shared/types';

interface TableStructureViewProps {
  table: TableInfo;
  allTables: TableInfo[];
  onSaveStructure: (updated: TableInfo) => void;
  onRequestConfirm: (
    title: string,
    description: string,
    confirmLabel: string,
    onConfirm: () => void,
    detail?: string,
  ) => void;
  onNotify: (type: 'success' | 'info' | 'error', title: string, description?: string) => void;
}

export const TableStructureView: React.FC<TableStructureViewProps> = ({
  table,
  allTables,
  onSaveStructure,
  onRequestConfirm,
  onNotify,
}) => {
  const [subTab, setSubTab] = useState<'columns' | 'constraints' | 'indexes' | 'ddl'>('columns');
  const [columns, setColumns] = useState<ColumnDefinition[]>(table.columns);
  const [indexes, setIndexes] = useState<IndexDefinition[]>(table.indexes);
  const [dirty, setDirty] = useState(false);

  // Add index mini-form
  const [newIdxName, setNewIdxName] = useState('');
  const [newIdxCol, setNewIdxCol] = useState(table.columns[0]?.name ?? '');
  const [newIdxMethod, setNewIdxMethod] = useState<IndexDefinition['method']>('btree');
  const [newIdxUnique, setNewIdxUnique] = useState(false);

  // Add foreign key mini-form
  const [fkCol, setFkCol] = useState(table.columns[0]?.name ?? '');
  const [fkTargetTable, setFkTargetTable] = useState(allTables[0]?.name ?? '');

  const generatedDdl = useMemo(() => {
    const colLines = columns.map((c) => {
      const parts = [`  "${c.name}" ${c.dataType}`];
      if (!c.nullable) parts.push('NOT NULL');
      if (c.defaultValue) parts.push(`DEFAULT ${c.defaultValue}`);
      return parts.join(' ');
    });
    const pkCols = columns.filter((c) => c.isPrimaryKey).map((c) => `"${c.name}"`);
    if (pkCols.length > 0) {
      colLines.push(`  CONSTRAINT "${table.name}_pkey" PRIMARY KEY (${pkCols.join(', ')})`);
    }
    table.constraints
      .filter((c) => c.type === 'FOREIGN KEY' || c.type === 'UNIQUE' || c.type === 'CHECK')
      .forEach((c) => {
        colLines.push(`  CONSTRAINT "${c.name}" ${c.definition}`);
      });

    const idxSql = indexes
      .filter((i) => !i.isPrimary)
      .map((i) => `${i.definition};`)
      .join('\n');

    return `CREATE TABLE "${table.schema}"."${table.name}" (\n${colLines.join(',\n')}\n);${
      idxSql ? `\n\n${idxSql}` : ''
    }`;
  }, [columns, indexes, table]);

  const updateColumn = (idx: number, patch: Partial<ColumnDefinition>) => {
    setColumns((prev) => prev.map((c, i) => (i === idx ? { ...c, ...patch } : c)));
    setDirty(true);
  };

  const addColumn = () => {
    const next: ColumnDefinition = {
      name: `new_column_${columns.length + 1}`,
      dataType: 'text',
      nullable: true,
      defaultValue: null,
      isPrimaryKey: false,
      isUnique: false,
      isForeignKey: false,
      ordinalPosition: columns.length + 1,
    };
    setColumns((prev) => [...prev, next]);
    setDirty(true);
  };

  const removeColumn = (idx: number) => {
    const col = columns[idx];
    onRequestConfirm(
      `Drop column "${col.name}"?`,
      `Removing "${col.name}" from ${table.schema}.${table.name} permanently deletes all values in this column.`,
      'Drop Column',
      () => {
        setColumns((prev) => prev.filter((_, i) => i !== idx));
        setDirty(true);
      },
      `ALTER TABLE "${table.schema}"."${table.name}" DROP COLUMN "${col.name}";`,
    );
  };

  const handleAddIndex = () => {
    if (!newIdxCol) return;
    const name = newIdxName.trim() || `idx_${table.name}_${newIdxCol}`;
    const def = `CREATE ${newIdxUnique ? 'UNIQUE ' : ''}INDEX ${name} ON ${table.schema}.${table.name} USING ${newIdxMethod} (${newIdxCol})`;
    const created: IndexDefinition = {
      name,
      columns: [newIdxCol],
      method: newIdxMethod,
      isUnique: newIdxUnique,
      isPrimary: false,
      size: '16 kB',
      scans: 0,
      definition: def,
    };
    setIndexes((prev) => [...prev, created]);
    setNewIdxName('');
    setDirty(true);
    onNotify('success', `Index "${name}" staged`, 'Click Save Changes to apply.');
  };

  const handleAddForeignKey = () => {
    if (!fkCol || !fkTargetTable) return;
    const target = allTables.find((t) => t.name === fkTargetTable);
    if (!target) return;
    const pkCol = target.columns.find((c) => c.isPrimaryKey)?.name ?? 'id';
    const nextConstraints = [
      ...table.constraints,
      {
        name: `${table.name}_${fkCol}_fkey`,
        type: 'FOREIGN KEY' as const,
        columns: [fkCol],
        referencedTable: target.name,
        referencedColumns: [pkCol],
        onDelete: 'RESTRICT',
        definition: `FOREIGN KEY (${fkCol}) REFERENCES ${target.schema}.${target.name}(${pkCol}) ON DELETE RESTRICT`,
      },
    ];
    const nextCols = columns.map((c) =>
      c.name === fkCol
        ? {
            ...c,
            isForeignKey: true,
            foreignKeyRef: {
              schema: target.schema,
              table: target.name,
              column: pkCol,
              onDelete: 'RESTRICT' as const,
            },
          }
        : c,
    );
    setColumns(nextCols);
    onSaveStructure({ ...table, columns: nextCols, constraints: nextConstraints, indexes });
    onNotify('success', 'Foreign key added', `${fkCol} → ${target.name}.${pkCol}`);
  };

  const handleSave = () => {
    onSaveStructure({ ...table, columns, indexes });
    setDirty(false);
    onNotify('success', 'Table structure saved', `${table.schema}.${table.name} updated.`);
  };

  return (
    <div className="flex h-full flex-col bg-transparent min-h-0">
      {/* Header */}
      <div className="flex h-[40px] shrink-0 items-center justify-between border-b border-[#1d2028] bg-[#101116]/60 backdrop-blur-sm px-4">
        <div className="flex items-center gap-2">
          <Columns3 className="h-4 w-4 text-[#fbbf24]" />
          <span className="font-mono text-[12.5px] font-semibold text-[#e6e8ed]">
            {table.schema}.{table.name}
          </span>
          <span className="text-[11px] text-[#6d7588]">Structure Designer</span>
          {dirty && <Badge variant="warning">Unsaved changes</Badge>}
        </div>
        <div className="flex items-center gap-2">
          {subTab === 'columns' && (
            <Button variant="secondary" size="xs" onClick={addColumn}>
              <Plus className="h-3 w-3 text-[#4ade80]" />
              Add Column
            </Button>
          )}
          <Button variant="primary" size="xs" disabled={!dirty} onClick={handleSave}>
            <Save className="h-3 w-3" />
            Save Changes
          </Button>
        </div>
      </div>

      {/* Sub-navigation tabs */}
      <div className="flex items-center gap-1 border-b border-[#1d2028] bg-[#111318]/60 px-3 shrink-0">
        {(
          [
            { id: 'columns', label: 'Columns', count: columns.length, icon: Columns3 },
            { id: 'constraints', label: 'Constraints & FKs', count: table.constraints.length, icon: ShieldCheck },
            { id: 'indexes', label: 'Indexes', count: indexes.length, icon: ListTree },
            { id: 'ddl', label: 'SQL DDL', icon: Code2 },
          ] as const
        ).map((item) => {
          const Icon = item.icon;
          const active = subTab === item.id;
          return (
            <button
              key={item.id}
              onClick={() => setSubTab(item.id)}
              className={`relative flex items-center gap-1.5 px-3 py-2 text-[12px] font-medium transition-colors cursor-pointer ${
                active ? 'text-[#f0f2f7]' : 'text-[#7c8496] hover:text-[#cbd2df]'
              }`}
            >
              <Icon className="h-3.5 w-3.5" />
              <span>{item.label}</span>
              {'count' in item && (
                <span className="font-mono text-[10px] text-[#5e6678] tabular-nums">
                  {item.count}
                </span>
              )}
              {active && <span className="absolute inset-x-1 bottom-0 h-[1.5px] bg-[#3b82f6]" />}
            </button>
          );
        })}
      </div>

      {/* Tab content */}
      <div className="flex-1 overflow-auto p-4 min-h-0">
        {subTab === 'columns' && (
          <div className="overflow-x-auto rounded-[8px] border border-[#222631] bg-[#12141a]">
            <table className="w-full min-w-[720px] border-collapse text-left text-[12px]">
              <thead>
                <tr className="border-b border-[#222631] bg-[#151820] text-[10.5px] font-semibold uppercase tracking-[0.05em] text-[#7c8496]">
                  <th className="px-3 py-2 w-[36px]">#</th>
                  <th className="px-3 py-2">Column Name</th>
                  <th className="px-3 py-2 w-[160px]">Data Type</th>
                  <th className="px-3 py-2 w-[180px]">Default Value</th>
                  <th className="px-3 py-2 w-[80px] text-center">PK</th>
                  <th className="px-3 py-2 w-[80px] text-center">Nullable</th>
                  <th className="px-3 py-2 w-[80px] text-center">Unique</th>
                  <th className="px-3 py-2 w-[48px]" />
                </tr>
              </thead>
              <tbody>
                {columns.map((col, idx) => (
                  <tr
                    key={`${col.ordinalPosition}-${idx}`}
                    className="border-b border-[#1b1e27] last:border-b-0 hover:bg-[#161922]"
                  >
                    <td className="px-3 py-2 font-mono text-[10.5px] text-[#5e6678] tabular-nums">
                      {idx + 1}
                    </td>
                    <td className="px-3 py-1.5">
                      <div className="flex items-center gap-1.5">
                        {col.isPrimaryKey ? (
                          <KeyRound className="h-3 w-3 text-[#fbbf24] shrink-0" />
                        ) : col.isForeignKey ? (
                          <Link2 className="h-3 w-3 text-[#818cf8] shrink-0" />
                        ) : null}
                        <input
                          value={col.name}
                          onChange={(e) => updateColumn(idx, { name: e.target.value })}
                          className="h-7 w-full rounded-[5px] border border-transparent bg-transparent px-1.5 font-mono text-[12px] text-[#e6e8ed] hover:border-[#2a303f] focus:border-[#3b82f6] focus:bg-[#0d0e12] focus:outline-none"
                        />
                      </div>
                    </td>
                    <td className="px-3 py-1.5">
                      <select
                        value={col.dataType}
                        onChange={(e) => updateColumn(idx, { dataType: e.target.value })}
                        className="h-7 w-full rounded-[5px] border border-[#262b38] bg-[#0e1015] px-2 font-mono text-[11.5px] text-[#7cb0ff] focus:border-[#3b82f6] focus:outline-none"
                      >
                        {!PG_DATA_TYPES.includes(col.dataType as (typeof PG_DATA_TYPES)[number]) && (
                          <option value={col.dataType}>{col.dataType}</option>
                        )}
                        {PG_DATA_TYPES.map((t) => (
                          <option key={t} value={t}>
                            {t}
                          </option>
                        ))}
                      </select>
                    </td>
                    <td className="px-3 py-1.5">
                      <input
                        value={col.defaultValue ?? ''}
                        onChange={(e) =>
                          updateColumn(idx, {
                            defaultValue: e.target.value.trim() ? e.target.value : null,
                          })
                        }
                        placeholder="NULL"
                        className="h-7 w-full rounded-[5px] border border-[#232834] bg-[#0e1015] px-2 font-mono text-[11.5px] text-[#b8bfce] placeholder-[#51596b] focus:border-[#3b82f6] focus:outline-none"
                      />
                    </td>
                    <td className="px-3 py-1.5 text-center">
                      <input
                        type="checkbox"
                        checked={col.isPrimaryKey}
                        onChange={(e) =>
                          updateColumn(idx, {
                            isPrimaryKey: e.target.checked,
                            nullable: e.target.checked ? false : col.nullable,
                          })
                        }
                        className="h-3.5 w-3.5 accent-[#f59e0b] cursor-pointer"
                      />
                    </td>
                    <td className="px-3 py-1.5 text-center">
                      <input
                        type="checkbox"
                        checked={col.nullable}
                        disabled={col.isPrimaryKey}
                        onChange={(e) => updateColumn(idx, { nullable: e.target.checked })}
                        className="h-3.5 w-3.5 accent-[#3b82f6] cursor-pointer disabled:opacity-40"
                      />
                    </td>
                    <td className="px-3 py-1.5 text-center">
                      <input
                        type="checkbox"
                        checked={col.isUnique}
                        onChange={(e) => updateColumn(idx, { isUnique: e.target.checked })}
                        className="h-3.5 w-3.5 accent-[#3b82f6] cursor-pointer"
                      />
                    </td>
                    <td className="px-2 py-1.5 text-right">
                      <button
                        onClick={() => removeColumn(idx)}
                        title="Drop column"
                        className="rounded p-1 text-[#626a7c] hover:bg-[#ef4444]/15 hover:text-[#f87171] cursor-pointer"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {subTab === 'constraints' && (
          <div className="space-y-4 max-w-4xl">
            <div className="overflow-hidden rounded-[8px] border border-[#222631] bg-[#12141a]">
              {table.constraints.length === 0 ? (
                <div className="py-10 text-center text-[12px] text-[#6d7588]">
                  No constraints defined on this table.
                </div>
              ) : (
                <table className="w-full text-left text-[12px]">
                  <thead>
                    <tr className="border-b border-[#222631] bg-[#151820] text-[10.5px] font-semibold uppercase tracking-[0.05em] text-[#7c8496]">
                      <th className="px-3.5 py-2">Constraint</th>
                      <th className="px-3.5 py-2 w-[130px]">Type</th>
                      <th className="px-3.5 py-2">Definition</th>
                    </tr>
                  </thead>
                  <tbody>
                    {table.constraints.map((c) => (
                      <tr key={c.name} className="border-b border-[#1b1e27] last:border-b-0">
                        <td className="px-3.5 py-2.5 font-mono text-[11.5px] font-medium text-[#e6e8ed]">
                          {c.name}
                        </td>
                        <td className="px-3.5 py-2.5">
                          <Badge
                            variant={
                              c.type === 'PRIMARY KEY'
                                ? 'pk'
                                : c.type === 'FOREIGN KEY'
                                  ? 'fk'
                                  : c.type === 'UNIQUE'
                                    ? 'accent'
                                    : 'muted'
                            }
                          >
                            {c.type}
                          </Badge>
                        </td>
                        <td className="px-3.5 py-2.5 font-mono text-[11px] text-[#9aa2b2]">
                          {c.definition}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </div>

            {/* Quick Add Foreign Key */}
            <div className="rounded-[8px] border border-[#222631] bg-[#12141a] p-3.5">
              <div className="text-[12px] font-medium text-[#dce0ea] mb-2.5">
                Add Foreign Key Reference
              </div>
              <div className="flex flex-wrap items-end gap-2.5">
                <label className="space-y-1">
                  <span className="block text-[10.5px] text-[#7c8496]">Local Column</span>
                  <select
                    value={fkCol}
                    onChange={(e) => setFkCol(e.target.value)}
                    className="h-7 min-w-[160px] rounded-[5px] border border-[#272c38] bg-[#0e1015] px-2 pr-6 font-mono text-[11.5px] text-[#e6e8ed] focus:border-[#3b82f6] focus:outline-none"
                  >
                    {columns.map((c) => (
                      <option key={c.name} value={c.name}>
                        {c.name}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="space-y-1">
                  <span className="block text-[10.5px] text-[#7c8496]">References Table</span>
                  <select
                    value={fkTargetTable}
                    onChange={(e) => setFkTargetTable(e.target.value)}
                    className="h-7 min-w-[190px] rounded-[5px] border border-[#272c38] bg-[#0e1015] px-2 pr-6 font-mono text-[11.5px] text-[#e6e8ed] focus:border-[#3b82f6] focus:outline-none"
                  >
                    {allTables.map((t) => (
                      <option key={`${t.schema}.${t.name}`} value={t.name}>
                        {t.schema}.{t.name}
                      </option>
                    ))}
                  </select>
                </label>
                <Button variant="secondary" size="sm" onClick={handleAddForeignKey}>
                  <Link2 className="h-3.5 w-3.5 text-[#a5b4fc]" />
                  Create FK
                </Button>
              </div>
            </div>
          </div>
        )}

        {subTab === 'indexes' && (
          <div className="space-y-4 max-w-4xl">
            <div className="overflow-hidden rounded-[8px] border border-[#222631] bg-[#12141a]">
              <table className="w-full text-left text-[12px]">
                <thead>
                  <tr className="border-b border-[#222631] bg-[#151820] text-[10.5px] font-semibold uppercase tracking-[0.05em] text-[#7c8496]">
                    <th className="px-3.5 py-2">Index Name</th>
                    <th className="px-3.5 py-2 w-[90px]">Method</th>
                    <th className="px-3.5 py-2">Columns</th>
                    <th className="px-3.5 py-2 w-[80px]">Size</th>
                    <th className="px-3.5 py-2 w-[90px] text-right">Scans</th>
                    <th className="px-3.5 py-2 w-[48px]" />
                  </tr>
                </thead>
                <tbody>
                  {indexes.map((idx, i) => (
                    <tr key={idx.name} className="border-b border-[#1b1e27] last:border-b-0">
                      <td className="px-3.5 py-2.5 font-mono text-[11.5px] font-medium text-[#e6e8ed]">
                        {idx.name}{' '}
                        {idx.isPrimary && <Badge variant="pk">PK</Badge>}{' '}
                        {idx.isUnique && !idx.isPrimary && <Badge variant="accent">UNIQUE</Badge>}
                      </td>
                      <td className="px-3.5 py-2.5 font-mono text-[11px] text-[#9aa2b2] uppercase">
                        {idx.method}
                      </td>
                      <td className="px-3.5 py-2.5 font-mono text-[11px] text-[#7cb0ff]">
                        ({idx.columns.join(', ')})
                      </td>
                      <td className="px-3.5 py-2.5 font-mono text-[11px] text-[#8d95a8] tabular-nums">
                        {idx.size}
                      </td>
                      <td className="px-3.5 py-2.5 text-right font-mono text-[11px] text-[#8d95a8] tabular-nums">
                        {(idx.scans ?? 0).toLocaleString()}
                      </td>
                      <td className="px-2 py-2.5 text-right">
                        {!idx.isPrimary && (
                          <button
                            onClick={() =>
                              onRequestConfirm(
                                `Drop index "${idx.name}"?`,
                                'Dropping an index may slow down queries referencing these columns.',
                                'Drop Index',
                                () => {
                                  setIndexes((prev) => prev.filter((_, n) => n !== i));
                                  setDirty(true);
                                },
                                `DROP INDEX "${table.schema}"."${idx.name}";`,
                              )
                            }
                            className="rounded p-1 text-[#626a7c] hover:bg-[#ef4444]/15 hover:text-[#f87171] cursor-pointer"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {/* Create index form */}
            <div className="rounded-[8px] border border-[#222631] bg-[#12141a] p-3.5">
              <div className="text-[12px] font-medium text-[#dce0ea] mb-2.5">Create Index</div>
              <div className="flex flex-wrap items-end gap-2.5">
                <label className="space-y-1">
                  <span className="text-[10.5px] text-[#7c8496]">Index Name</span>
                  <input
                    value={newIdxName}
                    onChange={(e) => setNewIdxName(e.target.value)}
                    placeholder={`idx_${table.name}_${newIdxCol || 'col'}`}
                    className="block h-7 w-[200px] rounded-[5px] border border-[#272c38] bg-[#0e1015] px-2 font-mono text-[11.5px] text-[#e6e8ed]"
                  />
                </label>
                <label className="space-y-1">
                  <span className="block text-[10.5px] text-[#7c8496]">Column</span>
                  <select
                    value={newIdxCol}
                    onChange={(e) => setNewIdxCol(e.target.value)}
                    className="h-7 min-w-[150px] rounded-[5px] border border-[#272c38] bg-[#0e1015] px-2 pr-6 font-mono text-[11.5px] text-[#e6e8ed] focus:border-[#3b82f6] focus:outline-none"
                  >
                    {columns.map((c) => (
                      <option key={c.name} value={c.name}>
                        {c.name}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="space-y-1">
                  <span className="block text-[10.5px] text-[#7c8496]">Method</span>
                  <select
                    value={newIdxMethod}
                    onChange={(e) =>
                      setNewIdxMethod(e.target.value as IndexDefinition['method'])
                    }
                    className="h-7 min-w-[92px] rounded-[5px] border border-[#272c38] bg-[#0e1015] px-2 pr-6 font-mono text-[11.5px] text-[#e6e8ed] focus:border-[#3b82f6] focus:outline-none"
                  >
                    <option value="btree">btree</option>
                    <option value="hash">hash</option>
                    <option value="gin">gin</option>
                    <option value="gist">gist</option>
                    <option value="brin">brin</option>
                  </select>
                </label>
                <label className="flex h-7 items-center gap-1.5 px-1 text-[11.5px] text-[#b8bfce]">
                  <input
                    type="checkbox"
                    checked={newIdxUnique}
                    onChange={(e) => setNewIdxUnique(e.target.checked)}
                    className="accent-[#3b82f6]"
                  />
                  Unique
                </label>
                <Button variant="secondary" size="sm" onClick={handleAddIndex}>
                  <Plus className="h-3.5 w-3.5 text-[#4ade80]" />
                  Add Index
                </Button>
              </div>
            </div>
          </div>
        )}

        {subTab === 'ddl' && (
          <div className="max-w-4xl rounded-[8px] border border-[#222631] bg-[#111318] overflow-hidden">
            <div className="flex items-center justify-between border-b border-[#20242f] px-3.5 py-2">
              <span className="font-mono text-[11px] text-[#8d95a8]">Generated PostgreSQL DDL</span>
              <button
                onClick={async () => {
                  await copyToClipboard(generatedDdl);
                  onNotify('success', 'DDL copied to clipboard');
                }}
                className="flex items-center gap-1 rounded px-2 py-0.5 text-[11px] text-[#9aa2b2] hover:bg-[#1e222d] hover:text-white cursor-pointer"
              >
                <Copy className="h-3 w-3" />
                Copy SQL
              </button>
            </div>
            <pre className="p-4 font-mono text-[12px] leading-relaxed text-[#c9d4e8] overflow-x-auto whitespace-pre-wrap break-words">
              {generatedDdl}
            </pre>
          </div>
        )}
      </div>
    </div>
  );
};
