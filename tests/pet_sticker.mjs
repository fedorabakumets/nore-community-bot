import {readFileSync} from 'node:fs';
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {runInNewContext} from 'node:vm';

const window = {};
const path = name => new URL('../community_bot/web/' + name, import.meta.url);
runInNewContext(readFileSync(path('pet-sticker.js'), 'utf8'), {window});
const render = window.NoraPetSticker;

test('all five species use distinct self-contained vector artwork', () => {
    const species = ['fox', 'cat', 'dog', 'dragon', 'raccoon'];
    const art = species.map(render);
    assert.equal(new Set(art).size, species.length);
    for (const svg of art) {
        assert.match(svg, /<svg class="pet-sticker"/);
        assert.doesNotMatch(svg, /\bid=|\bsrc=|\bhref=|<script/);
        for (const cue of ['fx-food', 'fx-water', 'fx-heart']) assert.ok(svg.includes(cue));
    }
    assert.equal(render('__proto__'), '');
    assert.equal(render('<svg onload="attempt">'), '');
});

test('each care reaction has a separate animation and a reduced-motion fallback', () => {
    const css = readFileSync(path('pet-sticker.css'), 'utf8');
    for (const [action, animation] of [['feed','chew'], ['water','sip'], ['pet','nuzzle']]) {
        assert.match(css, new RegExp('data-reaction="'+action+'"[^\\n]*petSticker-'+animation));
    }
    assert.match(css, /prefers-reduced-motion:reduce/);
    assert.match(css, /data-pet-visible="false"/);
    assert.match(css, /pc-page-hidden/);
});
