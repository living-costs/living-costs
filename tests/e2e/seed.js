// Starts the app with data built in Node, instead of importing it by hand through the screens.
/** @import {Page} from '@playwright/test' */
/** @import {State} from '../../src/types.js' */
import { expect } from '@playwright/test';

/**
 * Load a built state into a fresh page and reload, so the app starts with it. The settings row says
 * there are changes that aren't backed up, as importing leaves it. Ends on Help, or on Typical month
 * with `helpDismissed`. Call trackCspViolations first if the test checks for violations.
 * @param {Page} page
 * @param {State} state
 * @param {{helpDismissed?: boolean}} [options]
 */
export async function seedApp(page, state, { helpDismissed = false } = {}) {
  // The app makes its own database, and saves the default categories, before it shows a screen.
  await page.goto('./');
  await expect(page.locator('#screen h2')).toHaveText('Help');
  const rows = {
    ...state,
    settings: [{ ...state.settings, unbackedChanges: true, helpDismissed }],
    overrides: [...state.overrides.values()],
    transferPairs: [...state.transferPairs.values()],
  };
  await page.evaluate((stores) => new Promise((resolve, reject) => {
    const req = indexedDB.open('living-costs');
    req.onerror = () => reject(req.error);
    req.onsuccess = () => {
      const db = req.result;
      const tx = db.transaction(Object.keys(stores), 'readwrite');
      tx.oncomplete = () => { db.close(); resolve(undefined); };
      tx.onabort = () => { db.close(); reject(tx.error); };
      for (const [name, list] of Object.entries(stores)) {
        const store = tx.objectStore(name);
        store.clear();
        for (const row of list) store.put(row);
      }
    };
  }), rows);
  await page.reload();
  await expect(page.locator('#screen h2')).toHaveText(helpDismissed ? 'Typical month' : 'Help');
}
