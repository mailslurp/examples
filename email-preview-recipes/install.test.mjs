import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, cpSync, rmSync, readFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { spawnSync } from 'node:child_process'

test('local workflows install once and preserve the original file on a second run', t => {
  const root = mkdtempSync(join(tmpdir(), 'preview-recipes-'))
  t.after(() => rmSync(root, { recursive: true, force: true }))
  for (const name of ['install.mjs', 'review.md']) {
    cpSync(new URL(name, import.meta.url), join(root, 'recipes', name))
  }
  const run = client => spawnSync(process.execPath, [join(root, 'recipes/install.mjs'), client])
  for (const [client, path] of Object.entries({
    codex: '.agents/skills/email-preview/SKILL.md',
    cursor: '.cursor/commands/email-preview.md',
    claude: '.claude/skills/email-preview/SKILL.md'
  })) {
    assert.equal(run(client).status, 0)
    const contents = readFileSync(join(root, path), 'utf8')
    assert.match(contents, /explicit approval/)
    if (client !== 'cursor') assert.match(contents, /^---\nname: email-preview\n/)
    assert.notEqual(run(client).status, 0)
    assert.equal(readFileSync(join(root, path), 'utf8'), contents)
  }
  assert.notEqual(run('../outside').status, 0)
})
