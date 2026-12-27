import * as T from 'three';

const V = T.Vector3;
const tip = new V(0,0,-1.5);
const smooth = T.MathUtils.smoothstep;
type Face = { points: T.Vector3[], shade: number };
const sheet = (side: number): Face => ({
  points: [tip.clone(), new V(side,0,-1.5), new V(side,0,1.5), new V(0,0,1.5)],
  shade: 0
});

// Clip every layer against the same crease, including previously folded corners.
function fold(faces: Face[], side: number, slope: number, amount: number) {
  const axis = new V(side*slope,0,1).normalize();
  const distance = (p: T.Vector3) => side*p.x - slope*(p.z-tip.z);
  const result: Face[] = [];
  for (const {points,shade} of faces) {
    const fixed: T.Vector3[] = [], moving: T.Vector3[] = [];
    points.forEach((p,i) => {
      const q = points[(i+1)%points.length];
      const a = distance(p), b = distance(q);
      if (a <= 0) fixed.push(p);
      if (a >= 0) moving.push(p.clone());
      if (a*b < 0) {
        const cut = p.clone().lerp(q,a/(a-b));
        fixed.push(cut);
        moving.push(cut.clone());
      }
    });
    if (fixed.length >= 3) result.push({points:fixed,shade});
    if (moving.length >= 3) {
      for (const p of moving) {
        p.sub(tip).applyAxisAngle(axis,side*amount*Math.PI).add(tip);
        p.y += (slope === 1 ? .005 : .016)*amount;
      }
      result.push({points:moving,shade:shade+1});
    }
  }
  return result;
}

export function createSheet() {
  const geometry = new T.BufferGeometry();
  const positions = new T.BufferAttribute(new Float32Array(3072),3);
  const colors = new T.BufferAttribute(new Float32Array(3072),3);
  geometry.setAttribute('position',positions);
  geometry.setAttribute('color',colors);
  const paper = new T.Mesh(geometry,new T.MeshStandardMaterial({
    vertexColors:true, side:T.DoubleSide, roughness:.91
  }));
  paper.frustumCulled = false;
  paper.castShadow = paper.receiveShadow = true;
  const palette = [0xfffbef,0xebe6d9,0xfff5dd,0xd1c4ae,0xce2523].map(c=>new T.Color(c));

  function update(t:number) {
    let count = 0;
    const crease = smooth(t,1.6,2.55)-smooth(t,2.85,3.8);
    const body = smooth(t,9,10.2);
    const hands: T.Vector3[] = [];
    for (const s of [-1,1]) {
      const first = smooth(t,s<0?4:5.2,s<0?5:6.2);
      const second = smooth(t,s<0?6.5:7.7,s<0?7.5:8.7);
      const wing = smooth(t,s<0?10.5:11.7,s<0?11.5:12.7);
      const spine = s*(1.49*body + (s>0 ? 3.09*crease : 0));
      const hinge = new V(s*.095,0,1).normalize();
      const outside = (p:T.Vector3) => s*p.x > .095*(p.z-tip.z)+1e-6;
      const transform = (p:T.Vector3, rotate = outside(p)) => {
        if (rotate)
          p.sub(tip).applyAxisAngle(hinge,-s*1.55*wing).add(tip);
        return p.applyAxisAngle(new V(0,0,1),spine);
      };
      let faces = [sheet(s)];
      if (first) faces = fold(faces,s,1,first);
      if (second) faces = fold(faces,s,Math.SQRT2-1,second);
      if (wing) faces = fold(faces,s,.095,0);
      if (s>0) {
        for (const x of [.77,.87]) {
          const stripe = [new V(x,.004,1.498),new V(x+.055,.004,1.498),
            new V(x+.055,.004,1.14),new V(x,.004,1.14)];
          faces.push({points:stripe,shade:4});
        }
      }
      for (const {points,shade} of faces) {
        // Rotate entire faces, including the hinge vertices of stacked layers.
        const rotate = points.some(outside);
        points.forEach(p => transform(p,rotate));
        const color = palette[shade];
        for (let i=2;i<points.length;i++) {
          for (const v of [points[0],points[i-1],points[i]]) {
            positions.setXYZ(count,v.x,v.y,v.z);
            colors.setXYZ(count++,color.r,color.g,color.b);
          }
        }
      }
      const hand = new V(s*1.17,.07,.66);
      if (t<3.95 && s>0) {
        const grip = smooth(t,1.2,1.6)-smooth(t,3.8,3.95);
        hand.lerp(transform(new V(.93,0,.55)),grip);
      }
      for (const [begin,slope,x,z] of [[s<0?4:5.2,1,.9,-1.4],[s<0?6.5:7.7,Math.SQRT2-1,.93,-.42]]) {
        const grip = smooth(t,begin-.35,begin)-smooth(t,begin+1,begin+1.35);
        const target = new V(s*x,0,z).sub(tip)
          .applyAxisAngle(new V(s*slope,0,1).normalize(),s*Math.PI*smooth(t,begin,begin+1)).add(tip);
        hand.lerp(target,grip);
      }
      hand.lerp(transform(new V(s*.91,0,.98)),smooth(t,8.75,9));
      hand.y += .069;
      hand.x += s*.11*body*(1-wing);
      hand.z += s*.14*body*(1-wing);
      hands.push(hand);
    }
    geometry.setDrawRange(0,count);
    positions.needsUpdate = colors.needsUpdate = true;
    geometry.computeVertexNormals();
    return hands;
  }
  return {paper,update};
}
