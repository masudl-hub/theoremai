// Usage: node scripts/lcov-to-istanbul.mjs <lcov.info> <coverage-final.json>
// A file recorded more than once (several runs' lcov joined) has its hits summed.
// The functions are the source's own, placed as Istanbul places them (a method's `decl` is its
// name, an arrow's is its start), because Fallow finds a function's coverage by its position.
// Deno's lcov lists only named functions. One it does not list has the hits of its first statement's
// line, when that line is its own; otherwise it is left out, and Fallow estimates its coverage.
// The output is written whole or not at all: a concurrent reader never sees half a file.
import { mkdir, readFile, rename, writeFile } from 'node:fs/promises';
import { dirname, extname } from 'node:path';
import ts from 'typescript';

const [lcovPath, outPath] = process.argv.slice(2);
if (!lcovPath || !outPath) {
  throw new Error('usage: lcov-to-istanbul.mjs <lcov.info> <coverage-final.json>');
}

// Deno prints V8's unsigned 32-bit hit counter as signed, so a count past 2^31 reads negative.
function hitCount(raw) {
  const hits = Number(raw);
  return hits < 0 ? hits + 2 ** 32 : hits;
}

function add(map, key, hits) {
  map.set(key, (map.get(key) ?? 0) + hits);
}

function fields(line, prefix) {
  const rest = line.slice(prefix.length);
  const comma = rest.indexOf(',');
  return [rest.slice(0, comma), rest.slice(comma + 1)];
}

function functionKey(line, name) {
  return `${line}:${name}`;
}

/**
 * Adds one lcov record to the file's sums. FNDA names no line, so the nth FNDA is the nth FN.
 * Functions that share a line and a name cannot be told apart: unequal hits make the sum NaN.
 */
function readRecord(rows, { functions, lines }) {
  const starts = rows.filter((row) => row.startsWith('FN:')).map((row) => fields(row, 'FN:'));
  const counts = rows.filter((row) => row.startsWith('FNDA:')).map((row) => fields(row, 'FNDA:'));
  const run = new Map();
  counts.forEach(([raw, name], index) => {
    const [line, declared] = starts[index] ?? [];
    if (declared !== name) throw new Error(`lcov: FNDA ${index} is ${name}, its FN is ${declared}`);
    const key = functionKey(line, name);
    const hits = hitCount(raw);
    run.set(key, (run.get(key) ?? hits) === hits ? hits : Number.NaN);
  });
  for (const [key, hits] of run) add(functions, key, hits);
  for (const row of rows) {
    if (!row.startsWith('DA:')) continue;
    const [line, hits] = fields(row, 'DA:');
    add(lines, Number(line), hitCount(hits));
  }
}

function readLcov(text) {
  const files = new Map();
  for (const block of text.split('end_of_record')) {
    const rows = block.split('\n');
    const path = rows.find((row) => row.startsWith('SF:'))?.slice(3);
    if (!path) continue;
    const file = files.get(path) ?? { functions: new Map(), lines: new Map() };
    readRecord(rows, file);
    files.set(path, file);
  }
  return files;
}

/** The source of a recorded file, or null for one a test made and removed. */
async function readSource(path) {
  try {
    return await readFile(path, 'utf8');
  } catch (error) {
    if (error.code === 'ENOENT') return null;
    throw error;
  }
}

/**
 * The names V8 may give a function: its own, or that of the variable, property or field it is set
 * to. V8 writes a field's name alone in one class and after the class name in another.
 */
function recordedNames(node) {
  const { parent } = node;
  if (ts.isConstructorDeclaration(node)) return parent.name ? [parent.name.text] : [];
  const text = (node.name ?? (parent.initializer === node ? parent.name : null))?.text;
  if (text === undefined) return [];
  if (ts.isGetAccessor(node)) return [`get ${text}`];
  if (ts.isSetAccessor(node)) return [`set ${text}`];
  return ts.isPropertyDeclaration(parent) ? [text, `${parent.parent.name?.text}.${text}`] : [text];
}

function sourceFunctions(path, source) {
  const kind = ['.tsx', '.jsx'].includes(extname(path)) ? ts.ScriptKind.TSX : ts.ScriptKind.TS;
  const tree = ts.createSourceFile(path, source, ts.ScriptTarget.Latest, true, kind);
  const at = (position) => {
    const { line, character } = tree.getLineAndCharacterOfPosition(position);
    return { line: line + 1, column: character };
  };
  const found = [];
  const visit = (node) => {
    if (ts.isFunctionLike(node) && node.body) {
      const start = node.getStart(tree);
      const statement = node.body.statements?.[0];
      found.push({
        names: recordedNames(node),
        decl: {
          start: at(node.name?.getStart(tree) ?? start),
          end: at(node.name?.getEnd() ?? start + 1),
        },
        loc: { start: at(start), end: at(node.getEnd()) },
        span: { start, end: node.getEnd() },
        statementLine: statement ? at(statement.getStart(tree)).line : null,
      });
    }
    ts.forEachChild(node, visit);
  };
  visit(tree);
  return found;
}

/** The hits the lcov lists for a function by name: undefined for one it does not list. */
function namedHits({ names, loc }, functions) {
  return names
    .map((name) => functions.get(functionKey(loc.start.line, name)))
    .find((hits) => hits !== undefined);
}

/**
 * What the runs measured for a function, or null when the lcov does not say.
 * An arrow without a block has no line of its own: Deno's lcov gives even the later lines of an
 * uncalled one the hits of the code around it.
 */
function functionHits(fn, { functions, lines }) {
  const recorded = namedHits(fn, functions);
  const { loc, statementLine } = fn;
  if (recorded !== undefined) return Number.isNaN(recorded) ? null : recorded;
  if (statementLine === null || statementLine === loc.start.line) return null;
  for (let line = statementLine; line < loc.end.line; line++) {
    if (lines.has(line)) return lines.get(line);
  }
  return null;
}

function contains(outer, inner) {
  return outer !== inner && outer.start <= inner.start && inner.end <= outer.end;
}

/**
 * The file's functions and lines with their hits. Nothing in a function listed by name with 0 hits
 * ran: not the functions inside it, and not its lines after the first, which it shares.
 * why: only a listed 0 says so. A line can have 0 hits when just a part of it did not run.
 */
function measure(functions, file) {
  const neverRan = functions.filter((fn) => namedHits(fn, file.functions) === 0);
  const measured = functions
    .map((fn) => ({
      ...fn,
      hits: neverRan.some(({ span }) => contains(span, fn.span)) ? 0 : functionHits(fn, file),
    }))
    .filter((fn) => fn.hits !== null);
  const statements = [...file.lines]
    .map(([line, hits]) => {
      const unrun = neverRan.some(({ loc }) => loc.start.line < line && line <= loc.end.line);
      return [line, unrun ? 0 : hits];
    })
    .sort(([a], [b]) => a - b);
  return { measured, statements };
}

function toIstanbul(path, source, file) {
  const functions = source === null ? [] : sourceFunctions(path, source);
  const { measured, statements } = measure(functions, file);
  const indexed = (rows, value) =>
    Object.fromEntries(rows.map((row, i) => [String(i), value(row, i)]));
  return {
    path,
    statementMap: indexed(statements, ([line]) => ({
      start: { line, column: 0 },
      end: { line, column: 1 },
    })),
    fnMap: indexed(measured, ({ names, decl, loc }, i) => ({
      name: names[0] ?? `(anonymous_${i})`,
      decl,
      loc,
    })),
    branchMap: {},
    s: indexed(statements, ([, hits]) => hits),
    f: indexed(measured, ({ hits }) => hits),
    b: {},
  };
}

const coverage = {};
for (const [path, file] of readLcov(await readFile(lcovPath, 'utf8'))) {
  coverage[path] = toIstanbul(path, await readSource(path), file);
}

await mkdir(dirname(outPath), { recursive: true });
const partPath = `${outPath}.${process.pid}.part`;
await writeFile(partPath, `${JSON.stringify(coverage)}\n`);
await rename(partPath, outPath);
console.log(`wrote ${outPath} (${Object.keys(coverage).length} files)`);
