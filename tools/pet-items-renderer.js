import * as T from '/three/build/three.module.js';
import {GLTFLoader} from '/three/examples/jsm/loaders/GLTFLoader.js';
import {GLTFExporter} from '/three/examples/jsm/exporters/GLTFExporter.js';

// Original accessories; furnishings come from the attributed Kenney GLBs.
const material = (color, metalness=0, roughness=.56) => new T.MeshStandardMaterial({color,metalness,roughness});
function mesh(group, geometry, mat, position=[0,0,0], rotation=[0,0,0]) {
  const object = new T.Mesh(geometry,mat); object.position.set(...position);object.rotation.set(...rotation);group.add(object);return object;
}
function accessory(id) {
  const group = new T.Group();
  const red=material('#bd254c'),gold=material('#e7b958',.75,.28),amber=material('#de9b35',.3,.3);
  if(id==='scarf') {
    mesh(group,new T.TorusGeometry(.8,.16,12,56),red,[0,0,0],[Math.PI/2,0,0]);
    mesh(group,new T.BoxGeometry(.23,.66,.09,1,6),red,[.45,-.35,.7],[.06,0,-.18]);
    mesh(group,new T.SphereGeometry(.22,20,16),material('#e34a69'),[.48,-.05,.72]);
    mesh(group,new T.BoxGeometry(.19,.48,.08,1,5),red,[.68,-.25,.62],[0,0,.24]);
  } else if(id==='collar') {
    mesh(group,new T.TorusGeometry(.83,.105,12,64),material('#654236'),[0,0,0],[Math.PI/2,0,0]);
    mesh(group,new T.TorusGeometry(.83,.04,10,64),gold,[0,.09,0],[Math.PI/2,0,0]);
    mesh(group,new T.TorusGeometry(.12,.025,8,24),gold,[0,-.1,.84]);
    mesh(group,new T.IcosahedronGeometry(.2,1),amber,[0,-.3,.88]);
  } else if(id==='crown') {
    mesh(group,new T.CylinderGeometry(.81,.75,.22,56,1,true),gold);
    mesh(group,new T.TorusGeometry(.79,.055,10,64),gold,[0,-.1,0],[Math.PI/2,0,0]);
    for(let i=0;i<7;i++) {
      const a=i/7*Math.PI*2;
      mesh(group,new T.ConeGeometry(.19,.54,4),gold,[Math.sin(a)*.78,.31,Math.cos(a)*.78],[0,-a,0]);
      mesh(group,new T.SphereGeometry(.065,12,12),gold,[Math.sin(a)*.78,.59,Math.cos(a)*.78]);
      mesh(group,new T.OctahedronGeometry(.095),material(i%2?'#e984a9':'#bdf1e6',.4,.15),[Math.sin(a)*.81,.03,Math.cos(a)*.81]);
    }
  } else if(id==='halo') {
    const moon=material('#d9e8ff',.55,.18);moon.emissive=new T.Color('#586d9c');moon.emissiveIntensity=.3;
    mesh(group,new T.TorusGeometry(.88,.065,12,72),moon,[0,.15,0],[1.16,.13,.15]);
    for(let i=0;i<5;i++) {
      const a=i/5*Math.PI*2;
      mesh(group,new T.OctahedronGeometry(.09),gold,[Math.sin(a)*.97,.2+Math.cos(a)*.4,Math.cos(a)*.3]);
    }
  }
  return group;
}
const renderer=new T.WebGLRenderer({alpha:true,antialias:true,preserveDrawingBuffer:true});
renderer.setSize(512,512);renderer.setPixelRatio(1);renderer.setClearColor(0,0);
renderer.outputColorSpace=T.SRGBColorSpace;renderer.toneMapping=T.ACESFilmicToneMapping;renderer.toneMappingExposure=1.35;
document.body.append(renderer.domElement);
window.renderItem = async id => {
  const scene=new T.Scene();scene.add(new T.HemisphereLight('#fff1df','#776984',2));
  for(const [color,intensity,position] of [['#fff0d9',4,[-3,5,6]],['#bdd8ff',2,[4,3,-2]]]) {
    const light=new T.DirectionalLight(color,intensity);light.position.set(...position);scene.add(light);
  }
  const custom=['scarf','collar','crown','halo'].includes(id);
  const object=custom ? accessory(id) : (await new GLTFLoader().loadAsync('/assets/pets/mini/companion/models/'+id+'.glb')).scene;
  if(id==='cushion') object.rotation.x=-Math.PI/2;
  if(id==='cushion') object.traverse(o=>{if(o.isMesh){o.material=o.material.clone();o.material.color.set('#aa3556');o.material.map=null;}});
  const box=new T.Box3().setFromObject(object), center=box.getCenter(new T.Vector3()),size=box.getSize(new T.Vector3());
  object.position.sub(center);scene.add(object);
  const extent=Math.max(size.x,size.y,size.z)*.73;
  const camera=new T.OrthographicCamera(-extent,extent,extent,-extent,.01,100);
  camera.position.set(custom ? .5 : 2.4,custom ? 1.3 : 1.65,5);camera.lookAt(0,0,0);
  renderer.render(scene,camera);
  const image=renderer.domElement.toDataURL('image/png');
  let glb=null;
  if(custom) {
    const buffer=await new GLTFExporter().parseAsync(object,{binary:true});
    glb=btoa(String.fromCharCode(...new Uint8Array(buffer)));
  }
  scene.traverse(o=>{if(o.isMesh){o.geometry.dispose();for(const m of (Array.isArray(o.material)?o.material:[o.material]))m.dispose();}});
  return {image,glb};
};
