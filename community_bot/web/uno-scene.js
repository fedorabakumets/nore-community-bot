import * as THREE from "/vendor/three.module.js";

const palette = {rose: "#b53b63", amber: "#a96324", mint: "#28765e", iris: "#6654a6"};
const symbols = {skip: "⊘", reverse: "⇄", wild: "✦"};
export function makeTable(host) {
  const renderer = new THREE.WebGLRenderer({alpha: true, antialias: true, powerPreference: "low-power"});
  renderer.setPixelRatio(Math.min(devicePixelRatio, 1.65));
  renderer.setClearColor(0, 0);
  host.prepend(renderer.domElement);
  const scene = new THREE.Scene();
  const camera = new THREE.OrthographicCamera(-5, 5, 3.2, -3.2, 0.1, 50);
  camera.position.set(0, 8.5, 9.5);
  camera.lookAt(0, 0, 0);
  scene.add(new THREE.HemisphereLight(0xffdfce, 0x392745, 2.5));
  const lamp = new THREE.DirectionalLight(0xffca93, 2.25);
  lamp.position.set(-4, 6, 2);
  scene.add(lamp);

  function disc(radius, depth, color, y, zs) {
    const mesh = new THREE.Mesh(
      new THREE.CylinderGeometry(radius, radius, depth, 64),
      new THREE.MeshStandardMaterial({color, roughness: 0.86}),
    );
    mesh.position.y = y;
    mesh.scale.z = zs;
    scene.add(mesh);
    return mesh;
  }
  disc(4.4, 0.25, 0x522d36, -0.32, 0.66);
  disc(4.35, 0.075, 0xbb7556, -0.17, 0.66);
  disc(4.23, 0.065, 0x322339, -0.11, 0.65);
  disc(4.02, 0.016, 0x413049, -0.072, 0.647);
  const ring = new THREE.Mesh(
    new THREE.RingGeometry(3.88, 3.895, 72),
    new THREE.MeshBasicMaterial({color: 0x8e6879, transparent: true, opacity: 0.7}),
  );
  ring.rotation.x = -Math.PI / 2;
  ring.scale.y = 0.645;
  ring.position.y = -0.06;
  scene.add(ring);

  const textures = new Map();
  function texture(card) {
    const key = card ? card.color + card.value : "back";
    if (textures.has(key)) return textures.get(key);
    const canvas = document.createElement("canvas");
    canvas.width = 128;
    canvas.height = 192;
    const ctx = canvas.getContext("2d");
    ctx.beginPath();
    ctx.roundRect(2, 2, 124, 188, 12);
    ctx.fillStyle = palette[card?.color] || "#2b2239";
    ctx.fill();
    ctx.strokeStyle = "#ffdec9";
    ctx.lineWidth = 3;
    ctx.stroke();
    ctx.save();
    ctx.translate(64, 96);
    ctx.rotate(0.35);
    ctx.beginPath();
    ctx.ellipse(0, 0, 36, 61, 0, 0, Math.PI * 2);
    ctx.fillStyle = "#fff1d922";
    ctx.fill();
    ctx.restore();
    ctx.fillStyle = "#fff3db";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.font = "bold 62px system-ui";
    ctx.fillText(card ? symbols[card.value] || card.value : "✦", 64, 97);
    const map = new THREE.CanvasTexture(canvas);
    map.colorSpace = THREE.SRGBColorSpace;
    textures.set(key, map);
    return map;
  }

  const plane = new THREE.PlaneGeometry(0.86, 1.29);
  function cardMesh(x, y, z, angle) {
    const mesh = new THREE.Mesh(
      plane, new THREE.MeshBasicMaterial({map: texture(null), transparent: true, alphaTest: 0.05, side: THREE.DoubleSide}),
    );
    mesh.rotation.x = -Math.PI / 2;
    mesh.rotation.z = angle;
    mesh.position.set(x, y, z);
    scene.add(mesh);
    return mesh;
  }
  for (let i = 0; i < 4; i++) cardMesh(-0.74, 0.04 + i * 0.017, 0.1 + i * 0.015, 0.14);
  const discard = cardMesh(0.73, 0.055, 0.08, -0.15);
  const flight = cardMesh(0, 0, 0, 0);
  const backCards = Array.from({length: 9}, () => cardMesh(0, 0, 0, 0));
  const marker = new THREE.Mesh(new THREE.RingGeometry(0.19, 0.23, 28), new THREE.MeshBasicMaterial({color: 0xffc39b}));
  marker.rotation.x = -Math.PI / 2;
  scene.add(marker);
  let frame = 0;
  let motion;
  let revision = -1;
  let currentTop;
  const reduced = matchMedia("(prefers-reduced-motion: reduce)").matches;
  const positions = [[0, 2.0], [-2.7, -0.25], [0, -1.83], [2.7, -0.25]];

  function relative(index, room) {
    const offset = (index - room.own + room.seats.length) % room.seats.length;
    return room.seats.length === 2 && offset === 1 ? 2 : offset;
  }

  function paint() {
    renderer.render(scene, camera);
  }

  function animate(now) {
    frame = 0;
    const t = Math.min((now - motion.started) / 420, 1);
    const eased = 1 - (1 - t) ** 2;
    flight.position.lerpVectors(motion.from, motion.to, eased);
    flight.position.y += Math.sin(t * Math.PI) * 0.85;
    flight.rotation.z = (1 - t) * 0.9 - 0.15;
    if (t < 1) frame = requestAnimationFrame(animate);
    else {
      flight.visible = false;
      discard.visible = Boolean(currentTop);
      discard.material.map = texture(currentTop);
    }
    paint();
  }

  function resize() {
    const {clientWidth: width, clientHeight: height} = host;
    if (!width || !height) return;
    const vertical = Math.max(2.35, 4.65 * height / width);
    camera.top = vertical;
    camera.bottom = -vertical;
    camera.right = vertical * width / height;
    camera.left = -camera.right;
    camera.updateProjectionMatrix();
    renderer.setSize(width, height, false);
    paint();
  }

  function update(room) {
    const animateMove = revision >= 0 && room.revision !== revision && room.move && !reduced;
    revision = room.revision;
    flight.visible = false;
    const previousTop = currentTop;
    currentTop = room.top;
    const displayedTop = animateMove && room.move.kind === "play" ? previousTop : currentTop;
    discard.visible = Boolean(displayedTop);
    discard.material.map = texture(displayedTop);
    marker.visible = room.phase === "playing";
    const [mx, mz] = positions[relative(room.turn, room)];
    marker.position.set(mx, 0.025, mz + 0.18);
    backCards.forEach(mesh => { mesh.visible = false; });
    let count = 0;
    room.seats.forEach((seat, index) => {
      if (index === room.own) return;
      const slot = relative(index, room);
      const [x, z] = positions[slot];
      const shown = Math.min(3, seat.count);
      for (let i = 0; i < shown; i++) {
        const mesh = backCards[count++];
        mesh.visible = true;
        mesh.position.set(x + (i - 1) * 0.25, 0.05 + i * 0.014, z);
        mesh.rotation.z = (slot === 2 ? Math.PI : slot === 1 ? -1.2 : 1.2) + (i - 1) * 0.19;
      }
    });
    if (frame) cancelAnimationFrame(frame);
    frame = 0;
    if (animateMove) {
      const [x, z] = positions[relative(room.move.seat, room)];
      const play = room.move.kind === "play";
      const seat = new THREE.Vector3(x, 0.075, z);
      const pile = new THREE.Vector3(play ? 0.73 : -0.74, 0.075, 0.1);
      motion = {from: play ? seat : pile, to: play ? pile : seat, started: performance.now()};
      flight.material.map = texture(play ? room.top : null);
      flight.visible = true;
      animate(motion.started);
    } else paint();
  }

  const watcher = new ResizeObserver(resize);
  watcher.observe(host);
  resize();
  return {update, dispose() {
    watcher.disconnect();
    if (frame) cancelAnimationFrame(frame);
    const geometries = new Set();
    scene.traverse(mesh => {
      if (mesh.geometry) geometries.add(mesh.geometry);
      mesh.material?.dispose();
    });
    geometries.forEach(geometry => geometry.dispose());
    textures.forEach(map => map.dispose());
    renderer.dispose();
    renderer.domElement.remove();
  }};
}
