// Count the code each service needs: non-blank, non-comment lines in its adapter file,
// the environment variables it reads, and any local infrastructure it needs.
// Usage: node scripts/count-setup-lines.mjs [--json]
import { readFileSync, readdirSync } from 'node:fs';

const dir = new URL('../src/adapters/', import.meta.url);
const compose = readFileSync(new URL('../docker-compose.yml', import.meta.url), 'utf8');
const codeLines = (source) => source.split('\n')
  .map((line) => line.trim())
  .filter((line) => line && !line.startsWith('//') && !line.startsWith('*') && !line.startsWith('/*'));

const rows = readdirSync(dir)
  .filter((file) => file.endsWith('.ts') && file !== 'index.ts')
  .map((file) => {
    const source = readFileSync(new URL(file, dir), 'utf8');
    const lines = codeLines(source);
    const env = [...new Set([...source.matchAll(/\b([A-Z][A-Z0-9]+_[A-Z0-9_]+)\b/g)].map((m) => m[1]))]
      .filter((name) => !/^(SUBJECT|CONTAIN)$/.test(name))
      .sort();
    const service = file.replace('.ts', '');
    const infrastructure = service === 'mailpit' ? codeLines(compose.replace(/#.*$/gm, '')).length : 0;
    return {
      service,
      adapterLines: lines.length,
      importLines: lines.filter((line) => line.startsWith('import') || line.startsWith('} from')).length,
      envVariables: env,
      infrastructureLines: infrastructure,
      untested: /NOT YET RUN/.test(source),
    };
  });

if (process.argv.includes('--json')) {
  console.log(JSON.stringify(rows, null, 2));
} else {
  console.table(rows.map(({ envVariables, ...row }) => ({ ...row, envVariables: envVariables.join(' ') })));
}
