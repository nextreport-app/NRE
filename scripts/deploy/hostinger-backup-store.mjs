import { createRequire } from 'node:module';
import { createHash } from 'node:crypto';
import { Readable } from 'node:stream';
import { pathToFileURL } from 'node:url';
const BACKUP = /^nextreport-backups\/nextreport-\d{8}T\d{6}Z\.tar\.enc$/;
export function expiredBackups(blobs, keep = 14) {
  return blobs.filter(blob => BACKUP.test(blob.pathname) && Number.isFinite(new Date(blob.uploadedAt).getTime()))
    .sort((a,b) => new Date(b.uploadedAt) - new Date(a.uploadedAt)).slice(keep);
}
export async function uploadBackup({pathname, expectedHash, stream, client}) {
  if (!BACKUP.test(pathname) || !/^[a-f0-9]{64}$/.test(expectedHash)) throw Error('Invalid backup identity.');
  const blob = await client.put(pathname, stream, {access:'private', addRandomSuffix:false, allowOverwrite:false, contentType:'application/octet-stream'});
  const result = await client.get(blob.url, {access:'private'});
  if (!result || result.statusCode !== 200) throw Error('Backup readback failed.');
  const hash = createHash('sha256'); let bytes = 0;
  for await (const chunk of result.stream) {hash.update(chunk); bytes += chunk.length;}
  if (hash.digest('hex') !== expectedHash) throw Error('Backup readback mismatch.');
  // Prune only our encrypted backup namespace, only after a verified new upload.
  const blobs = []; let cursor;
  do {
    const page = await client.list({prefix:'nextreport-backups/', limit:1000, ...(cursor ? {cursor} : {})});
    blobs.push(...page.blobs);
    if (blobs.length > 10000) throw Error('Backup retention inventory exceeds expected size.');
    cursor = page.hasMore ? page.cursor : undefined;
    if (page.hasMore && !cursor) throw Error('Incomplete backup inventory.');
  } while (cursor);
  const expired = expiredBackups(blobs);
  if (expired.length) await client.del(expired.map(item=>item.url));
  return {pathname:blob.pathname, url:blob.url, sha256:expectedHash, bytes, verified:true, pruned:expired.length};
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const [moduleDirectory,pathname,expectedHash] = process.argv.slice(2);
  try {
    const require = createRequire(moduleDirectory + '/package.json');
    const result = await uploadBackup({pathname,expectedHash,stream:Readable.toWeb(process.stdin),client:require('@vercel/blob')});
    process.stdout.write(JSON.stringify(result));
  } catch {console.error('Encrypted off-server backup failed. No response body or credentials logged.'); process.exitCode=1;}
}
