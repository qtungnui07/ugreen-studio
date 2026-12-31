import { useEffect, useRef, useState } from "react";
import * as THREE from "three";
import type { AncMode, EqPreset } from "@/lib/types";
import { cn } from "@/lib/utils";

/**
 * Rotatable 3D headphones with animated sound waves (three.js, WebGL).
 *
 * The stage is purely illustrative: it reacts to the real device state passed
 * in through props (noise-control mode, EQ preset, game mode, spatial audio)
 * but never invents or displays a measurement. Colours are read from the CSS
 * theme tokens (`--color-accent`, `--color-shell`), so light/dark mode and the
 * violet game-mode accent are picked up automatically.
 */
export function Headphone3D({
  className,
  noise,
  eq,
  gameMode,
  spatialAudio,
}: {
  className?: string;
  /** `null` while disconnected or before the first status read. */
  noise: AncMode | null;
  eq: EqPreset | null;
  gameMode: boolean;
  spatialAudio: boolean;
}) {
  const hostRef = useRef<HTMLDivElement | null>(null);
  const stateRef = useRef({ noise, eq, gameMode, spatialAudio });
  const kickRef = useRef(1);
  const [unavailable, setUnavailable] = useState(false);

  // Feed the latest confirmed state into the running animation loop.
  useEffect(() => {
    stateRef.current = { noise, eq, gameMode, spatialAudio };
    kickRef.current = 1;
  }, [noise, eq, gameMode, spatialAudio]);

  useEffect(() => {
    const host = hostRef.current;
    if (!host) return;

    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
    } catch {
      setUnavailable(true);
      return;
    }

    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    renderer.domElement.style.position = "absolute";
    renderer.domElement.style.inset = "0";
    renderer.domElement.style.width = "100%";
    renderer.domElement.style.height = "100%";
    host.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(38, 1, 0.1, 100);

    scene.add(new THREE.HemisphereLight(0xffffff, 0x223344, 0.9));
    const key = new THREE.DirectionalLight(0xffffff, 0.8);
    key.position.set(3, 5, 4);
    scene.add(key);
    const rim = new THREE.PointLight(0x52e0cd, 1.4, 12);
    rim.position.set(-3, 1, -2);
    scene.add(rim);

    const shell = new THREE.MeshStandardMaterial({ metalness: 0.65, roughness: 0.32, color: 0x3a4658 });
    const soft = new THREE.MeshStandardMaterial({ color: 0x161c26, roughness: 0.85 });
    const glow = new THREE.MeshBasicMaterial({ color: 0x52e0cd });

    const hp = new THREE.Group();
    scene.add(hp);

    const add = (
      geometry: THREE.BufferGeometry,
      material: THREE.Material,
      parent: THREE.Object3D = hp,
    ): THREE.Mesh => {
      const mesh = new THREE.Mesh(geometry, material);
      parent.add(mesh);
      return mesh;
    };

    // Headband
    add(new THREE.TorusGeometry(1.4, 0.13, 20, 90, Math.PI), shell);
    const innerBand = add(new THREE.TorusGeometry(1.27, 0.08, 16, 60, Math.PI * 0.56), soft);
    innerBand.rotation.z = Math.PI * 0.22;

    // Ear cups: outer shell, lid, cushion and glowing ring + dot
    for (const side of [-1, 1]) {
      const cup = new THREE.Group();
      cup.position.set(side * 1.4, -0.3, 0);
      cup.scale.z = 0.85;
      hp.add(cup);

      const body = add(new THREE.CylinderGeometry(0.66, 0.66, 0.34, 48), shell, cup);
      body.rotation.z = Math.PI / 2;

      const lid = add(new THREE.SphereGeometry(0.66, 48, 24), shell, cup);
      lid.scale.x = 0.3;
      lid.position.x = side * 0.16;

      const pad = add(new THREE.TorusGeometry(0.48, 0.18, 20, 60), soft, cup);
      pad.rotation.y = Math.PI / 2;
      pad.position.x = -side * 0.25;

      const led = add(new THREE.TorusGeometry(0.34, 0.025, 12, 60), glow, cup);
      led.rotation.y = Math.PI / 2;
      led.position.x = side * 0.34;

      const dot = add(new THREE.SphereGeometry(0.09, 20, 20), glow, cup);
      dot.position.x = side * 0.37;
    }

    // Sound-wave rings travelling around the headband.
    const WAVE_COUNT = 7;
    const WAVE_POINTS = 160;
    const waveMaterials: THREE.LineBasicMaterial[] = [];
    const waves: THREE.LineLoop[] = [];
    for (let index = 0; index < WAVE_COUNT; index++) {
      const geometry = new THREE.BufferGeometry();
      geometry.setAttribute("position", new THREE.BufferAttribute(new Float32Array(WAVE_POINTS * 3), 3));
      const material = new THREE.LineBasicMaterial({ transparent: true });
      waveMaterials.push(material);
      const line = new THREE.LineLoop(geometry, material);
      scene.add(line);
      waves.push(line);
    }

    // Circular spectrum bars below the headphones.
    const BAR_COUNT = 72;
    const bars: THREE.Mesh[] = [];
    for (let index = 0; index < BAR_COUNT; index++) {
      const angle = (index / BAR_COUNT) * Math.PI * 2;
      const bar = add(new THREE.BoxGeometry(0.05, 1, 0.05), glow, scene);
      bar.position.set(Math.cos(angle) * 2.3, -1.7, Math.sin(angle) * 2.3);
      bars.push(bar);
    }

    // Wireframe dome that becomes visible with active noise cancellation.
    const domeMaterial = new THREE.MeshBasicMaterial({ wireframe: true, transparent: true, opacity: 0 });
    const dome = add(new THREE.IcosahedronGeometry(2.25, 2), domeMaterial, scene);

    // Orbiting point shown when spatial audio is on.
    const orb = add(new THREE.SphereGeometry(0.12, 20, 20), glow, scene);
    orb.visible = false;

    // Ambient dust.
    const dustPositions = new Float32Array(1500 * 3);
    for (let index = 0; index < dustPositions.length; index++) {
      dustPositions[index] = (Math.random() - 0.5) * 14;
    }
    const dustGeometry = new THREE.BufferGeometry();
    dustGeometry.setAttribute("position", new THREE.BufferAttribute(dustPositions, 3));
    const dustMaterial = new THREE.PointsMaterial({ size: 0.025, transparent: true, opacity: 0.6 });
    const dust = new THREE.Points(dustGeometry, dustMaterial);
    scene.add(dust);

    // Re-read theme colours from the CSS custom properties on the host.
    const paint = () => {
      const styles = getComputedStyle(host);
      const accent = styles.getPropertyValue("--color-accent").trim() || "#52e0cd";
      const shellColor = styles.getPropertyValue("--color-shell").trim() || "#3a4658";
      glow.color.set(accent);
      domeMaterial.color.set(accent);
      dustMaterial.color.set(accent);
      for (const material of waveMaterials) material.color.set(accent);
      rim.color.set(accent);
      shell.color.set(shellColor);
    };
    paint();

    const themeQuery = window.matchMedia("(prefers-color-scheme: dark)");
    themeQuery.addEventListener("change", paint);
    const mutations = new MutationObserver(paint);
    mutations.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ["data-game", "data-theme", "class"],
    });

    // Camera framing: keep the headphones in view at every stage size.
    const resize = () => {
      const width = host.clientWidth;
      const height = host.clientHeight;
      if (width === 0 || height === 0) return;
      renderer.setSize(width, height);
      camera.aspect = width / height;
      const distance = Math.max(7, 9 / camera.aspect);
      camera.position.set(0, distance * 0.28, distance);
      camera.lookAt(0, -0.2, 0);
      camera.updateProjectionMatrix();
    };
    const resizeObserver = new ResizeObserver(resize);
    resizeObserver.observe(host);
    resize();

    // Horizontal drag rotates the headphones with a little inertia.
    let rotationY = 0.45;
    let spinVelocity = 0;
    let dragX: number | null = null;
    const onPointerDown = (event: PointerEvent) => {
      dragX = event.clientX;
      try {
        host.setPointerCapture(event.pointerId);
      } catch {
        // Pointer capture is best-effort (synthetic pointers may fail).
      }
    };
    const onPointerMove = (event: PointerEvent) => {
      if (dragX === null) return;
      spinVelocity = (event.clientX - dragX) * 0.008;
      rotationY += spinVelocity;
      dragX = event.clientX;
    };
    const endDrag = (event: PointerEvent) => {
      if (dragX === null) return;
      dragX = null;
      if (host.hasPointerCapture(event.pointerId)) host.releasePointerCapture(event.pointerId);
    };
    host.addEventListener("pointerdown", onPointerDown);
    host.addEventListener("pointermove", onPointerMove);
    host.addEventListener("pointerup", endDrag);
    host.addEventListener("pointercancel", endDrag);

    const calm = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    let frame = 0;
    let previous = 0;
    let t = 0;

    const ticks = (ms: number) => {
      const dt = Math.min((ms - previous) / 1000, 0.05);
      previous = ms;
      const current = stateRef.current;
      t += dt * (calm ? 0.15 : 1) * (current.gameMode ? 1.6 : 1);
      kickRef.current *= 0.94;

      if (dragX === null) {
        rotationY += spinVelocity;
        spinVelocity *= 0.93;
        if (!calm) rotationY += dt * 0.18;
      }

      hp.rotation.y = rotationY;
      hp.position.y = calm ? 0 : Math.sin(t * 1.4) * 0.07;
      hp.scale.setScalar(1 + Math.sin(kickRef.current * Math.PI) * 0.08);

      const shape = eqShape(current.eq);
      const profile = noiseProfile(current.noise, t);

      for (let index = 0; index < waves.length; index++) {
        const wave = waves[index];
        const material = waveMaterials[index];
        if (!wave || !material) continue;
        const k = (t * 0.22 + index / WAVE_COUNT) % 1;
        const radius = 5 - k * (5 - profile.stop);
        const positions = wave.geometry.getAttribute("position") as THREE.BufferAttribute;
        for (let j = 0; j < WAVE_POINTS; j++) {
          const angle = (j / WAVE_POINTS) * Math.PI * 2;
          const amplitude = eqCurve(shape, angle);
          const q = radius + Math.sin(angle * 9 + t * 3 + index) * amplitude * 0.16;
          positions.setXYZ(
            j,
            Math.cos(angle) * q,
            -0.3 + Math.sin(angle * 5 - t * 2) * amplitude * 0.12,
            Math.sin(angle) * q,
          );
        }
        positions.needsUpdate = true;
        material.opacity = Math.sin(k * Math.PI) * profile.waveOpacity;
      }

      for (let index = 0; index < bars.length; index++) {
        const bar = bars[index];
        if (!bar) continue;
        const angle = (index / BAR_COUNT) * Math.PI * 2;
        bar.scale.y =
          0.05 + eqCurve(shape, angle) * (0.35 + 0.3 * Math.sin(t * 5 + index * 0.7) * Math.sin(t * 2 + index * 0.23));
      }

      domeMaterial.opacity += (profile.domeOpacity - domeMaterial.opacity) * 0.08;
      dome.rotation.y = t * 0.15;

      orb.visible = current.spatialAudio;
      orb.position.set(Math.cos(t * 2) * 2.6, Math.sin(t * 3) * 0.7, Math.sin(t * 2) * 2.6);

      dust.rotation.y = t * 0.03;

      renderer.render(scene, camera);
      frame = requestAnimationFrame(ticks);
    };
    frame = requestAnimationFrame(ticks);

    return () => {
      cancelAnimationFrame(frame);
      resizeObserver.disconnect();
      mutations.disconnect();
      themeQuery.removeEventListener("change", paint);
      host.removeEventListener("pointerdown", onPointerDown);
      host.removeEventListener("pointermove", onPointerMove);
      host.removeEventListener("pointerup", endDrag);
      host.removeEventListener("pointercancel", endDrag);
      scene.traverse((object) => {
        const disposable = object as unknown as {
          geometry?: { dispose(): void };
          material?: { dispose(): void } | Array<{ dispose(): void }>;
        };
        disposable.geometry?.dispose();
        if (Array.isArray(disposable.material)) {
          for (const material of disposable.material) material.dispose();
        } else {
          disposable.material?.dispose();
        }
      });
      renderer.dispose();
      renderer.forceContextLoss();
      if (renderer.domElement.parentNode === host) host.removeChild(renderer.domElement);
    };
  }, []);

  if (unavailable) {
    return (
      <div
        className={cn(
          "grid min-h-[240px] flex-1 place-items-center px-6 text-center text-[12.5px] leading-relaxed text-ink-faint",
          className,
        )}
        role="img"
        aria-label="3D headphones unavailable"
      >
        3D view unavailable: WebGL could not start on this system. Device controls still work below.
      </div>
    );
  }

  return (
    <div
      ref={hostRef}
      className={cn("relative min-h-0 w-full flex-1 cursor-grab touch-pan-y overflow-hidden active:cursor-grabbing", className)}
      role="img"
      aria-label="Rotatable 3D headphones. Drag horizontally to rotate."
    />
  );
}

/*
 * Animation shapes below are illustrative only: they shape the sound-wave
 * rings for each preset and are derived loosely from the relative band curves
 * in `EQ_META`, not from any measured frequency response of the headphones.
 */
interface EqShape {
  low: number;
  mid: number;
  high: number;
}

const EQ_SHAPES: Record<EqPreset, EqShape> = {
  classic: { low: 0.12, mid: 0.18, high: 0.2 },
  pop: { low: 0.1, mid: 0.62, high: 0.55 },
  bass: { low: 1.0, mid: 0.06, high: 0.08 },
  jazz: { low: 0.22, mid: 0.5, high: 0.4 },
  electronic: { low: 0.9, mid: 0.08, high: 0.6 },
  rock: { low: 0.62, mid: 0.4, high: 0.48 },
  treble: { low: 0.06, mid: 0.12, high: 0.95 },
  classical: { low: 0.15, mid: 0.5, high: 0.32 },
  unknown: { low: 0.1, mid: 0.1, high: 0.1 },
};

const IDLE_SHAPE: EqShape = { low: 0.1, mid: 0.12, high: 0.12 };

function eqShape(preset: EqPreset | null): EqShape {
  return preset ? EQ_SHAPES[preset] : IDLE_SHAPE;
}

function eqCurve(shape: EqShape, angle: number): number {
  const low = Math.pow(Math.max(0, Math.sin(angle)), 2);
  const mid = Math.pow(Math.abs(Math.cos(angle)), 4);
  const high = Math.abs(Math.sin(angle * 8));
  return Math.min(1, Math.max(0.08, 0.18 + shape.low * 0.82 * low + shape.mid * 0.7 * mid + shape.high * 0.55 * high));
}

interface NoiseProfile {
  /** Radius at which the travelling waves stop (smaller = closer to the headband). */
  stop: number;
  waveOpacity: number;
  domeOpacity: number;
}

function noiseProfile(mode: AncMode | null, t: number): NoiseProfile {
  switch (mode) {
    case "deep":
      return { stop: 2.4, waveOpacity: 0.72, domeOpacity: 0.28 };
    case "medium":
      return { stop: 2.15, waveOpacity: 0.7, domeOpacity: 0.22 };
    case "light":
      return { stop: 1.85, waveOpacity: 0.66, domeOpacity: 0.15 };
    case "adaptive":
      return {
        stop: 2 + Math.sin(t * 0.8) * 0.8,
        waveOpacity: 0.7,
        domeOpacity: 0.07 + Math.sin(t * 2) * 0.04,
      };
    case "transparency":
      return { stop: 0.4, waveOpacity: 0.62, domeOpacity: 0 };
    case "off":
      return { stop: 1.6, waveOpacity: 0.22, domeOpacity: 0 };
    default:
      // Disconnected, not yet read, or an unrecognized mode byte: quiet idle.
      return { stop: 1.4, waveOpacity: 0.22, domeOpacity: 0 };
  }
}
