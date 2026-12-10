import { buildShrine } from './nora-shrine.js?v=3';
import * as T from '/vendor/three.module.js';

export function makeArena(host) {
  const renderer = new T.WebGLRenderer({ alpha: true, antialias: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.65));
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = T.PCFShadowMap;
  renderer.toneMapping = T.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.35;
  host.append(renderer.domElement);
  const scene = new T.Scene();
  const camera = new T.OrthographicCamera();
  camera.position.set(4.5, 5.3, 10);
  camera.lookAt(0, .55, 0);
  scene.add(new T.HemisphereLight(0xffefd7, 0x876b9b, 2));
  const sun = new T.DirectionalLight(0xffe6bc, 3.2);
  sun.position.set(-3, 7, 4);
  sun.castShadow = true;
  sun.shadow.mapSize.set(1024, 1024);
  sun.shadow.normalBias = .025;
  scene.add(sun);
  const rim = new T.DirectionalLight(0xff8984, 2.4);
  rim.position.set(2, 2, -4);
  scene.add(rim);

  const cube = new T.BoxGeometry(1, 1, 1);
  const ball = new T.SphereGeometry(.5, 20, 14);
  const materials = new Map();
  function part(parent, color, x, y, z, width, height, depth, geometry = cube) {
    if (!materials.has(color)) materials.set(color, new T.MeshStandardMaterial({ color, roughness: .36 }));
    const mesh = new T.Mesh(geometry, materials.get(color));
    mesh.position.set(x, y, z);
    mesh.scale.set(width, height, depth);
    mesh.castShadow = mesh.receiveShadow = true;
    parent.add(mesh);
    return mesh;
  }

  const shrine = buildShrine(scene);
  for (const [x, z, size, color] of [
    [-2, -1.2, 1.5, 0xe95970], [-1.4, -1.42, .75, 0xff9073],
    [1.95, -1.35, 1.25, 0x9670cb], [2, 1.23, .7, 0xff916f],
    [-2.13, 1.25, .6, 0xffbb60], [.15, -1.5, .72, 0xe97697],
  ]) {
    part(scene, 0xffdcaf, x, size * .2, z, .18, size * .48, .18);
    part(scene, color, x, size * .5, z, size * .65, size * .42, size * .64, ball);
    part(scene, 0xffe3c9, x + size * .12, size * .62, z + .08, .11, .065, .11, ball);
  }
  for (const [index, [x, z]] of [[-2.2,-.55],[-1.2,1.45],[-.65,-1.45],[.8,1.48],[1.38,-1.3],[2.25,.78],[.95,-1.55]].entries()) {
    const crystal = part(scene, index % 2 ? 0xf3ad5c : 0x58cbc0, x, .13, z, .18, .32, .18);
    crystal.rotation.set(.16, .6, .22);
  }

  const hero = new T.Group();
  scene.add(hero);
  hero.position.set(-1.12, 0, .48);
  part(hero, 0xcd4b61, 0, .33, 0, .54, .52, .45, ball);
  part(hero, 0xffbb82, 0, .73, 0, .64, .61, .56, ball);
  for (const side of [-1, 1]) {
    const ear = part(hero, 0xe77c59, side * .25, 1.01, -.02, .21, .5, .2, ball);
    ear.rotation.z = side * -.25;
    part(hero, 0x402c3d, side * .12, .77, .25, .064, .092, .053, ball);
    part(hero, 0x824463, side * .17, .08, .07, .19, .16, .28, ball);
  }
  const wand = new T.Group();
  wand.position.set(.35, .43, .16);
  wand.rotation.z = -.48;
  hero.add(wand);
  part(wand, 0x725072, 0, .13, 0, .1, .49, .1);
  const gem = part(wand, 0xfcc264, 0, .42, 0, .24, .24, .24);
  gem.rotation.z = Math.PI / 4;

  const enemy = new T.Group();
  enemy.position.set(.91, 0, -.22);
  scene.add(enemy);
  const body = part(enemy, 0x55c5ae, 0, .49, 0, 1.36, 1.03, 1.08, ball);
  const shell = body.material = body.material.clone();
  const facets = new T.OctahedronGeometry(1);
  const crests = new T.Group();
  const wings = new T.Group();
  enemy.add(crests,wings);
  for (const side of [-1,1]) {
    part(crests,0xffbb65,side*.44,.92,-.05,.17,.45,.2,facets).rotation.z = -side*.36;
    part(wings,0xa899db,side*.73,.62,-.13,.37,.15,.28,facets).rotation.z = side*.36;
    part(crests,0x80688e,side*.58,.43,.01,.25,.28,.32,facets);
  }
  const mantle = part(hero,0x444580,0,.37,-.24,.54,.52,.11);
  mantle.rotation.x = -.24;
  for (const side of [-1, 1]) {
    part(enemy, 0x382a43, side * .23, .55, .46, .098, .13, .07, ball);
    part(enemy, 0xffabac, side * .35, .4, .44, .17, .09, .07, ball);
  }
  const crown = part(enemy, 0xffc460, 0, 1.05, 0, .36, .29, .36);
  crown.rotation.y = Math.PI / 4;
  const sparks = Array.from({ length: 10 }, () => part(scene, 0xffde81, 0, 0, 0, .08, .08, .08));
  const arcGeometry = new T.TorusGeometry(.8,.046,6,36,Math.PI*1.6);
  const arcMaterial = new T.MeshBasicMaterial({color:0xffe5b3,transparent:true});
  const arc = new T.Mesh(arcGeometry,arcMaterial);
  arc.position.set(.56,.68,.2);
  scene.add(arc);
  const ringGeometry = new T.RingGeometry(.65,.69,64);
  const ringMaterial = new T.MeshBasicMaterial({ color:0xff9a76,transparent:true,side:T.DoubleSide,depthWrite:false });
  const ring = new T.Mesh(ringGeometry,ringMaterial);
  ring.rotation.x = -Math.PI/2;
  ring.position.set(.91,.065,-.22);
  scene.add(ring);
  let cue = '';
  let impactKind = '';
  let impact = -Infinity;
  let frame;
  let boss = false;
  function draw(now) {
    const t = now / 1000;
    shrine.tick(t);
    const age = (now - impact) / 370;
    const recoil = Math.max(0, 1 - age);
    ring.visible = Boolean(cue);
    if (ring.visible) {
      ringMaterial.color.set(cue === 'parry' ? 0x9dffe2 : 0xff9a76);
      ringMaterial.opacity = .64 + .24*Math.sin(t*12);
      ring.scale.setScalar(1.16+.1*Math.sin(t*7));
    }
    arc.visible = age < 1 && impactKind !== 'auto';
    if (arc.visible) {
      arc.rotation.set(.4,.55,age*4);
      arc.scale.setScalar((.52+age*.65) * (impactKind === 'skill' ? 2.6 : 1));
      arcMaterial.opacity = recoil;
    }
    const scale = boss ? 1.38 : 1;
    enemy.rotation.z = cue === 'windup' ? -.17 : recoil*.13;
    enemy.scale.set(scale * (1 + recoil * .13), scale * (1 + .035 * Math.sin(t * 3) - recoil * .18), scale);
    hero.position.x = -1.12 + recoil * .42;
    wand.rotation.z = -.48 - recoil * 1.2;
    sparks.forEach((spark, i) => {
      spark.visible = age >= 0 && age < 1;
      if (!spark.visible) return;
      const angle = i * Math.PI * .2;
      spark.position.set(.91 + Math.cos(angle) * age * 1.5, .55 + Math.sin(age * Math.PI) * (.8 + i % 3 * .2), -.22 + Math.sin(angle) * age * 1.25);
      spark.rotation.set(age * 5, i, age * 6);
    });
    renderer.render(scene, camera);
    frame = requestAnimationFrame(draw);
  }
  const resize = new ResizeObserver(() => {
    const { clientWidth: w, clientHeight: h } = host;
    if (!w || !h) return;
    const width = Math.max(5.85, 5.6 * w / h);
    const height = width * h / w;
    Object.assign(camera, { left: -width / 2, right: width / 2, top: height / 2, bottom: -height / 2, near: .1, far: 100 });
    camera.updateProjectionMatrix();
    renderer.setSize(w, h);
  });
  resize.observe(host);
  frame = requestAnimationFrame(draw);
  return {
    hit(kind) {
      impact = performance.now();
      impactKind = kind;
      arcMaterial.color.set(kind === 'skill' ? 0x92ffff : kind === 'critical' ? 0xff9572 : 0xffe5b3);
    },
    cue(value) { cue = value; },
    wave(number, weapon) {
      shrine.palette(Math.floor((number-1)/5)%3);
      boss = number % 5 === 0;
      crests.visible = boss || Math.floor((number-1)/5)%3 === 2;
      wings.visible = boss || Math.floor((number-1)/5)%3 === 1;
      crown.visible = boss;
      shell.color.set(boss ? 0xbc72cb : [0x55c5ae, 0x83bce3, 0xf18890][Math.floor((number - 1) / 5) % 3]);
      gem.material = materials.get([0xfcc264, 0x58cbc0, 0x9670cb][Math.floor((weapon - 1) / 3) % 3]);
    },
    dispose() {
      cancelAnimationFrame(frame);
      resize.disconnect();
      shrine.dispose();
      arcMaterial.dispose();
      arcGeometry.dispose();
      ringGeometry.dispose();
      ringMaterial.dispose();
      facets.dispose();
      cube.dispose();
      ball.dispose();
      shell.dispose();
      materials.forEach(material => material.dispose());
      sun.shadow.dispose();
      renderer.dispose();
      renderer.domElement.remove();
    },
  };
}
