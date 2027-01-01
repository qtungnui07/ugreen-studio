import * as T from "three";
import { RoundedBoxGeometry } from "three/examples/jsm/geometries/RoundedBoxGeometry.js";

// Approximate HP203 dimensions in mm. Cup profiles run from the ear outwards.
export function buildMax5c(root: T.Group, tint = "#292a2e") {
  const model = new T.Group();
  model.scale.setScalar(0.017);
  root.add(model);
  const textures: T.Texture[] = [];
  const finish = (color: number, roughness: number, metalness = 0) =>
    new T.MeshStandardMaterial({ color, roughness, metalness });
  const abs = finish(0x292a2e, 0.44);
  const edge = finish(0x17181a, 0.35);
  const leather = finish(0x1b1a1c, 0.54);
  if (tint !== "#292a2e") {
    abs.color.set(tint);
    edge.color.set(tint).multiplyScalar(.65);
    leather.color.set(tint).multiplyScalar(.78);
  }
  const bronze = finish(0xd99e73, 0.29, 0.64);
  const grille = finish(0x08090a, 0.94);
  const silver = finish(0x969799, 0.42, 0.25);
  const led = new T.MeshBasicMaterial({ color: 0x74cfff });

  const grain = new Uint8Array(128 * 128);
  for (let i = 0; i < grain.length; i++) grain[i] = Math.random() * 255;
  const bump = new T.DataTexture(grain, 128, 128, T.RedFormat);
  bump.wrapS = bump.wrapT = T.RepeatWrapping;
  bump.repeat.set(6, 2);
  bump.magFilter = T.LinearFilter;
  bump.minFilter = T.LinearMipmapLinearFilter;
  bump.generateMipmaps = bump.needsUpdate = true;
  leather.bumpMap = bump;
  leather.bumpScale = 0.14;
  textures.push(bump);

  function part(parent: T.Object3D, geometry: T.BufferGeometry, material: T.Material, x = 0, y = 0, z = 0) {
    const mesh = new T.Mesh(geometry, material);
    mesh.position.set(x, y, z);
    parent.add(mesh);
    return mesh;
  }

  // Bend rectangular strips around the crown, keeping their broad flat faces.
  function arch(radius: number, depth: number, width: number, arc: number, material: T.Material) {
    // Subdivide the entire span so the middle of the crown bends too.
    const geo = new T.BoxGeometry(radius * arc, depth, width, 96, 8, 32);
    const pos = geo.getAttribute("position");
    const bevel = depth * 0.45;
    for (let i = 0; i < pos.count; i++) {
      const angle = pos.getX(i) / radius;
      const y = pos.getY(i), z = pos.getZ(i);
      const cy = T.MathUtils.clamp(y, bevel-depth/2, depth/2-bevel);
      const cz = T.MathUtils.clamp(z, bevel-width/2, width/2-bevel);
      const scale = bevel / Math.max(bevel, Math.hypot(y-cy, z-cz));
      const r = radius + cy + (y-cy)*scale;
      pos.setXYZ(i, r * Math.sin(angle), 20 + r * Math.cos(angle), cz + (z-cz)*scale);
    }
    geo.computeVertexNormals();
    part(model, geo, material);
  }
  arch(78, 6.6, 23, Math.PI, abs);
  arch(74.7, 1.4, 21, 2.82, edge);
  arch(71, 8, 22, 2.14, leather);

  function label(parent: T.Group, text: string, x: number, width: number, direction: number) {
    const canvas = document.createElement("canvas");
    const logo = text.length > 1;
    canvas.width = 512;
    canvas.height = logo ? 128 : 512;
    const ctx = canvas.getContext("2d")!;
    ctx.font = logo ? "bold 108px Arial" : "300px Arial";
    ctx.fillStyle = logo ? "#b4b4b6" : "#737377";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(text, 256, canvas.height / 2, 500);
    const map = new T.CanvasTexture(canvas);
    map.colorSpace = T.SRGBColorSpace;
    textures.push(map);
    const ink = new T.MeshStandardMaterial({ map, transparent: true, depthWrite: false });
    part(parent, new T.PlaneGeometry(width, logo ? width / 4 : width), ink, x).rotation.y = direction * Math.PI / 2;
  }

  for (const side of [-1, 1]) {
    part(model, new RoundedBoxGeometry(8, 17, 23, 4, 2), abs, side * 78, 14);
    part(model, new RoundedBoxGeometry(7, 2, 20, 3, 1), edge, side * 78, 5);
    part(model, new T.CylinderGeometry(4.6, 4.6, 22, 32), bronze, side * 77, -6);
    part(model, new RoundedBoxGeometry(12, 14, 17, 5, 5), edge, side * 77, -13);
    const cup = new T.Group();
    model.add(cup);
    cup.position.set(side * 65, -49, 0);
    cup.rotation.set(-0.09, side * 0.09, -side * 0.19);

    function oval(profile: [number, number][], material: T.Material) {
      const geo = new T.LatheGeometry(profile.map(([r, x]) => new T.Vector2(r, x)), 160);
      const mesh = part(cup, geo, material);
      mesh.rotation.z = -side * Math.PI / 2;
      mesh.scale.z = 0.8;
      return geo;
    }
    oval([[0,-11],[46,-11],[49,-10],[50,-8],[50,0],[49.8,4],[49,7],[47,10],[44,12],[38,14],[30,15.3],[20,16],[0,16]], abs);
    oval([[0,-14],[47,-14],[49,-13],[49.5,-12],[49,-10],[47,-9]], edge);
    oval([[0,-14.3],[36,-14.3]], grille);
    const pad = oval([[30,-13],[30,-25],[30.6,-30],[32,-33],[35,-35],[39,-35.6],[43,-35],[47,-33],[49,-30],[50,-26],[50,-18],[49,-15],[46,-13]], leather);
    const pos = pad.getAttribute("position");
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i);
      const a = Math.atan2(x, z);
      const r = Math.hypot(x, z);
      const crease = Math.pow(Math.max(0, Math.cos(36*a + 2*Math.sin(11*a) + y*0.12)), 4);
      const fold = crease * (0.55 + 0.3*Math.sin(19*a));
      pos.setXYZ(i, x*(1-fold/r), y + fold, z*(1-fold/r)*(0.73 + 0.27*(r-30)/20));
    }
    pad.computeVertexNormals();
    label(cup, "UGREEN", side*16.1, 28, side);
    label(cup, side === 1 ? "R" : "L", -side*14.6, 31, -side);

    // Place recessed vents and controls along the elliptical perimeter.
    function detail(angle: number, width: number, length: number, mat: T.Material, offset = 0, x = -3) {
      const y = Math.sin(angle), z = Math.cos(angle);
      const box = new RoundedBoxGeometry(width, length, 2, 3, 0.95);
      part(cup, box, mat, side*x, y*(50+offset), z*(40+offset)).rotation.x = -Math.atan2(40*y, 50*z);
    }
    detail(0.55, 4, 17, grille);
    for (let i = -5; i <= 5; i++) detail(0.55+i*0.027, 3, 0.42, edge, 0.16);
    detail(-1.85, 2, 4, grille);
    if (side === 1) {
      for (const a of [0.16,-0.09,-0.41,-0.77]) {
        detail(a, 5.6, 11, grille);
        detail(a, 4.7, 10, abs, 0.85);
      }
      detail(0.16, 3, 0.65, silver, 1.82);
      detail(0.16, 0.65, 3, silver, 1.82);
      detail(-0.09, 3, 0.65, silver, 1.82);
      detail(-0.58, 1.4, 1.4, led);
      detail(-1.26, 4.6, 11, silver);
      detail(-1.26, 3.6, 10, grille, 0.15);
      detail(-1.26, 0.8, 7, edge, 0.3);
    }
  }
  return { led, dispose: () => textures.forEach((texture) => texture.dispose()) };
}
