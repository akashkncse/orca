import { ipcMain } from 'electron';
import { IPC_CHANNELS } from '../../shared/ipc';
import type { ConnectionConfig, TableInfo } from '../../shared/types';
import {
  deleteStoredConnection,
  listStoredConnections,
  saveStoredConnection,
} from '../services/credentialStore';
import {
  connectConnection,
  disconnectConnection,
  testConnection,
} from '../services/connectionManager';
import { listDatabases } from '../services/schemaService';
import { logError } from '../services/logger';
import {
  cancelQuery,
  clearHistory,
  executeQuery,
  explainQuery,
  listHistory,
} from '../services/queryService';
import {
  applyDdlStatements,
  createTable,
  deleteTableRows,
  dropTable,
  fetchTableRows,
  insertTableRow,
  updateTableCell,
} from '../services/tableService';

function handleIpc<TArgs extends unknown[], TResult>(
  channel: string,
  handler: (evt: Electron.IpcMainInvokeEvent, ...args: TArgs) => TResult | Promise<TResult>,
): void {
  ipcMain.handle(channel, async (evt, ...args: unknown[]) => {
    try {
      return await handler(evt, ...(args as TArgs));
    } catch (err) {
      logError(`ipc:${channel}`, 'IPC handler failed', err);
      throw err;
    }
  });
}

export function registerIpcHandlers(): void {
  // Connection lifecycle
  handleIpc(IPC_CHANNELS.CONNECTIONS_LIST, () => listStoredConnections());
  handleIpc(IPC_CHANNELS.CONNECTIONS_SAVE, (_evt, config: ConnectionConfig) =>
    saveStoredConnection(config),
  );
  handleIpc(IPC_CHANNELS.CONNECTIONS_DELETE, async (_evt, id: string) => {
    await disconnectConnection(id);
    deleteStoredConnection(id);
  });
  handleIpc(IPC_CHANNELS.CONNECTIONS_TEST, (_evt, config: ConnectionConfig) =>
    testConnection(config),
  );
  handleIpc(IPC_CHANNELS.CONNECTIONS_CONNECT, (_evt, id: string) =>
    connectConnection(id),
  );
  handleIpc(IPC_CHANNELS.CONNECTIONS_DISCONNECT, (_evt, id: string) =>
    disconnectConnection(id),
  );

  // Schema introspection
  handleIpc(IPC_CHANNELS.SCHEMA_LIST_DATABASES, (_evt, connectionId: string) =>
    listDatabases(connectionId),
  );

  // Query execution & EXPLAIN analyzer
  handleIpc(
    IPC_CHANNELS.QUERY_EXECUTE,
    (
      _evt,
      payload: {
        queryId?: string;
        connectionId: string;
        database: string;
        schema: string;
        sql: string;
      },
    ) => executeQuery(payload),
  );
  handleIpc(
    IPC_CHANNELS.QUERY_EXPLAIN,
    (
      _evt,
      payload: {
        connectionId: string;
        database: string;
        schema: string;
        sql: string;
        analyze: boolean;
      },
    ) => explainQuery(payload),
  );
  handleIpc(IPC_CHANNELS.QUERY_CANCEL, (_evt, queryId: string) => cancelQuery(queryId));

  // Parameterized table CRUD & DDL
  handleIpc(
    IPC_CHANNELS.TABLE_FETCH_ROWS,
    (
      _evt,
      payload: {
        connectionId: string;
        database: string;
        schema: string;
        tableName: string;
        limit?: number;
        offset?: number;
      },
    ) => fetchTableRows(payload),
  );
  handleIpc(
    IPC_CHANNELS.TABLE_INSERT_ROW,
    (
      _evt,
      payload: {
        connectionId: string;
        database: string;
        schema: string;
        tableName: string;
        row: Record<string, unknown>;
      },
    ) => insertTableRow(payload),
  );
  handleIpc(
    IPC_CHANNELS.TABLE_UPDATE_CELL,
    (
      _evt,
      payload: {
        connectionId: string;
        database: string;
        schema: string;
        tableName: string;
        pkValues: Record<string, unknown>;
        columnName: string;
        value: unknown;
      },
    ) => updateTableCell(payload),
  );
  handleIpc(
    IPC_CHANNELS.TABLE_DELETE_ROWS,
    (
      _evt,
      payload: {
        connectionId: string;
        database: string;
        schema: string;
        tableName: string;
        pkValuesList: Array<Record<string, unknown>>;
      },
    ) => deleteTableRows(payload),
  );
  handleIpc(
    IPC_CHANNELS.TABLE_CREATE,
    (
      _evt,
      payload: { connectionId: string; database: string; schema: string; table: TableInfo },
    ) => createTable(payload),
  );
  handleIpc(
    IPC_CHANNELS.TABLE_DROP,
    (
      _evt,
      payload: {
        connectionId: string;
        database: string;
        schema: string;
        tableName: string;
        cascade?: boolean;
      },
    ) => dropTable(payload),
  );
  handleIpc(
    IPC_CHANNELS.TABLE_APPLY_DDL,
    (
      _evt,
      payload: {
        connectionId: string;
        database: string;
        schema: string;
        statements: string[];
      },
    ) => applyDdlStatements(payload),
  );

  // Query history
  handleIpc(IPC_CHANNELS.HISTORY_LIST, () => listHistory());
  handleIpc(IPC_CHANNELS.HISTORY_CLEAR, () => clearHistory());
}
