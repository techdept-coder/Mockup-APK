// Regenerates src/api/schema.gen.ts from the live API's OpenAPI document, or from a file: pnpm gen [path-or-url]
import { execFileSync } from 'node:child_process';
import { readFile, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const source = process.argv[2] ?? `${process.env.VITE_API_URL ?? 'https://pulse-api.sparkprosalon.com'}/api/docs-json`;
const spec = /^https?:/.test(source) ? await (await fetch(source)).text() : await readFile(source, 'utf8');
const out = join(root, 'src/api/openapi.json');
await writeFile(out, JSON.stringify(JSON.parse(spec), null, 2) + '\n');
const bin = (name) => join(root, 'node_modules/.bin', name);
execFileSync(bin('openapi-typescript'), [out, '--default-non-nullable', 'false', '-o', join(root, 'src/api/schema.gen.ts')], { stdio: 'inherit' });
execFileSync(bin('prettier'), ['--write', join(root, 'src/api/schema.gen.ts')], { stdio: 'inherit' });
