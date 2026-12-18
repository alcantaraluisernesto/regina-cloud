import type { ApiConfig } from '../config.js';
import { DirectusStorageAdapter } from './directus-adapter.js';
import type { StorageAdapter } from './interface.js';
import { SqliteStorageAdapter } from './sqlite-adapter.js';

export function createStorageAdapter(config: ApiConfig): StorageAdapter {
  if (config.storageDriver === 'directus') {
    return new DirectusStorageAdapter(config.directusUrl, config.directusStaticToken);
  }
  return new SqliteStorageAdapter(config.sqliteDbPath, config.legacyVotesDbPath);
}
