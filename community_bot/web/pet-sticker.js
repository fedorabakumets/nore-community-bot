/* Original Nora sticker artwork. No runtime media or remote assets. */
window.NoraPetSticker = (() => {
  const catTail = '<path d="M156 181q36-4 37-29 1-13-8-17t-18 5q-5 5-10 1-5-5-1-11 12-21 34-13t21 35q-2 34-48 40" fill="var(--pet-tail)"/>';
  const dogTail = '<path d="M158 175q13-24 35-27l9 1q-3 15-17 27t-30 15z" fill="var(--pet-tail)"/>';
  const dogEars = '<path d="M66 79C47 61 34 68 33 87l-3 21c-1 12 13 17 20 8l19-24m100-11c14-20 27-16 31 1l8 24c3 12-11 20-20 11l-20-24" fill="var(--pet-tail)"/><path d="M47 88l-5 20m150-20 6 19" fill="none" stroke="#382227" stroke-opacity=".35" stroke-width="2"/>';
  const smallEars = '<path d="M58 93C38 73 47 53 60 54q15 0 36 22 17-5 39-2 14-20 31-20c17 0 21 21 9 42" fill="var(--pet-fur)"/><path d="M59 85q-13-15-1-24 8-4 19 10zm100-13q11-13 17-8 7 6-1 19z" fill="var(--pet-ear-color)" stroke="none"/>';
  const dragonEars = '<path d="M65 89C43 76 41 65 51 58q17 2 28 16M153 75q14-18 29-20c12 7 6 22-10 33" fill="var(--pet-ear-color)"/><path d="M77 72q-16-18-8-31 13 4 25 25m55 2q8-19 19-25 8 15-6 28" fill="var(--pet-cream)"/>';
  const dragonWings = '<path d="M94 150q-29-28-63-4 19-2 21 14 17-10 34 15m74-25q32-27 56-8-16 0-17 15-16-9-33 16" fill="var(--pet-ear-color)"/>';
  const shapes = {
    fox:{tail:`<path d="M151 176C173 136 208 152 221 103c17 10 28 37 15 62-12 24-37 33-74 26z" fill="var(--pet-tail)"/><path d="M206 133c7-8 12-18 15-30 14 8 24 28 19 47l-12-5-7 6-4-10-10 2z" fill="var(--pet-cream)" stroke="none"/><path d="M151 176C173 136 208 152 221 103c17 10 28 37 15 62-12 24-37 33-74 26z" fill="none"/>`,ears:`<path d="M57 93C45 71 42 46 48 30c17 0 38 14 55 38 17-5 25-2 36 2 15-22 34-32 48-31 5 17 2 37-6 55z" fill="var(--pet-fur)"/><path d="M58 71c-5-10-7-22-5-31 13 3 27 16 31 25zm100 3c7-13 17-23 24-25 2 8-1 20-5 31z" fill="var(--pet-ear-color)" stroke="none"/>`},
    cat:{tail:catTail,ears:`<path d="M57 93C45 71 42 46 48 30c17 0 38 14 55 38 17-5 25-2 36 2 15-22 34-32 48-31 5 17 2 37-6 55z" fill="var(--pet-fur)"/><path d="M58 71c-5-10-7-22-5-31 13 3 27 16 31 25zm100 3c7-13 17-23 24-25 2 8-1 20-5 31z" fill="var(--pet-ear-color)" stroke="none"/>`,mark:'<path d="M65 91l10 3m-8 7 8 2m64-6 11-2m-5 10 10-2m-46-32 4 11m9-14-1 10" opacity=".8" fill="none" stroke="var(--pet-paw)" stroke-width="3"/>'},
    dog:{tail:dogTail,ears:dogEars,mark:'<path d="M63 98q-6-5 2-17 15-15 33-11l-11 27-13 7z" fill="var(--pet-tail)" stroke="none"/>'},
    raccoon:{tail:'<path d="M154 177q24-32 53-32 16 1 17 13 1 15-21 24-18 8-43 9z" fill="var(--pet-tail)"/><path d="M171 164q9 6 10 19m2-27q12 4 16 21m-2-26q12 3 16 17" fill="none" stroke="var(--pet-paw)" stroke-width="7"/>',ears:smallEars,mark:'<path d="M60 106q13-11 32-5l11 9q-11 15-32 12-15-4-11-16zm66 3q18-15 34-9 13 7 8 14-7 11-31 6z" fill="#aa98a4" stroke="none"/>'},
    dragon:{tail:'<path d="M158 179q27-5 42-19l12-15 5 17q-18 29-56 30z" fill="var(--pet-tail)"/>',ears:dragonEars,extras:dragonWings,mark:'<path d="m99 99 4 3m4-8 4 2m12 0 4 3" fill="none" stroke="var(--pet-paw)" stroke-width="2.5"/>'},
  };
  return (key, {neck = '', head = ''} = {}) => {
    const shape=Object.hasOwn(shapes,key)?shapes[key]:null;
    if (!shape) return '';
    return `<svg class="pet-sticker" viewBox="0 0 260 222" aria-hidden="true">
<ellipse cx="136" cy="197" rx="66" ry="7" fill="#060607" opacity=".58"/>
<g class="ps-fig" stroke="#382227" stroke-width="3.6" stroke-linecap="round" stroke-linejoin="round">
 <g class="ps-tail">${shape.tail}</g>
 ${shape.extras || ""}
 <path d="M104 133c27-18 54-3 62 19 5 14 2 28-7 39h-54c-15-2-26-12-25-25 1-13 9-24 24-33z" fill="var(--pet-fur)"/>
 <path d="M95 147q11 6 24 3 19-4 23-13c11 9 10 35 0 47l-31 6c-13-7-21-26-16-43z" fill="var(--pet-cream)" stroke="none"/>
 <g class="ps-parked-paws">
 <path d="M88 173c-16 0-23 13-16 20 4 4 15 5 24 2 10 2 25 3 28-4 3-6-4-13-14-14m42-10c8 2 14 7 11 15-2 7-11 11-21 10" fill="var(--pet-paw)"/>
 <path d="M85 187l-1 6m14-5v7m15-7 1 4" fill="none" stroke="#633729" stroke-width="2.2"/>
 </g>
 <g class="ps-gait-paws" fill="var(--pet-paw)">
   <path class="ps-step-back" d="M143 168q6-10 14-1l-1 14 9 2q6 4 2 10h-16q-7 0-8-7z"/>
   <path class="ps-step-front" d="M91 166q6-9 13-1l2 15 10 5q5 4 0 9H99q-5 0-6-6z"/>
 </g>
 ${neck}
 <g class="ps-head">
  <g class="ps-ears">${shape.ears}</g>
  <path d="M104 66q10-8 26-10l-6 10c26-3 44 12 51 24l16 10-10 1c1 7 12 15 17 18-21 26-47 34-80 32-35-1-63-14-76-35 7-3 14-9 16-17l-10 1 13-13c7-15 26-23 43-21z" fill="var(--pet-fur)"/>
  <path d="M45 115c16 4 26-11 42-9 13 1 20 11 28 13 6 1 10-1 15-4 16-11 28-10 42-1q12 6 23 5c-17 19-43 30-76 30-30-1-56-10-74-34z" fill="var(--pet-cream)" stroke="none"/>
  ${shape.mark || ""}
  <path d="M69 95q6-5 12-3m61-2q7-3 13 1" fill="none" stroke="#8c462e" stroke-width="2.5"/>
  <g class="ps-eyes-open" fill="#392528" stroke="none"><ellipse cx="79" cy="108" rx="4.3" ry="7.5"/><ellipse cx="148" cy="108" rx="4.3" ry="7.5"/><circle cx="80.1" cy="105.2" r="1.3" fill="white"/><circle cx="149" cy="105.2" r="1.3" fill="white"/></g>
  <path class="ps-eyes-closed" d="M73 109q6 5 12-1m57 0q6 5 12-1" fill="none" stroke-width="2.7"/>
  <ellipse cx="66" cy="120" rx="7" ry="3" fill="#ed937a" stroke="none"/><ellipse cx="160" cy="121" rx="7" ry="3" fill="#ed937a" stroke="none"/>
  <path d="M108 118q6-2 12 0-1 6-6 6t-6-6z" fill="#453033" stroke="none"/>
  <path class="ps-mouth" d="M114 124q-2 7-8 6m8-6q2 6 8 4" fill="none" stroke-width="2"/>
  <ellipse class="ps-mouth-drink" cx="113" cy="131" rx="3" ry="2.7" fill="#4a3030" stroke="none"/>
  ${head}
 </g>
</g>
<g aria-hidden="true">
 <g transform="translate(49 78) rotate(-12)"><g class="fx fx-food"><path d="M-13 5Q-16-4-7-9l7-1 4-6q7-2 9 4l-1 5 5 1q5 7-3 10l-8-2-5 6q-8 6-14-3" fill="#f5ae60" stroke="#3b2425" stroke-width="2.4"/><circle cx="-7" cy="2" r="2" fill="#a24e35"/><circle cx="-2" cy="-2" r="1.9" fill="#a24e35"/></g></g>
 <path class="fx fx-water" d="M31 88c7 10 13 15 13 22a13 13 0 0 1-26 0c0-7 6-12 13-22z" fill="#6ec7ff" stroke="#d3f0ff" stroke-width="2"/>
 <path class="fx fx-heart" d="M192 69c-22-13-10-29 1-17 10-12 23 3-1 17zM215 44c-11-7-5-15 0-9 6-6 12 2 0 9z" fill="#ff638b" stroke="#ffc2d1" stroke-width="1.4"/>
</g></svg>`;
  };
})();
