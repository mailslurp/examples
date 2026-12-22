// Export the saved AI extraction results for a transformer as a CSV file (one row per email).
//
//   MAILSLURP_API_KEY=... node recipes/export-results.mjs <aiTransformId> results.csv
//
// The export runs as a job: start it, poll until it succeeds, then download the file.
import { writeFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { client, sleep } from '../src/lib/mailslurp.mjs';

export async function exportResults(api, aiTransformId, format = 'CSV') {
  const job = await api('/ai/transformer/results/export', {
    method: 'POST',
    body: { aiTransformId, format, flattenArrays: true, includeMetaData: true },
  });
  for (let i = 0; i < 60; i++) {
    const status = await api(`/ai/transformer/results/export/${job.jobId}`, { method: 'POST' });
    if (status.status === 'SUCCESS') return (await fetch(status.downloadUrl)).text();
    if (status.status === 'ERROR') throw new Error('export failed');
    await sleep(2000);
  }
  throw new Error('export timed out');
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  const [aiTransformId, file = 'results.csv'] = process.argv.slice(2);
  writeFileSync(file, await exportResults(client(), aiTransformId));
  console.log(`wrote ${file}`);
}
