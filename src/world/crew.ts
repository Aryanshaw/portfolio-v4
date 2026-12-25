import * as THREE from "three";
import { clone } from "three/examples/jsm/utils/SkeletonUtils.js";
import { model } from "./assets";
import { THRU, weather } from "./shared";

/** stand: weight on one hip. hat: a hand to the brim. lean: palms on something 0.9 m up. hang: on an edge, legs over it. knees, read: on a seat 0.45 m up. */
export type Pose = "stand" | "hat" | "lean" | "hang" | "knees" | "read";
/** Height of the ground under a point given in his parent's metres. */
export type Ground = (x: number, z: number) => number;
type Figure = { root: THREE.Object3D; near: THREE.Group; far: THREE.Group; mixer: THREE.AnimationMixer; off: number; feet: { hip: THREE.Object3D; knee: THREE.Object3D; ankle: THREE.Object3D; tilt: THREE.Quaternion; lift: number; clean: THREE.Quaternion[] }[]; at: THREE.Vector3; mid: number; tall: number; light: boolean; still: boolean };
const figures: Figure[] = [], LOOP = 8;
/** The breeze in his clothes: none for people who asked for less motion. */
const air = { value: 1 };
/** Where his middle is, and how much of him there is above and below it, for the pointer. */
const BODY: Record<Pose, [number, number]> = { stand: [0.9, 0.9], hat: [0.9, 0.9], lean: [0.85, 0.8], hang: [0.25, 0.68], knees: [0.65, 0.66], read: [0.7, 0.7] };

/** Skin that lets a little light in, cotton that moves. Once for each material: every figure shares them. */
function dress(m: THREE.MeshStandardMaterial) {
  if (m.userData.dressed) return; m.userData.dressed = 1;
  const skin = m.name === "skin", kit = m.name === "kit"; m.userData.rim = skin ? 0.22 : 0.16; m.side = skin ? THREE.FrontSide : THREE.DoubleSide; m.aoMapIntensity = 1; if (m.normalMap) m.normalScale.setScalar(skin ? 1 : 0.95);
  weather(m, (s) => {
    s.uniforms.uBreeze = air;
    if (!skin && !kit) s.vertexShader = s.vertexShader.replace("#include <common>", "#include <common>\nattribute float _flow; uniform float uTime, uBreeze;").replace("#include <project_vertex>", `
      { vec3 q=transformed; float g=.55+.45*sin(uTime*.61+q.x*1.3)*sin(uTime*.37); transformed+=_flow*uBreeze*g*vec3(sin(uTime*2.3+q.y*7.+q.z*4.)*.0075+sin(uTime*4.9+q.y*17.+q.x*9.)*.0025,0.,sin(uTime*1.9+q.y*6.+q.x*5.)*.0065); }
      #include <project_vertex>`);
    if (skin) s.fragmentShader = s.fragmentShader.replace("#include <opaque_fragment>", `
      { ${THRU} vec3 nv=normalize((vec4(normal,0.)*viewMatrix).xyz); float l=dot(nv,uSunDir), past=max(0.,(l+.42)/1.42)-max(0.,l); // light goes in where the sun is and comes out red just past the edge of it
        outgoingLight+=diffuseColor.rgb*vec3(1.,.34,.2)*uSunCol*past*thru*.30; outgoingLight+=reflectedLight.indirectDiffuse*vec3(.16,.06,.03); }
      #include <opaque_fragment>`);
    if (!skin && !kit) s.fragmentShader = s.fragmentShader.replace("#include <normal_fragment_maps>", `#include <normal_fragment_maps>
      { vec2 w=vMapUv*vec2(4600.,4600.); float d=max(length(dFdx(w)),length(dFdy(w))), k=1.-smoothstep(.35,1.4,d); if(k>0.) normal=normalize(normal+k*.13*(tbn[0]*cos(w.x)*step(0.,sin(w.y*.5))+tbn[1]*cos(w.y)*step(0.,sin(w.x*.5)))); } // over and under, thread by thread, only when you are near enough to count them`)
      .replace("#include <opaque_fragment>", `
      { vec3 nv=normalize((vec4(normal,0.)*viewMatrix).xyz); float f=1.-min(1.,abs(dot(nv,normalize(cameraPosition-vAirPos)))); outgoingLight+=reflectedLight.indirectDiffuse*f*f*.35; ${THRU} outgoingLight+=diffuseColor.rgb*diffuseColor.rgb*vec3(1.05,.98,.85)*uSunCol*thru*max(0.,-dot(nv,uSunDir))*.10; } // fuzz at the edge, and thin linen lit from behind
      #include <opaque_fragment>`);
  }, "captain" + (skin ? "s" : kit ? "k" : "c")); m.needsUpdate = true;
}

/** A crate under him: its lid where `knees` and `read` expect a seat, its foot let into the ground. */
export const CRATE = 0.329, seatOf = (x: number, y: number, z: number, ry: number, s = 1.6) => ({ x, y: y + 0.45 - CRATE * s, z, ry, s });

const V = new THREE.Vector3(), W = new THREE.Vector3(), Q = new THREE.Quaternion(), P = new THREE.Quaternion(), UP = new THREE.Vector3(0, 1, 0);
/** The captain. Always somewhere in the picture, never quite facing you. x, y, z is where he stands or sits; soles and seat are at y. */
export async function captain(pose: Pose, x: number, y: number, z: number, ry: number, into: THREE.Object3D, ground?: Ground) {
  const g = await model("captain"), src = g.children.find((c) => c.name === pose) ?? g.getObjectByName(pose)!, body = clone(src), o = new THREE.Group(), near = new THREE.Group(), far = new THREE.Group();
  o.name = "captain"; o.userData.captain = pose; o.position.set(x, y, z); o.rotation.y = ry; o.add(body, near, far); far.visible = false;
  const skins: THREE.SkinnedMesh[] = []; body.traverse((m) => { if ((m as THREE.SkinnedMesh).isSkinnedMesh) skins.push(m as THREE.SkinnedMesh); });
  into.add(o); o.updateWorldMatrix(true, true);
  for (const m of skins) { dress(m.material as THREE.MeshStandardMaterial); m.castShadow = m.receiveShadow = true; m.layers.set(0); // too small in the water to be worth drawing twice
    (/_far/.test(m.name + m.parent?.name) ? far : near).attach(m); }
  const mixer = new THREE.AnimationMixer(body), clip = g.animations.find((a) => a.name === pose); if (clip) mixer.clipAction(clip).play();
  const feet: Figure["feet"] = [], at = new THREE.Vector3();
  mixer.setTime(0); o.updateWorldMatrix(true, true);
  if (ground) { // each sole finds its own height and slope, and the knee takes up the difference
    for (const s of ["L", "R"]) {
      const get = (n: string) => { let b!: THREE.Object3D; const like = new RegExp(`^${n}\\.?${s}(_\\d+)?$`); body.traverse((q) => { if (like.test(q.name)) b = q; }); return b; }, ankle = get("foot"), e = 0.1; into.worldToLocal(ankle.getWorldPosition(V));
      const n = W.set(ground(V.x - e, V.z) - ground(V.x + e, V.z), 2 * e, ground(V.x, V.z - e) - ground(V.x, V.z + e)).normalize().applyAxisAngle(UP, -ry); feet.push({ hip: get("thigh"), knee: get("shin"), ankle, tilt: new THREE.Quaternion().setFromUnitVectors(UP, n), lift: ground(V.x, V.z), clean: [] });
    }
    if (BODY[pose][0] > 0.8) o.position.y = y = Math.min(...feet.map((f) => f.lift)); // on his feet, he stands as high as the lower of them
    for (const f of feet) f.lift -= y; o.updateWorldMatrix(true, true);
  }
  const f: Figure = { root: o, near, far, mixer, off: (figures.length * 2.9) % LOOP, feet, at, mid: BODY[pose][0], tall: BODY[pose][1], light: false, still: false };
  o.getWorldPosition(at); stand(f, 0); figures.push(f); return o;
}
const H = new THREE.Vector3(), K = new THREE.Vector3(), A = new THREE.Vector3(), X = new THREE.Vector3(), F = new THREE.Quaternion();
/** Turn of a bone, and its place, as the figure sees them. */
const turnOf = (b: THREE.Object3D, root: THREE.Object3D, out: THREE.Quaternion) => { out.identity(); for (let q: THREE.Object3D | null = b; q && q !== root; q = q.parent) out.premultiply(q.quaternion); return out; };
const placeOf = (b: THREE.Object3D, root: THREE.Object3D, out: THREE.Vector3) => { out.set(0, 0, 0); for (let q: THREE.Object3D | null = b; q && q !== root; q = q.parent) out.applyQuaternion(q.quaternion).add(q.position); return out; };
/** Turns a bone by q, given in the figure's axes. */
const turn = (b: THREE.Object3D, root: THREE.Object3D, q: THREE.Quaternion) => { turnOf(b.parent!, root, P); b.quaternion.premultiply(Q.copy(P).invert().multiply(q).multiply(P)); };
const corner = (a: number, b: number, c: number) => Math.acos(THREE.MathUtils.clamp((a * a + b * b - c * c) / (2 * a * b), -1, 1)), R1 = new THREE.Quaternion();
function stand(f: Figure, t: number) {
  for (const { hip, knee, ankle, clean } of f.feet) if (clean.length) [hip, knee, ankle].forEach((b, i) => b.quaternion.copy(clean[i])); // the mixer only writes what has changed, so hand it back what it last wrote
  f.mixer.setTime(t);
  for (const { hip, knee, ankle, tilt, lift, clean } of f.feet) {
    [hip, knee, ankle].forEach((b, i) => (clean[i] ??= new THREE.Quaternion()).copy(b.quaternion));
    turnOf(ankle, f.root, F).premultiply(tilt);
    if (Math.abs(lift) > 1e-4) {
      placeOf(hip, f.root, H); placeOf(knee, f.root, K); placeOf(ankle, f.root, A); const a = H.distanceTo(K), b = K.distanceTo(A); V.copy(A).setY(A.y + lift); const d = Math.min(V.distanceTo(H), (a + b) * 0.9998);
      X.crossVectors(W.copy(H).sub(K), A.clone().sub(K)).normalize(); turn(knee, f.root, R1.setFromAxisAngle(X, corner(a, b, d) - corner(a, b, H.distanceTo(A))));
      placeOf(ankle, f.root, A); turn(hip, f.root, R1.setFromUnitVectors(A.sub(H).normalize(), V.sub(H).normalize()));
    }
    ankle.quaternion.copy(turnOf(ankle.parent!, f.root, P).invert().multiply(F));
  }
}

const view = new THREE.Frustum(), pv = new THREE.Matrix4(), ball = new THREE.Sphere();
/** Breathes whoever is close enough to be seen doing it. */
export function updateCrew(t: number, cam: THREE.PerspectiveCamera, calm: boolean, low: boolean) {
  cam.updateMatrixWorld(); view.setFromProjectionMatrix(pv.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse)); air.value = calm ? 0 : 1;
  for (const f of figures) {
    f.root.getWorldPosition(f.at); const d = f.at.distanceTo(cam.position) * Math.tan((cam.fov * Math.PI) / 360) / 0.364, cut = (low ? 6 : 12.5) * (f.light ? 0.92 : 1); // as far as it would look through a 40 degree lens
    if (d > cut !== f.light) { f.light = d > cut; f.near.visible = !f.light; f.far.visible = f.light; }
    if (d > 60 || !view.intersectsSphere(ball.set(V.copy(f.at).setY(f.at.y + f.mid), 1.3))) continue;
    if (calm) { if (!f.still) stand(f, 0); f.still = true; } else { stand(f, (t + f.off) % LOOP); f.still = false; }
  }
}
/** Is the pointer on him? A capsule, nothing finer. */
export function captainAt(ray: THREE.Ray, reach = 45) {
  return figures.some((f) => { let g: THREE.Object3D | null = f.root; while (g) { if (!g.visible) return false; g = g.parent; } if (f.at.distanceTo(ray.origin) > reach) return false; const r = 0.3; return ray.distanceSqToSegment(V.set(f.at.x, f.at.y + f.mid - f.tall + r, f.at.z), W.set(f.at.x, f.at.y + f.mid + f.tall - r, f.at.z)) < r * r; });
}
