import { readdirSync, readFileSync } from 'node:fs';
import { assert, assertEquals } from '@std/assert';
import ts from 'typescript';
import { fieldMeta } from '../../mod.ts';
import { EXTRA_FIELDS, PROFILE_FIELDS } from '../../src/kernel/schema.ts';

/** One row of the editor: where it is, its label, and the source text of what describes it. */
interface Row {
  at: string;
  label: string;
  path: string;
  meta?: string;
}

const FIELDS = Object.keys({ ...PROFILE_FIELDS, ...EXTRA_FIELDS });
const screens = new URL('../ui/', import.meta.url);

/**
 * What a prop is set to: a literal's own text, or the source of an expression. A `path` that is
 * only handed on, as a row component does, names no field.
 */
function stated(value: ts.Node | undefined, name: string): string | undefined {
  if (!value) return;
  if (ts.isStringLiteral(value)) return value.text;
  const isHandedOn = ts.isIdentifier(value) || ts.isPropertyAccessExpression(value);
  return name === 'path' && isHandedOn ? undefined : value.getText();
}

/** The value of a row's own prop. */
function propOf(element: ts.JsxOpeningLikeElement, name: string): string | undefined {
  for (const prop of element.attributes.properties) {
    if (!ts.isJsxAttribute(prop) || prop.name.getText() !== name) continue;
    const { initializer } = prop;
    if (!initializer) return;
    return ts.isJsxExpression(initializer)
      ? stated(initializer.expression, name)
      : stated(initializer, name);
  }
}

/** What a property of an object of shared props is set to, as `propOf` says it. */
function propertyOf(object: ts.ObjectLiteralExpression, name: string): string | undefined {
  for (const property of object.properties) {
    if (!ts.isPropertyAssignment(property) || property.name.getText() !== name) continue;
    return stated(property.initializer, name);
  }
}

/** Reads a prop of a row, whether the row states it or spreads an object that holds it. */
function readerOf(node: ts.Node): ((name: string) => string | undefined) | undefined {
  if (ts.isJsxOpeningElement(node) || ts.isJsxSelfClosingElement(node))
    return (name) => propOf(node, name);
  if (ts.isObjectLiteralExpression(node)) return (name) => propertyOf(node, name);
}

function rowsOf(file: string): Row[] {
  const text = readFileSync(new URL(file, screens), 'utf8');
  const source = ts.createSourceFile(file, text, ts.ScriptTarget.ESNext, true, ts.ScriptKind.TSX);
  const rows: Row[] = [];
  const visit = (node: ts.Node) => {
    const read = readerOf(node);
    const label = read?.('label') ?? read?.('title');
    const path = read?.('path');
    if (label && path) {
      const line = source.getLineAndCharacterOfPosition(node.getStart()).line + 1;
      rows.push({ at: `${file}:${line}`, label, path, meta: read?.('meta') });
    }
    ts.forEachChild(node, visit);
  };
  visit(source);
  return rows;
}

const rows = readdirSync(screens)
  .filter((name) => name.endsWith('.tsx'))
  .flatMap(rowsOf);

/** Whether the catalog describes `path`, any key standing for each `${…}` of a template. */
function hasEntry(path: string): boolean {
  if (!path.startsWith('`')) return fieldMeta(path) !== undefined;
  const parts = path.slice(1, -1).split(/\$\{[^}]*\}/);
  const pattern = parts.map((part) => part.replace(/[.*]/g, '\\$&')).join('[^.]+');
  return FIELDS.some((field) => new RegExp(`^${pattern}$`).test(field));
}

/** Fields that two labels name, so one description is right for both. */
const ONE_FIELD: Record<string, string> = {
  'inputs.maxTextChars': 'A switch that sets the limit or clears it, and the limit itself.',
  'live.sessionResumption': 'A section and the row that turns it on.',
  'outputs.structured': 'A section and the row that turns it on.',
  'guardrails.quota': 'A section and the row that turns it on.',
  'studio.stubOutput': 'A section and the row it is named for.',
};

Deno.test('two rows with different labels never show one description', () => {
  const byEntry = new Map<string, Row[]>();
  for (const row of rows) {
    const entry = row.meta ?? row.path;
    byEntry.set(entry, [...(byEntry.get(entry) ?? []), row]);
  }
  const shared = [...byEntry]
    .filter(([entry, held]) => !(entry in ONE_FIELD) && new Set(held.map((r) => r.label)).size > 1)
    .map(([entry, held]) => `${entry}: ${held.map((r) => `${r.label} (${r.at})`).join(', ')}`);
  assertEquals(shared, []);
});

Deno.test('every entry a row names by hand is in the catalog', () => {
  for (const { at, meta } of rows) {
    const named = meta?.match(/^fieldMeta\('([^']+)'\)$/)?.[1];
    if (named) assert(fieldMeta(named)?.doc, `${at} names ${named}, which has no entry`);
  }
});

Deno.test('a row whose path the catalog has no entry for brings its own', () => {
  const bare = rows
    .filter(({ path, meta }) => /^[`\w]+\./.test(path) && !meta && !hasEntry(path))
    .map(({ at, label, path }) => `${label} (${at}): ${path}`);
  assertEquals(bare, []);
});
