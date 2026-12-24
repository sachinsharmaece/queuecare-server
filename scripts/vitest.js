import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

// On Windows, starting Vitest from a working directory with a lowercase drive letter
// (VS Code's terminal often opens at `d:\`) makes it load its runtime twice: once under
// file:///d:/ and once under file:///D:/, the casing Vitest gives its root. Test files then
// get an uninitialised copy and every suite fails with
// "Cannot read properties of undefined (reading 'config')".
// Normalising the drive and importing Vitest by an absolute path built from it gives every
// module one URL. A no-op on Linux and macOS.
process.chdir(process.cwd().replace(/^[a-z]:/, (drive) => drive.toUpperCase()));

await import(pathToFileURL(resolve('node_modules/vitest/vitest.mjs')).href);
