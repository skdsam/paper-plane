import { createFoldGuide } from './FoldGuide';
import * as THREE from 'three';
import type { PaperPlane } from '../entities/PaperPlane';
import { LANDMARK_COORDS } from '../world/WorldFields';
import { createSheet } from './FoldingSheet';
import { buildRoom } from './IntroRoom';

const ease = THREE.MathUtils.smoothstep;
const V = THREE.Vector3;

interface IntroContext {
  renderer: THREE.WebGLRenderer;
  camera: THREE.PerspectiveCamera;
  world: THREE.Scene;
  plane: PaperPlane;
  resize(): void;
  renderWorld(elapsed: number, bloom: number): void;
  done(): void;
}

// Use the playable dart's own wing surfaces, underside and paper edges.
// The hinge runs from the nose to the raised shoulder on each side.
function wingHinges(plane: PaperPlane) {
  const surfaces = plane.visualRoot.children
    .filter((child): child is THREE.Mesh => child instanceof THREE.Mesh)
    .map(({geometry}) => ({geometry, rest: geometry.getAttribute('position').clone()}));
  const nose = new V(0,.16,-1.28);
  const point = new V();
  let flat = true;
  return (left: number, right: number) => {
    if (flat && !left && !right) return;
    flat = !left && !right;
    const axes = [-1,1].map(s => new V(.145*s,.055,.66).sub(nose).normalize());
    for (const {geometry,rest} of surfaces) {
      const pos = geometry.getAttribute('position');
      for (let i=0;i<rest.count;i++) {
        point.fromBufferAttribute(rest,i);
        if (Math.abs(point.x) > .16) {
          const positive = point.x > 0;
          point.sub(nose).applyAxisAngle(axes[positive?1:0],positive?right:-left).add(nose);
        }
        pos.setXYZ(i,point.x,point.y,point.z);
      }
      pos.needsUpdate = true;
      geometry.computeVertexNormals();
      geometry.computeBoundingSphere();
    }
  };
}

export function playIntro({renderer,world,camera,plane,resize,renderWorld,done}: IntroContext) {
  const studio = new THREE.Scene();
  const room = new THREE.Group();
  studio.add(room);
  const pose = buildRoom(room,studio);
  const {paper,update} = createSheet();
  studio.add(paper);
  const wings = wingHinges(plane);
  const dart = plane.group;
  const origin = LANDMARK_COORDS.planeStart.clone().add(new V(0,-2,11.5));
  const local = new V();
  const view = new THREE.PerspectiveCamera(45,1,.04,100);
  const menu = camera.clone();
  let stopped = false, frame = 0, elapsed = 0, previous = 0;
  const guide = createFoldGuide();
  const skip = document.createElement('button');
  skip.className = 'intro-skip';
  skip.textContent = 'Skip intro';
  document.body.append(skip);
  document.body.classList.add('introducing');

  function draw(now:number) {
    // Shader compilation on the first outdoor frame must not skip the throw.
    if (previous) elapsed = Math.min(guide.stopTime,elapsed+Math.min(.28,(now-previous)/1000));
    previous = now;
    const t = elapsed;
    resize();
    const hands = update(Math.min(t,10.25));
    const lift = ease(t,13,14.45);
    const launch = ease(t,14.45,15.2);
    const flight = THREE.MathUtils.clamp((t-15.2)/2.5,0,1);
    const settle = 1-(1-flight)**2;
    local.set(.64*lift-.36*launch,.44+1.3*lift+.26*launch,.58*lift-2.42*launch);
    if (t>=10.25) {
      paper.visible = false;
      if (t<13 && dart.parent!==studio) studio.add(dart);
      const left = 1.46*(1-ease(t,10.5,11.5));
      const right = 1.46*(1-ease(t,11.7,12.7));
      wings(left,right);
      dart.position.copy(local);
      dart.rotation.set(.12*lift-.16*launch,0,-.11*lift,'YXZ');
      hands.forEach((hand,i)=>{
        const side = i?1:-1;
        hand.set(side*1.12,-.05,.59).sub(new V(0,.16,-1.28))
          .applyAxisAngle(new V(side*.145,-.105,1.94).normalize(),i?right:-left)
          .add(new V(0,.16,-1.28)).add(local);
        hand.y += .08;
      });
    }
    hands[0].lerp(new V(-1.52,.14,1.35),ease(t,12.7,13.3));
    const grip = new V(.09,-.32,.42).applyEuler(dart.rotation).add(local);
    hands[1].lerp(grip,ease(t,12.7,13.28));
    hands[1].lerp(new V(.49,1.56,-.12),ease(t,14.65,15.16));
    hands[1].lerp(new V(1.18,.24,1.28),ease(t,15.2,16.45));
    pose(t,hands);
    view.aspect = camera.aspect;
    const narrow = Math.max(0,1-camera.aspect);
    view.fov = 46+34*narrow;
    view.updateProjectionMatrix();
    if (t<13) {
      if (t<1.45) {
        view.position.set(.38,3.15,-2.42);
        view.lookAt(0,1.68-.32*t,1.44);
      } else {
        const angle = t < 10.25 ? .47*ease(t,8.4,10.1) : .72;
        view.position.set(.01+4.9*Math.sin(angle),4.95*Math.cos(angle),t < 10.25 ? -.94 : -.38);
        view.lookAt(0,t < 10.25 ? .19 : .51,0);
      }
      renderer.render(studio,view);
      if (t===guide.stopTime) {
        guide.show(view,renderer.domElement);
        return;
      }
    } else {
      if (room.parent!==world) {
        world.add(room,dart);
        room.position.copy(origin);
      }
      // Evaluate the actual idle pose and its trails at the same world time
      // the game loop will continue from, then approach it from the window.
      const time = t-13;
      plane.updateFlight(0,time,{turn:0,pitch:0,boost:false},false,false);
      const idle = dart.quaternion.clone();
      dart.position.copy(local).add(origin).lerp(plane.position,settle);
      dart.rotation.set(.12*lift-.16*launch,0,-.11*lift,'YXZ');
      dart.quaternion.slerp(idle,settle);
      plane.setTrailStrength(ease(flight,.67,1));
      plane.contactShadowMesh.visible = flight>.65;

      const orbit = ease(t,13.1,15.1);
      const angle = (1-orbit)*1.26+.35-.28*ease(t,15.16,15.85);
      const distance = 4.55+narrow*2*ease(t,14.8,15.5);
      const focus = dart.position.clone();
      focus.y += .77*(1-lift);
      focus.z += .68*(1-lift);
      camera.position.copy(focus).add(new V(Math.sin(angle)*distance,1.19,Math.cos(angle)*distance));
      camera.lookAt(focus);
      const match = ease(flight,.1,1);
      menu.position.copy(LANDMARK_COORDS.cameraStart);
      menu.lookAt(LANDMARK_COORDS.cameraLookAt);
      camera.position.lerp(menu.position,match);
      camera.quaternion.slerp(menu.quaternion,match);
      camera.fov = THREE.MathUtils.lerp(view.fov,camera.aspect<1?58:47,match);
      camera.updateProjectionMatrix();
      room.visible = camera.position.z > origin.z-2.96;
      // The bloom pass can flash on close foreground geometry during the move.
      // Restore the menu glow after reaching the reference camera.
      renderWorld(time,ease(t,17.7,18.1));
      if (t>=18.1) return finish();
    }
    frame = requestAnimationFrame(draw);
  }

  function resume() {
    if (!guide.waiting) return;
    cancelAnimationFrame(frame);
    guide.activate();
    previous = performance.now();
    frame = requestAnimationFrame(draw);
  }
  function redraw() {
    if (guide.waiting) {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(draw);
    }
  }
  window.addEventListener('resize',redraw);
  guide.line.onclick = resume;

  function key(e: KeyboardEvent) {
    if (e.key === 'Tab') return;
    e.stopImmediatePropagation();
    if (e.key === 'Escape') finish();
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      if (e.repeat) return;
      if (e.target === skip) finish();
      else resume();
    }
  }
  function cleanup() {
    stopped = true;
    cancelAnimationFrame(frame);
    window.removeEventListener('keydown',key,true);
    document.body.classList.remove('introducing');
    window.removeEventListener('resize',redraw);
    guide.dispose();
    skip.remove();
    wings(0,0);
    if (dart.parent!==world) world.add(dart);
    plane.setTrailStrength(1);
    plane.contactShadowMesh.visible = true;
    studio.add(room);
    const resources = new Set<THREE.BufferGeometry | THREE.Material>();
    studio.traverse(node => {
      if (node instanceof THREE.Mesh) {
        resources.add(node.geometry);
        resources.add(node.material);
      }
      if (node instanceof THREE.DirectionalLight) node.shadow.dispose();
    });
    resources.forEach(resource => resource.dispose());
  }
  function finish() {
    if (stopped) return;
    cleanup();
    done();
  }
  skip.onclick = finish;
  window.addEventListener('keydown',key,true);
  frame = requestAnimationFrame(draw);
  return { finish, cleanup };
}
