// Parse action inputs and command line arguments, and find the email files to render.
import fs from 'node:fs';
import path from 'node:path';
import type { EmailFile } from './preview.ts';

const EMAIL_EXTENSIONS = new Set(['.html', '.htm', '.eml']);

export function splitList(value: string): string[] {
  return value.split(/[\n,]/).map(item => item.trim()).filter(Boolean);
}

export function parseBoolean(value: string | undefined, fallback: boolean): boolean {
  const normalized = (value ?? '').trim().toLowerCase();
  if (normalized === '') return fallback;
  if (['true', 'yes', '1', 'on'].includes(normalized)) return true;
  if (['false', 'no', '0', 'off'].includes(normalized)) return false;
  throw new Error(`Expected true or false, got "${value}"`);
}

export function parseNumber(value: string | undefined, fallback: number, name: string, min = 0): number {
  if (value === undefined || value.trim() === '') return fallback;
  const number = Number(value);
  if (!Number.isFinite(number) || number < min) throw new Error(`${name} must be a number of at least ${min}, got "${value}"`);
  return number;
}

// Expand files, folders and glob patterns into email files, relative to cwd. node_modules is skipped.
export function resolveEmailFiles(patterns: string[], cwd = process.cwd()): EmailFile[] {
  const found = new Set<string>();
  for (const pattern of patterns) {
    const absolute = path.resolve(cwd, pattern);
    let matches: string[];
    if (fs.existsSync(absolute) && fs.statSync(absolute).isDirectory()) {
      matches = fs.readdirSync(absolute).map(name => path.join(absolute, name)).filter(file => fs.statSync(file).isFile());
    } else if (fs.existsSync(absolute)) {
      matches = [absolute];
    } else {
      matches = fs.globSync(pattern, { cwd }).map(match => path.resolve(cwd, match));
    }
    for (const match of matches) {
      if (!EMAIL_EXTENSIONS.has(path.extname(match).toLowerCase())) continue;
      if (match.split(path.sep).includes('node_modules')) continue;
      found.add(path.relative(cwd, match).split(path.sep).join('/'));
    }
  }
  return [...found].sort().map(file => ({ file, kind: path.extname(file).toLowerCase() === '.eml' ? 'eml' : 'html' }));
}
