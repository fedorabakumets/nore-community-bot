const fs = require('node:fs');
const postcss = require('postcss');
const tailwind = require('@tailwindcss/postcss');
const from = 'src/app/globals.css';
(async () => {
  const result = await postcss([tailwind({base: process.cwd()})]).process(
    fs.readFileSync(from, 'utf8'), {from, to: process.argv[2]});
  fs.writeFileSync(process.argv[2], result.css + '\nhtml,body,#root{margin:0;width:100%;height:100%;min-height:0;overflow:hidden} body{overscroll-behavior:none} #root{position:relative} .nora-unoverse-stage{position:absolute;inset:0;overflow:hidden} .nora-unoverse-stage button{touch-action:manipulation}');
})().catch(error => { console.error(error); process.exitCode = 1; });
