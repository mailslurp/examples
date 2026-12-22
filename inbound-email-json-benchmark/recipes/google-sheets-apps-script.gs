// Recipe (not run in the benchmark): append each MailSlurp AI extraction result to a Google Sheet.
//
// 1. In the sheet, open Extensions > Apps Script and paste this file.
// 2. Set COLUMNS to the fields in your output schema, in the order you want them.
// 3. Deploy > New deployment > Web app, execute as yourself, access "Anyone".
// 4. Add the web app URL as a NEW_AI_TRANSFORM_RESULT webhook on your MailSlurp transformer.
//
// Apps Script web apps cannot read request headers, so this receiver cannot check the
// x-signature header. Keep the URL private, or put the Node or Python receiver in front of it.
const COLUMNS = ['vendor_name', 'invoice_number', 'invoice_date', 'due_date', 'currency', 'subtotal', 'tax', 'total', 'purchase_order'];

function doPost(e) {
  const payload = JSON.parse(e.postData.contents);
  if (payload.eventName !== 'NEW_AI_TRANSFORM_RESULT') return ContentService.createTextOutput('ignored');
  const result = JSON.parse(payload.result); // the extracted JSON, as a string in the payload
  const sheet = SpreadsheetApp.getActiveSpreadsheet().getSheets()[0];
  const ids = sheet.getRange('A:A').getValues().flat();
  if (ids.includes(payload.aiTransformResultId)) return ContentService.createTextOutput('duplicate');
  sheet.appendRow([payload.aiTransformResultId, new Date(), ...COLUMNS.map((c) => result[c] ?? '')]);
  return ContentService.createTextOutput('ok');
}
