// latest.json: what installed copies read to find the release (a plain download, no API rate limit), with the same
// fields as GitHub's API answer. The files it lists are checked by their signatures.
//   NOTES="text" node scripts/latest-json.mjs <folder> <owner/name> <version>     writes <folder>/latest.json
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

export const FILES = ['3zT-Browser-Setup.exe', '3zT-Browser-Setup.exe.sha256', '3zT-Browser-Setup.exe.sig', '3zT-app.json', '3zT-app.json.sig'];
export const filesAt = (repo, version) => `https://github.com/${repo}/releases/download/v${version}/`;
/* `read(name)`: the content of one of FILES */
export const latest = (repo, version, notes, read) => JSON.stringify({
  tag_name: 'v' + version, body: notes,
  assets: FILES.map(name => ({ name, browser_download_url: filesAt(repo, version) + name, digest: 'sha256:' + crypto.createHash('sha256').update(read(name)).digest('hex') }))
});

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const [dir, repo, version] = process.argv.slice(2);
  fs.writeFileSync(path.join(dir, 'latest.json'), latest(repo, version, process.env.NOTES || '', n => fs.readFileSync(path.join(dir, n))));
}
