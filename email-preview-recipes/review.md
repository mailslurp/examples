# Review one transactional email

Use the repository root. Ask which template to review if the request is ambiguous.
Read email-preview-recipes/README.md. Build only the requested recipe with its locked dependencies.
Use its exact output file, never a wildcard over the Next.js export folder.
For receipts, run the corresponding check-receipt.mjs command. For password resets,
verify the displayed name, expiry and example.com destination. For confirmations,
verify the action and destination. Stop on unresolved placeholders or actual customer data.

For local review, compare light and dark styles and the linked text. Label browser
observations as browser results. Only claim a specific mail client passed if its
actual screenshot and a complete result are available. Inspect the full message at
phone width, text contrast, clipping, button fill, link destination and fallback.
For a regression, compare the same target before and after. Edit source only and
rerun the same build and checks. Never change tests to conceal a broken fixture.

Do not send mail, connect accounts, read secrets, publish screenshots or create
a share link. If the user requests a live preview, show the single file and
target list, explain plan usage and wait for explicit approval before running the
private CLI command in the README. Use the existing environment and never print
its values. A missing image or timed-out client is unverified. Report build
status, file, targets actually seen, problems and a minimal suggested fix.
