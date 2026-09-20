"use client";

import { useImperativeHandle, useMemo, useRef } from "react";
import * as THREE from "three";
import { useFrame } from "@react-three/fiber";
import {
  MATERIAL_FACES,
  stickerTexture,
} from "./textures";
import { sfx } from "@/lib/sfx";
import type { Move } from "@/lib/cube";

export type CubeSpeed = "fast" | "slow";

export type CubeApi = {
  enqueue: (moves: Move[], speed?: CubeSpeed) => void;
  /** stream-fed turn: buffered, animated the moment the cube is free */
  feedMove: (move: Move) => void;
  /** match the animation duration to the stream pacing (ms per turn) */
  setPace: (ms: number) => void;
  /** drop any buffered turns (reset / new solve) */
  clearPending: () => void;
  isBusy: () => boolean;
  onSettled: (cb: (() => void) | null) => void;
  celebrate: () => void;
  /** zero the animated-turn counter (call when starting a new solve) */
  resetTurns: () => void;
  /** fires with the 1-based index of each turn as it starts animating */
  onTurn: (cb: ((i: number) => void) | null) => void;
};

type Props = { ref?: React.Ref<CubeApi>; resetKey?: number; n?: 3 | 4 | 5 };

const SPACING = 1.04;
const HALF = SPACING / 2;
const CUBIE = 0.98;
const DURATIONS = { fast: 0.11, slow: 0.24 };

const easeInOut = (t: number) => (t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2);

// Face → axis + outward sign; clockwise viewed from outside = rotSign × 90°.
const FACE_SPEC: Record<string, { axis: "x" | "y" | "z"; sign: 1 | -1 }> = {
  U: { axis: "y", sign: 1 },
  D: { axis: "y", sign: -1 },
  R: { axis: "x", sign: 1 },
  L: { axis: "x", sign: -1 },
  F: { axis: "z", sign: 1 },
  B: { axis: "z", sign: -1 },
};

// Shared material cache: one gutter + one sticker material per face color —
// keeps big-N scenes light (729 stickers on a 7x7 would hate per-cubie clones).
const materialCache = new Map<string, THREE.MeshStandardMaterial>();

function Cubie({ position, max, colorFor }: { position: [number, number, number]; max: number; colorFor: (face: string) => THREE.Texture }) {
  const materials = useMemo(() => {
    const gutter = materialCache.get("gutter") as THREE.MeshStandardMaterial | undefined
      ?? (() => {
        const m = new THREE.MeshStandardMaterial({ color: "#101014", roughness: 0.85 });
        materialCache.set("gutter", m);
        return m;
      })();
    return MATERIAL_FACES.map((face, i) => {
      const axisIdx = Math.floor(i / 2); // 0=x, 1=y, 2=z into the [x,y,z] tuple
      const sign = i % 2 === 0 ? 1 : -1;
      const outward = position[axisIdx] === sign * max;
      if (!outward) return gutter;
      const mk = `sticker:${face}`;
      let m = materialCache.get(mk) as THREE.MeshStandardMaterial | undefined;
      if (!m) {
        m = new THREE.MeshStandardMaterial({ map: colorFor(face), roughness: 0.4 });
        materialCache.set(mk, m);
      }
      return m;
    });
  }, [position, max, colorFor]);

  return (
    <mesh position={[position[0] * HALF, position[1] * HALF, position[2] * HALF]} material={materials}>
      <boxGeometry args={[CUBIE, CUBIE, CUBIE]} />
    </mesh>
  );
}

type Anim = {
  pivot: THREE.Group;
  cubies: THREE.Object3D[];
  axis: "x" | "y" | "z";
  target: number;
  elapsed: number;
  duration: number;
};

export default function RubiksCube({ ref, resetKey = 0, n = 3 }: Props) {
  const rootRef = useRef<THREE.Group>(null);
  const queue = useRef<{ move: Move; speed: CubeSpeed }[]>([]);
  const pending = useRef<{ move: Move; speed: CubeSpeed }[]>([]);
  const paceMs = useRef(0);
  const anim = useRef<Anim | null>(null);
  const settledCb = useRef<(() => void) | null>(null);
  const victory = useRef<{ t: number; dur: number } | null>(null);
  const turnCb = useRef<((i: number) => void) | null>(null);
  const turnCounter = useRef(0);

  const MAX = n - 1; // outward lattice coordinate (step-2 grid)

  const cubies = useMemo(() => {
    const list: [number, number, number][] = [];
    for (let x = -MAX; x <= MAX; x += 2)
      for (let y = -MAX; y <= MAX; y += 2)
        for (let z = -MAX; z <= MAX; z += 2)
          if (x !== 0 || y !== 0 || z !== 0) list.push([x, y, z]);
    return list;
  }, [MAX]);

  const colorFor = useMemo(() => (face: string) => stickerTexture(face as never), []);

  const parseMove = (move: Move) => {
    const match = /^(\d?)([URFDLB])('?2?)$/.exec(move);
    if (!match) throw new Error(`bad move: ${move}`);
    const depth = match[1] ? parseInt(match[1], 10) : 1;
    const face = match[2];
    const turns = match[3] === "'" ? 3 : match[3] === "2" ? 2 : 1;
    const spec = FACE_SPEC[face];
    // depth 1 = outer layer (±(N-1)); each further depth steps 2 inward
    const layer = spec.sign * (MAX - 2 * (depth - 1));
    const rotSign: 1 | -1 = spec.sign === 1 ? -1 : 1;
    return { spec, layer, turns, angle: rotSign * (Math.PI / 2) * turns };
  };

  useImperativeHandle(ref, () => ({
    enqueue: (moves, speed = "slow") => {
      moves.forEach((move) => queue.current.push({ move, speed }));
    },
    feedMove: (move) => {
      pending.current.push({ move, speed: "slow" });
    },
    setPace: (ms) => {
      paceMs.current = ms;
    },
    clearPending: () => {
      pending.current = [];
    },
    isBusy: () => anim.current !== null || queue.current.length > 0 || pending.current.length > 0,
    onSettled: (cb) => {
      settledCb.current = cb;
    },
    celebrate: () => {
      victory.current = { t: 0, dur: 1.5 };
    },
    resetTurns: () => {
      turnCounter.current = 0;
    },
    onTurn: (cb) => {
      turnCb.current = cb;
    },
  }));

  const startMove = (move: Move, speed: CubeSpeed) => {
    const root = rootRef.current;
    if (!root) return;
    const { spec, layer, angle } = parseMove(move);
    // Adaptive pacing: as the solve backlog grows (monster scrambles), spin
    // faster so the full solve stays watchable instead of taking minutes.
    const factor = Math.max(0.15, 1 - queue.current.length / 60);
    const pivot = new THREE.Group();
    root.add(pivot);
    // Copy first: attach() re-parents children while we iterate.
    const candidates = root.children.filter((child) => (child as THREE.Mesh).isMesh);
    const selected: THREE.Object3D[] = [];
    candidates.forEach((child) => {
      const coord = Math.round(child.position[spec.axis] / HALF);
      if (coord === layer) selected.push(child);
    });
    selected.forEach((c) => pivot.attach(c));
    // The counter and the tick are tied to the cube actually turning.
    turnCounter.current += 1;
    sfx.tick(turnCounter.current);
    turnCb.current?.(turnCounter.current);
    // Match the animation duration to the stream pacing for live replay.
    const paced =
      speed === "slow" && paceMs.current > 0
        ? Math.min(0.26, Math.max(0.06, paceMs.current / 1000))
        : DURATIONS[speed];
    anim.current = {
      pivot,
      cubies: selected,
      axis: spec.axis,
      target: angle,
      elapsed: 0,
      duration: paced * factor,
    };
  };

  const finalize = () => {
    const a = anim.current;
    const root = rootRef.current;
    if (!a || !root) return;
    a.pivot.rotation[a.axis] = a.target;
    a.pivot.updateMatrixWorld(true);
    [...a.cubies].forEach((c) => {
      root.attach(c);
      c.position.set(
        Math.round(c.position.x / HALF) * HALF,
        Math.round(c.position.y / HALF) * HALF,
        Math.round(c.position.z / HALF) * HALF
      );
      // Snap orientation to the nearest 90° multiple.
      const m = new THREE.Matrix4().makeRotationFromQuaternion(c.quaternion);
      const e = m.elements;
      for (let i = 0; i < 16; i++) e[i] = Math.round(e[i]);
      c.quaternion.setFromRotationMatrix(m);
      c.updateMatrix();
    });
    root.remove(a.pivot);
    anim.current = null;
  };

  useFrame((_, delta) => {
    // Victory lap: full 360° spin with a scale pulse.
    const v = victory.current;
    if (v && rootRef.current) {
      v.t += delta;
      const p = Math.min(1, v.t / v.dur);
      const ease = 1 - Math.pow(1 - p, 3);
      rootRef.current.rotation.y = ease * Math.PI * 2;
      rootRef.current.scale.setScalar((3 / n) * (1 + 0.15 * Math.sin(Math.PI * p)));
      if (p >= 1) {
        victory.current = null;
        rootRef.current.rotation.y = 0;
        rootRef.current.scale.setScalar(3 / n);
      }
    }

    const a = anim.current;
    if (a) {
      a.elapsed += delta;
      const t = Math.min(1, a.elapsed / a.duration);
      a.pivot.rotation[a.axis] = a.target * easeInOut(t);
      if (t >= 1) finalize();
    } else {
      // The cube is the clock: pull exactly one streamed turn when free.
      if (pending.current.length > 0) {
        const next = pending.current.shift()!;
        queue.current.push(next);
      }
      if (queue.current.length > 0) {
        const { move, speed } = queue.current.shift()!;
        startMove(move, speed);
      } else if (settledCb.current && !victory.current && pending.current.length === 0) {
        const cb = settledCb.current;
        settledCb.current = null;
        cb();
      }
    }
  });

  return (
    <group key={resetKey} ref={rootRef} dispose={null} scale={3 / n}>
      {cubies.map((p) => (
        <Cubie key={`${p[0]},${p[1]},${p[2]}`} position={p} max={MAX} colorFor={colorFor} />
      ))}
    </group>
  );
}
