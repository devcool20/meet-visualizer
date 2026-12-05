import { useEffect, useRef, useState } from "react";
import * as THREE from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import type { FigureRotation } from "../lib/figure-rotation";
import type { MeetingSketch } from "@stash/meeting-spec";

export default function MeetingSolid({
  shape,
  rotation,
}: {
  shape: MeetingSketch;
  rotation: FigureRotation;
}) {
  const root = useRef<HTMLDivElement>(null);
  const sceneRef = useRef<{
    mesh: THREE.Mesh;
    camera: THREE.PerspectiveCamera;
    render: () => void;
  } | null>(null);
  const [unavailable, setUnavailable] = useState(false);
  useEffect(() => {
    const host = root.current;
    if (!host) return;
    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
    } catch {
      setUnavailable(true);
      return;
    }
    setUnavailable(false);
    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(38, 1, 0.1, 30);
    camera.position.set(2, 1.55, 4.3);
    renderer.setPixelRatio(Math.min(devicePixelRatio, 1.5));
    host.append(renderer.domElement);
    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enablePan = false;
    controls.enableZoom = false;
    const profile = new THREE.Shape();
    shape.points.forEach(([x, y], i) => {
      const u = (x - 120) / 87,
        v = (120 - y) / 87;
      if (i === 0) profile.moveTo(u, v);
      else profile.lineTo(u, v);
    });
    profile.closePath();
    const geometry = new THREE.ExtrudeGeometry(profile, {
      depth: 0.36,
      bevelEnabled: true,
      bevelSegments: 2,
      bevelSize: 0.025,
      bevelThickness: 0.025,
    });
    geometry.translate(0, 0, -0.18);
    const material = new THREE.MeshStandardMaterial({
      color: 0xbba8e0,
      roughness: 0.5,
    });
    const mesh = new THREE.Mesh(geometry, material);
    const edges = new THREE.EdgesGeometry(geometry, 35);
    const ink = new THREE.LineBasicMaterial({ color: 0x635179 });
    mesh.add(new THREE.LineSegments(edges, ink));
    scene.add(mesh, new THREE.HemisphereLight(0xfff3df, 0x77668a, 2));
    const key = new THREE.DirectionalLight(0xffffff, 2.5);
    key.position.set(-3, 5, 4);
    scene.add(key);
    const render = () => renderer.render(scene, camera);
    sceneRef.current = { mesh, camera, render };
    controls.addEventListener("change", render);
    const resize = new ResizeObserver(() => {
      camera.aspect = host.clientWidth / Math.max(1, host.clientHeight);
      camera.zoom = Math.min(1.24, Math.max(0.48, camera.aspect));
      camera.updateProjectionMatrix();
      renderer.setSize(host.clientWidth, host.clientHeight);
      render();
    });
    resize.observe(host);
    return () => {
      sceneRef.current = null;
      resize.disconnect();
      controls.dispose();
      geometry.dispose();
      edges.dispose();
      material.dispose();
      ink.dispose();
      renderer.dispose();
      renderer.domElement.remove();
    };
  }, [shape]);
  useEffect(() => {
    const scene = sceneRef.current;
    if (!scene) return;
    const basis = scene.camera.quaternion;
    scene.mesh.quaternion
      .copy(basis)
      .multiply(new THREE.Quaternion(...rotation))
      .multiply(basis.clone().invert());
    scene.mesh.quaternion.normalize();
    if (root.current)
      root.current.dataset.orientation = rotation
        .map((v) => v.toFixed(4))
        .join(",");
    scene.render();
  }, [rotation, shape]);
  return (
    <div
      className="meeting-solid-view"
      ref={root}
      aria-label="Rotatable 3D sketch"
    >
      {unavailable && (
        <svg
          viewBox="0 0 240 240"
          role="img"
          aria-label="3D unavailable. Closed outline"
        >
          <polygon
            points={shape.points.map((p) => p.join(",")).join(" ")}
            fill="#d4c5ee"
            stroke="#725b97"
            strokeWidth="2"
          />
        </svg>
      )}
    </div>
  );
}
