import { createRequire } from 'node:module';
import { createHash } from 'node:crypto';
import { Readable } from 'node:stream';
import { pathToFileURL } from 'node:url';
const BACKUP = /^nextreport-backups\/nextreport-\d{8}T\d{6}Z\.tar\.enc$/;
const KEEP = 14;
const validTag = tag => typeof tag === 'string' && tag.trim().length > 0;

export async function uploadBackup({pathname, expectedHash, stream, client}) {
  if (!BACKUP.test(pathname) || !/^[a-f0-9]{64}$/.test(expectedHash)) throw Error('Invalid backup identity.');
  const blob = await client.put(pathname, stream, {access:'private', addRandomSuffix:false, allowOverwrite:false, contentType:'application/octet-stream'});
  if (blob.pathname !== pathname || !validTag(blob.etag)) throw Error('Invalid backup upload receipt.');
  const result = await client.get(blob.url, {access:'private', useCache:false});
  if (!result || result.statusCode !== 200) throw Error('Backup readback failed.');
  const hash = createHash('sha256'); let bytes = 0;
  for await (const chunk of result.stream) {hash.update(chunk); bytes += chunk.length;}
  if (hash.digest('hex') !== expectedHash) throw Error('Backup readback mismatch.');
  // An upload alone cannot retire an older, successfully restored snapshot.
  return {pathname, url:blob.url, etag:blob.etag, sha256:expectedHash, bytes, verified:true};
}

export async function pruneRestored({receipts, client}) {
  if (!Array.isArray(receipts) || receipts.length > 10000) throw Error('Invalid retention inventory.');
  const verified = new Map();
  for (const row of receipts) {
    if (!BACKUP.test(row.pathname) || !validTag(row.etag) || !Number.isSafeInteger(row.size) || row.size <= 0 ||
        verified.has(row.pathname)) throw Error('Invalid retention receipt.');
    verified.set(row.pathname, row);
  }
  if (verified.size <= KEEP) return {pruned:[]};
  // Require every private receipt to match one object in a complete listing.
  // Legacy and failed uploads have no receipt and never enter the delete set.
  const inventory = new Map(), seen = new Set();
  let cursor;
  do {
    const page = await client.list({prefix:'nextreport-backups/', limit:1000, ...(cursor ? {cursor} : {})});
    if (!Array.isArray(page.blobs) || typeof page.hasMore !== 'boolean' ||
        inventory.size + page.blobs.length > 10000) throw Error('Invalid backup inventory.');
    for (const blob of page.blobs) {
      if (typeof blob.pathname !== 'string' || inventory.has(blob.pathname)) throw Error('Ambiguous backup inventory.');
      inventory.set(blob.pathname, blob);
    }
    if (!page.hasMore) break;
    cursor = page.cursor;
    if (!page.blobs.length || typeof cursor !== 'string' || !cursor || seen.has(cursor))
      throw Error('Incomplete backup inventory.');
    seen.add(cursor);
  } while (true);
  for (const row of verified.values()) {
    const found = inventory.get(row.pathname);
    if (!found || found.size !== row.size || found.etag !== row.etag) throw Error('Backup inventory mismatch.');
  }
  const pruned = [...verified.keys()].sort().slice(0, -KEEP);
  for (const pathname of pruned) await client.del(pathname, {ifMatch: verified.get(pathname).etag});
  return {pruned};
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const [moduleDirectory,pathname,expectedHash] = process.argv.slice(2);
  try {
    const require = createRequire(moduleDirectory + '/package.json');
    const client = require('@vercel/blob');
    let result;
    if (pathname === '--prune-restored') {
      let input = '';
      for await (const chunk of process.stdin.setEncoding('utf8')) input += chunk;
      result = await pruneRestored({receipts:JSON.parse(input),client});
    } else {
      result = await uploadBackup({pathname,expectedHash,stream:Readable.toWeb(process.stdin),client});
    }
    process.stdout.write(JSON.stringify(result));
  } catch {console.error('Encrypted off-server backup failed. No response body or credentials logged.'); process.exitCode=1;}
}
