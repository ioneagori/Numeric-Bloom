import { cp,access,writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
const studio=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..');
const repository=path.resolve(studio,'..');
await access(path.join(studio,'package.json'));
await access(path.join(studio,'dist','index.html'));
if(path.basename(studio)!=='studio')throw Error('Run this publisher from the repository studio project.');
// Add/update only generated files; keep previous hashed assets for cached pages.
await cp(path.join(studio,'dist'),repository,{recursive:true});
await writeFile(path.join(repository,'.nojekyll'),'');
console.log('Updated the repository root for GitHub Pages. Review and commit the generated files.');
