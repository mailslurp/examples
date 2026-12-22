// This is a build-time fixture. Never take recipient data or template paths from a request.
import { readFile } from 'node:fs/promises'
import path from 'node:path'

export const dynamic = 'force-static'

export async function GET() {
  const template = await readFile(path.join(process.cwd(), 'receipt.html'), 'utf8')
  const data = { customer: 'Alex & Sam', order: '1042', total: '$42.00' }
  const html = template.replace(/{{(customer|order|total)}}/g, (_, field) =>
    data[field].replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;')
  )
  return new Response(html, { headers: { 'Content-Type': 'text/html; charset=utf-8' } })
}
