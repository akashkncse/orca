import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ZoomIn,
  ZoomOut,
  Maximize2,
  LayoutGrid,
  KeyRound,
  Link2,
  Table2,
} from 'lucide-react';
import type { DatabaseInfo, TableInfo } from '@shared/types';

interface ErDiagramViewProps {
  database: DatabaseInfo | undefined;
  schemaFilter?: string;
  onOpenTable: (table: TableInfo) => void;
}

interface NodePos {
  x: number;
  y: number;
}

const NODE_WIDTH = 228;
const HEADER_H = 34;
const ROW_H = 23;

function computeAutoLayout(tables: TableInfo[]): Record<string, NodePos> {
  const pos: Record<string, NodePos> = {};
  const cols = Math.max(2, Math.min(3, Math.ceil(Math.sqrt(tables.length))));
  const xGap = 290;
  const yGap = 54;

  // Group tables in a clean readable grid respecting row height
  const colHeights = new Array<number>(cols).fill(32);

  // Place referenced (root) tables first so arrows generally flow left-to-right
  const sorted = [...tables].sort((a, b) => {
    const aFks = a.columns.filter((c) => c.isForeignKey).length;
    const bFks = b.columns.filter((c) => c.isForeignKey).length;
    return aFks - bFks;
  });

  sorted.forEach((tbl, idx) => {
    const key = `${tbl.schema}.${tbl.name}`;
    const colIdx = idx % cols;
    pos[key] = { x: 36 + colIdx * xGap, y: colHeights[colIdx] };
    const cardHeight = HEADER_H + tbl.columns.length * ROW_H + 12;
    colHeights[colIdx] += cardHeight + yGap;
  });

  return pos;
}

export const ErDiagramView: React.FC<ErDiagramViewProps> = ({
  database,
  schemaFilter,
  onOpenTable,
}) => {
  const allDbTables = useMemo<TableInfo[]>(
    () => (database ? database.schemas.flatMap((s) => s.tables) : []),
    [database],
  );

  const [positions, setPositions] = useState<Record<string, NodePos>>(() =>
    computeAutoLayout(allDbTables),
  );

  // Auto-position newly created or freshly loaded tables so they never overlap
  useEffect(() => {
    setPositions((prev) => {
      const hasMissing = allDbTables.some((t) => !prev[`${t.schema}.${t.name}`]);
      if (!hasMissing) return prev;
      return { ...computeAutoLayout(allDbTables), ...prev };
    });
  }, [allDbTables]);
  const [selectedSchema, setSelectedSchema] = useState<string>(schemaFilter || 'all');
  const [zoom, setZoom] = useState(0.78);
  const [pan, setPan] = useState({ x: 18, y: 14 });
  const [draggingNode, setDraggingNode] = useState<{ key: string; startX: number; startY: number; origX: number; origY: number } | null>(null);
  const [panning, setPanning] = useState<{ startX: number; startY: number; origX: number; origY: number } | null>(null);
  const [hoveredEdge, setHoveredEdge] = useState<string | null>(null);
  const canvasRef = useRef<HTMLDivElement>(null);

  const visibleTables = useMemo<TableInfo[]>(() => {
    if (!database) return [];
    return database.schemas
      .filter((s) => selectedSchema === 'all' || s.name === selectedSchema)
      .flatMap((s) => s.tables);
  }, [database, selectedSchema]);

  const getPos = (tbl: TableInfo): NodePos => {
    const key = `${tbl.schema}.${tbl.name}`;
    return positions[key] ?? { x: 60, y: 60 };
  };

  // Compute FK connector curves
  const edges = useMemo(() => {
    const list: Array<{
      id: string;
      fromTable: string;
      fromCol: string;
      toTable: string;
      toCol: string;
      path: string;
      x1: number;
      y1: number;
      x2: number;
      y2: number;
      label: string;
    }> = [];

    visibleTables.forEach((src) => {
      const srcPos = getPos(src);
      src.columns.forEach((col, colIdx) => {
        if (!col.isForeignKey || !col.foreignKeyRef) return;
        const ref = col.foreignKeyRef;
        const tgt = visibleTables.find(
          (t) => t.name === ref.table && t.schema === ref.schema,
        );
        if (!tgt) return;
        const tgtPos = getPos(tgt);
        const tgtColIdx = Math.max(0, tgt.columns.findIndex((c) => c.name === ref.column));

        const y1 = srcPos.y + HEADER_H + colIdx * ROW_H + ROW_H / 2 + 4;
        const y2 = tgtPos.y + HEADER_H + tgtColIdx * ROW_H + ROW_H / 2 + 4;

        const srcCenter = srcPos.x + NODE_WIDTH / 2;
        const tgtCenter = tgtPos.x + NODE_WIDTH / 2;
        const fromRight = tgtCenter >= srcCenter;
        const x1 = fromRight ? srcPos.x + NODE_WIDTH : srcPos.x;
        const x2 = fromRight ? tgtPos.x : tgtPos.x + NODE_WIDTH;

        const dx = Math.max(60, Math.abs(x2 - x1) * 0.5);
        const c1x = fromRight ? x1 + dx : x1 - dx;
        const c2x = fromRight ? x2 - dx : x2 + dx;

        list.push({
          id: `${src.schema}.${src.name}.${col.name}->${tgt.schema}.${tgt.name}.${ref.column}`,
          fromTable: src.name,
          fromCol: col.name,
          toTable: tgt.name,
          toCol: ref.column,
          path: `M ${x1} ${y1} C ${c1x} ${y1}, ${c2x} ${y2}, ${x2} ${y2}`,
          x1,
          y1,
          x2,
          y2,
          label: `${src.name}.${col.name} → ${tgt.name}.${ref.column}`,
        });
      });
    });

    return list;
  }, [visibleTables, positions]);

  const handleMouseMove = (e: React.MouseEvent) => {
    if (draggingNode) {
      const dx = (e.clientX - draggingNode.startX) / zoom;
      const dy = (e.clientY - draggingNode.startY) / zoom;
      setPositions((prev) => ({
        ...prev,
        [draggingNode.key]: {
          x: Math.round(draggingNode.origX + dx),
          y: Math.round(draggingNode.origY + dy),
        },
      }));
    } else if (panning) {
      setPan({
        x: panning.origX + (e.clientX - panning.startX),
        y: panning.origY + (e.clientY - panning.startY),
      });
    }
  };

  const handleMouseUp = () => {
    setDraggingNode(null);
    setPanning(null);
  };

  const handleWheel = (e: React.WheelEvent) => {
    if (e.ctrlKey || e.metaKey) {
      e.preventDefault();
      const factor = e.deltaY < 0 ? 1.08 : 0.92;
      setZoom((z) => Math.min(1.8, Math.max(0.4, z * factor)));
    }
  };

  const handleAutoArrange = () => {
    setPositions(computeAutoLayout(visibleTables));
    setPan({ x: 18, y: 14 });
    setZoom(0.78);
  };

  return (
    <div className="flex h-full flex-col min-h-0">
      {/* Toolbar */}
      <div className="flex h-[38px] shrink-0 items-center justify-between border-b border-[#1d2028] bg-[#101116]/60 backdrop-blur-sm px-3.5">
        <div className="flex items-center gap-2.5">
          <span className="text-[12px] font-semibold text-[#e6e8ed]">ER Diagram</span>
          <select
            value={selectedSchema}
            onChange={(e) => setSelectedSchema(e.target.value)}
            className="h-6 rounded-[5px] border border-[#262b38] bg-[#161920] px-2 font-mono text-[11px] text-[#cbd2df] focus:outline-none"
          >
            <option value="all">All schemas ({allDbTables.length} tables)</option>
            {database?.schemas.map((s) => (
              <option key={s.name} value={s.name}>
                {s.name} ({s.tables.length})
              </option>
            ))}
          </select>
          <span className="hidden md:inline text-[11px] text-[#626a7c]">
            {edges.length} foreign key relationship{edges.length === 1 ? '' : 's'} · Drag nodes or pan canvas
          </span>
        </div>

        <div className="flex items-center gap-1">
          <button
            onClick={handleAutoArrange}
            className="flex h-6 items-center gap-1 rounded-[5px] border border-[#262b38] bg-[#171a22] px-2 text-[11px] font-medium text-[#cbd2df] hover:bg-[#222633] cursor-pointer"
          >
            <LayoutGrid className="h-3 w-3 text-[#60a5fa]" />
            Auto-Arrange
          </button>
          <div className="h-4 w-px bg-[#222630] mx-1" />
          <button
            onClick={() => setZoom((z) => Math.max(0.4, z - 0.12))}
            className="flex h-6 w-6 items-center justify-center rounded-[5px] text-[#9aa2b2] hover:bg-[#1e212b] hover:text-white cursor-pointer"
          >
            <ZoomOut className="h-3.5 w-3.5" />
          </button>
          <span className="w-10 text-center font-mono text-[10.5px] text-[#8d95a8] tabular-nums">
            {Math.round(zoom * 100)}%
          </span>
          <button
            onClick={() => setZoom((z) => Math.min(1.8, z + 0.12))}
            className="flex h-6 w-6 items-center justify-center rounded-[5px] text-[#9aa2b2] hover:bg-[#1e212b] hover:text-white cursor-pointer"
          >
            <ZoomIn className="h-3.5 w-3.5" />
          </button>
          <button
            onClick={() => {
              setZoom(0.78);
              setPan({ x: 18, y: 14 });
            }}
            title="Reset view"
            className="flex h-6 w-6 items-center justify-center rounded-[5px] text-[#9aa2b2] hover:bg-[#1e212b] hover:text-white cursor-pointer"
          >
            <Maximize2 className="h-3 w-3" />
          </button>
        </div>
      </div>

      {/* Canvas */}
      <div
        ref={canvasRef}
        onMouseMove={handleMouseMove}
        onMouseUp={handleMouseUp}
        onMouseLeave={handleMouseUp}
        onWheel={handleWheel}
        onMouseDown={(e) => {
          if (e.target === e.currentTarget || (e.target as HTMLElement).dataset.canvas === 'true') {
            setPanning({ startX: e.clientX, startY: e.clientY, origX: pan.x, origY: pan.y });
          }
        }}
        className={`relative flex-1 overflow-hidden er-canvas-grid ${
          panning ? 'cursor-grabbing' : 'cursor-grab'
        }`}
      >
        <div
          data-canvas="true"
          style={{
            transform: `translate(${pan.x}px, ${pan.y}px) scale(${zoom})`,
            transformOrigin: '0 0',
          }}
          className="relative h-[1600px] w-[2200px]"
        >
          {/* SVG Relationship connectors */}
          <svg
            data-canvas="true"
            className="pointer-events-none absolute inset-0 h-full w-full overflow-visible"
          >
            <defs>
              <marker
                id="fk-arrow"
                viewBox="0 0 10 10"
                refX="8"
                refY="5"
                markerWidth="6"
                markerHeight="6"
                orient="auto-start-reverse"
              >
                <path d="M 0 1 L 10 5 L 0 9 z" fill="#818cf8" />
              </marker>
            </defs>
            {edges.map((edge) => {
              const isHighlighted = hoveredEdge === edge.id;
              return (
                <g key={edge.id}>
                  <path
                    d={edge.path}
                    fill="none"
                    stroke={isHighlighted ? '#a5b4fc' : '#4b5582'}
                    strokeWidth={isHighlighted ? 2.2 : 1.5}
                    markerEnd="url(#fk-arrow)"
                    className="transition-colors"
                  />
                  <circle cx={edge.x1} cy={edge.y1} r="3" fill="#818cf8" />
                </g>
              );
            })}
          </svg>

          {/* Table Nodes */}
          {visibleTables.map((tbl) => {
            const key = `${tbl.schema}.${tbl.name}`;
            const pos = getPos(tbl);
            return (
              <div
                key={key}
                style={{ left: pos.x, top: pos.y, width: NODE_WIDTH }}
                className="absolute rounded-[8px] border border-[#2a2f3e] bg-[#14161c]/95 shadow-[0_12px_32px_rgba(0,0,0,0.45)] overflow-hidden select-none"
              >
                {/* Node header (drag handle) */}
                <div
                  onMouseDown={(e) => {
                    e.stopPropagation();
                    setDraggingNode({
                      key,
                      startX: e.clientX,
                      startY: e.clientY,
                      origX: pos.x,
                      origY: pos.y,
                    });
                  }}
                  onDoubleClick={() => onOpenTable(tbl)}
                  className="flex h-[34px] items-center justify-between border-b border-[#232734] bg-[#191d26] px-2.5 cursor-move"
                  title="Drag to move · Double-click to open table"
                >
                  <div className="flex items-center gap-1.5 min-w-0">
                    <Table2 className="h-3.5 w-3.5 text-[#60a5fa] shrink-0" />
                    <span className="truncate font-mono text-[11.5px] font-semibold text-[#edf0f7]">
                      {tbl.name}
                    </span>
                  </div>
                  <span className="rounded bg-[#111318] px-1.5 py-[1px] font-mono text-[9.5px] text-[#7c8496] shrink-0">
                    {tbl.schema}
                  </span>
                </div>

                {/* Columns list */}
                <div className="py-1">
                  {tbl.columns.map((col) => {
                    const edgeMatch = edges.find(
                      (ed) =>
                        (ed.fromTable === tbl.name && ed.fromCol === col.name) ||
                        (ed.toTable === tbl.name && ed.toCol === col.name),
                    );
                    return (
                      <div
                        key={col.name}
                        onMouseEnter={() => edgeMatch && setHoveredEdge(edgeMatch.id)}
                        onMouseLeave={() => setHoveredEdge(null)}
                        className="flex h-[24px] items-center justify-between gap-2 px-2.5 hover:bg-[#1d212c] transition-colors"
                      >
                        <div className="flex items-center gap-1.5 min-w-0">
                          {col.isPrimaryKey ? (
                            <KeyRound className="h-3 w-3 text-[#fbbf24] shrink-0" />
                          ) : col.isForeignKey ? (
                            <Link2 className="h-3 w-3 text-[#818cf8] shrink-0" />
                          ) : (
                            <span className="h-1 w-1 rounded-full bg-[#434b5c] mx-[4px] shrink-0" />
                          )}
                          <span
                            className={`truncate font-mono text-[11px] ${
                              col.isPrimaryKey
                                ? 'font-semibold text-[#fde68a]'
                                : col.isForeignKey
                                  ? 'text-[#c7d2fe]'
                                  : 'text-[#cbd2df]'
                            }`}
                          >
                            {col.name}
                          </span>
                        </div>
                        <span className="font-mono text-[9.5px] text-[#666f85] shrink-0">
                          {col.dataType}
                        </span>
                      </div>
                    );
                  })}
                </div>
              </div>
            );
          })}
        </div>

        {/* Empty state when no database/tables are connected */}
        {visibleTables.length === 0 && (
          <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center px-6 text-center">
            <div className="text-[14px] font-medium text-[#d4d7dd]">No tables to display</div>
            <p className="mt-1 max-w-[320px] text-[12.5px] text-[#6d727c]">
              Connect to a PostgreSQL database to automatically visualize its tables and foreign-key relationships.
            </p>
          </div>
        )}

        {/* Legend + Active Edge pill */}
        <div className="absolute bottom-3 left-3 flex items-center gap-3 rounded-[6px] border border-[#242834] bg-[#12141a]/92 backdrop-blur px-3 py-1.5 text-[10.5px] text-[#8d95a8]">
          <span className="flex items-center gap-1">
            <KeyRound className="h-3 w-3 text-[#fbbf24]" /> Primary Key
          </span>
          <span className="flex items-center gap-1">
            <Link2 className="h-3 w-3 text-[#818cf8]" /> Foreign Key
          </span>
          {hoveredEdge && (
            <>
              <span className="h-3 w-px bg-[#2a303f]" />
              <span className="font-mono text-[#c7d2fe]">
                {edges.find((e) => e.id === hoveredEdge)?.label}
              </span>
            </>
          )}
        </div>
      </div>
    </div>
  );
};
