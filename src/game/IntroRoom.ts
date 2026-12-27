import * as T from 'three';

const V = T.Vector3;
const up = new V(0,1,0);
const smooth = T.MathUtils.smoothstep;
export function buildRoom(scene:T.Group, studio:T.Scene) {
  const skin = 0xe89962, hair = 0x472219, gold = 0xf5a31a;
  const wood = 0x99532f, trim = 0x633720;
  const cube = new T.BoxGeometry(), ball = new T.IcosahedronGeometry(1,1);
  const soft = new T.SphereGeometry(1,18,12);
  const mats = new Map<number,T.MeshStandardMaterial>();
  function part(parent:T.Object3D, geo:T.BufferGeometry, c:number,
    x:number,y:number,z:number,w:number,h:number,d:number) {
    if (!mats.has(c)) mats.set(c,new T.MeshStandardMaterial({color:c,roughness:.85}));
    const mesh = new T.Mesh(geo,mats.get(c));
    mesh.scale.set(w,h,d);
    mesh.position.set(x,y,z);
    mesh.castShadow = mesh.receiveShadow = true;
    parent.add(mesh);
    return mesh;
  }
  const box = (c:number,x:number,y:number,z:number,w:number,h:number,d:number) =>
    part(scene,cube,c,x,y,z,w,h,d);
  studio.background = new T.Color(0x75cfff);
  studio.fog = new T.FogExp2(0xffefcd,.018);
  const sun = new T.DirectionalLight(0xffebbf,2.5);
  sun.position.set(-3,7,-6);
  sun.castShadow = true;
  sun.shadow.mapSize.set(1024,1024);
  sun.shadow.normalBias = .012;
  sun.shadow.bias = -.0003;
  studio.add(sun,new T.HemisphereLight(0xfffaff,0xffcfad,1.7));

  for (let i=0;i<11;i++) {
    const z = -2.5+i*.43;
    box([0xae6438,0xb56c3e,0xb97142][i%3],0,-.121,z,10,.22,.426);
    for(let j=0;j<5;j++)
      box(0x9f552d,4*Math.sin(i*13+j*31),-.009,z-.15+j*.067,.5+j*.26,.003,.005);
  }
  box(0xf7d7a1,-5,2,1.4,.2,12,8.4);
  box(wood,0,-2.25,1,18,.2,10);
  box(0xe9cc9d,0,2,5.5,18,12,.2);
  box(0x58918a,0,-.45,5.3,18,3,.22);
  box(trim,0,1.08,5.2,18,.14,.2);
  for (const s of [-1,1]) {
    box(0xffdfad,s*6.9,3,-2.8,7,12,.3);
    box(wood,s*3.4,2.65,-2.58,.24,5.3,.32);
    box(0x457569,s*3.68,2.7,-2.3,.36,5.4,.55);
    box(wood,s*3.8,2.25,5,3.5,.16,.7);
    for(let i=0;i<8;i++) {
      const h = .7+.22*Math.sin(i*35);
      box([0xa54228,0x41685b,0xc89142,0x48648a][i%4],s*(2.4+i*.31),2.33+h/2,5,.28,h,.44);
    }
  }
  box(wood,0,.08,-2.58,7,.18,.48);
  box(wood,0,5.3,-2.58,7,.24,.48);
  box(0xffdfad,0,-2,-2.8,7,4,.3);
  // Pencil cup and sketchbooks frame the work area.
  part(scene,new T.CylinderGeometry(.29,.23,.68,12),0x308783,-2.38,.34,-1.55,1,1,1);
  for(let i=0;i<6;i++)
    box([gold,0x9f3320,0x305467][i%3],-2.38+i*.066-.16,.87,-1.55+.1*Math.sin(i),.065,.92,.065).rotation.z=(3-i)*.1;
  for(let i=0;i<3;i++) {
    box([0x345962,0xb34524,0x568a71][i],2.89,.08+i*.18,-1.13,1.48,.16,1.94);
    box(0xffebc3,2.89,.08+i*.18,-1.1,1.44,.11,1.93);
  }
  const head = new T.Group();
  scene.add(head);
  part(scene,soft,gold,0,.54,2.6,1.04,1.33,.64);
  part(scene,soft,skin,0,1.67,2.51,.36,.51,.36);
  part(head,soft,skin,0,0,0,.83,.91,.79);
  part(head,soft,skin,0,-.14,-.78,.121,.095,.13);
  part(head,ball,hair,0,.4,.15,.98,.87,.94);
  const eyes:T.Mesh[] = [];
  for (const s of [-1,1]) {
    part(head,soft,skin,s*.81,-.06,.01,.17,.24,.15);
    eyes.push(part(head,soft,0x311917,s*.32,.02,-.735,.09,.129,.065));
    part(head,soft,0xffffff,s*.345,.073,-.79,.027,.028,.016);
    part(head,soft,hair,s*.32,.245,-.72,.152,.035,.038).rotation.z=s*.13;
    for(let i=0;i<4;i++)
      part(head,soft,0xb55f42,s*(.36+i*.052),-.17+.032*Math.sin(i*4),-.693+i*.034,.016,.016,.016);
  }
  for(let i=0;i<9;i++) {
    const a = (i-4)*.33;
    part(head,ball,i%3===1?0x69311d:hair,.78*Math.sin(a),.72+.11*Math.sin(i*2),
      -.59*Math.cos(a),.32,.47,.34).rotation.z=.5;
  }
  const smile = new T.TubeGeometry(new T.CatmullRomCurve3([
    new V(-.17,-.34,-.714),new V(0,-.392,-.72),new V(.17,-.34,-.714)]),12,.021,6);
  part(head,smile,0x753521,0,0,0,1,1,1);
  const arms = [-1,1].map(s=>{
    const sleeve = part(scene,ball,gold,0,0,0,.36,1,.36);
    const forearm = part(scene,soft,skin,0,0,0,.19,1,.19);
    const hand = new T.Group();
    scene.add(hand);
    part(hand,soft,skin,0,.04,.17,.162,.113,.19);
    for(let i=0;i<4;i++)
      part(hand,soft,skin,s*(i-1.5)*.072,0,-.02+i*.025,.043,.058,.145-i*.008);
    part(hand,soft,skin,-s*.155,.022,.1,.07,.072,.13).rotation.y=s*.65;
    return {sleeve,forearm,hand,s};
  });
  function link(mesh:T.Mesh,a:T.Vector3,b:T.Vector3) {
    mesh.position.lerpVectors(a,b,.5);
    mesh.scale.y = a.distanceTo(b)*.54+.05;
    mesh.quaternion.setFromUnitVectors(up,b.clone().sub(a).normalize());
  }
  return (t:number,hands:T.Vector3[])=>{
    const look = smooth(t,12.9,14.4);
    head.position.set(.09*Math.sin(2*t),2.44+.05*Math.sin(t*3),2.21+.27*look);
    head.rotation.set(-.44+.5*look,.13*Math.sin(t*2),.06*Math.cos(t));
    for(const eye of eyes) eye.scale.y = .129*Math.max(.08,Math.min(1,Math.abs(Math.sin(t)) * 12));
    arms.forEach(({sleeve,forearm,hand,s},i)=>{
      hand.position.copy(hands[i]);
      hand.rotation.y = .23*s;
      const wrist = hand.position.clone().add(new V(.06*s,.06,.27));
      const shoulder = new V(s*.78,1.23,2.51);
      const elbow = wrist.clone().lerp(shoulder,.49);
      elbow.x += s*.43;
      elbow.y = Math.max(.32,elbow.y-.48);
      elbow.z = Math.min(elbow.z,1.55);
      link(sleeve,shoulder,elbow);
      link(forearm,elbow,wrist);
    });
  };
}
