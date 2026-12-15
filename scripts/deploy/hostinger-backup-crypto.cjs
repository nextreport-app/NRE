const fs = require('node:fs');
const { createCipheriv, createDecipheriv, randomBytes } = require('node:crypto');
const { pipeline } = require('node:stream/promises');
const { Readable } = require('node:stream');
const MAGIC = Buffer.from('NREBACKUP1\n');
function keyAt(path) {
  const text = fs.readFileSync(path, 'utf8').trim();
  if (!/^[a-f0-9]{64}$/i.test(text)) throw Error('Invalid backup recovery key.');
  return Buffer.from(text, 'hex');
}
async function transform(mode, input, output, keyPath) {
  if (!['encrypt', 'decrypt'].includes(mode)) throw Error('Invalid operation.');
  if (input === output) throw Error('Input and output must differ.');
  const key = keyAt(keyPath);
  const source = fs.openSync(input, 'r');
  let destination, created = false;
  try {
    let cipher, start = 0, end;
    if (mode === 'encrypt') {
      const iv = randomBytes(12);
      cipher = createCipheriv('aes-256-gcm', key, iv);
      cipher.setAAD(MAGIC);
      destination = fs.openSync(output, 'wx', 0o600);
      created = true;
      fs.fchmodSync(destination, 0o600);
      fs.writeSync(destination, Buffer.concat([MAGIC, iv]));
    } else {
      const size = fs.fstatSync(source).size;
      if (size < MAGIC.length + 12 + 16) throw Error('Truncated encrypted backup.');
      const header = Buffer.alloc(MAGIC.length + 12), tag = Buffer.alloc(16);
      fs.readSync(source, header, 0, header.length, 0);
      fs.readSync(source, tag, 0, 16, size - 16);
      if (!header.subarray(0, MAGIC.length).equals(MAGIC)) throw Error('Invalid backup header.');
      cipher = createDecipheriv('aes-256-gcm', key, header.subarray(MAGIC.length));
      cipher.setAAD(MAGIC);
      cipher.setAuthTag(tag);
      start = header.length; end = size - 17;
      destination = fs.openSync(output, 'wx', 0o600);
      created = true;
      fs.fchmodSync(destination, 0o600);
    }
    const reader = end !== undefined && end < start ? Readable.from([]) : fs.createReadStream(input, {fd: source, autoClose:false, start, ...(end === undefined ? {} : {end})});
    const writer = fs.createWriteStream(output, {fd: destination, autoClose:false, emitClose:false});
    await pipeline(reader, cipher, writer);
    if (mode === 'encrypt') fs.writeSync(destination, cipher.getAuthTag());
    fs.fsyncSync(destination);
  } catch (error) {
    if (created) fs.rmSync(output, {force:true});
    throw error;
  } finally {
    fs.closeSync(source);
    if (destination !== undefined) fs.closeSync(destination);
  }
}
module.exports = { transform };
if (require.main === module)
  transform(...process.argv.slice(2)).catch(() => {console.error('Backup cryptography failed. Output is not usable.'); process.exitCode=1;});
