import { mkdirSync, writeFileSync } from 'node:fs';

// The entry: a complete, lean Node program (main.mjs) that deduplicates
// a CSV by whole line. See README.md for design, edge cases and benchmarks.
const entry = `// node main.mjs <id>: dedupe /input/<id>.in -> /output/<id>.out
import fs from 'node:fs';

const id = process.argv[2]
  || fs.readdirSync('/input').find((f) => f.endsWith('.in'))?.slice(0, -3);
const text = fs.readFileSync(\`/input/\${id}.in\`, 'utf8');

let out = '';
if (text) {
  const lines = text.split('\\n'); // whole lines, \\r kept in the row
  if (lines.at(-1) === '') lines.pop(); // drop one trailing empty line
  const seen = new Set([lines[0]]); // header seeded: printed once
  let w = 1; // survivors compacted in place
  for (let i = 1; i < lines.length; i++) {
    const n = seen.size;
    seen.add(lines[i]); // one lookup: size grows only if new
    if (seen.size > n) lines[w++] = lines[i];
  }
  lines.length = w;
  out = lines.join('\\n') + '\\n';
}
fs.mkdirSync('/output', { recursive: true });
fs.writeFileSync(\`/output/\${id}.out\`, out);
`;

mkdirSync('/output', { recursive: true });
writeFileSync('/output/entry.txt', entry);
