"use client";

import { Canvas } from "@react-three/fiber";
import { ContactShadows, OrbitControls } from "@react-three/drei";
import RubiksCube, { type CubeApi } from "./RubiksCube";

export default function CubeStage({
  cubeRef,
  resetKey,
  n = 3,
}: {
  cubeRef: React.Ref<CubeApi>;
  resetKey: number;
  n?: 3 | 4 | 5;
}) {
  // Keep the cube at a similar visual size across sizes: pull the camera back
  // and relax the orbit bounds as N grows.
  const zoom = 1 + (n - 3) * 0.35;
  return (
    <Canvas
      camera={{ position: [4.6 * zoom, 4.2 * zoom, 5.4 * zoom], fov: 42 }}
      dpr={[1, 2]}
      gl={{ antialias: true, alpha: true }}
    >
      <ambientLight intensity={0.75} />
      <directionalLight position={[6, 8, 5]} intensity={1.4} />
      <directionalLight position={[-6, -4, -6]} intensity={0.35} />
      <group rotation={[0.12, -0.55, 0]}>
        <RubiksCube ref={cubeRef} resetKey={resetKey} n={n} />
      </group>
      <ContactShadows position={[0, -2.6 * zoom, 0]} opacity={0.45} scale={12 * zoom} blur={2.6} far={4} />
      <OrbitControls
        enablePan={false}
        minDistance={5}
        maxDistance={11 * zoom}
        rotateSpeed={0.9}
        dampingFactor={0.12}
      />
    </Canvas>
  );
}
