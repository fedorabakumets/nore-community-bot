const modes = [
  { root: 48, chords: [[0,7,12,16,23],[-4,3,7,12,19],[-7,0,5,9,16],[-2,5,12,15,21]], tune: [24,23,19,16,21,19,16,14] },
  { root: 45, chords: [[0,7,12,15,19],[-4,3,8,12,15],[-7,0,5,9,12],[-2,5,10,14,17]], tune: [24,26,22,19,27,24,17,15] },
  { root: 43, chords: [[0,7,12,15,22],[3,10,15,19,24],[-4,3,8,12,15],[-2,5,10,14,17]], tune: [27,24,22,19,24,20,17,15] },
];

export function score(context, output, step, biome, boss) {
  const {root, chords, tune} = modes[biome];
  const measure = Math.floor(step / 16);
  const position = step % 16;
  const chord = chords[measure % chords.length];
  const transpose = boss ? -2 : 0;
  function note(interval, duration, volume, type, attack, pan = 0) {
    const start = context.currentTime;
    const voice = context.createOscillator();
    const envelope = context.createGain();
    const stereo = context.createStereoPanner();
    stereo.pan.value = pan;
    voice.type = type;
    voice.frequency.value = 440 * 2 ** ((root + transpose + interval - 69) / 12);
    envelope.gain.setValueAtTime(.0001,start);
    envelope.gain.exponentialRampToValueAtTime(volume,start+attack);
    envelope.gain.exponentialRampToValueAtTime(.0001,start+duration);
    voice.connect(envelope).connect(stereo).connect(output);
    voice.start(start);
    voice.stop(start+duration);
  }
  if (position === 0) {
    chord.slice(1).forEach((interval,i)=>note(interval,3.8,.019,'sine',.65,(i-1.5)*.34));
    note(chord[0]-12,2.1,.068,'triangle',.13);
  }
  if (position === 8) note(chord[0]-5,1.65,.037,'sine',.09);
  if ([0,3,7,10,14].includes(position)) {
    const interval = chord[Math.floor(position/3)%chord.length]+12;
    note(interval,.88,.036,'sine',.012,-.32);
    note(interval+12,.32,.01,'triangle',.009,.35);
  }
  if ((measure % 4 === 1 || boss) && [2,6,12].includes(position)) {
    note(tune[(measure+position)%tune.length],.7,.025,'sine',.035,.25);
  }
  if (boss && [0,4,8,11,14].includes(position)) note(-19,.24,.082,'sine',.009);
}
