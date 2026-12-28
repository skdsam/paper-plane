import { ConvexGeometry } from 'three/addons/geometries/ConvexGeometry.js';
import * as T from 'three';

const V = T.Vector3;
const up = new V(0,1,0);
const smooth = T.MathUtils.smoothstep;
export function buildRoom(scene:T.Group, studio:T.Scene) {
  const skin = 0xed9466, hair = 0x472219, gold = 0xf5a31a;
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
  studio.fog = new T.FogExp2(0xffefcd,.016);
  const sun = new T.DirectionalLight(0xffebc0,2.75);
  sun.position.set(-3,7,-6);
  sun.castShadow = true;
  sun.shadow.mapSize.set(1024,1024);
  sun.shadow.normalBias = .012;
  sun.shadow.bias = -.0003;
  // Soft cool window sky rim light from the open window for crisp Pixar-like depth on hands & paper
  const windowFill = new T.DirectionalLight(0xaee2ff, .68);
  windowFill.position.set(2.5, 4.5, -7);
  studio.add(sun, windowFill, new T.HemisphereLight(0xfffaff,0xffcfad,1.72));

  // Soft translucent morning golden sunbeam shafts slanting cleanly from the open bedroom window onto the desk!
  const beamMat = new T.MeshBasicMaterial({
    color: 0xfff0c2,
    transparent: true,
    opacity: 0.085,
    depthWrite: false,
    side: T.DoubleSide,
  });
  const beamGeo = new T.PlaneGeometry(5.8, 9.2);
  const beam = new T.Mesh(beamGeo, beamMat);
  beam.position.set(1.2, 2.6, -0.4);
  beam.rotation.set(0.68, -0.25, -0.42);
  scene.add(beam);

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
  const cloth = new T.IcosahedronGeometry(1,2);
  part(scene,cloth,gold,0,.59,2.53,1.1,1.3,.67).rotation.x=-.22;
  part(scene,soft,skin,0,1.69,2.29,.36,.53,.36).rotation.x=-.4;
  part(scene,new T.TorusGeometry(.41,.064,7,32),0xd5830c,0,1.71,2.29,1,1,1).rotation.x=1.14;

  // Taper the jaw and carry the chin forward. Features follow the same surface.
  const width = (y:number)=>.83+.32*Math.min(0,y+.13);
  const front = (x:number,y:number)=>.19*Math.min(0,y)-.79*Math.sqrt(
    Math.max(0,1-(x/width(y))**2-(y/.91)**2));
  const face = new T.SphereGeometry(1,48,36);
  const pos = face.attributes.position;
  const colors:number[]=[];
  for(let i=0;i<pos.count;i++){
    const y=pos.getY(i)*.91, x=pos.getX(i)*width(y);
    pos.setXYZ(i,x,y,pos.getZ(i)*.79+.19*Math.min(0,y));
    const blush=Math.exp(-((Math.abs(x)-.43)**2+(y+.2)**2)/.046);
    colors.push(...new T.Color(skin).lerp(new T.Color(0xe3694c),blush*.77).toArray());
  }
  face.setAttribute('color',new T.Float32BufferAttribute(colors,3));
  face.computeVertexNormals();
  const cheeks=part(head,face,0xffffff,0,0,0,1,1,1);
  cheeks.material=new T.MeshStandardMaterial({vertexColors:true,roughness:.9});
  part(head,ball,0xea8959,0,-.164,-.8,.117,.089,.112);
  // Wrap the artwork around the cheek and jaw curvature. Canvas right is local -X.
  function feature(cx:number,cy:number,w:number,h:number,relief:number){
    const canvas=document.createElement('canvas');
    canvas.width=512;
    canvas.height=320;
    const ctx=canvas.getContext('2d')!;
    const map=new T.CanvasTexture(canvas);
    map.colorSpace=T.SRGBColorSpace;
    const material=new T.MeshStandardMaterial({map,transparent:true,depthWrite:false,roughness:.78});
    material.addEventListener('dispose',()=>map.dispose());
    const geometry=new T.PlaneGeometry(w,h,32,20);
    const p=geometry.attributes.position;
    for(let i=0;i<p.count;i++){
      const x=cx-p.getX(i),y=cy+p.getY(i);
      const r2=((x-cx)*2/w)**2+((y-cy)*2/h)**2;
      p.setXYZ(i,x,y,front(x,y)-.006-relief*Math.max(0,1-r2)**2);
    }
    geometry.computeVertexNormals();
    const mesh=new T.Mesh(geometry,material);
    mesh.receiveShadow=true;
    head.add(mesh);
    return {ctx,map};
  }
  const eyes:Array<(open:number)=>void>=[];
  for(const s of [-1,1]){
    part(head,cloth,skin,s*.795,-.074,0,.181,.238,.146);
    part(head,soft,0xc86544,s*.85,-.077,-.103,.095,.146,.052);
    const {ctx,map}=feature(s*.314,.009,.445,.326,.037);
    // Mirror the lids and gaze, keeping the window reflections on the same side.
    if(s<0) ctx.setTransform(-1,0,0,1,512,0);
    eyes.push(open=>{
      ctx.clearRect(0,0,512,320);
      const top=235-235*open;
      const lid=new Path2D(`M49 180 C65 ${top} 350 ${top-18} 450 174`);
      const aperture=new Path2D(lid);
      aperture.bezierCurveTo(350,217+84*open,65,235+72*open,49,180);
      ctx.save();
      ctx.clip(aperture);
      const white=ctx.createLinearGradient(0,top+30,0,235);
      white.addColorStop(0,'#b88976');
      white.addColorStop(.51,'#fff1dc');
      white.addColorStop(1,'#fff9ec');
      ctx.fillStyle=white;
      ctx.fillRect(0,0,512,320);
      function dot(x:number,y:number,r:number,color:string|CanvasGradient){
        ctx.fillStyle=color;
        ctx.beginPath();
        ctx.arc(x,y,r,0,Math.PI*2);
        ctx.fill();
      }
      const iris=ctx.createLinearGradient(0,89,0,295);
      iris.addColorStop(0,'#210e0b');
      iris.addColorStop(.65,'#653012');
      iris.addColorStop(1,'#cf792d');
      dot(297,191,111,'#32150d');
      dot(297,191,102,iris);
      dot(297,185,75,'#1c0e0b');
      dot(297+41*s,137,19,'#fffdf5');
      dot(297-47*s,224,8,'#ffc787');
      ctx.restore();
      ctx.fillStyle='#391810';
      lid.bezierCurveTo(351,top-38,57,top-39,49,180);
      ctx.fill(lid);
      map.needsUpdate=true;
    });
    const brow=[.15,.32,.48,.54].map((x,i)=>{
      const y=[.212,.267,.261,.232][i];
      return new V(s*x,y,front(x,y)-.019);
    });
    part(head,new T.TubeGeometry(new T.CatmullRomCurve3(brow),10,.033,6),hair,0,0,0,1,1,1);
    for(let i=0;i<18;i++){
      const x=s*(.21+.36*((i*7)%19)/19),y=-.145-.119*(.5+.5*Math.sin(i*9+s));
      const r=.006+.008*(.5+.5*Math.sin(i*5));
      part(head,soft,0xad5335,x,y,front(x,y)-.002,r,r,r).castShadow=false;
    }
  }
  const {ctx:mouth}=feature(0,-.394,.485,.336,.014);
  const smilePath=new Path2D('M34 77 Q246 172 478 68 C376 265 179 292 34 77');
  const cavity=mouth.createLinearGradient(0,100,0,230);
  cavity.addColorStop(0,'#260d0c');
  cavity.addColorStop(1,'#8b2e26');
  mouth.fillStyle=cavity;
  mouth.fill(smilePath);
  mouth.save();
  mouth.clip(smilePath);
  mouth.fillStyle='#d66c5b';
  mouth.fill(new Path2D('M144 231 Q257 151 381 223 L381 280 H144Z'));
  const enamel=mouth.createLinearGradient(0,105,0,163);
  enamel.addColorStop(0,'#d89877');
  enamel.addColorStop(1,'#fff5df');
  mouth.fillStyle=enamel;
  mouth.fill(new Path2D('M80 100 Q245 163 438 89 C368 178 172 200 80 100'));
  mouth.restore();
  mouth.fillStyle='rgba(154,55,34,.36)';
  mouth.fill(new Path2D('M159 232 Q247 261 355 224 Q264 282 159 232'));
  let lastOpen=-1;
  // Each lock has a broad root, a raised ridge and a swept tip.
  part(head,cloth,0x391913,0,.42,.16,.957,.84,.94);
  function lock(root:T.Vector3,tip:T.Vector3,out:T.Vector3,w:number,c:number){
    const axis=tip.clone().sub(root);
    const side=new V().crossVectors(axis,out).normalize().multiplyScalar(w);
    const mid=root.clone().lerp(tip,.46);
    const points=[tip,root,mid.clone().addScaledVector(out,w*.86),
      mid.clone().addScaledVector(out,-w*.76)];
    for(const s of [-1,1]){
      points.push(mid.clone().addScaledVector(side,s),root.clone().addScaledVector(side,s*.58));
    }
    part(head,new ConvexGeometry(points),c,0,0,0,1,1,1);
  }
  const chestnut=[0x522416,0x69301b,0x431d15,0x592518];
  for(let row=0;row<2;row++){
    for(let i=0;i<15;i++){
      const a=(i+row*.48)*Math.PI*2/15;
      const out=new V(Math.sin(a),0,-Math.cos(a));
      const root=out.clone().multiplyScalar(.58).setY(.76+row*.32);
      const tip=out.clone().multiplyScalar(.93+row*.17+.08*Math.sin(i*7))
        .setY(.08+row*.42+.19*Math.cos(a)+.21*Math.max(0,Math.cos(a))**4+.11*Math.sin(i*4));
      tip.x+=.28*Math.cos(a);
      tip.z+=.28*Math.sin(a);
      lock(root,tip,out,.267+row*.04,chestnut[(i+row)%4]);
    }
  }
  for(const [x,y,tx,ty,w,c] of [
    [-.43,.91,.018,.275,.256,0],[-.06,.91,.54,.465,.246,1],
    [.37,.92,.74,.121,.2,2],[-.64,.87,-.37,.42,.19,1],
    [-.31,1.1,.45,.581,.27,3],[.19,1.15,.88,.66,.22,0]
  ]) lock(new V(x,y,-.56),new V(tx,ty,-.93+tx*tx*.49),new V(0,0,-1),w,chestnut[c]);
  const arms = [-1,1].map(s=>{
    const sleeve = part(scene,new T.CylinderGeometry(.31,.37,2,12),gold,0,0,0,1,1,1);
    part(scene,cloth,gold,s*.78,1.23,2.51,.371,.372,.371);
    part(sleeve,new T.CylinderGeometry(.326,.333,.17,12),0xffb82c,0,.91,0,1,1,1);
    const elbowJoint = part(scene,cloth,skin,0,0,0,.207,.21,.207);
    const forearm = part(scene,new T.CylinderGeometry(.124,.207,2,16),skin,0,0,0,1,1,1);
    const hand = new T.Group();
    scene.add(hand);
    part(hand,cloth,skin,0,.06,.27,.125,.12,.122);
    part(hand,soft,skin,0,.04,.17,.162,.113,.19);
    for(let i=0;i<4;i++){
      const length=[.148,.162,.145,.113][i];
      const finger=part(hand,cloth,skin,s*(i-1.5)*.076,.012,.079-length*.55,.045,.061,length);
      finger.rotation.x=-.14;
      part(finger,soft,0xf4ab83,0,.805,-.492,.61,.095,.179).rotation.x=.23;
    }
    part(hand,soft,skin,-s*.155,.022,.1,.07,.072,.13).rotation.y=s*.65;
    return {sleeve,elbowJoint,forearm,hand,s};
  });
  function link(mesh:T.Mesh,a:T.Vector3,b:T.Vector3) {
    mesh.position.lerpVectors(a,b,.5);
    mesh.scale.y = a.distanceTo(b)*.5;
    mesh.quaternion.setFromUnitVectors(up,b.clone().sub(a).normalize());
  }
  return (t:number,hands:T.Vector3[])=>{
    const look = smooth(t,12.9,14.4);
    head.position.set(.09*Math.sin(2*t),2.31+.05*Math.sin(t*3)+.13*look,1.93+.55*look);
    head.rotation.set(-.28+.34*look,.23*(1-look)+.09*Math.sin(t*2),-.21*(1-look)+.055*Math.cos(t));
    const open=smooth(Math.abs(Math.sin(t+.7)),.014,.139);
    if(open!==lastOpen){
      eyes.forEach(draw=>draw(open));
      lastOpen=open;
    }
    arms.forEach(({sleeve,elbowJoint,forearm,hand,s},i)=>{
      hand.position.copy(hands[i]);
      hand.rotation.y = .23*s;
      const wrist = hand.position.clone().add(new V(.06*s,.06,.27));
      const shoulder = new V(s*.78,1.23,2.51);
      const elbow = wrist.clone().lerp(shoulder,.49);
      elbow.x += s*.43;
      elbow.y = Math.max(.32,elbow.y-.48);
      elbow.z = Math.min(elbow.z,1.55);
      elbowJoint.position.copy(elbow);
      link(sleeve,shoulder,elbow);
      link(forearm,elbow,wrist);
    });
  };
}
