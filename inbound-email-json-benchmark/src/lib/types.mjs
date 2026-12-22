// Shared registry of document types, schemas and instructions.
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

export const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
export const CORPUS_DIR = join(ROOT, 'corpus');
export const RESULTS_DIR = join(ROOT, 'results');

export const TYPES = ['invoice', 'receipt', 'shipping', 'forwarded', 'order', 'ops_report'];

export function loadSchema(type) {
  return JSON.parse(readFileSync(join(ROOT, 'schemas', `${type}.schema.json`), 'utf8'));
}

export function loadInstructions(type) {
  return readFileSync(join(ROOT, 'schemas', `${type}.instructions.txt`), 'utf8').trim();
}

export function loadManifest() {
  return JSON.parse(readFileSync(join(CORPUS_DIR, 'manifest.json'), 'utf8'));
}

// JSON Schema validator for a type. The schema files use MailSlurp's output schema format:
// OpenAPI-style `nullable`, and string enums as `format: "enum"` with `enumValues`. Convert
// those to standard JSON Schema for Ajv.
import Ajv from 'ajv';
const ajv = new Ajv({ allErrors: true, strict: false });
export function schemaValidator(type) {
  const schema = structuredClone(loadSchema(type));
  for (const prop of Object.values(schema.properties)) {
    if (prop.format === 'enum') {
      prop.enum = prop.nullable ? [...prop.enumValues, null] : prop.enumValues;
      delete prop.format;
      delete prop.enumValues;
    }
  }
  const validate = ajv.compile(schema);
  return (value) => (validate(value) ? null : ajv.errorsText(validate.errors));
}
