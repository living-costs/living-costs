// The in-memory State, kept in step with IndexedDB. IndexedDB is written first;
// memory changes and subscribers hear about it only once that write has succeeded. Writes run one
// at a time, in the order they were asked for.

/** @import {State, Changes, Settings, StoreName} from './types.js' */
import { openDb, loadRows, rowsToState, write, STORE_NAMES } from './db.js';
import { applyToState, emptyState } from './changes.js';
import { DATA_VERSION } from './version.js';
import { storedVersion, rowsAsBackup } from './migrate.js';
import { validateBackup, restoreChanges } from './backup.js';
import { markUnbacked, touchesData } from './unbacked.js';

/** @typedef {(changes: Changes) => void} Listener */
/**
 * `apply` marks changes to the user's data as not backed up, unless `userChange` is false (the app's
 * own set-up). Given a function, it builds the changes from the state when the write's turn comes, so
 * they include every write before it. `userChanges` counts those changes to the user's data since the
 * page loaded. `replaceAll` writes exactly what it is given.
 * @typedef {{state: State, userChanges: number,
 *   apply(changes: Changes | ((state: State) => Changes), options?: {userChange?: boolean}): Promise<void>,
 *   replaceAll(changes: Changes): Promise<void>, subscribe(fn: Listener): void}} Store
 */
/**
 * What opening the saved data gave: a store to start the app on, data from a newer version of the
 * app (left alone), or older data that could not be upgraded (left alone). `copy` is that data as
 * it was stored, in backup format, and `deleteAll` empties every store, then closes the database.
 * @typedef {{kind: 'ready', store: Store} | {kind: 'newer'}
 *   | {kind: 'failed', errors: string[], copy: Record<string, unknown>, deleteAll: () => Promise<void>}} Opened
 */

/**
 * Open the database and load everything into memory. Data from an older version is upgraded and
 * written back in one transaction first; if it can't be upgraded, nothing is written.
 * @param {Date} [now] the export date for the upgrade and for `copy`
 * @returns {Promise<Opened>}
 */
export async function openStore(now = new Date()) {
  /** @type {IDBDatabase} */
  let db;
  try {
    db = await openDb();
  } catch (err) {
    // The database was created by a copy of the app with a higher DB_VERSION.
    if (err instanceof Error && err.name === 'VersionError') return { kind: 'newer' };
    throw err;
  }
  const rows = await loadRows(db);
  const version = storedVersion(rows);
  // The everyday path: nothing to upgrade, nothing written.
  if (version === null || version === DATA_VERSION) return { kind: 'ready', store: makeStore(db, rowsToState(rows)) };
  if (version > DATA_VERSION) return { kind: 'newer' };

  // Older, or a version that can't be read (NaN), which validation refuses.
  const result = validateBackup(rowsAsBackup(rows, version, now));
  if (!result.ok) {
    return {
      kind: 'failed',
      errors: result.errors,
      copy: rowsAsBackup(rows, Number.isNaN(version) ? 1 : version, now),
      // Closed once cleared, so the fresh start that follows is the only open connection.
      deleteAll: async () => {
        await write(db, {}, STORE_NAMES);
        db.close();
      },
    };
  }
  const changes = restoreChanges(result.data, thisBrowser(rows), { keepLastBackup: true });
  await write(db, changes, STORE_NAMES);
  const state = emptyState();
  applyToState(state, changes);
  return { kind: 'ready', store: makeStore(db, state) };
}

/**
 * The parts of the stored settings row that restoreChanges keeps: helpDismissed, lastBackupAt when
 * it is a readable date, and unbackedChanges when it is true. Defaults when there is no row.
 * @param {Record<StoreName, any[]>} rows
 * @returns {Settings}
 */
function thisBrowser(rows) {
  const settings = emptyState().settings;
  const row = rows.settings.find((r) => typeof r === 'object' && r !== null && r.id === 'settings');
  if (!row) return settings;
  settings.helpDismissed = row.helpDismissed === true;
  const last = row.lastBackupAt;
  if (typeof last === 'string' && !Number.isNaN(Date.parse(last))) settings.lastBackupAt = last;
  if (row.unbackedChanges === true) settings.unbackedChanges = true;
  return settings;
}

/**
 * @param {IDBDatabase} db
 * @param {State} state
 * @returns {Store}
 */
function makeStore(db, state) {
  /** @type {Listener[]} */
  const listeners = [];

  /** @param {Changes} changes */
  const notify = (changes) => { for (const fn of listeners) fn(changes); };

  /** Settles once every write asked for so far has settled. Never rejects. */
  let tail = Promise.resolve();

  /**
   * Run `job` once every write before it has settled. A failed one rejects only its own promise.
   * The caller gets a promise of its own, not the one the queue handles, so a failure that nobody
   * handles still reaches the app's error handler.
   * A job must never wait for another write: that one can't start until the job ends.
   * @param {() => Promise<void>} job
   * @returns {Promise<void>}
   */
  const enqueue = async (job) => {
    const run = tail.then(job);
    tail = run.catch(() => {});
    await run;
  };

  /** @type {Store} */
  const store = {
    state,
    userChanges: 0,
    apply(changes, { userChange = true } = {}) {
      return enqueue(async () => {
        const built = typeof changes === 'function' ? changes(store.state) : changes;
        const marked = userChange ? markUnbacked(store.state, built) : built;
        await write(db, marked);
        applyToState(store.state, marked);
        if (userChange && touchesData(built)) store.userChanges++;
        notify(marked);
      });
    },
    replaceAll(changes) {
      return enqueue(async () => {
        await write(db, changes, STORE_NAMES);
        // Rebuild in place so anything holding `store.state` sees the new data.
        Object.assign(store.state, emptyState());
        applyToState(store.state, changes);
        notify(changes);
      });
    },
    subscribe(fn) { listeners.push(fn); },
  };
  return store;
}
