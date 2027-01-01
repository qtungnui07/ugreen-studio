import { useEffect, useRef, useState } from "react";
import * as THREE from "three";
import { invoke } from "@tauri-apps/api/core";
import { buildProfile } from "./variants";
import type { Profile } from "@/lib/models";
import type { AncMode, EqPreset } from "@/lib/types";
import { cn } from "@/lib/utils";

/**
 * Rotatable 3D headphones with animated sound waves (three.js, WebGL).
 *
 * The stage is purely illustrative: it reacts to the real device state passed
 * in through props (noise-control mode, EQ preset, game mode, spatial audio)
 * but never invents or displays a measurement. Only the effects use the theme accent.
 */
export function Headphone3D({
  profile: { model: id, finish },
  className,
  noise,
  eq,
  gameMode,
  spatialAudio,
}: {
  profile: Profile;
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

    scene.add(new THREE.HemisphereLight(0xffffff, 0x9892aa, 1.6));
    const key = new THREE.DirectionalLight(0xfff6ec, 2.5);
    key.position.set(3, 5, 4);
    scene.add(key);
    const rim = new THREE.DirectionalLight(0xc8ddff, 4);
    rim.position.set(-3, 2, -3);
    scene.add(rim);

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

    const model = buildProfile(hp, { model: id, finish });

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

    const orbits = [-0.58, 0, 0.58].map(tilt => {
      const group = new THREE.Group();
      group.rotation.z = tilt;
      group.rotation.x = 0.12;
      const track = add(new THREE.TorusGeometry(2.42, 0.006, 6, 128),
        new THREE.MeshBasicMaterial({ color: 0xbcdfff, transparent: true, opacity: 0.32 }), group);
      track.rotation.x = Math.PI / 2;
      const point = add(new THREE.SphereGeometry(0.055, 16, 16), glow, group);
      add(new THREE.SphereGeometry(0.125, 16, 16), new THREE.MeshBasicMaterial({
        color: 0xbdffd8, transparent: true, opacity: 0.18, depthWrite: false,
      }), point);
      scene.add(group);
      return { group, point };
    });

    // Ambient dust.
    const dustPositions = new Float32Array(1500 * 3);
    for (let index = 0; index < dustPositions.length; index++) {
      dustPositions[index] = (Math.random() - 0.5) * 14;
    }
    const dustGeometry = new THREE.BufferGeometry();
    dustGeometry.setAttribute("position", new THREE.BufferAttribute(dustPositions, 3));
    const dustMaterial = new THREE.PointsMaterial({ size: 0.025, transparent: true, opacity: 0.26 });
    const dust = new THREE.Points(dustGeometry, dustMaterial);
    scene.add(dust);

    // Re-read theme colours from the CSS custom properties on the host.
    const paint = () => {
      const styles = getComputedStyle(host);
      const accent = styles.getPropertyValue("--color-accent").trim() || "#52e0cd";
      glow.color.set(accent);
      domeMaterial.color.set(accent);
      dustMaterial.color.set(accent);
      for (const material of waveMaterials) material.color.set(accent);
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
      const distance = Math.max(9.1, 8.6 / camera.aspect);
      camera.position.set(0, distance * 0.17, distance);
      camera.lookAt(0, -0.26, 0);
      camera.updateProjectionMatrix();
    };
    const resizeObserver = new ResizeObserver(resize);
    resizeObserver.observe(host);
    resize();

    // Horizontal drag rotates the headphones with a little inertia.
    let rotationY = -0.78;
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
    let audioTime = 0;
    let lastRead = -100;
    let received = -500;
    let reading = false;
    let bands: number[] = [];
    const levels = new Float32Array(24);

    const ticks = (ms: number) => {
      const dt = Math.min((ms - previous) / 1000, 0.05);
      previous = ms;
      const current = stateRef.current;
      t += dt * (calm ? 0.15 : 1) * (current.gameMode ? 1.6 : 1);
      kickRef.current *= 0.94;

      if (dragX === null) {
        rotationY += spinVelocity;
        spinVelocity *= 0.93;
      }

      hp.rotation.y = rotationY + (calm || dragX !== null ? 0 : Math.sin(t * 0.5) * 0.09);
      model.led.color.setHex(current.noise === null ? 0x111215 : 0xbdffd8);
      hp.position.y = calm ? 0 : Math.sin(t * 1.4) * 0.07;
      hp.scale.setScalar(1 + Math.sin(kickRef.current * Math.PI) * 0.08);

      if (!reading && !document.hidden && ms - lastRead >= 32) {
        lastRead = ms;
        reading = true;
        void invoke<number[]>("output_bands").then((data) => {
          bands = data;
          received = performance.now();
        }).catch(() => { bands = []; }).finally(() => { reading = false; });
      }
      let peak = 0;
      levels.forEach((value, i) => {
        const target = ms - received < 160 ? bands[i] ?? 0 : 0;
        const smooth = target + (value-target)*Math.exp(-dt*(target > value ? 50 : 16));
        levels[i] = smooth < 0.012 ? 0 : smooth;
        peak = Math.max(peak, levels[i]);
      });
      audioTime += dt * peak * (calm ? 0.15 : 1.6);
      const profile = noiseProfile(current.noise, audioTime);

      for (let index = 0; index < waves.length; index++) {
        const wave = waves[index];
        const material = waveMaterials[index];
        if (!wave || !material) continue;
        wave.visible = peak > 0;
        if (!wave.visible) continue;
        const k = (audioTime * 0.22 + index / WAVE_COUNT) % 1;
          const radius = 2.72 - k * (2.72 - Math.max(1.65, profile.stop));
        const positions = wave.geometry.getAttribute("position") as THREE.BufferAttribute;
        for (let j = 0; j < WAVE_POINTS; j++) {
          const angle = (j / WAVE_POINTS) * Math.PI * 2;
          const amplitude = levels[Math.floor(j * 72 / WAVE_POINTS) % 24] ?? 0;
          const q = radius + amplitude * 0.26;
          positions.setXYZ(
            j,
            Math.cos(angle) * q,
            -0.3 + Math.sin(angle * 5 - audioTime * 2) * amplitude * 0.22,
            Math.sin(angle) * q,
          );
        }
        positions.needsUpdate = true;
        material.opacity = Math.sin(k * Math.PI) * profile.waveOpacity * peak;
      }

      for (let index = 0; index < bars.length; index++) {
        const bar = bars[index];
        if (!bar) continue;
        const level = levels[index % 24] ?? 0;
        bar.scale.y = 0.04 + level * level * (calm ? 0.32 : 1.05);
        bar.position.y = -1.7 + bar.scale.y / 2;
      }

      domeMaterial.opacity += (profile.domeOpacity * 0.14 - domeMaterial.opacity) * 0.08;
      dome.rotation.y = audioTime * 0.15;

      orbits.forEach(({ group, point }, index) => {
        group.visible = current.spatialAudio;
        const angle = (calm ? 0 : audioTime * 1.6) + index * Math.PI * 2 / 3;
        point.position.set(Math.cos(angle) * 2.42, 0, Math.sin(angle) * 2.42);
      });

      dust.rotation.y = t * 0.03;

      renderer.render(scene, camera);
      frame = requestAnimationFrame(ticks);
    };
    frame = requestAnimationFrame(ticks);

    return () => {
      cancelAnimationFrame(frame);
      model.dispose();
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
  }, [id, finish]);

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
