// Gives every update the next version number: the count of commits on main.
// Run by the deploy workflow. Stamps the number into web/index.html and lists recent updates in web/version.json.
const { execFileSync } = require('child_process');
const fs = require('fs');
const git = (...a) => execFileSync('git', a, { encoding: 'utf8' }).trim();
const version = Number(git('rev-list', '--count', 'HEAD'));
const updates = git('log', '-n', '40', '--format=%h%x1f%cI%x1f%s').split('\n').filter(Boolean).map((line, i) => {
  const [sha, date, message] = line.split('\x1f');
  return { version: version - i, sha, date, message };
});
fs.writeFileSync('web/version.json', JSON.stringify({ version, sha: updates[0].sha, built_at: new Date().toISOString(), updates }));
const page = 'web/index.html', html = fs.readFileSync(page, 'utf8');
const tag = '<meta name="kestrel-version" content="dev">';
if (!html.includes(tag)) throw new Error('Version tag missing from index.html');
fs.writeFileSync(page, html.replace(tag, '<meta name="kestrel-version" content="' + version + '">'));
console.log('Version ' + version);
