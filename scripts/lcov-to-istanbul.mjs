// Usage: node scripts/lcov-to-istanbul.mjs <lcov.info> <coverage-final.json>
// A file recorded more than once (several runs' lcov joined) has its hits summed.
// The functions are the source's own, placed as Istanbul places them (a method's `decl` is its
// name, an arrow's is its start), because Fallow finds a function's coverage by its position.
// Deno's lcov lists only named functions; an unnamed one has the hits of its first recorded line.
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

/** Adds one lcov record to the file's sums. FNDA names no line, so the nth FNDA is the nth FN. */
function readRecord(rows, { functions, lines }) {
  const starts = rows.filter((row) => row.startsWith('FN:')).map((row) => fields(row, 'FN:'));
  const counts = rows.filter((row) => row.startsWith('FNDA:')).map((row) => fields(row, 'FNDA:'));
  counts.forEach(([hits, name], index) => {
    const [line, declared] = starts[index] ?? [];
    if (declared !== name) throw new Error(`lcov: FNDA ${index} is ${name}, its FN is ${declared}`);
    add(functions, functionKey(line, name), hitCount(hits));
  });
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
      const named = node.name ?? (ts.isVariableDeclaration(node.parent) ? node.parent.name : null);
      const start = node.getStart(tree);
      found.push({
        name: named?.getText(tree) ?? null,
        decl: {
          start: at(node.name?.getStart(tree) ?? start),
          end: at(node.name?.getEnd() ?? start + 1),
        },
        loc: { start: at(start), end: at(node.getEnd()) },
        bodyLine: at((node.body.statements?.[0] ?? node.body).getStart(tree)).line,
      });
    }
    ts.forEachChild(node, visit);
  };
  visit(tree);
  return found;
}

/** What the runs measured for a function: null when no line of it was recorded. */
function functionHits({ name, loc, bodyLine }, { functions, lines }) {
  const recorded = functions.get(functionKey(loc.start.line, name));
  if (recorded !== undefined) return recorded;
  for (let line = bodyLine; line <= loc.end.line; line++) {
    if (lines.has(line)) return lines.get(line);
  }
  return null;
}

function toIstanbul(path, source, file) {
  const measured = (source === null ? [] : sourceFunctions(path, source))
    .map((fn) => ({ ...fn, hits: functionHits(fn, file) }))
    .filter((fn) => fn.hits !== null);
  const statements = [...file.lines].sort(([a], [b]) => a - b);
  const indexed = (rows, value) =>
    Object.fromEntries(rows.map((row, i) => [String(i), value(row, i)]));
  return {
    path,
    statementMap: indexed(statements, ([line]) => ({
      start: { line, column: 0 },
      end: { line, column: 1 },
    })),
    fnMap: indexed(measured, ({ name, decl, loc }, i) => ({
      name: name ?? `(anonymous_${i})`,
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
