import { assertEquals } from '@std/assert';
import ts from 'typescript';
import { ERROR_KINDS, TOOL_FAILURE_CODES } from '../../mod.ts';
import { isOwnFile, program } from '../../scripts/gen-field-docs.ts';

/** Where Theorem passes on a code the host stated: a stage's `deny`, a page's `failed`, a stop's reason. */
const HOST_CODES: readonly string[] = [
  'kernel/tools/coordinate.ts reason',
  'kernel/tools/execute.ts deny.code',
  'kernel/tools/page-answer.ts code',
  'kernel/tools/stage-run.ts applied.deny.code',
];

/** The string values a type can hold, or `undefined` when it can hold any string. */
function literals(type: ts.Type): string[] | undefined {
  const parts = type.isUnion() ? type.types : [type];
  const values = parts.flatMap((part) => (part.isStringLiteral() ? [part.value] : []));
  return values.length === parts.length ? values : undefined;
}

// why: in tests/source because it reads the repo's source, which Stryker rewrites in its copy.
Deno.test('every code Theorem gives a failed call is in TOOL_FAILURE_CODES, and every one listed is given', () => {
  const built = program();
  const checker = built.getTypeChecker();
  const given = new Set<string>();
  const unlisted: string[] = [];
  const hosted = new Set<string>();
  const read = (node: ts.ObjectLiteralExpression) => {
    const type = checker.getTypeAtLocation(node);
    const [code, kind] = ['code', 'kind'].map((name) => type.getProperty(name));
    const own = node.properties.find((each) => each.name?.getText() === 'code');
    if (!code || !kind || !own) return;
    const kinds = literals(
      checker.getNonNullableType(checker.getTypeOfSymbolAtLocation(kind, node)),
    );
    if (!kinds?.every((each) => (ERROR_KINDS as readonly string[]).includes(each))) return;
    const value = ts.isPropertyAssignment(own) ? own.initializer : own.name;
    if (!value) return;
    const text = value.getText();
    if (ts.isTemplateExpression(value) && /^(http|mcp)_/.test(value.head.text)) return;
    const symbol = ts.isShorthandPropertyAssignment(own)
      ? checker.getShorthandAssignmentValueSymbol(own)
      : undefined;
    const stated = symbol
      ? checker.getTypeOfSymbolAtLocation(symbol, own)
      : checker.getTypeAtLocation(value);
    if (/^`(http|mcp)_/.test(checker.typeToString(stated))) return;
    const codes = literals(stated);
    for (const each of codes ?? []) given.add(each);
    const listed = codes?.every(
      (each) => each.startsWith('mcp_') || (TOOL_FAILURE_CODES as readonly string[]).includes(each),
    );
    const source = node.getSourceFile();
    const site = `${source.fileName.split('/src/').at(-1)} ${text}`;
    if (HOST_CODES.includes(site)) hosted.add(site);
    else if (!listed) unlisted.push(site);
  };
  const visit = (node: ts.Node) => {
    if (ts.isObjectLiteralExpression(node)) read(node);
    ts.forEachChild(node, visit);
  };
  for (const file of built.getSourceFiles()) {
    if (isOwnFile(file) && file.fileName.includes('/src/')) visit(file);
  }
  assertEquals(unlisted, []);
  assertEquals([...hosted].sort(), HOST_CODES);
  assertEquals(
    TOOL_FAILURE_CODES.filter((code) => !given.has(code)),
    [],
  );
});
