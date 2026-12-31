// Makes two sets of stored rows comparable when their generated ids and import times differ.

/**
 * Every store's rows with each generated id replaced, wherever it appears, by a label made from
 * the row it belongs to. Leaves out only `importedAt` and a transfer pair's `key`, which is made
 * from its two fingerprints. Rows are sorted, so the order they were saved in doesn't matter.
 * @param {Record<string, any[]>} rows rows by store name
 * @returns {Record<string, any[]>}
 */
export function canonical(rows) {
  const accounts = new Map(rows.accounts.map((a) => [a.id, `account ${a.name}`]));
  // A fingerprint starts with its account's id and a |.
  const fingerprint = (/** @type {string} */ fp) => {
    const at = fp.indexOf('|');
    const account = accounts.get(fp.slice(0, at));
    return at > 0 && account ? account + fp.slice(at) : null;
  };

  /** @type {Map<string, string>} */
  const labels = new Map(accounts);
  for (const b of rows.buckets) labels.set(b.id, `bucket ${[...b.keys].sort().join(' + ')}`);
  for (const c of rows.categories) labels.set(c.id, `category ${c.name}`);
  for (const r of rows.rules) labels.set(r.id, `rule ${r.pattern} ${r.amountMinor}`);
  for (const t of rows.transactions) labels.set(t.id, `transaction ${fingerprint(t.fingerprint)}`);
  for (const b of rows.batches) labels.set(b.id, `batch ${b.fileName}`);
  for (const { importId } of rows.batches) {
    const files = rows.batches.filter((b) => b.importId === importId).map((b) => b.fileName).sort();
    labels.set(importId, `import ${files.join(' + ')}`);
  }

  /** @param {any} value @returns {any} */
  const relabel = (value) => {
    if (typeof value === 'string') return labels.get(value) ?? fingerprint(value) ?? value;
    if (Array.isArray(value)) return value.map(relabel);
    if (value === null || typeof value !== 'object') return value;
    // Sorted properties, so equal rows have equal JSON below.
    return Object.fromEntries(Object.keys(value).sort().map((k) => [k, relabel(value[k])]));
  };

  return Object.fromEntries(Object.entries(rows).map(([store, list]) => [store, list
    .map(({ importedAt: _importedAt, ...row }) => {
      if (store === 'transferPairs') delete row.key;
      return relabel(row);
    })
    .map((row) => ({ row, json: JSON.stringify(row) }))
    .sort((a, b) => (a.json < b.json ? -1 : Number(a.json > b.json)))
    .map(({ row }) => row)]));
}
