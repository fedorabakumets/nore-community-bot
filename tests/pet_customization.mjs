import {readFileSync,existsSync} from 'node:fs';
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {runInNewContext} from 'node:vm';

const window={};
const web=name=>new URL('../community_bot/web/'+name,import.meta.url);
runInNewContext(readFileSync(web('pet-sticker.js'),'utf8'),{window});
runInNewContext(readFileSync(web('pet-customization.js'),'utf8'),{
  window,document:{addEventListener(){}},NoraI18n:{language:'ru'},esc:String,
});
const species=['fox','cat','dog','dragon','raccoon'];
test('all species wear the actual accessory render in the correct SVG layer',()=>{
  for(const kind of species)for(const accessory of ['scarf','collar','crown','halo']){
    const html=window.NoraPetStyle.dressed({species:kind,enabled:true,room:{equipped:{accessory}}},window.NoraPetSticker(kind));
    assert.match(html,new RegExp('pc-worn-'+accessory));
    const asset = accessory === 'scarf' ? 'scarf-fit' : accessory;
    assert.match(html,new RegExp('/pet-art/companion/'+asset+'\\.webp\\?v=studio-1'));
    assert.ok(html.indexOf('pc-worn-'+accessory)<html.indexOf('<g aria-hidden="true">'));
    assert.match(html,/data-pet-touch/);
  }
});
test('public compositions are passive and unknown item paths cannot be injected',()=>{
  const html=window.NoraPetStyle.dressed({species:'cat',equipped:{furniture:'basket',decor:'fern',accessory:'halo'}},window.NoraPetSticker('cat'),false);
  assert.doesNotMatch(html,/data-pet-touch/);
  assert.match(html,/data-equipped="basket"/);
  assert.match(html,/data-equipped="fern"/);
  assert.doesNotMatch(html,/pc-moon-trace|pc-jewel-flare/);
  const invalid=window.NoraPetStyle.dressed({species:'cat',equipped:{accessory:'../../../secret',decor:'<script>'}},window.NoraPetSticker('cat'),false);
  assert.doesNotMatch(invalid,/secret|<script>|pc-worn-/);
});
test('every catalog item has a real GLB and a compact baked render',()=>{
  for(const item of ['cushion','basket','lamp','fern','scarf','collar','crown','halo']){
    const model=new URL('../assets/pets/mini/companion/models/'+item+'.glb',import.meta.url);
    assert.ok(existsSync(model));
    const bytes=readFileSync(model);
    assert.equal(bytes.toString('ascii',0,4),'glTF');
    assert.equal(bytes.readUInt32LE(4),2);
    assert.equal(bytes.readUInt32LE(8),bytes.length);
    assert.ok(readFileSync(new URL('../assets/pets/mini/companion/'+item+'.webp',import.meta.url)).length<40000);
  }
});
