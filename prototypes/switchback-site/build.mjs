import { readFile, writeFile } from 'node:fs/promises';

const read = path => readFile(new URL(path, import.meta.url), 'utf8');
const [html, css, graphics, staircase, guards, portfolio, font, fontLicense] = await Promise.all([
  read('index.html'), read('portfolio.css'), read('../gl.js'), read('../switchback.js'), read('guards.js'), read('portfolio.js'),
  readFile(new URL('instrument-sans-latin.woff2', import.meta.url)), read('instrument-sans-OFL.txt')
]);
const stripModules = code => code.replace(/^import .*;\r?\n/gm, '').replace(/^export /gm, '');
const script = [graphics, staircase, guards, portfolio].map(stripModules).join('\n');
const offlineCss = css.replace('instrument-sans-latin.woff2', `data:font/woff2;base64,${font.toString('base64')}`);
const offline = html
  .replace('<link rel="stylesheet" href="portfolio.css">', () => `<!--\n${fontLicense.trim()}\n-->\n<style>\n${offlineCss}</style>`)
  .replace('<script type="module" src="portfolio.js"></script>', () => `<script>\n(() => {\n${script}\n})();\n</script>`);
await writeFile(process.argv[2] ?? new URL('../switchback.html', import.meta.url), offline);
