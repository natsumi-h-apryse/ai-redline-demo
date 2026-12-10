// node_modules/@pdftron/webviewer/public を public/lib/webviewer にコピーする
const fs = require('fs');
const path = require('path');

const src = path.join(__dirname, '..', 'node_modules', '@pdftron', 'webviewer', 'public');
const dest = path.join(__dirname, '..', 'public', 'lib', 'webviewer');

if (!fs.existsSync(src)) {
  console.error(`[copy-webviewer] コピー元が見つかりません: ${src}`);
  process.exit(1);
}
fs.rmSync(dest, { recursive: true, force: true });
fs.mkdirSync(path.dirname(dest), { recursive: true });
fs.cpSync(src, dest, { recursive: true });
// webviewer.min.js も public/lib/webviewer に置いておく（index.html から読み込む）
const mainJs = path.join(__dirname, '..', 'node_modules', '@pdftron', 'webviewer', 'webviewer.min.js');
if (fs.existsSync(mainJs)) fs.copyFileSync(mainJs, path.join(dest, 'webviewer.min.js'));
console.log(`[copy-webviewer] ${src} -> ${dest}`);
