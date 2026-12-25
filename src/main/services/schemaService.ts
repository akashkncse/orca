import type {
  ColumnDefinition,
  ConstraintDefinition,
  DatabaseInfo,
  FunctionInfo,
  IndexDefinition,
  SchemaInfo,
  TableInfo,
} from '../../shared/types';
import { getPool } from './connectionManager';
import { logInfo, logWarn } from './logger';

export async function listDatabases(connectionId: string): Promise<DatabaseInfo[]> {
  const rootPool = getPool(connectionId);
  const dbRes = await rootPool.query<{
    datname: string;
    size: string;
    encoding: string;
    owner: string;
    conns: number;
  }>(`
    SELECT d.datname,
           pg_size_pretty(pg_database_size(d.datname)) AS size,
           pg_encoding_to_char(d.encoding) AS encoding,
           r.rolname AS owner,
           (SELECT count(*)::int FROM pg_stat_activity a WHERE a.datname = d.datname) AS conns
    FROM pg_database d
    JOIN pg_roles r ON r.oid = d.datdba
    WHERE d.datistemplate = false
    ORDER BY d.datname;
  `);

  const results: DatabaseInfo[] = [];
  logInfo('schemaService', `Found ${dbRes.rows.length} database(s)`, dbRes.rows.map((r) => r.datname));
  for (const row of dbRes.rows) {
    try {
      const dbPool = getPool(connectionId, row.datname);
      const schemas = await introspectSchemas(dbPool, row.datname);
      const tableCount = schemas.reduce((sum, s) => sum + s.tables.length, 0);
      logInfo('schemaService', `Introspected "${row.datname}": ${schemas.length} schema(s), ${tableCount} table(s)`);
      results.push({
        name: row.datname,
        connectionId,
        size: row.size,
        encoding: row.encoding,
        owner: row.owner,
        activeConnections: row.conns,
        schemas,
      });
    } catch (err) {
      // Skip databases the user cannot connect to, but log the reason for debugging
      logWarn('schemaService', `Skipping database "${row.datname}" during introspection`, err);
    }
  }
  return results;
}

async function introspectSchemas(
  pool: ReturnType<typeof getPool>,
  database: string,
): Promise<SchemaInfo[]> {
  const schemaRes = await pool.query<{ schema_name: string }>(`
    SELECT schema_name
    FROM information_schema.schemata
    WHERE schema_name NOT IN ('pg_catalog', 'information_schema')
      AND schema_name NOT LIKE 'pg_toast%'
      AND schema_name NOT LIKE 'pg_temp%'
    ORDER BY CASE WHEN schema_name = 'public' THEN 0 ELSE 1 END, schema_name;
  `);

  const schemas: SchemaInfo[] = [];
  for (const s of schemaRes.rows) {
    const schemaName = s.schema_name;

    const tblRes = await pool.query<{
      table_name: string;
      table_type: string;
      row_est: number;
      tbl_size: string;
      idx_size: string;
      comment: string | null;
    }>(
      `
      SELECT c.relname AS table_name,
             CASE c.relkind
               WHEN 'v' THEN 'view'
               WHEN 'm' THEN 'materialized_view'
               ELSE 'table'
             END AS table_type,
             GREATEST(c.reltuples::bigint, 0)::int AS row_est,
             pg_size_pretty(pg_table_size(c.oid)) AS tbl_size,
             pg_size_pretty(pg_indexes_size(c.oid)) AS idx_size,
             obj_description(c.oid, 'pg_class') AS comment
      FROM pg_class c
      JOIN pg_namespace n ON n.oid = c.relnamespace
      WHERE n.nspname = $1
        AND c.relkind IN ('r', 'p', 'v', 'm')
      ORDER BY c.relname;
      `,
      [schemaName],
    );

    const tables: TableInfo[] = [];
    const views: TableInfo[] = [];
    const schemaIndexes: Array<IndexDefinition & { table: string; schema: string }> = [];

    for (const t of tblRes.rows) {
      try {
        const colRes = await pool.query<{
          column_name: string;
          data_type: string;
          is_nullable: string;
          column_default: string | null;
          ordinal_position: number;
        }>(
          `
          SELECT a.attname AS column_name,
                 format_type(a.atttypid, a.atttypmod) AS data_type,
                 CASE WHEN a.attnotnull THEN 'NO' ELSE 'YES' END AS is_nullable,
                 pg_get_expr(ad.adbin, ad.adrelid) AS column_default,
                 a.attnum AS ordinal_position
          FROM pg_attribute a
          JOIN pg_class c ON c.oid = a.attrelid
          JOIN pg_namespace n ON n.oid = c.relnamespace
          LEFT JOIN pg_attrdef ad ON ad.adrelid = a.attrelid AND ad.adnum = a.attnum
          WHERE n.nspname = $1
            AND c.relname = $2
            AND a.attnum > 0
            AND NOT a.attisdropped
          ORDER BY a.attnum;
          `,
          [schemaName, t.table_name],
        );

        const conRes = await pool.query<{
          conname: string;
          contype: string;
          definition: string;
          cols: string[] | null;
          ref_schema: string | null;
          ref_table: string | null;
          ref_cols: string[] | null;
        }>(
          `
          SELECT con.conname,
                 con.contype,
                 pg_get_constraintdef(con.oid) AS definition,
                 CASE WHEN con.conkey IS NOT NULL THEN ARRAY(
                   SELECT att.attname FROM unnest(con.conkey) AS k(num)
                   JOIN pg_attribute att ON att.attrelid = con.conrelid AND att.attnum = k.num
                 ) ELSE ARRAY[]::text[] END AS cols,
                 rn.nspname AS ref_schema,
                 rc.relname AS ref_table,
                 CASE WHEN con.confrelid <> 0 AND con.confkey IS NOT NULL THEN ARRAY(
                   SELECT att.attname FROM unnest(con.confkey) AS fk(num)
                   JOIN pg_attribute att ON att.attrelid = con.confrelid AND att.attnum = fk.num
                 ) ELSE NULL END AS ref_cols
          FROM pg_constraint con
          JOIN pg_class c ON c.oid = con.conrelid
          JOIN pg_namespace n ON n.oid = c.relnamespace
          LEFT JOIN pg_class rc ON rc.oid = con.confrelid
          LEFT JOIN pg_namespace rn ON rn.oid = rc.relnamespace
          WHERE n.nspname = $1 AND c.relname = $2;
          `,
          [schemaName, t.table_name],
        );

        const constraints: ConstraintDefinition[] = conRes.rows.map((cr) => ({
          name: cr.conname,
          type:
            cr.contype === 'p'
              ? 'PRIMARY KEY'
              : cr.contype === 'f'
                ? 'FOREIGN KEY'
                : cr.contype === 'u'
                  ? 'UNIQUE'
                  : 'CHECK',
          columns: cr.cols ?? [],
          definition: cr.definition,
          referencedTable: cr.ref_table ?? undefined,
          referencedColumns: cr.ref_cols ?? undefined,
        }));

        const pkSet = new Set(constraints.filter((c) => c.type === 'PRIMARY KEY').flatMap((c) => c.columns));
        const uqSet = new Set(constraints.filter((c) => c.type === 'UNIQUE').flatMap((c) => c.columns));
        const fkMap = new Map<string, { schema: string; table: string; column: string }>();
        conRes.rows
          .filter((cr) => cr.contype === 'f' && cr.ref_table && cr.ref_schema)
          .forEach((cr) => {
            (cr.cols ?? []).forEach((colName, i) => {
              fkMap.set(colName, {
                schema: cr.ref_schema!,
                table: cr.ref_table!,
                column: cr.ref_cols?.[i] ?? 'id',
              });
            });
          });

        const columns: ColumnDefinition[] = colRes.rows.map((c) => ({
          name: c.column_name,
          dataType: c.data_type,
          nullable: c.is_nullable === 'YES',
          defaultValue: c.column_default,
          isPrimaryKey: pkSet.has(c.column_name),
          isUnique: uqSet.has(c.column_name),
          isForeignKey: fkMap.has(c.column_name),
          foreignKeyRef: fkMap.get(c.column_name),
          ordinalPosition: c.ordinal_position,
        }));

        const idxRes = await pool.query<{
          indexname: string;
          indexdef: string;
          size: string;
          is_unique: boolean;
          is_primary: boolean;
          method: string;
          scans: number;
        }>(
          `
          SELECT ic.relname AS indexname,
                 pg_get_indexdef(i.indexrelid) AS indexdef,
                 pg_size_pretty(pg_relation_size(ic.oid)) AS size,
                 i.indisunique AS is_unique,
                 i.indisprimary AS is_primary,
                 am.amname AS method,
                 COALESCE(st.idx_scan, 0)::int AS scans
          FROM pg_index i
          JOIN pg_class tc ON tc.oid = i.indrelid
          JOIN pg_namespace n ON n.oid = tc.relnamespace
          JOIN pg_class ic ON ic.oid = i.indexrelid
          JOIN pg_am am ON am.oid = ic.relam
          LEFT JOIN pg_stat_user_indexes st ON st.indexrelid = ic.oid
          WHERE n.nspname = $1 AND tc.relname = $2;
          `,
          [schemaName, t.table_name],
        );

        const indexes: IndexDefinition[] = idxRes.rows.map((ir) => {
          const colsMatch = ir.indexdef.match(/\(([^)]+)\)/);
          const method: IndexDefinition['method'] =
            ir.method === 'hash' || ir.method === 'gin' || ir.method === 'gist' || ir.method === 'brin'
              ? ir.method
              : 'btree';
          return {
            name: ir.indexname,
            columns: colsMatch ? colsMatch[1].split(',').map((s) => s.trim()) : [],
            method,
            isUnique: ir.is_unique,
            isPrimary: ir.is_primary,
            size: ir.size,
            definition: ir.indexdef,
            scans: ir.scans,
          };
        });

        indexes.forEach((idx) =>
          schemaIndexes.push({ ...idx, table: t.table_name, schema: schemaName }),
        );

        const info: TableInfo = {
          name: t.table_name,
          schema: schemaName,
          database,
          kind: t.table_type as TableInfo['kind'],
          rowCount: t.row_est,
          size: t.tbl_size,
          indexSize: t.idx_size,
          comment: t.comment ?? undefined,
          columns,
          constraints,
          indexes,
          rows: [],
        };

        if (info.kind === 'table') tables.push(info);
        else views.push(info);
      } catch (err) {
        logWarn(
          'schemaService',
          `Failed to introspect relation "${database}.${schemaName}.${t.table_name}"`,
          err,
        );
      }
    }

    let functions: FunctionInfo[] = [];
    try {
      const fnRes = await pool.query<{
        proname: string;
        args: string;
        ret: string;
        lang: string;
        definition: string;
      }>(
        `
        SELECT p.proname,
               pg_get_function_identity_arguments(p.oid) AS args,
               pg_get_function_result(p.oid) AS ret,
               l.lanname AS lang,
               pg_get_functiondef(p.oid) AS definition
        FROM pg_proc p
        JOIN pg_namespace n ON n.oid = p.pronamespace
        JOIN pg_language l ON l.oid = p.prolang
        WHERE n.nspname = $1 AND p.prokind = 'f' AND l.lanname IN ('sql', 'plpgsql')
        ORDER BY p.proname
        LIMIT 100;
        `,
        [schemaName],
      );

      functions = fnRes.rows.map((f) => ({
        name: f.proname,
        schema: schemaName,
        database,
        arguments: f.args,
        returnType: f.ret,
        language: f.lang === 'sql' ? 'sql' : 'plpgsql',
        volatility: 'VOLATILE',
        definition: f.definition,
      }));
    } catch (err) {
      logWarn('schemaService', `Failed to introspect functions in "${database}.${schemaName}"`, err);
      functions = [];
    }

    schemas.push({
      name: schemaName,
      database,
      tables,
      views,
      functions,
      indexes: schemaIndexes,
    });
  }

  return schemas;
}
