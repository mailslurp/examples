import { readFileSync, renameSync, existsSync } from 'node:fs'
if (existsSync('out/receipt') && !existsSync('out/receipt.html')) {
  renameSync('out/receipt', 'out/receipt.html')
}
if (!readFileSync('out/receipt.html', 'utf8').includes('Alex &amp; Sam')) {
  throw new Error('Check the exported receipt')
}
