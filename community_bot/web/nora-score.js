export function score(context, step, biome, boss) {
  const base = [196,174.61,220][biome] * (boss ? .84 : 1);
  const chord = [0,5,3,7][Math.floor(step/8)%4];
  function note(semitone, length, volume, type) {
    const start=context.currentTime, osc=context.createOscillator(), gain=context.createGain();
    osc.type=type;
    osc.frequency.value=base*2**((chord+semitone)/12);
    gain.gain.setValueAtTime(.0001,start);
    gain.gain.exponentialRampToValueAtTime(volume,start+.025);
    gain.gain.exponentialRampToValueAtTime(.0001,start+length);
    osc.connect(gain).connect(context.destination);
    osc.start(start); osc.stop(start+length);
  }
  if(step%8===0) {note(-12,1.3,.048,'sine');note(7,1.18,.016,'sine');}
  const melody=[12,19,15,22,19,15,10,17];
  if(boss || step%2===0) note(melody[step%8],boss?.18:.52,.024,'triangle');
  if(boss && step%2===0) note(-21,.115,.07,'sine');
}
