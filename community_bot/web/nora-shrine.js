import * as T from '/vendor/three.module.js';

// A suspended basalt shrine, cut from one irregular ring of rock.
export function buildShrine(scene) {
  const root = new T.Group();
  scene.add(root);
  const shapes = [], paints = [];
  function shape(geometry) { shapes.push(geometry); return geometry; }
  function paint(color, glow = false) {
    const m = new T.MeshStandardMaterial({ color, roughness: .66, flatShading: true,
      emissive: glow ? color : 0, emissiveIntensity: glow ? .55 : 0 });
    paints.push(m);
    return m;
  }
  const basalt = paint(0x454161), sandstone = paint(0xc38577), grass = paint(0x478e83);
  const leaves = paint(0xce5785), tips = paint(0xffad81), bark = paint(0x593950);
  const crystal = paint(0x58efe0, true), foam = paint(0xabf9ec, true);
  const stone = shape(new T.DodecahedronGeometry(1, 0));
  const prism = shape(new T.CylinderGeometry(.8, 1, 1, 7));
  const beam = shape(new T.BoxGeometry(1, 1, 1));
  const shard = shape(new T.OctahedronGeometry(1));
  function put(g, m, x, y, z, w, h, d, tilt = 0) {
    const mesh = new T.Mesh(g, m);
    mesh.position.set(x,y,z);
    mesh.scale.set(w,h,d);
    mesh.rotation.z = tilt;
    mesh.castShadow = mesh.receiveShadow = true;
    root.add(mesh);
    return mesh;
  }
  for (let i = 0; i < 13; i++) {
    const a = i * Math.PI * 2 / 13;
    put(stone, basalt, 1.9*Math.cos(a), -.67, 1.34*Math.sin(a), .86, .65 + .22*Math.cos(i*3), .78);
    put(stone, sandstone, 2.03*Math.cos(a), -.34, 1.49*Math.sin(a), .67,.28,.59);
  }
  put(prism, grass,0,-.17,0,2.95,.38,2.15);
  for (let i=0;i<6;i++) put(prism,sandstone,-1.7+i*.62,-.005,.27-Math.sin(i)*.15,.42,.09,.38);
  // Bent trunks and overlapping canopies frame the clearing.
  for (const [x,z,s] of [[-1.78,-.86,1.05],[1.68,-1.04,.71]]) {
    put(prism,bark,x,.61*s,z,.17*s,1.45*s,.2*s,.12);
    put(prism,bark,x+.15,1.03*s,z,.11,.73*s,.12,-.67);
    for(let i=0;i<5;i++){
      const a=i*2.4;
      put(stone,i%3 ? leaves : tips,x+.45*s*Math.cos(a),1.6*s+.17*Math.sin(a),z+.29*s*Math.sin(a),.62*s,.45*s,.52*s);
    }
  }
  for (const x of [-.7,.58]) put(beam,basalt,x,.68,-1.37,.28,1.38,.36,x*.09);
  put(beam,sandstone,-.05,1.45,-1.37,1.87,.29,.45,-.04);
  const rune=put(shard,crystal,-.06,.94,-1.36,.17,.34,.17);
  for(let i=0;i<9;i++){
    const a=i*2.399;
    put(shard,crystal,2.12*Math.cos(a),.13,1.49*Math.sin(a),.11,.22+i%3*.065,.12,.17*Math.cos(a));
  }
  const satellites = [];
  for (const [x,y,z,scale] of [[-3.1,-.8,-1.7,.58],[2.9,-1.4,-1.2,.65],[2.7,.35,-2.9,.45],[-2.8,-1.7,.6,.36]]) {
    const rock = put(stone,basalt,x,y,z,scale,.65*scale,scale);
    satellites.push({rock,y});
  }
  for (let i=0;i<8;i++) {
    const a = i * .73;
    const x = 1.88*Math.cos(a), z = 1.46*Math.sin(a);
    put(shard,i%2 ? leaves : grass,x,-.55,z,.11,.47+(i%3)*.14,.11,.18*Math.cos(a));
  }
  const streams = [];
  for(let i=0;i<4;i++) streams.push(put(beam,i%2 ? crystal : foam,.3+i*.085,-.7,1.65,.085,1.42,.09));
  const pos=new Float32Array(48*3);
  for(let i=0;i<48;i++){
    pos[3*i]=3*Math.sin(i*53); pos[3*i+1]=.15+1.9*(.5+.5*Math.cos(i*9)); pos[3*i+2]=2*Math.cos(i*31);
  }
  const dots=shape(new T.BufferGeometry());
  dots.setAttribute('position',new T.BufferAttribute(pos,3));
  const dustPaint=new T.PointsMaterial({color:0xffe6aa,size:.036,transparent:true,opacity:.8});
  paints.push(dustPaint);
  const dust=new T.Points(dots,dustPaint);
  root.add(dust);
  const palettes=[[0x478e83,0xce5785,0xffad81,0x58efe0],[0x596ea5,0x885ec7,0xf3a4da,0xa9aaff],[0x897358,0xde7139,0xffc553,0xff9760]];
  return {
    palette(i){ const p=palettes[i]; [grass,leaves,tips,crystal].forEach((m,j)=>m.color.set(p[j])); crystal.emissive.set(p[3]); },
    tick(t){
      rune.rotation.y=t;
      rune.position.y=.95+.08*Math.sin(t*2);
      dust.rotation.y=.09*Math.sin(t*.3);
      dust.position.y=.12*Math.sin(t);
      streams.forEach((s,i)=>s.scale.y=1.42+.18*Math.sin(t*4+i));
      satellites.forEach(({rock,y},i)=>{ rock.position.y=y+.13*Math.sin(t*.8+i); rock.rotation.y=t*.13+i; });
    },
    dispose(){shapes.forEach(g=>g.dispose());paints.forEach(m=>m.dispose());}
  };
}
