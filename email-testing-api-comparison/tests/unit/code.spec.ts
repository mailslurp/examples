// Offline checks for the code extractor and link helper. No network or keys needed.
import { expect, test } from '@playwright/test';
import { linksFromHtml } from '../../src/adapter.js';
import { extractCode } from '../../src/code.js';

const cognito = /your (?:demo )?verification code is/i;
const northwind = /Northwind Tickets verification code is/i;

const cases: [string, string, RegExp, string | null][] = [
  ['Cognito plain text', 'Your verification code is 123456', cognito, '123456'],
  ['Cognito HTML', '<p>Your verification code is <b>654321</b></p>', cognito, '654321'],
  ['leading zero', 'Your demo verification code is 012345.', cognito, '012345'],
  ['Northwind text part', 'Your Northwind Tickets verification code is 482913\n\nThis code expires in 5 minutes.', northwind, '482913'],
  ['Northwind HTML part', '<p>Your Northwind Tickets verification code is</p>\n<p data-code="482913">482913</p>', northwind, '482913'],
  ['code repeated in subject and body', 'Your verification code is 111111. Your verification code is 111111', cognito, '111111'],
  ['two different codes', 'Your verification code is 111111. Your verification code is 222222', cognito, null],
  ['seven digits', 'Your verification code is 1234567', cognito, null],
  ['no label', 'Order 987654 is on its way', cognito, null],
  ['code only inside a style block', '<style>.x{} Your verification code is 123456</style><p>Hello</p>', cognito, null],
];

for (const [label, body, pattern, expected] of cases) {
  test(`extractCode / ${label}`, () => {
    if (expected === null) expect(() => extractCode(body, pattern)).toThrow(/Expected one code/);
    else expect(extractCode(body, pattern)).toBe(expected);
  });
}

test('linksFromHtml decodes ampersands', () => {
  expect(linksFromHtml('<a href="https://example.test/a?x=1&amp;y=2">A</a> <a href=\'/b\'>B</a>'))
    .toEqual(['https://example.test/a?x=1&y=2', '/b']);
});
