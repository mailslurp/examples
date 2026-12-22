import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const destinations = {
  cursor: '.cursor/commands/email-preview.md',
  codex: '.agents/skills/email-preview/SKILL.md',
  claude: '.claude/skills/email-preview/SKILL.md'
}
const client = process.argv[2]
if (!Object.hasOwn(destinations, client)) throw new Error('Choose cursor, codex or claude')
const root = fileURLToPath(new URL('../', import.meta.url))
const file = resolve(root, destinations[client])
const instructions = readFileSync(new URL('review.md', import.meta.url), 'utf8')
const header = client === 'cursor' ? '' : [
  '---', 'name: email-preview',
  'description: Build and review a synthetic email fixture in the MailSlurp examples repository. Use for email preview QA and screenshot comparisons.',
  '---', ''
].join('\n')
mkdirSync(dirname(file), { recursive: true })
writeFileSync(file, header + instructions, { flag: 'wx' })
console.log('Created', destinations[client])
