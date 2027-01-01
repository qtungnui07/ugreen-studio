import * as T from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { colors, type Profile } from '@/lib/models';
import { buildMax5c } from './max5c';

// Stylized silhouettes for profiles without measured dimensions.
export function buildProfile(root: T.Group, { model, finish }: Profile) {
  const color = colors[finish];
  if (model === 'max5c') return buildMax5c(root, color);
  const shell = new T.MeshStandardMaterial({ color, roughness: .38 });
  const pad = new T.MeshStandardMaterial({ color: new T.Color(color).multiplyScalar(.55) });
  const trim = new T.MeshStandardMaterial({ color: 0x999999, metalness: .55, roughness: .32 });
  const led = new T.MeshBasicMaterial();
  function part(parent: T.Group, geometry: T.BufferGeometry, material: T.Material, x: number, y: number, z = 0) {
    const mesh = new T.Mesh(geometry, material);
    mesh.position.set(x, y, z);
    parent.add(mesh);
    return mesh;
  }
  const oval = () => new T.SphereGeometry(1, 48, 32);
  const buds = model === 'x5' || model === 'x6';
  if (!buds) {
    part(root, new T.TorusGeometry(1.22, .13, 24, 80, Math.PI), shell, 0, .13).scale.z = 1.8;
    part(root, new T.TorusGeometry(1.1, .105, 24, 60, 2.1), pad, 0, .13).rotation.z = .52;
  }
  for (const side of [-1, 1]) {
    const g = new T.Group();
    root.add(g);
    g.position.set(side * (buds ? .88 : 1.16), buds ? .15 : -.65, 0);
    g.rotation.set(.1, -side * (buds ? .6 : .18), -side * .15);
    if (buds) {
      const slim = model === 'x5';
      part(g, oval(), pad, -side * .46, .04).scale.set(.32,.29,.29);
      part(g, oval(), shell, 0, 0).scale.set(.54,.62,.55);
      part(g, new RoundedBoxGeometry(slim ? .45 : .71, slim ? 1.38 : 1, .31, 8, .155), shell, 0, slim ? -.34 : -.12, .41);
      part(g, oval(), trim, 0, .17, .57).scale.set(.13,.13,.018);
      part(g, oval(), led, 0, -.29, .57).scale.set(.04,.04,.015);
    } else {
      const flat = model === 'max5s';
      part(g, new RoundedBoxGeometry(.15,.91,.32,5,.06), shell, side*.16,.64);
      part(g, new T.TorusGeometry(.52,.17,24,64), pad, -side*.22,0).rotation.y = Math.PI/2;
      part(g, oval(), shell, 0,0).scale.set(.33,.78,.65);
      if (flat) part(g, new RoundedBoxGeometry(.26,1.27,1.04,10,.13), shell,side*.21,0);
      if (model !== 'other') part(g, new T.TorusGeometry(flat ? .39 : .49,.018,12,64), trim,side*(flat ? .345 : .22),0).rotation.y = Math.PI/2;
      part(g, oval(), led, side*.22,-.46,.29).scale.set(.04,.04,.04);
    }
  }
  return { led, dispose: () => led.dispose() };
}
