import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

const frameworks = ['nextjs', 'laravel', 'rails']
for (const framework of process.argv.length > 2 ? process.argv.slice(2) : frameworks) {
  assert.ok(frameworks.includes(framework), 'Choose nextjs, laravel or rails')
  const file = new URL('../' + framework + '-device-previews/out/receipt.html', import.meta.url)
  const html = readFileSync(file, 'utf8')
  const body = html.split(/<body[^>]*>/i).at(-1).replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ')
  for (const expected of ['Order 1042 confirmed', 'Alex &amp; Sam', 'Total paid $42.00', 'View your order']) {
    assert.ok(body.includes(expected), framework + ' missing ' + expected)
  }
  assert.match(html, /href="https:\/\/example\.com\/orders\/1042"/)
  assert.doesNotMatch(html, /{{|<%|\bundefined\b/)
  assert.match(html, /name="color-scheme" content="light dark"/)
  assert.match(html, /@media \(prefers-color-scheme: dark\)/)
  console.log('PASS', framework, 'receipt')
}
