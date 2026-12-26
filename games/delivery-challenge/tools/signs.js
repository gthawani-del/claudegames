const { chromium } = require('playwright'),
  fs = require('fs');
(async () => {
  const [fonts, out] = process.argv.slice(2);
  const u = (n) => 'data:font/woff2;base64,' + fs.readFileSync(`${fonts}/anek-devanagari-${n}-700-normal.woff2`).toString('base64');
  const b = await chromium.launch(),
    p = await b.newPage({ viewport: { width: 1024, height: 1024 } });
  await p.setContent(
    fs
      .readFileSync(__dirname + '/signs.html', 'utf8')
      .replace('FONT_DEVA', u('devanagari'))
      .replace('FONT_LAT', u('latin')),
  );
  await p.evaluate(() => document.fonts.ready);
  await p.screenshot({ path: out });
  await b.close();
})();
