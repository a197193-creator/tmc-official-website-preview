import { open, readFile, realpath } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const repository = fileURLToPath(new URL('../', import.meta.url));
const types = new Map(Object.entries({
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.json': 'application/json',
  '.csv': 'text/csv; charset=utf-8',
  '.pdf': 'application/pdf',
  '.xlsx': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.gif': 'image/gif',
  '.woff2': 'font/woff2',
}));

function contains(directory, file) {
  const relative = path.relative(directory, file);
  return relative !== '..' && !relative.startsWith('..' + path.sep) && !path.isAbsolute(relative);
}

export async function externalPath(file) {
  if (!file || !path.isAbsolute(file)) throw new Error('Use an absolute private path');
  const resolved = await realpath(file);
  if (contains(await realpath(repository), resolved)) throw new Error('Keep private files outside the repository');
  return resolved;
}

export async function memberOf(file, subject) {
  if (!file) return false;
  const allowlist = await readArray(await externalPath(file), value =>
    typeof value === 'string' && /^[0-9]{1,255}$/.test(value));
  return allowlist.has(subject);
}

function validFile(name) {
  return typeof name === 'string'
    && name.split('/').every(segment => /^[a-zA-Z0-9_-][a-zA-Z0-9_.-]*$/.test(segment) && !segment.endsWith('.'))
    && types.has(path.posix.extname(name).toLowerCase());
}

async function readArray(file, validItem) {
  const values = JSON.parse(await readFile(file, 'utf8'));
  if (!Array.isArray(values) || !values.every(validItem)) throw new Error('Invalid JSON list');
  return new Set(values);
}

export function privateFiles({ allowlistFile, manifestFile, dashboardRoot }) {
  return {
    permits: subject => memberOf(allowlistFile, subject),

    async get(name) {
      if (!validFile(name)) return null;
      const root = await externalPath(dashboardRoot);
      const manifest = await externalPath(manifestFile);
      const allowlist = await externalPath(allowlistFile);
      if (contains(root, manifest) || contains(root, allowlist)) throw new Error('Keep access settings outside the content directory');
      const files = await readArray(manifest, validFile);
      if (!files.has('index.html')) throw new Error('Manifest must list index.html');
      if (!files.has(name)) return null;
      try {
        const target = await realpath(path.join(root, name));
        if (!contains(root, target)) return null;
        const handle = await open(target, 'r');
        try {
          const info = await handle.stat();
          if (!info.isFile()) {
            await handle.close();
            return null;
          }
          return { handle, bytes: info.size, type: types.get(path.posix.extname(name).toLowerCase()) };
        } catch (error) {
          await handle.close();
          throw error;
        }
      } catch (error) {
        if (error.code === 'ENOENT' || error.code === 'ENOTDIR') return null;
        throw error;
      }
    },
  };
}
