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
  '.svg': 'image/svg+xml',
  '.avif': 'image/avif',
  '.woff': 'font/woff',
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
    && name.split('/').every(segment => /^[\p{L}\p{N}_-][\p{L}\p{N}_. -]*$/u.test(segment)
      && !/[ .]$/.test(segment))
    && types.has(path.posix.extname(name).toLowerCase());
}

export async function originalDocuments(file) {
  const documents = [...await readArray(await externalPath(file), name =>
    validFile(name) && path.posix.extname(name).toLowerCase() === '.html')];
  if (!documents.length) throw new Error('List at least one original dashboard document');
  return documents;
}

async function readArray(file, validItem) {
  const values = JSON.parse(await readFile(file, 'utf8'));
  if (!Array.isArray(values) || !values.every(validItem)) throw new Error('Invalid JSON list');
  return new Set(values);
}

export function privateFiles(settings) {
  const { allowlistFile, manifestFile, dashboardRoot, originalsFile } = settings;
  return {
    permits: subject => memberOf(allowlistFile, subject),

    async get(name) {
      if (!validFile(name)) return null;
      const root = await externalPath(dashboardRoot);
      const manifest = await externalPath(manifestFile);
      for (const control of [manifest, allowlistFile, originalsFile, settings.editorFile, settings.schemaFile, settings.storeFile].filter(Boolean)) {
        const absolute = await externalPath(control).catch(error => {
          if (error.code === 'ENOENT') return path.resolve(control);
          throw error;
        });
        if (contains(root, absolute)) throw new Error('Keep access settings outside the content directory');
      }
      const files = await readArray(manifest, validFile);
      if (!originalsFile && !files.has('index.html')) throw new Error('Manifest must list index.html');
      if (!files.has(name)) return null;
      try {
        const target = await externalPath(path.join(root, name));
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
