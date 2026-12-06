import { useEffect, useRef, useState } from "react";
import * as THREE from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import {
  rollFigure,
  surfacePoint,
  type FigureRotation,
} from "../lib/figure-rotation";
import type { MeetingSketch } from "@stash/meeting-spec";

export default function MeetingSolid({
  shape,
  rotation,
  onOrbit,
  moveWithPointer = false,
  onMove,
}: {
  shape: MeetingSketch;
  rotation: FigureRotation;
  moveWithPointer?: boolean;
  onMove?: (x: number, y: number, phase: "start" | "move" | "release" | "cancel") => void;
  onOrbit?: (rotation: FigureRotation, settled: boolean) => void;
}) {
  const profileKey = JSON.stringify(shape.strokes ?? [shape.points]);
  const raisedInk = !!shape.strokes;
  const pointer = useRef<{
    id: number;
    point: ReturnType<typeof surfacePoint>;
    rotation: FigureRotation;
    moving: boolean;
  } | null>(null);
  const depth = shape.depth ?? 0.36;
  const root = useRef<HTMLDivElement>(null);
  const sceneRef = useRef<{
    mesh: THREE.Group;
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
    controls.enabled = !onOrbit;
    controls.enablePan = false;
    controls.enableZoom = false;
    const contours = JSON.parse(profileKey) as [number, number][][];
    const point = ([x, y]: [number, number]) => new THREE.Vector3((x - 120) / 87, (120 - y) / 87, 0);
    const material = new THREE.MeshStandardMaterial({ color: 0xbba8e0, roughness: 0.5, emissive: 0x24173b, emissiveIntensity: 0.27 });
    const outline = new THREE.LineBasicMaterial({ color: 0x635179 });
    const mesh = new THREE.Group();
    const geometries: THREE.BufferGeometry[] = [];
    if (raisedInk) {
      const radius = 0.037;
      const cap = new THREE.SphereGeometry(radius, 10, 8);
      geometries.push(cap);
      for (const stroke of contours) {
        const points = stroke.map(point).filter((p, i, list) => i === 0 || p.distanceToSquared(list[i - 1]) > 0.00001);
        if (points.length > 1) {
          const curve = points.length === 2
            ? new THREE.LineCurve3(points[0], points[1])
            : new THREE.CatmullRomCurve3(points);
          const tube = new THREE.TubeGeometry(curve, Math.min(216, Math.max(6, points.length * 3)), radius, 8, false);
          geometries.push(tube);
          mesh.add(new THREE.Mesh(tube, material));
        }
        for (const endpoint of points.length > 1 ? [points[0], points.at(-1)!] : points) {
          const end = new THREE.Mesh(cap, material);
          end.position.copy(endpoint);
          mesh.add(end);
        }
      }
    } else {
      const profile = new THREE.Shape();
      contours[0].map(point).forEach((p, i) => {
        if (i === 0) profile.moveTo(p.x, p.y);
        else profile.lineTo(p.x, p.y);
      });
      profile.closePath();
      const geometry = new THREE.ExtrudeGeometry(profile, {
        depth: 0.36, bevelEnabled: true, bevelSegments: 2, bevelSize: 0.025, bevelThickness: 0.025,
      });
      geometry.translate(0, 0, -0.18);
      const edges = new THREE.EdgesGeometry(geometry, 35);
      geometries.push(geometry, edges);
      mesh.add(new THREE.Mesh(geometry, material), new THREE.LineSegments(edges, outline));
    }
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
      geometries.forEach(geometry => geometry.dispose());
      material.dispose();
      outline.dispose();
      renderer.dispose();
      renderer.domElement.remove();
    };
  }, [profileKey, raisedInk, Boolean(onOrbit)]);
  useEffect(() => {
    const scene = sceneRef.current;
    if (!scene) return;
    const basis = scene.camera.quaternion;
    scene.mesh.quaternion
      .copy(basis)
      .multiply(new THREE.Quaternion(...rotation))
      .multiply(basis.clone().invert());
    scene.mesh.quaternion.normalize();
    scene.mesh.scale.z = depth / 0.36;
    if (root.current) {
      root.current.dataset.orientation = rotation
        .map((v) => v.toFixed(4))
        .join(",");
      root.current.dataset.depth = String(depth);
    }
    scene.render();
  }, [rotation, profileKey, depth, raisedInk]);
  function project(x: number, y: number) {
    const r = root.current!.getBoundingClientRect();
    return surfacePoint(
      x - r.x - r.width / 2,
      y - r.y - r.height / 2,
      Math.max(44, Math.min(r.width, r.height) * 0.42),
    );
  }
  return (
    <div
      className="meeting-solid-view"
      ref={root}
      aria-label="Rotatable 3D sketch"
      data-strokes={shape.strokes?.length}
      onPointerDown={(e) => {
        if (!onOrbit || e.button !== 0 || (unavailable && !onMove)) return;
        const moving = !!onMove && (moveWithPointer || e.altKey || unavailable);
        pointer.current = {
          id: e.pointerId,
          point: project(e.clientX, e.clientY),
          rotation,
          moving,
        };
        if (moving) onMove?.(e.clientX, e.clientY, "start");
        e.currentTarget.setPointerCapture(e.pointerId);
      }}
      onPointerMove={(e) => {
        const drag = pointer.current;
        if (!onOrbit || drag?.id !== e.pointerId) return;
        if (drag.moving) {
          onMove?.(e.clientX, e.clientY, "move");
          return;
        }
        const point = project(e.clientX, e.clientY);
        drag.rotation = rollFigure(drag.rotation, drag.point, point);
        drag.point = point;
        onOrbit(drag.rotation, false);
      }}
      data-move-mode={moveWithPointer}
      onPointerUp={(e) => {
        if (pointer.current?.id !== e.pointerId || !pointer.current.moving) return;
        onMove?.(e.clientX, e.clientY, "release");
        pointer.current = null;
      }}
      onLostPointerCapture={(e) => {
        if (pointer.current?.id !== e.pointerId) return;
        if (pointer.current.moving) onMove?.(e.clientX, e.clientY, "cancel");
        else onOrbit?.(pointer.current.rotation, true);
        pointer.current = null;
      }}
    >
      {unavailable && (
        <svg
          viewBox="0 0 240 240"
          role="img"
          aria-label="Drawing preview"
        >
          {shape.strokes ? shape.strokes.map((stroke, i) => (
            <polyline key={i} points={stroke.map(p => p.join(",")).join(" ")}
              fill="none" stroke="#725b97" strokeWidth="6" strokeLinecap="round" strokeLinejoin="round" />
          )) : <polygon
            points={shape.points.map((p) => p.join(",")).join(" ")}
            fill="#d4c5ee"
            stroke="#725b97"
            strokeWidth="2"
          />}
        </svg>
      )}
    </div>
  );
}
