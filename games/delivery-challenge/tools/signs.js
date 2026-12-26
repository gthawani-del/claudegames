// Renders a sheet of lettering. Usage: signs.js <font dir> <out.png> [signs.html|labels.html]
const { chromium } = require('playwright'),
  fs = require('fs');
(async () => {
  const [fonts, out, page = 'signs.html'] = process.argv.slice(2);
  const u = (n) => 'data:font/woff2;base64,' + fs.readFileSync(`${fonts}/anek-devanagari-${n}-700-normal.woff2`).toString('base64');
  const b = await chromium.launch(),
    p = await b.newPage({ viewport: page === 'signs.html' ? { width: 1024, height: 1024 } : { width: 1152, height: 1536 } });
  await p.setContent(
    fs
      .readFileSync(__dirname + '/' + page, 'utf8')
      .replace('FONT_DEVA', u('devanagari'))
      .replace('FONT_LAT', u('latin')),
  );
  await p.evaluate(() => document.fonts.ready);
  await p.screenshot({ path: out });
  await b.close();
})();
