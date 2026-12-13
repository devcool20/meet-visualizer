import { useEffect, useRef, useState, type PointerEvent } from "react";
import { PencilRuler } from "@/app/components/InkIcons";
import { ArrowDown, RotateCw, Undo2 } from "lucide-react";
import { blockOutline, ellipseOutline, prepareOutline, type SketchPoint } from "./sketch-outline";

import { useSceneActive } from "./useSceneActive";

type ModelController = {
  shape: (points: SketchPoint[], depth: number) => void;
  turn: () => void;
  reset: () => void;
  dispose: () => void;
};
const serialize = (points: SketchPoint[]) => points.map((p) => p.join(",")).join(" ");

export default function SketchBench() {
  const { ref, seen } = useSceneActive<HTMLElement>();
  const [outline, setOutline] = useState<SketchPoint[]>(blockOutline),
    [stroke, setStroke] = useState<SketchPoint[]>([]),
    [depth, setDepth] = useState(38);
  const [message, setMessage] = useState("Draw one closed outline on the left. Turn the solid on the right.");
  const [available, setAvailable] = useState(true);
  const host = useRef<HTMLDivElement>(null),
    pad = useRef<SVGSVGElement>(null),
    trace = useRef<{ id: number; points: SketchPoint[] } | null>(null);
  const model = useRef<ModelController | null>(null),
    current = useRef({ outline, depth });
  current.current = { outline, depth };
  useEffect(() => {
    if (!seen) return;
    let disposed = false;
    async function setup() {
      try {
        const THREE = await import("three"),
          { OrbitControls } = await import("three/addons/controls/OrbitControls.js");
        if (disposed || !host.current) return;
        const root = host.current,
          scene = new THREE.Scene(),
          camera = new THREE.PerspectiveCamera(35, 1, 0.1, 50);
        camera.position.set(2.7, 2.2, 4.5);
        const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
        renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
        renderer.setClearColor(0x000000, 0);
        renderer.outputColorSpace = THREE.SRGBColorSpace;
        root.appendChild(renderer.domElement);
        const controls = new OrbitControls(camera, renderer.domElement);
        controls.enableZoom = false;
        controls.enablePan = false;
        controls.target.set(0, 0, 0);
        controls.update();
        scene.add(new THREE.HemisphereLight(0xfffbeb, 0x536757, 2.4));
        const light = new THREE.DirectionalLight(0xffffff, 3.2);
        light.position.set(-3, 5, 4);
        scene.add(light);
        const fill = new THREE.DirectionalLight(0xcbbfe5, 1);
        fill.position.set(4, 0, -3);
        scene.add(fill);
        const material = new THREE.MeshStandardMaterial({
          color: 0xa8c9ae,
          roughness: 0.42,
          metalness: 0.08,
        });
        const mesh = new THREE.Mesh(new THREE.BufferGeometry(), material);
        const edges = new THREE.LineSegments(new THREE.BufferGeometry(), new THREE.LineBasicMaterial({ color: 0x506b57, transparent: true, opacity: .22 }));
        mesh.add(edges);
        scene.add(mesh);
        const grid = new THREE.GridHelper(5, 20, 0x9daf9e, 0xc4d3c6);
        grid.position.y = -1.05;
        scene.add(grid);
        const render = () => {
          if (!disposed) renderer.render(scene, camera);
        };
        controls.addEventListener("change", render);
        const shape = (points: SketchPoint[], value: number) => {
          const contour = new THREE.Shape();
          points.forEach(([x, y], i) => {
            const u = (x - 120) / 90,
              v = -(y - 120) / 90;
            i === 0 ? contour.moveTo(u, v) : contour.lineTo(u, v);
          });
          contour.closePath();
          const thickness = value / 75;
          const geometry = new THREE.ExtrudeGeometry(contour, {
            depth: thickness,
            steps: 1,
            bevelEnabled: true,
            bevelSegments: 3,
            bevelSize: 0.035,
            bevelThickness: 0.035,
            curveSegments: 24,
          });
          geometry.translate(0, 0, -thickness / 2);
          mesh.geometry.dispose();
          mesh.geometry = geometry;
          edges.geometry.dispose(); edges.geometry = new THREE.EdgesGeometry(geometry, 35);
          render();
        };
        const resize = new ResizeObserver(() => {
          const rect = root.getBoundingClientRect();
          camera.aspect = rect.width / Math.max(1, rect.height);
          camera.updateProjectionMatrix();
          renderer.setSize(rect.width, rect.height);
          render();
        });
        resize.observe(root);
        model.current = {
          shape,
          turn: () => {
            mesh.rotation.y += Math.PI / 8;
            render();
          },
          reset: () => {
            mesh.rotation.set(0, 0, 0);
            camera.position.set(2.7, 2.2, 4.5);
            controls.target.set(0, 0, 0);
            controls.update();
            render();
          },
          dispose: () => {
            resize.disconnect();
            controls.dispose();
            mesh.geometry.dispose();
            material.dispose();
            edges.geometry.dispose(); edges.material.dispose();
            grid.geometry.dispose();
            if (Array.isArray(grid.material)) grid.material.forEach((m) => m.dispose());
            else grid.material.dispose();
            edges.geometry.dispose(); edges.material.dispose();
            renderer.dispose();
            renderer.domElement.remove();
          },
        };
        shape(current.current.outline, current.current.depth);
      } catch {
        if (!disposed) {
          setAvailable(false);
          setMessage(
            "3D rendering is unavailable in this browser. Your cleaned outline is still shown on the left.",
          );
        }
      }
    }
    void setup();
    return () => {
      disposed = true;
      model.current?.dispose();
      model.current = null;
    };
  }, [seen]);
  useEffect(() => {
    model.current?.shape(outline, depth);
  }, [outline, depth]);
  function point(e: PointerEvent<SVGSVGElement>): SketchPoint {
    const matrix = e.currentTarget.getScreenCTM();
    if (!matrix) return [0, 0];
    const p = new DOMPoint(e.clientX, e.clientY).matrixTransform(matrix.inverse());
    return [Math.max(8, Math.min(232, p.x)), Math.max(8, Math.min(232, p.y))];
  }
  function begin(e: PointerEvent<SVGSVGElement>) {
    if (e.button !== 0 || trace.current) return;
    const p = point(e);
    trace.current = { id: e.pointerId, points: [p] };
    setStroke([p]);
    e.currentTarget.setPointerCapture(e.pointerId);
  }
  function move(e: PointerEvent<SVGSVGElement>) {
    const active = trace.current;
    if (!active || active.id !== e.pointerId) return;
    const p = point(e),
      last = active.points.at(-1)!;
    if (Math.hypot(p[0] - last[0], p[1] - last[1]) > 1.5 && active.points.length < 600) {
      active.points.push(p);
      setStroke([...active.points]);
    }
  }
  function finish(e: PointerEvent<SVGSVGElement>) {
    const active = trace.current;
    if (!active || active.id !== e.pointerId) return;
    trace.current = null;
    setStroke([]);
    if (e.type === "pointercancel") return;
    try {
      const result = prepareOutline(active.points);
      setOutline(result.points);
      setMessage(result.label + ". Drag the 3D view to inspect the same shape in depth.");
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Try one closed outline.");
    }
  }
  function preset(points: SketchPoint[]) {
    setOutline(points);
    model.current?.reset();
    setMessage("A clean starting profile. Draw over it to make your own.");
  }
  return (
    <section ref={ref} data-seen={seen} className="sr-wrap sr-sketch-section" id="sketchpad">
      <div className="sr-sketch-copy">
        <p className="sr-label">
          <PencilRuler /> Sketchpad
        </p>
        <h2>
          Draw the idea.
          <br />
          See its shape.
        </h2>
        <p>
          One outline, viewed in three dimensions. Keep the sketch beside the solid as you give it depth and
          turn it around.
        </p>
        <a className="sr-text-link" href="#model-bench" onClick={() => pad.current?.focus({preventScroll:true})}>
          Draw an outline <ArrowDown />
        </a>
        <svg aria-hidden="true" className="depth-study" viewBox="0 0 270 112" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round">
          <ellipse cx="43" cy="72" rx="38" ry="15" transform="rotate(-7 43 72)" strokeDasharray="3 4"/>
          <path className="draft-line" d="M5 72c3-20 72-22 74-4 3 22-72 24-75 6"/>
          <path className="draft-line" d="M91 59q31-38 69-12m-16 1 16-1-7-13"/>
          <ellipse cx="216" cy="87" rx="45" ry="16" fill="#62426e" opacity=".12" stroke="none"/>
          <g transform={`translate(0 ${(70-depth)*.76})`}>
            <path d={`M175 27v${depth*.76}a39 15 0 0 0 78 0V27`} fill="#c9afd8"/>
            <ellipse cx="214" cy="27" rx="39" ry="15" fill="#fdf5e6"/>
            <path d={`M185 39v${depth*.68}M191 41v${depth*.68}M197 43v${depth*.68}`} opacity=".6"/>
          </g>
        </svg>
      </div>
      <div data-drawing={stroke.length>0} className="sr-bench sketch-workbench" id="model-bench">
        <div className="sr-bench-head">
          <span className="sr-label">Sketch → solid</span>
          <svg className="drafting-monkey" aria-hidden="true" viewBox="0 0 164 76" fill="none" stroke="#654f6b" strokeWidth="1.45" strokeLinecap="round" strokeLinejoin="round">
            <path d="M54 66C40 57 43 34 22 37 1 40 7 65 21 60 34 56 23 44 19 52" strokeWidth="6" stroke="#9775a7"/>
            <path d="M43 69q1-32 23-32t24 32" fill="#b69cc8"/>
            <circle cx="42" cy="30" r="10" fill="#dbadba"/><circle cx="87" cy="30" r="10" fill="#dbadba"/>
            <path d="M42 26C43 4 66 6 68 2l1 6c24 1 30 44-3 45-17 1-27-9-24-27Z" fill="#b89cc7"/>
            <path d="M49 31q1-17 18-8 16-10 18 8 1 18-18 18-20 0-18-18Z" fill="#f7dfca"/>
            <path d="M60 31v2m16-2v2" strokeWidth="3"/><path d="M65 39q4 5 9-1"/>
            <path d="m47 57 74-1 18 16H37Z" fill="#fffbeb"/>
            <path d="M56 67h56" strokeDasharray="3 4"/>
            <path d="M43 55q-7 9 5 11t8-7l-7-1" fill="#d6adbd"/>
            <g className="draft-hand">
              <path d="M101 67l3-10 30-33 6 5-31 34Z" fill="#ebb678"/>
              <path d="M101 67l2-6 4 3Z" fill="#654f6b"/>
              <path d="M85 45q5 13 18 8l3 8q-20 9-27-8" fill="#b89cc7"/>
              <ellipse cx="106" cy="56" rx="6" ry="5" fill="#e6beaf"/>
            </g>
          </svg>
        </div>
        <div className="sketch-panes">
          <div className="sketch-input-pane">
            <span>Draw a closed outline</span>
            <svg
              ref={pad}
              className="sketch-input"
              tabIndex={0}
              role="group"
              aria-label="Drawing pad. Draw one continuous outline."
              viewBox="0 0 240 240"
              onPointerDown={begin}
              onPointerMove={move}
              onPointerUp={finish}
              onPointerCancel={finish}
            >
              <polygon
                points={serialize(outline)}
                fill="#c6d7c955"
                stroke="#718d78"
                strokeWidth="1.5"
                strokeDasharray={stroke.length ? "3 4" : undefined}
                opacity={stroke.length ? 0.25 : 1}
              />
              {stroke.length > 0 && (
                <polyline points={serialize(stroke)} fill="none" stroke="#443059" strokeWidth="2.5" />
              )}
            </svg>
          </div>
          <div className="sketch-output-pane">
            <span>Turn the solid</span>
            <div
              ref={host}
              className="sketch-webgl"
              role="group"
              aria-label="3D solid. Drag to orbit."
              onKeyDown={e=>{if(e.key === "ArrowRight" || e.key === "ArrowLeft"){e.preventDefault();model.current?.turn();}}}
              tabIndex={0}
            >
              {!available && <p>3D unavailable</p>}
            </div>
          </div>
        </div>
        <div className="sr-bench-tools">
          <button type="button" onClick={() => preset(ellipseOutline())}>
            <svg aria-hidden="true" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.6"><circle cx="10" cy="10" r="7" /></svg> Circle
          </button>
          <button type="button" onClick={() => preset(blockOutline)}>
            <svg aria-hidden="true" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.6"><path d="M3 3h9v5h5v9H3Z"/></svg> Block
          </button>
          <button type="button" onClick={() => model.current?.turn()} disabled={!available}>
            <RotateCw />
            Turn
          </button>
          <label>
            Depth <b>{depth}</b>
            <input
              type="range"
              min="10"
              max="70"
              value={depth}
              onChange={(e) => setDepth(Number(e.target.value))}
            />
          </label>
          <button
            aria-label="Reset sketchpad"
            type="button"
            onClick={() => {
              preset(blockOutline);
              setDepth(38);
            }}
          >
            <Undo2 />
          </button>
        </div>
        <p role="status">{message}</p>
      </div>
    </section>
  );
}
