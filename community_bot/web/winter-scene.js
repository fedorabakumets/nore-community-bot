import * as T from '/vendor/three.module.js';

const colors = [
  [0xffbd67, 0xf68cac, 0x84ead8, 0xfce9bd],
  [0xffcb7e, 0xff9556, 0xffe6a5, 0xfff2ca],
  [0x9eead2, 0xb1a9ff, 0x75d8ff, 0xdafff3],
];

export function createWinterScene(stage, onContextLost) {
  let renderer;
  try {
    renderer = new T.WebGLRenderer({alpha: true, antialias: true, powerPreference: 'low-power'});
  } catch {
    return null;
  }
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.4));
  renderer.toneMapping = T.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.22;
  const {domElement: canvas} = renderer;
  const scene = new T.Scene();
  const camera = new T.OrthographicCamera();
  camera.position.set(5.3, 4.4, 11);
  camera.lookAt(0, 1.78, 0);
  scene.add(new T.HemisphereLight(0xc2ecff, 0x2e5759, 2.25));
  const moon = new T.DirectionalLight(0xa9d8f3, 2.15);
  moon.position.set(-5, 8, -4);
  const lantern = new T.DirectionalLight(0xffcf93, 2.25);
  lantern.position.set(1, 4, 5);
  scene.add(moon, lantern);

  let seed = 187;
  function random() {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 4294967296;
  }

  const surfaces = new Map();
  function surface(color, metalness = 0, roughness = .82) {
    const key = [color, metalness, roughness].join('/');
    if (!surfaces.has(key)) surfaces.set(key, new T.MeshStandardMaterial({color, metalness, roughness, flatShading:true}));
    return surfaces.get(key);
  }
  function mesh(parent, geometry, material, x, y, z) {
    const part = new T.Mesh(geometry, material);
    part.position.set(x, y, z);
    parent.add(part);
    return part;
  }
  function group(parent, x, y, z) {
    const result = new T.Group();
    result.position.set(x, y, z);
    parent.add(result);
    return result;
  }

  const unitCube = new T.BoxGeometry(1, 1, 1);
  const ball = new T.IcosahedronGeometry(1, 1);
  function box(parent, material, x, y, z, width, height, depth) {
    const part = mesh(parent, unitCube, material, x, y, z);
    part.scale.set(width, height, depth);
    return part;
  }

  const snow = surface(0xcce6eb);
  const ice = surface(0x5d9fae, .18, .43);
  const earth = surface(0x234c53, .12, .68);
  const brass = surface(0xe9ad57, .55, .31);
  const red = surface(0xb52e53, .18, .46);
  const jade = surface(0x157b72, .16, .56);
  const warm = new T.MeshBasicMaterial({color:0xffce76});
  const pink = new T.MeshBasicMaterial({color:0xffa5be});

  const island = group(scene, 0, 0, 0);
  island.scale.set(1.2, 1, .86);
  mesh(island, new T.CylinderGeometry(3.24, 2.93, .36, 14), earth, 0, -.3, 0);
  mesh(island, new T.CylinderGeometry(3.32, 3.24, .12, 14), ice, 0, -.08, 0);
  mesh(island, new T.CylinderGeometry(3.39, 3.32, .14, 14), snow, 0, .04, 0);

  // Jagged tips and a separate snow band give each tier its own silhouette.
  function branchTier(parent, y, radius, height, shade, rotation, snowy) {
    const count = 14;
    const vertices = [];
    const top = new T.Vector3(0, height, 0);
    const edge = Array.from({length:count}, (_, index) => {
      const angle = index * 2 * Math.PI / count + rotation;
      const width = radius * (index % 2 ? .84 : 1) * (.95 + random() * .12);
      return new T.Vector3(Math.cos(angle) * width, random() * .15 * height, Math.sin(angle) * width);
    });
    const snowVertices = [];
    const underside = new T.Vector3(0, .03, 0);
    for (let index = 0; index < count; index++) {
      const a = edge[index], b = edge[(index + 1) % count];
      vertices.push(...top, ...b, ...a, ...underside, ...a, ...b);
      const lowerA = top.clone().lerp(a, .71 + .21 * random()).multiplyScalar(1.014);
      const lowerB = top.clone().lerp(b, .73 + .23 * random()).multiplyScalar(1.014);
      snowVertices.push(0, height * 1.025, 0, ...lowerB, ...lowerA);
    }
    function faceted(points, material) {
      const geometry = new T.BufferGeometry();
      geometry.setAttribute('position', new T.Float32BufferAttribute(points, 3));
      geometry.computeVertexNormals();
      mesh(parent, geometry, material, 0, y, 0);
    }
    faceted(vertices, shade);
    if (snowy) faceted(snowVertices, snow);
  }

  const pine = surface(0x126359);
  const pineLight = surface(0x207968);
  function littlePine(x, z, scale) {
    const spruce = group(scene, x, .1, z);
    spruce.scale.setScalar(scale);
    mesh(spruce, new T.CylinderGeometry(.07, .11, .65, 7), surface(0x64433a), 0, .33, 0);
    branchTier(spruce, .32, .61, .99, pine, .05, false);
    branchTier(spruce, .78, .45, .85, pine, .2, true);
    branchTier(spruce, 1.22, .29, .71, pineLight, .35, true);
  }
  littlePine(-2.7, -.8, .86);
  littlePine(-1.85, -1.7, 1.02);
  littlePine(1.34, -1.77, .8);
  littlePine(2.95, -1.07, .87);

  const tree = group(scene, -.35, .15, -.03);
  mesh(tree, new T.CylinderGeometry(.16, .24, 1.30, 9), surface(0x7e4b3b), 0, .62, 0);
  const tiers = [
    [.62, 1.43, 1.29, pine],
    [1.35, 1.24, 1.22, pineLight],
    [2.03, .95, 1.07, pine],
    [2.64, .7, .96, pineLight],
    [3.16, .44, .86, pine],
  ];
  const lampMaterials = colors[0].map(color => new T.MeshBasicMaterial({color}));
  const glow = buildGlow();
  const lamps = [];
  tiers.forEach(([height, radius, length, material], tier) => {
    branchTier(tree, height, radius, length, material, tier * .21, tier > 0);
    const curve = new T.CatmullRomCurve3(Array.from({length:45}, (_, index) => {
      const progress = index / 44;
      const angle = tier * 1.1 + progress * 2 * Math.PI;
      const width = radius * (1 - .22 * progress) + .025;
      return new T.Vector3(Math.cos(angle) * width, height + .10 + progress * .29, Math.sin(angle) * width);
    }));
    mesh(tree, new T.TubeGeometry(curve, 44, .016, 4), brass, 0, 0, 0);
    const bulbs = Math.round(6 + radius * 6);
    for (let index = 0; index < bulbs; index++) {
      const position = curve.getPoint((index + .32) / bulbs);
      const type = (index + tier) % lampMaterials.length;
      mesh(tree, ball, lampMaterials[type], position.x, position.y - .017, position.z).scale.set(.055, .073, .055);
      const halo = new T.Sprite(new T.SpriteMaterial({
        map: glow, color: colors[0][type], transparent: true, opacity: .42, depthWrite: false,
        blending: T.AdditiveBlending,
      }));
      halo.position.copy(position);
      halo.scale.setScalar(.41);
      tree.add(halo);
      lamps.push({halo, type});
    }
    for (let index = 0; index < 4; index++) {
      const angle = index * 1.57 + tier * .73;
      const width = radius * .75;
      const bauble = mesh(tree, ball, index % 3 === 0 ? red : index % 3 === 1 ? brass : jade,
        Math.cos(angle) * width, height + .18, Math.sin(angle) * width);
      bauble.scale.setScalar(.09 + random() * .04);
    }
  });

  const starShape = new T.Shape();
  for (let index = 0; index < 10; index++) {
    const angle = Math.PI / 2 + index * Math.PI / 5, radius = index % 2 ? .14 : .33;
    const x = Math.cos(angle) * radius, y = Math.sin(angle) * radius;
    if (index) starShape.lineTo(x, y); else starShape.moveTo(x, y);
  }
  starShape.closePath();
  const star = mesh(tree, new T.ExtrudeGeometry(starShape, {
    depth:.085, bevelThickness:.025, bevelSize:.022, bevelSegments:1, steps:1,
  }), brass, 0, 4.08, 0);
  star.rotation.y = .32;
  const starGlow = new T.Sprite(new T.SpriteMaterial({
    map:glow, color:0xffd98b, opacity:.62, transparent:true, depthWrite:false, blending:T.AdditiveBlending,
  }));
  starGlow.position.set(0, 4.09, .07);
  starGlow.scale.setScalar(1.22);
  tree.add(starGlow);

  const cabin = group(scene, 2.04, .11, -.30);
  cabin.rotation.y = -.1;
  const wood = surface(0x713b30);
  const logs = surface(0x92503b);
  const roof = surface(0x3e535e);
  box(cabin, wood, 0, .51, 0, 1.34, 1.02, 1.02);
  for (let index = 0; index < 5; index++) {
    box(cabin, logs, 0, .15 + .19 * index, .51, 1.36, .07, .055);
    box(cabin, logs, .67, .15 + .19 * index, 0, .055, .07, 1.04);
  }
  const gable = mesh(cabin, new T.CylinderGeometry(.88, .88, 1.05, 3), wood, 0, .64, 0);
  gable.rotation.x = Math.PI / 2;
  for (const side of [-1, 1]) {
    box(cabin, roof, side * .34, 1.21, 0, .98, .14, 1.24).rotation.z = -side * .58;
    box(cabin, snow, side * .37, 1.29, 0, .99, .095, 1.23).rotation.z = -side * .58;
  }
  box(cabin, wood, .44, 1.5, -.24, .23, .64, .20);
  box(cabin, snow, .44, 1.83, -.24, .28, .09, .25);
  box(cabin, surface(0x42272c), -.38, .34, .54, .30, .64, .09);
  box(cabin, warm, .27, .55, .564, .38, .35, .008);
  box(cabin, warm, .694, .55, .04, .01, .34, .35);
  box(cabin, wood, .27, .55, .58, .035, .36, .025);
  box(cabin, wood, .27, .55, .58, .38, .034, .025);
  const windowGlow = new T.Sprite(new T.SpriteMaterial({
    map:glow, color:0xff9a40, opacity:.54, transparent:true, depthWrite:false, blending:T.AdditiveBlending,
  }));
  windowGlow.position.set(.27, .56, .60);
  windowGlow.scale.setScalar(1.21);
  cabin.add(windowGlow);

  function present(x, z, size, rotation, paper, ribbon) {
    const base = group(scene, x, .14, z);
    base.rotation.y = rotation;
    box(base, paper, 0, size * .31, 0, size, size * .62, size * .84);
    box(base, ribbon, 0, size * .31, 0, size * .15, size * .64, size * .86);
    box(base, ribbon, 0, size * .31, 0, size * 1.02, size * .64, size * .14);
    const lid = group(base, 0, size * .66, 0);
    box(lid, paper, 0, 0, 0, size * 1.05, size * .16, size * .89);
    box(lid, ribbon, 0, .013, 0, size * .15, size * .18, size * .91);
    box(lid, ribbon, 0, .013, 0, size * 1.07, size * .18, size * .14);
    const bow = new T.TorusGeometry(size * .13, size * .033, 5, 12);
    for (const side of [-1, 1]) {
      const loop = mesh(lid, bow, ribbon, side * size * .111, size * .13, 0);
      loop.rotation.set(.38, side * .3, side * .32);
      loop.scale.y = .63;
    }
    return {base, lid, size};
  }
  const gift = present(1.15, 1.06, .83, .38, red, brass);
  present(.83, 1.63, .52, -.22, jade, brass);
  present(.1, 1.69, .49, .46, brass, red);
  present(-.51, 1.39, .42, .2, red, snow);
  const giftGlow = new T.Sprite(new T.SpriteMaterial({
    map:glow, color:0xffcd78, opacity:0, transparent:true, depthWrite:false, blending:T.AdditiveBlending,
  }));
  giftGlow.position.set(0, .8, .1);
  giftGlow.scale.setScalar(1.57);
  gift.base.add(giftGlow);

  const globe = group(scene, -1.76, .10, 1.16);
  mesh(globe, new T.CylinderGeometry(.46, .52, .19, 12), surface(0x5c3d55, .25, .55), 0, .1, 0);
  mesh(globe, new T.CylinderGeometry(.46, .47, .045, 12), brass, 0, .21, 0);
  const globeTop = group(globe, 0, .23, 0);
  mesh(globeTop, new T.CylinderGeometry(.405, .415, .10, 12), snow, 0, .04, 0);
  const doll = group(globeTop, 0, .11, 0);
  mesh(doll, ball, snow, 0, .15, 0).scale.setScalar(.185);
  mesh(doll, ball, snow, 0, .38, 0).scale.setScalar(.126);
  mesh(doll, new T.CylinderGeometry(.088, .090, .11, 12), red, 0, .51, 0);
  mesh(doll, new T.CylinderGeometry(.128, .128, .026, 12), red, 0, .459, 0);
  mesh(doll, new T.TorusGeometry(.129, .027, 7, 15), red, 0, .27, 0).rotation.x = Math.PI / 2;
  const glass = mesh(globeTop, new T.SphereGeometry(.47, 24, 14), new T.MeshPhysicalMaterial({
    color:0x83d6e6, metalness:.1, roughness:.11, clearcoat:1, transparent:true, opacity:.27, depthWrite:false,
  }), 0, .41, 0);
  glass.renderOrder = 2;
  mesh(globeTop, ball, new T.MeshBasicMaterial({color:0xcdeeff, transparent:true, opacity:.58}), -.23, .68, .29).scale.set(.044, .12, .02);
  const globeFlakes = [];
  for (let index = 0; index < 22; index++) {
    const phase = random() * 6.28, radius = random() * .32;
    const flake = mesh(globeTop, ball, snow, Math.cos(phase) * radius, .19 + random() * .48, Math.sin(phase) * radius);
    flake.scale.setScalar(.011 + random() * .014);
    globeFlakes.push({flake, phase, radius, y:flake.position.y});
  }

  const oilLamps = [[-2.39, 1.9], [2.57, 1.02]];
  for (const [x, z] of oilLamps) {
    const pole = group(scene, x, .1, z);
    box(pole, earth, 0, .30, 0, .055, .6, .055);
    box(pole, earth, 0, .57, 0, .23, .05, .23);
    box(pole, warm, 0, .72, 0, .15, .235, .15);
    mesh(pole, new T.ConeGeometry(.18, .14, 4), earth, 0, .9, 0).rotation.y = .78;
    const halo = new T.Sprite(new T.SpriteMaterial({map:glow, color:0xffb75e, opacity:.70,
      transparent:true, depthWrite:false, blending:T.AdditiveBlending}));
    halo.position.set(0, .73, .02);
    halo.scale.setScalar(.88);
    pole.add(halo);
  }

  const fallCount = 105, snowfallPositions = new Float32Array(fallCount * 3);
  const fall = Array.from({length:fallCount}, () => ({
    x: (random() - .5) * 17, y: random() * 6, z: (random() - .5) * 8, speed: .3 + random() * .58,
  }));
  const snowfall = new T.BufferGeometry();
  snowfall.setAttribute('position', new T.BufferAttribute(snowfallPositions, 3));
  const flakes = new T.Points(snowfall, new T.PointsMaterial({
    color:0xcef3f2, map:glow, size:.109, opacity:.79, transparent:true, depthWrite:false,
  }));
  flakes.frustumCulled = false;
  scene.add(flakes);

  const giftSparkles = group(gift.base, 0, 0, 0);
  for (let index = 0; index < 8; index++) {
    const spark = mesh(giftSparkles, ball, index % 2 ? warm : pink, 0, 0, 0);
    spark.scale.set(.055, .10, .025);
  }

  const markers = [
    [stage.querySelector('[data-winter-action="star"]'), new T.Vector3(-.35, 4.24, -.03), 24, 1],
    [stage.querySelector('[data-winter-action="snow"]'), new T.Vector3(-1.76, .74, 1.16), -17, 3],
    [stage.querySelector('[data-winter-action="gift"]'), new T.Vector3(1.15, .73, 1.06), 21, -1],
  ];
  let state = {palette:0, aurora:false, gift:false, snowUntil:0};
  let visible = false, reduced = false, frame = null, previous = 0, destroyed = false;

  function sizeScene() {
    const width = stage.clientWidth, height = stage.clientHeight;
    if (!width || !height) return;
    const halfHeight = 2.93;
    camera.left = -halfHeight * width / height;
    camera.right = -camera.left;
    camera.top = halfHeight;
    camera.bottom = -halfHeight;
    camera.near = .1;
    camera.far = 50;
    camera.updateProjectionMatrix();
    camera.updateMatrixWorld();
    renderer.setSize(width, height, false);
    for (const [element, worldPosition, dx, dy] of markers) {
      const screen = worldPosition.clone().project(camera);
      const x = Math.max(22, Math.min(width - 22, (screen.x + 1) / 2 * width + dx));
      const y = Math.max(22, Math.min(height - 22, (1 - screen.y) / 2 * height + dy));
      element.style.setProperty('--x', (x / width * 100) + '%');
      element.style.setProperty('--y', (y / height * 100) + '%');
    }
    if (visible) draw(performance.now());
  }

  function draw(now) {
    const t = reduced ? 0 : now / 1000;
    const shaking = state.snowUntil > now;
    const delta = reduced || !previous ? 0 : Math.min((now - previous) / 1000, .065);
    previous = now;
    for (let index = 0; index < fallCount; index++) {
      const flake = fall[index], offset = index * 3;
      flake.y -= delta * flake.speed * (shaking ? 2.25 : 1);
      if (flake.y < -.45) flake.y += 6;
      snowfallPositions[offset] = flake.x + Math.sin(t * .66 + index) * .30;
      snowfallPositions[offset + 1] = flake.y;
      snowfallPositions[offset + 2] = flake.z;
    }
    snowfall.attributes.position.needsUpdate = true;
    globeTop.rotation.z = shaking && !reduced ? .18 * Math.sin(t * 27) * Math.min(1, (state.snowUntil - now) / 730) : 0;
    for (const {flake, phase, radius, y} of globeFlakes) {
      const turn = phase + t * (shaking ? 3.3 : .28) + (shaking && reduced ? 2.4 : 0);
      flake.position.set(Math.cos(turn) * radius, y + .095 * Math.sin(turn * 2), Math.sin(turn) * radius);
    }
    gift.lid.position.y = gift.size * .66 + (state.gift ? .40 + Math.sin(t * 3) * .055 : 0);
    gift.lid.position.x = state.gift ? .15 : 0;
    gift.lid.rotation.z = state.gift ? -.36 : 0;
    giftGlow.material.opacity = state.gift ? .94 : 0;
    giftSparkles.visible = state.gift;
    if (state.gift) giftSparkles.children.forEach((spark, index) => {
      const angle = index * Math.PI / 4 + t * .85;
      spark.position.set(Math.cos(angle) * .42, .84 + .28 * Math.sin(index * 3 + t * 2), Math.sin(angle) * .38);
    });
    star.rotation.y = .30 + (state.aurora ? Math.sin(t * 2) * .36 : Math.sin(t * .46) * .11);
    starGlow.material.opacity = state.aurora ? .95 : .55;
    starGlow.scale.setScalar(state.aurora ? 1.75 + Math.sin(t * 2) * .18 : 1.23);
    for (const [index, {halo}] of lamps.entries()) {
      halo.material.opacity = .37 + Math.sin(t * (state.palette === 2 ? 2.7 : 1.6) + index * .95) * .18;
    }
    renderer.render(scene, camera);
  }

  function tick(now) {
    frame = requestAnimationFrame(tick);
    if (now - previous >= 31) draw(now);
  }

  const resize = new ResizeObserver(sizeScene);
  resize.observe(stage);
  canvas.setAttribute('aria-hidden', 'true');
  canvas.addEventListener('webglcontextlost', onContextLost);
  stage.querySelector('.winter-render').append(canvas);
  sizeScene();
  draw(performance.now());
  stage.classList.add('winter-rendered');

  function destroy() {
    if (destroyed) return;
    destroyed = true;
    cancelAnimationFrame(frame);
    resize.disconnect();
    canvas.removeEventListener('webglcontextlost', onContextLost);
    canvas.remove();
    stage.classList.remove('winter-rendered');
    for (const [element] of markers) {
      element.style.removeProperty('--x');
      element.style.removeProperty('--y');
    }
    const resources = new Set([glow]);
    scene.traverse(object => {
      if (object.geometry) resources.add(object.geometry);
      if (object.material) resources.add(object.material);
    });
    for (const resource of resources) resource.dispose();
    renderer.dispose();
    renderer.forceContextLoss();
  }

  return {
    update(next) {
      if (next.palette !== state.palette) {
        const palette = colors[next.palette];
        lampMaterials.forEach((material, index) => material.color.setHex(palette[index]));
        for (const {halo, type} of lamps) halo.material.color.setHex(palette[type]);
      }
      state = next;
      if (visible && reduced) draw(performance.now());
    },
    setVisible(next, still) {
      if (visible === next && reduced === still) return;
      visible = next;
      reduced = still;
      cancelAnimationFrame(frame);
      previous = 0;
      if (visible) {
        sizeScene();
        if (!reduced) frame = requestAnimationFrame(tick);
      }
    },
    destroy,
  };
}

function buildGlow() {
  const source = document.createElement('canvas');
  source.width = source.height = 64;
  const context = source.getContext('2d');
  const light = context.createRadialGradient(32, 32, 0, 32, 32, 32);
  light.addColorStop(0, '#ffffffe8');
  light.addColorStop(.22, '#ffffffaa');
  light.addColorStop(.44, '#ffffff30');
  light.addColorStop(1, '#ffffff00');
  context.fillStyle = light;
  context.fillRect(0, 0, 64, 64);
  const texture = new T.CanvasTexture(source);
  texture.colorSpace = T.SRGBColorSpace;
  return texture;
}
