import { execFileSync } from 'node:child_process';
import { writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';

const projectRoot = dirname(dirname(fileURLToPath(import.meta.url)));
const bundle = await build({
    absWorkingDir: projectRoot,
    entryPoints: ['hosting/auth-client.js'],
    bundle: true,
    platform: 'browser',
    format: 'iife',
    target: 'es2022',
    minify: true,
    legalComments: 'eof',
    write: false,
});
execFileSync(process.env.MONEY_MAP_PHP || 'php', ['scripts/build-netlify.php'], {
    cwd: projectRoot,
    stdio: 'inherit',
});
await writeFile(join(projectRoot, 'dist', 'auth-client.js'), bundle.outputFiles[0].contents);
