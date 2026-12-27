import { Vector3, type Camera } from 'three';

const tip = new Vector3(0,0,-1.5);
const nose = new Vector3(0,.60,-1.28);
const diagonal = Math.SQRT2 + 1 - 1.5;

// Endpoints in desk coordinates, sampled just before each hinge starts moving.
const folds = [
  [1.6, 'Crease the centre', tip, new Vector3(0,0,1.5)],
  [4, 'Fold the first corner', tip, new Vector3(-1,0,-.5)],
  [5.2, 'Fold the other corner', tip, new Vector3(1,0,-.5)],
  [6.5, 'Narrow the nose', tip, new Vector3(-1,0,diagonal)],
  [7.7, 'Match the other side', tip, new Vector3(1,0,diagonal)],
  [9, 'Fold in half', tip, new Vector3(0,0,1.5)],
  [10.5, 'Fold the first wing', nose, new Vector3(-.145,.495,.66)],
  [11.7, 'Fold the last wing', nose, new Vector3(.145,.495,.66)],
] as const;

export function createFoldGuide() {
  const line = document.createElement('button');
  line.className = 'fold-line';
  const label = document.createElement('div');
  label.className = 'fold-label';
  label.setAttribute('role','status');
  label.hidden = line.hidden = true;
  document.body.append(label,line);
  const action = matchMedia('(pointer: coarse)').matches ? 'Tap' : 'Click';
  let step = 0;

  function activate() {
    if (line.hidden) return;
    step++;
    label.hidden = line.hidden = true;
  }


  function show(camera: Camera, canvas: HTMLCanvasElement) {
    const [,name,start,end] = folds[step];
    const rect = canvas.getBoundingClientRect();
    function project(point: Vector3) {
      const {x,y} = point.clone().project(camera);
      return {x: rect.left+(1+x)*rect.width/2, y: rect.top+(1-y)*rect.height/2};
    }
    const a = project(start), b = project(end);
    const dx = b.x-a.x, dy = b.y-a.y;
    line.style.width = Math.hypot(dx,dy)+'px';
    line.style.transform = 'translate('+a.x+'px,'+a.y+'px) rotate('+Math.atan2(dy,dx)+'rad)';
    const text = (step+1)+' / '+folds.length+'  ·  '+name;
    line.setAttribute('aria-label',text);
    label.innerText = text+'\n'+action+' the moving line';
    label.hidden = line.hidden = false;
  }
  return {
    get stopTime() { return folds[step]?.[0] ?? Infinity; },
    get waiting() { return !line.hidden; },
    line, activate, show,
    dispose() { line.remove(); label.remove(); },
  };
}
