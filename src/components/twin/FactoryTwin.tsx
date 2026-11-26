"use client";

/**
 * Stylised 3D floor (§7A). Boxes and cylinders stand in for GLB models. The camera
 * looks down with a slight tilt and flies to a machine when it is focused.
 *
 * Labels are ordinary DOM in the main React tree, positioned from the camera each frame.
 * drei's <Html> was dropped: its separate React roots crashed the page on focus.
 */
import { CameraControls } from "@react-three/drei";
import { Canvas, useFrame } from "@react-three/fiber";
import { Bloom, DepthOfField, EffectComposer } from "@react-three/postprocessing";
import { useReducedMotion } from "motion/react";
import { useEffect, useRef, useState, type ComponentRef, type RefObject } from "react";
import { Vector3, type Mesh, type MeshStandardMaterial } from "three";
import { PeekCard } from "@/components/motion/PeekCard";
import { dur } from "@/lib/motion/tokens";
import type { StageProps } from "./FloorPlan2D";
import { glow, SPACING, STATE_LABEL, type Placed } from "./layout";
import { Peek } from "./Peek";

type Shape = { kind: "box" | "cylinder"; size: [number, number, number] };
const SHAPES: Record<string, Shape> = {
  compressor: { kind: "cylinder", size: [1.1, 2, 1.1] },
  injection_molder: { kind: "box", size: [3.6, 1.6, 1.6] },
  cnc: { kind: "box", size: [2.4, 2, 2] },
  furnace: { kind: "cylinder", size: [2, 3, 2] },
  chiller: { kind: "box", size: [3, 2.2, 2] },
  pump: { kind: "cylinder", size: [0.8, 1, 0.8] },
  conveyor: { kind: "box", size: [4.5, 0.5, 1] },
  boiler: { kind: "cylinder", size: [1.5, 2.8, 1.5] },
};

type Anchors = RefObject<Map<string, HTMLElement>>;
type Point = { key: string; x: number; y: number; z: number };

/** Moves each label to where its 3D point currently appears. */
function Projector({ points, anchors }: { points: Point[]; anchors: Anchors }) {
  const scratch = useRef(new Vector3());
  useFrame(({ camera, size }) => {
    for (const p of points) {
      const node = anchors.current.get(p.key);
      if (!node) continue;
      const v = scratch.current.set(p.x, p.y, p.z).project(camera);
      const visible = v.z < 1 && Math.abs(v.x) < 1.1 && Math.abs(v.y) < 1.1;
      node.style.visibility = visible ? "visible" : "hidden";
      node.style.transform = `translate(-50%, -50%) translate(${((v.x + 1) / 2) * size.width}px, ${((1 - v.y) / 2) * size.height}px)`;
    }
  });
  return null;
}

function Machine({
  m,
  focused,
  onFocus,
  animate,
}: {
  m: Placed;
  focused: boolean;
  onFocus: () => void;
  animate: boolean;
}) {
  const mesh = useRef<Mesh>(null);
  const [hover, setHover] = useState(false);
  const shape = SHAPES[m.type] ?? SHAPES.cnc;
  const [w, h, d] = shape.size;
  const color = glow(m);

  useFrame(({ clock }) => {
    const material = mesh.current?.material as MeshStandardMaterial | undefined;
    if (!material) return;
    const base = m.state === "off" ? 0.05 : 0.5;
    material.emissiveIntensity =
      animate && m.state === "idle" ? base + Math.sin(clock.elapsedTime * 3) * 0.35 : base;
  });

  return (
    <group position={[m.x, 0, m.z]} rotation={[0, m.rot, 0]}>
      <mesh
        ref={mesh}
        position={[0, h / 2 + (hover ? 0.3 : 0), 0]}
        onClick={(e) => (e.stopPropagation(), onFocus())}
        onPointerOver={() => setHover(true)}
        onPointerOut={() => setHover(false)}
      >
        {shape.kind === "box" ? <boxGeometry args={shape.size} /> : <cylinderGeometry args={[w, w, h, 24]} />}
        <meshStandardMaterial color={color} emissive={color} roughness={0.45} metalness={0.3} />
      </mesh>
      {focused && (
        <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.05, 0]}>
          <ringGeometry args={[Math.max(w, d) * 0.9, Math.max(w, d) * 0.9 + 0.15, 48]} />
          <meshBasicMaterial color="#f6f1ea" />
        </mesh>
      )}
    </group>
  );
}

/** Calls onSlow once if the scene stays under 30 fps for two seconds. */
function FpsGuard({ onSlow }: { onSlow: () => void }) {
  const state = useRef({ frames: 0, time: 0, slow: 0, warmup: 0, done: false });
  useFrame((_, delta) => {
    const s = state.current;
    if (s.done || document.hidden) return;
    if ((s.warmup += delta) < 3) return; // shader compilation is not the frame rate
    s.frames++;
    s.time += delta;
    if (s.time < 1) return;
    s.slow = s.frames / s.time < 30 ? s.slow + 1 : 0;
    s.frames = s.time = 0;
    if (s.slow >= 2) {
      s.done = true;
      onSlow();
    }
  });
  return null;
}

/** Lives inside the Canvas so the controls exist when its effects run. */
function Rig({
  target,
  overview,
}: {
  target: Placed | undefined;
  overview: { cx: number; cz: number; height: number };
}) {
  const controls = useRef<ComponentRef<typeof CameraControls>>(null);
  const reduced = useReducedMotion();
  const [flying, setFlying] = useState(false);
  const { cx, cz, height } = overview;
  const [fx, fz] = [target?.x, target?.z];

  useEffect(() => {
    const c = controls.current;
    if (!c) return;
    c.smoothTime = dur.camera / 3;
    if (fx !== undefined && fz !== undefined) void c.setLookAt(fx + 4, 7, fz + 9, fx, 1, fz, !reduced);
    else void c.setLookAt(cx, height, cz + height * 0.45, cx, 0, cz, !reduced);
    if (reduced) return;
    setFlying(true);
    const timer = setTimeout(() => setFlying(false), dur.camera * 1000);
    return () => clearTimeout(timer);
  }, [fx, fz, cx, cz, height, reduced]);

  return (
    <>
      <CameraControls ref={controls} makeDefault maxPolarAngle={Math.PI / 2.2} />
      <EffectComposer>
        <Bloom luminanceThreshold={0.6} intensity={0.5} mipmapBlur />
        <DepthOfField focusDistance={0.01} focalLength={0.05} bokehScale={flying ? 4 : 0} />
      </EffectComposer>
    </>
  );
}

export default function FactoryTwin({
  layout,
  focusId,
  onFocus,
  onSlow,
}: StageProps & { onSlow: () => void }) {
  const reduced = useReducedMotion();
  const focus = layout.machines.find((m) => m.id === focusId);
  const cx = layout.width / 2 - SPACING.x / 2;
  const cz = layout.depth / 2 - SPACING.z / 2;
  // Far enough to fit the longest lane and all the lanes in a wide viewport.
  const height = Math.max(layout.width * 0.6, layout.depth * 1.1);
  const anchors = useRef(new Map<string, HTMLElement>());
  const anchor = (key: string) => (node: HTMLDivElement | null) => {
    if (node) anchors.current.set(key, node);
    else anchors.current.delete(key);
  };
  const points: Point[] = [
    ...layout.machines.map((m) => ({
      key: m.id,
      x: m.x,
      y: (SHAPES[m.type] ?? SHAPES.cnc).size[1] + 0.8,
      z: m.z,
    })),
    ...layout.lanes.map((l) => ({ key: `lane:${l.key}`, x: cx - layout.width / 2 - 2.5, y: 0.1, z: l.z })),
  ];

  return (
    <div className="relative h-full w-full overflow-hidden">
      <Canvas camera={{ position: [cx, height, cz + height * 0.45], fov: 45 }} dpr={[1, 1.75]}>
        <color attach="background" args={["#0e0b09"]} />
        <ambientLight intensity={0.55} />
        <directionalLight position={[10, 20, 8]} intensity={1.4} color="#ffd9ad" />
        {layout.lanes.map((lane) => (
          <group key={lane.key} position={[cx, 0, lane.z]}>
            <mesh rotation={[-Math.PI / 2, 0, 0]}>
              <planeGeometry args={[layout.width, SPACING.z - 0.6]} />
              <meshStandardMaterial color="#231d18" />
            </mesh>
          </group>
        ))}
        {layout.machines.map((m) => (
          <Machine
            key={m.id}
            m={m}
            focused={m.id === focusId}
            onFocus={() => onFocus(m.id)}
            animate={!reduced}
          />
        ))}
        <Rig target={focus} overview={{ cx, cz, height }} />
        <Projector points={points} anchors={anchors} />
        <FpsGuard onSlow={onSlow} />
      </Canvas>
      {layout.lanes.map((lane) => (
        <div
          key={lane.key}
          ref={anchor(`lane:${lane.key}`)}
          className="pointer-events-none invisible absolute top-0 left-0"
        >
          <span className="text-card-cream/60 text-[10px] whitespace-nowrap">{lane.name}</span>
        </div>
      ))}
      {layout.machines.map((m) => (
        <div key={m.id} ref={anchor(m.id)} className="invisible absolute top-0 left-0">
          <PeekCard peek={<Peek machine={m} />}>
            <button
              type="button"
              onClick={() => onFocus(m.id)}
              aria-label={`${m.name}, ${STATE_LABEL[m.state]}`}
              className="bg-night/80 text-card-cream rounded-full px-2 py-0.5 text-[10px] whitespace-nowrap"
            >
              {m.name}
            </button>
          </PeekCard>
        </div>
      ))}
    </div>
  );
}
