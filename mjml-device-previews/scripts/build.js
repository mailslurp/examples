// Compile each emails/*.mjml file to out/<name>.html. Files in emails/_partials are included by the
// templates, not built on their own. Strict validation makes a mistake in a template fail the build.
import fs from 'node:fs';
import path from 'node:path';
import mjml2html from 'mjml';

fs.mkdirSync('out', { recursive: true });
let failed = false;
for (const name of fs.readdirSync('emails').filter(file => file.endsWith('.mjml')).sort()) {
  const file = path.join('emails', name);
  try {
    // MJML 5 skips mj-include unless ignoreIncludes is false. filePath lets it find the partials
    // relative to the template; includes outside the emails folder are refused.
    const { html } = await mjml2html(fs.readFileSync(file, 'utf8'), { filePath: file, ignoreIncludes: false, keepComments: false, validationLevel: 'strict' });
    const outFile = path.join('out', name.replace(/\.mjml$/, '.html'));
    fs.writeFileSync(outFile, html);
    console.log(`Built ${outFile}`);
  } catch (error) {
    failed = true;
    console.error(`${file}: ${error.message}`);
    for (const detail of error.details ?? []) console.error(`  line ${detail.line}: ${detail.message}`);
  }
}
if (failed) process.exit(1);
