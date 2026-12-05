import * as T from "three";

export type Subject =
  | "bird"
  | "courier"
  | "elephant"
  | "monkey"
  | "tortoise"
  | "horn"
  | "capture"
  | "source"
  | "stage"
  | "proof"
  | "trail"
  | "mira"
  | "jamie"
  | "alex";
type XYZ = [number, number, number];
export type Rig = {
  object: T.Group;
  animate: (time: number) => void;
  beak?: T.Object3D;
};

export function buildRig(subject: Subject): Rig {
  const object = new T.Group();
  const material = new Map<string, T.MeshStandardMaterial>();
  function mat(color: string) {
    if (!material.has(color))
      material.set(
        color,
        new T.MeshStandardMaterial({
          color,
          roughness: 0.72,
          metalness: color === "#af7551" ? 0.21 : 0.02,
        }),
      );
    return material.get(color)!;
  }
  const sphere = new T.SphereGeometry(1, 24, 16);
  function ell(parent: T.Group, color: string, at: XYZ, size: XYZ) {
    const mesh = new T.Mesh(sphere, mat(color));
    mesh.position.set(...at);
    mesh.scale.set(...size);
    parent.add(mesh);
    return mesh;
  }
  function group(parent: T.Group, at: XYZ) {
    const g = new T.Group();
    g.position.set(...at);
    parent.add(g);
    return g;
  }
  function mesh(
    parent: T.Group,
    geometry: T.BufferGeometry,
    color: string,
    at: XYZ,
  ) {
    const m = new T.Mesh(geometry, mat(color));
    m.position.set(...at);
    parent.add(m);
    return m;
  }
  function pipe(parent: T.Group, color: string, points: XYZ[], radius: number) {
    return mesh(
      parent,
      new T.TubeGeometry(
        new T.CatmullRomCurve3(points.map((p) => new T.Vector3(...p))),
        28,
        radius,
        8,
        false,
      ),
      color,
      [0, 0, 0],
    );
  }
  function box(parent: T.Group, color: string, at: XYZ, size: XYZ) {
    return mesh(parent, new T.BoxGeometry(...size), color, at);
  }
  const plum = "#443049",
    cream = "#f4dfb0",
    lilac = "#ab90c9",
    dark = "#796091";
  function eyes(parent: T.Group, x: number, y: number, z: number) {
    ell(parent, plum, [x, y, z], [0.045, 0.057, 0.026]);
    ell(
      parent,
      "#fff4d6",
      [x + 0.012, y + 0.024, z + 0.023],
      [0.013, 0.015, 0.01],
    );
  }
  function largeEye(
    parent: T.Group,
    x: number,
    y: number,
    z: number,
    iris: string,
    size: number,
  ) {
    const socket = group(parent, [x, y, z]);
    ell(
      socket,
      "#252027",
      [0, 0, 0],
      [0.181 * size, 0.221 * size, 0.057 * size],
    );
    ell(
      socket,
      "#fff9ee",
      [0, -0.01 * size, 0.032 * size],
      [0.164 * size, 0.198 * size, 0.063 * size],
    );
    ell(
      socket,
      iris,
      [0, -0.025 * size, 0.084 * size],
      [0.12 * size, 0.145 * size, 0.052 * size],
    );
    const pupil = ell(
      socket,
      "#130f17",
      [0, -0.035 * size, 0.117 * size],
      [0.088 * size, 0.112 * size, 0.041 * size],
    );
    pupil.material.roughness = 0.21;
    ell(
      socket,
      "#fffefe",
      [-0.03 * size, 0.02 * size, 0.155 * size],
      [0.029 * size, 0.033 * size, 0.014 * size],
    );
    ell(
      socket,
      "#e1f4ff",
      [0.034 * size, -0.091 * size, 0.146 * size],
      [0.013 * size, 0.015 * size, 0.01 * size],
    );
    return socket;
  }
  function brow(
    parent: T.Group,
    x: number,
    y: number,
    z: number,
    color: string,
    flip = 1,
  ) {
    pipe(
      parent,
      color,
      [
        [x - 0.1, y - 0.046, z],
        [x - 0.015, y + 0.017, z + 0.014],
        [x + 0.075, y + flip * 0.014, z],
      ],
      0.02,
    );
  }
  function toes(
    parent: T.Group,
    x: number,
    y: number,
    z: number,
    color: string,
    r: number,
  ) {
    for (let i = -1; i <= 1; i++)
      ell(
        parent,
        color,
        [x + i * r * 0.74, y + Math.abs(i) * 0.019, z],
        [r * 0.36, r * 0.32, r * 0.36],
      );
  }
  function occasional(duration: number, minimumRest: number) {
    let start = minimumRest + Math.random() * 2.4;
    return (time: number) => {
      if (time >= start + duration)
        start = time + minimumRest + Math.random() * 3.8;
      return time >= start ? (time - start) / duration : 0;
    };
  }
  // Thick, tapered ceramic feathers on articulated shoulders and wrists.
  function pinion(parent: T.Group, side: number, base: XYZ, scale: number) {
    const shoulder = group(parent, base);
    shoulder.scale.setScalar(scale);
    const wrist = group(shoulder, [side * 0.2, -0.22, 0.015]);
    ell(
      shoulder,
      "#2884a5",
      [side * 0.22, -0.22, 0.006],
      [0.24, 0.4, 0.13],
    ).rotation.z = side * 0.46;
    for (let j = 0; j < 6; j++) {
      const feather = ell(
        wrist,
        j % 2 ? "#397fa1" : "#55a8c5",
        [side * (0.12 + j * 0.085), -0.245 + j * 0.045, 0.038 - j * 0.012],
        [0.086, 0.3 - j * 0.017, 0.05],
      );
      feather.rotation.z = side * (0.39 + j * 0.18);
    }
    for (let j = 0; j < 4; j++)
      ell(
        shoulder,
        "#4297b6",
        [side * (0.15 + j * 0.071), -0.16 + j * 0.04, 0.115],
        [0.048, 0.16, 0.04],
      ).rotation.z = side * (0.35 + j * 0.14);
    return { shoulder, wrist, side };
  }
  if (subject === "bird" || subject === "courier") {
    const flying = subject === "courier";
    const bird = group(object, [0, -0.14, 0]);
    bird.rotation.y = flying ? 1.18 : -0.25;
    const body = group(bird, [0, -0.29, 0]);
    ell(body, "#75b6b7", [0, 0, 0], [0.52, 0.63, 0.43]);
    ell(body, "#a3d2c2", [0, -0.07, 0.27], [0.391, 0.47, 0.21]);
    for (let j = 0; j < 4; j++)
      ell(
        body,
        j % 2 ? "#307b9c" : "#4f9cba",
        [0.16 + j * 0.067, -0.23 + j * 0.037, -0.4],
        [0.086, 0.36, 0.056],
      ).rotation.x = -1.04;
    const head = group(bird, [0, 0.47, 0.067]);
    const beak = group(head, [0, -0.16, 0.77]);
    ell(head, "#68c8cf", [0, 0, 0], [0.66, 0.64, 0.51]);
    ell(head, "#f5c555", [0, -0.253, 0.172], [0.572, 0.35, 0.372]);
    for (const side of [-1, 1]) {
      ell(head, "#f0ca54", [0.468 * side, -0.117, 0.295], [0.177, 0.21, 0.112]);
      for (let i = 0; i < 3; i++)
        ell(
          head,
          "#ebbf48",
          [side * (0.52 + i * 0.024), -0.21 + i * 0.102, 0.186],
          [0.164, 0.052, 0.062],
        ).rotation.z = side * (-0.15 + i * 0.25);
      largeEye(head, side * 0.285, 0.077, 0.435, "#a46735", 1.3);
      brow(head, side * 0.285, 0.358, 0.459, "#263338", side);
    }
    ell(head, "#7d3837", [0, -0.233, 0.544], [0.192, 0.202, 0.135]);
    ell(head, "#ee7848", [0, -0.114, 0.602], [0.16, 0.165, 0.166]).rotation.x =
      -0.23;
    ell(head, "#f7a66b", [-0.039, -0.065, 0.711], [0.044, 0.084, 0.027]);
    for (const side of [-1, 1])
      ell(
        head,
        "#9b4a3b",
        [side * 0.073, -0.116, 0.742],
        [0.018, 0.027, 0.011],
      );
    const wings = [
      pinion(body, -1, [-0.42, 0.18, 0.044], 0.92),
      pinion(body, 1, [0.42, 0.18, 0.044], 1.05),
    ];
    const feet = [-1, 1].map((side) => {
      const foot = group(bird, [side * 0.25, -0.833, 0.165]);
      ell(foot, "#e48145", [0, -0.021, 0], [0.122, 0.098, 0.159]);
      for (let k = -1; k <= 1; k++)
        ell(foot, "#f29150", [k * 0.073, -0.047, 0.101], [0.051, 0.057, 0.105]);
      return foot;
    });
    const nextHop = occasional(0.34, 2.4);
    return {
      object,
      beak: flying ? beak : undefined,
      animate(t) {
        const beat = Math.sin(t * 18);
        const hold = 0.53 + 0.47 * Math.pow(Math.max(0, Math.cos(t * 2.1)), 2);
        head.rotation.z = flying ? -0.035 : 0.12 * Math.sin(t * 1.74) + 0.095;
        head.rotation.y = flying ? 0 : 0.22 * Math.sin(t * 0.87);
        if (!flying) {
          const hop = nextHop(t) * 0.34;
          bird.position.y = -0.14 + (hop < 0.34 ? 3.3 * hop * (0.34 - hop) : 0);
        }
        for (const { shoulder, wrist, side } of wings) {
          shoulder.rotation.z =
            side *
            (flying
              ? 1.14 + beat * 0.6 * hold
              : 0.12 + 0.115 * Math.sin(t * 3.1));
          shoulder.rotation.y = side * (flying ? 0.27 - 0.3 * beat : 0.47);
          wrist.rotation.z =
            side * (flying ? -0.17 + 0.38 * Math.sin(t * 18 - 0.8) : 0.12);
        }
        feet.forEach((foot, i) => {
          foot.rotation.x = flying ? -0.82 : 0;
          foot.position.y = flying
            ? -0.68
            : -0.833 + Math.max(0, Math.sin(t * 1.3 + i * 2.6) - 0.91) * 0.21;
        });
        if (flying) {
          bird.position.y = -0.09 + 0.03 * beat;
          bird.rotation.x = 0.38;
        }
      },
    };
  }
  if (subject === "elephant") {
    const gray = "#a2b0b4",
      shade = "#829498",
      pink = "#ff7f8d",
      lightPink = "#ffadb0";
    const body = group(object, [0, -0.15, 0.03]);
    ell(body, gray, [0, -0.36, -0.1], [0.57, 0.61, 0.48]);
    ell(body, "#b3bdbf", [0, -0.38, 0.21], [0.35, 0.4, 0.22]);
    function earShape(side: number, size: number) {
      const curve = new T.Shape();
      curve.moveTo(0, 0.32);
      curve.bezierCurveTo(
        0.29 * side,
        0.64,
        0.74 * side,
        0.59,
        0.76 * side,
        0.25,
      );
      curve.bezierCurveTo(
        0.77 * side,
        0.09,
        0.61 * side,
        -0.053,
        0.64 * side,
        -0.2,
      );
      curve.bezierCurveTo(
        0.58 * side,
        -0.4,
        0.49 * side,
        -0.55,
        0.33 * side,
        -0.49,
      );
      curve.bezierCurveTo(
        0.27 * side,
        -0.49,
        0.25 * side,
        -0.37,
        0.11 * side,
        -0.33,
      );
      curve.bezierCurveTo(0.016 * side, -0.24, -0.04 * side, -0.02, 0, 0.32);
      const geometry = new T.ExtrudeGeometry(curve, {
        depth: 0.09,
        bevelEnabled: true,
        bevelSize: 0.037,
        bevelThickness: 0.024,
        bevelSegments: 3,
        curveSegments: 14,
      });
      geometry.scale(size, size, 1);
      return geometry;
    }
    const ears = [-1, 1].map((side) => {
      const ear = group(body, [side * 0.527, 0.265, -0.125]);
      mesh(ear, earShape(side, 1), shade, [0, 0, 0]);
      mesh(ear, earShape(side, 0.91), pink, [side * 0.02, -0.012, 0.064]);
      ell(
        ear,
        lightPink,
        [side * 0.425, 0.17, 0.171],
        [0.205, 0.306, 0.068],
      ).rotation.z = -side * 0.38;
      pipe(
        ear,
        "#db667c",
        [
          [side * 0.109, 0.12, 0.163],
          [side * 0.23, 0.069, 0.169],
          [side * 0.322, -0.071, 0.173],
          [side * 0.329, -0.198, 0.174],
        ],
        0.011,
      );
      return { ear, side };
    });
    for (const side of [-1, 1]) {
      const hip = ell(
        body,
        gray,
        [side * 0.59, -0.61, -0.02],
        [0.28, 0.34, 0.33],
      );
      hip.rotation.z = -side * 0.4;
      ell(
        body,
        shade,
        [side * 0.68, -0.733, 0.275],
        [0.275, 0.246, 0.117],
      ).rotation.z = side * 0.24;
      toes(body, side * 0.68, -0.666, 0.376, "#eef2ef", 0.17);
      ell(body, gray, [side * 0.248, -0.59, 0.273], [0.18, 0.37, 0.22]);
      ell(body, "#aeb9ba", [side * 0.248, -0.81, 0.358], [0.207, 0.153, 0.206]);
      toes(body, side * 0.248, -0.86, 0.535, "#faf8ef", 0.119);
    }
    const face = group(body, [0, 0.36, 0.14]);
    ell(face, gray, [0, 0.048, 0], [0.69, 0.646, 0.49]);
    ell(face, "#b0bcbf", [0, -0.119, 0.179], [0.604, 0.465, 0.348]);
    for (const side of [-1, 1]) {
      largeEye(face, side * 0.297, 0.06, 0.45, "#3e92d3", 0.9);
      brow(face, side * 0.315, 0.292, 0.444, "#343d3e", side);
      pipe(
        face,
        "#30373d",
        [
          [side * 0.454, 0.135, 0.48],
          [side * 0.506, 0.153, 0.455],
          [side * 0.52, 0.194, 0.443],
        ],
        0.012,
      );
      pipe(
        face,
        "#778687",
        [
          [side * 0.26, -0.198, 0.475],
          [side * 0.354, -0.193, 0.429],
          [side * 0.396, -0.157, 0.414],
        ],
        0.013,
      );
    }
    for (let j = 0; j < 3; j++)
      ell(
        face,
        shade,
        [-0.075 + j * 0.074, 0.663 + j * 0.027, 0.19],
        [0.07, 0.147, 0.076],
      ).rotation.z = -0.72 + j * 0.19;
    const trunk = group(face, [-0.032, -0.057, 0.389]);
    pipe(
      trunk,
      gray,
      [
        [0, 0.03, 0],
        [0.006, -0.2, 0.143],
        [0.046, -0.403, 0.196],
        [0.24, -0.442, 0.216],
        [0.36, -0.324, 0.224],
        [0.34, -0.237, 0.224],
      ],
      0.124,
    );
    ell(
      trunk,
      "#b5bfc1",
      [0.355, -0.238, 0.234],
      [0.132, 0.079, 0.132],
    ).rotation.z = -0.21;
    ell(
      trunk,
      "#7b3339",
      [0.365, -0.205, 0.296],
      [0.083, 0.024, 0.068],
    ).rotation.x = 0.38;
    for (const y of [-0.1, -0.19, -0.27])
      pipe(
        trunk,
        shade,
        [
          [-0.055, y, 0.135 + (y + 0.1) * -0.37],
          [0.014, y + 0.012, 0.197 + (y + 0.1) * -0.39],
          [0.067, y, 0.15 + (y + 0.1) * -0.37],
        ],
        0.008,
      );
    const nextFlutter = occasional(0.72, 2.1);
    return {
      object,
      animate(t) {
        const flutter = Math.sin(Math.PI * nextFlutter(t)) ** 2;
        trunk.rotation.z = 0.14 * Math.sin(t * 1.8) + 0.09 * flutter;
        trunk.rotation.y = 0.12 * Math.sin(t * 0.95);
        ears.forEach(({ ear, side }) => {
          ear.rotation.y =
            side * (0.14 + 0.17 * Math.sin(t * 1.04) + 0.7 * flutter);
        });
        body.position.y = -0.15 + 0.021 * Math.sin(t * 1.6);
        face.rotation.z = 0.055 * Math.sin(t * 0.83);
      },
    };
  }
  if (subject === "tortoise") {
    const green = "#8dc44a",
      leaf = "#a6d35c",
      rim = "#a76549",
      toast = "#c88661";
    const trunk = group(object, [0.24, -0.21, 0]);
    const dome = mesh(
      trunk,
      new T.SphereGeometry(1, 42, 22, 0, Math.PI * 2, 0, Math.PI * 0.55),
      toast,
      [0, -0.16, 0],
    );
    dome.scale.set(0.846, 0.89, 0.61);
    ell(trunk, rim, [0, -0.255, 0], [0.941, 0.216, 0.655]);
    ell(trunk, "#e8c070", [0, -0.437, 0.01], [0.735, 0.115, 0.536]);
    function seamPoint(x: number, y: number): XYZ {
      return [
        x,
        y,
        0.614 *
          Math.sqrt(
            Math.max(0.009, 1 - (x / 0.846) ** 2 - ((y + 0.16) / 0.89) ** 2),
          ),
      ];
    }
    for (const [x, y, r] of [
      [0, 0.6, 0.38],
      [0, 0.165, 0.365],
      [-0.67, 0.278, 0.268],
      [0.67, 0.278, 0.268],
    ]) {
      const outline = Array.from({ length: 30 }, (_, i) => {
        const a = (i / 29) * Math.PI * 2;
        return seamPoint(x + r * Math.cos(a), y + r * 0.85 * Math.sin(a));
      }).filter(
        ([a, b]) =>
          (a / 0.846) ** 2 + ((b + 0.16) / 0.89) ** 2 < 0.952 && b > -0.13,
      );
      if (outline.length > 2) pipe(trunk, "#794633", outline, 0.018);
    }
    const neck = group(object, [-0.47, -0.43, 0.0]);
    pipe(
      neck,
      green,
      [
        [0, 0, 0],
        [-0.29, 0.03, 0.04],
        [-0.458, 0.277, 0.076],
        [-0.487, 0.482, 0.109],
      ],
      0.165,
    );
    const head = group(neck, [-0.53, 0.52, 0.116]);
    head.rotation.z = 0.14;
    ell(head, leaf, [-0.14, 0, 0], [0.449, 0.375, 0.312]);
    ell(head, green, [-0.315, -0.123, 0.058], [0.393, 0.244, 0.273]);
    ell(head, "#162319", [-0.12, 0.103, 0.285], [0.102, 0.142, 0.048]);
    ell(head, "#fffcec", [-0.155, 0.166, 0.327], [0.039, 0.046, 0.015]);
    ell(head, "#475639", [-0.582, -0.062, 0.214], [0.02, 0.031, 0.018]);
    pipe(
      head,
      "#4b6b33",
      [
        [-0.46, -0.223, 0.247],
        [-0.3, -0.237, 0.322],
        [-0.18, -0.175, 0.301],
      ],
      0.014,
    );
    const feet = [
      [-0.25, -0.72, 0.37],
      [0.79, -0.72, 0.371],
      [-0.2, -0.69, -0.34],
      [0.75, -0.69, -0.34],
    ].map((at) => {
      const f = group(object, at as XYZ);
      ell(f, green, [0, -0.085, 0], [0.146, 0.194, 0.17]);
      ell(f, leaf, [-0.06, -0.214, 0.052], [0.206, 0.081, 0.175]);
      toes(f, -0.075, -0.236, 0.157, "#f6e4ac", 0.105);
      return { f, x: at[0] };
    });
    pipe(
      object,
      green,
      [
        [0.91, -0.54, 0],
        [1.11, -0.53, 0.018],
        [1.22, -0.42, 0.04],
      ],
      0.055,
    );
    return {
      object,
      animate(t) {
        const phase = t * 1.03;
        for (let i = 0; i < 4; i++) {
          const { f, x } = feet[i];
          const u = (phase + [0, 0.5, 0.75, 0.25][i]) % 1;
          const swing = Math.max(0, (u - 0.69) / 0.31);
          f.position.x =
            x + (u < 0.69 ? -0.095 + (0.19 * u) / 0.69 : 0.095 - 0.19 * swing);
          f.position.y = -0.72 + 0.11 * Math.sin(Math.PI * swing);
          f.rotation.z = 0.2 * Math.sin(Math.PI * swing);
        }
        neck.rotation.z = 0.07 * Math.sin(phase * Math.PI);
        head.rotation.y = 0.16 * Math.sin(t * 0.99);
        trunk.rotation.z = 0.026 * Math.sin(phase * Math.PI * 2);
      },
    };
  }
  if (subject === "monkey") {
    const brown = "#684332",
      earthy = "#8d5732",
      muzzle = "#f0c998",
      skin = "#db9a6b";
    const animal = group(object, [0, -0.18, 0.06]);
    pipe(
      animal,
      brown,
      [
        [-0.36, -0.72, -0.11],
        [-0.88, -0.69, -0.08],
        [-1.13, -0.42, -0.04],
        [-1.06, -0.11, 0.023],
        [-0.88, -0.08, 0.056],
        [-0.84, -0.22, 0.089],
        [-0.945, -0.232, 0.112],
        [-0.967, -0.155, 0.138],
      ],
      0.075,
    );
    ell(animal, brown, [-0.965, -0.156, 0.135], [0.069, 0.068, 0.068]);
    ell(animal, brown, [0, -0.44, 0], [0.46, 0.47, 0.339]);
    ell(animal, "#c68c52", [0, -0.44, 0.245], [0.265, 0.38, 0.145]);
    for (const side of [-1, 1]) {
      ell(
        animal,
        brown,
        [side * 0.4, -0.582, -0.012],
        [0.243, 0.26, 0.26],
      ).rotation.z = side * 0.69;
      ell(animal, skin, [side * 0.41, -0.807, 0.193], [0.249, 0.108, 0.225]);
      toes(animal, side * 0.43, -0.842, 0.349, "#e6ad76", 0.128);
    }
    const head = group(animal, [0, 0.296, 0.096]);
    ell(head, brown, [0, 0.055, 0], [0.606, 0.607, 0.436]);
    for (const side of [-1, 1]) {
      const ear = group(head, [side * 0.57, 0.02, 0.028]);
      ell(
        ear,
        "#bc7e49",
        [side * 0.13, 0.05, 0],
        [0.212, 0.273, 0.113],
      ).rotation.z = -side * 0.33;
      ell(
        ear,
        "#df9679",
        [side * 0.138, 0.05, 0.089],
        [0.147, 0.205, 0.073],
      ).rotation.z = -side * 0.33;
      ell(
        head,
        muzzle,
        [side * 0.225, 0.119, 0.316],
        [0.273, 0.327, 0.19],
      ).rotation.z = side * 0.35;
      largeEye(head, side * 0.236, 0.081, 0.488, "#6c7061", 0.98);
      brow(head, side * 0.233, 0.293, 0.461, "#9f6441", side);
      for (let i = 0; i < 3; i++)
        ell(
          head,
          earthy,
          [side * (0.455 + 0.041 * i), -0.197 + 0.069 * i, 0.137],
          [0.123, 0.085, 0.115],
        ).rotation.z = side * (-0.45 + i * 0.2);
    }
    ell(head, muzzle, [0, -0.25, 0.42], [0.383, 0.205, 0.174]);
    ell(head, "#d28670", [0, -0.105, 0.56], [0.144, 0.073, 0.083]);
    for (const side of [-1, 1])
      ell(
        head,
        "#935447",
        [side * 0.047, -0.126, 0.628],
        [0.038, 0.019, 0.012],
      );
    pipe(
      head,
      "#9a6545",
      [
        [-0.208, -0.234, 0.545],
        [-0.15, -0.296, 0.563],
        [0, -0.318, 0.592],
        [0.152, -0.284, 0.563],
        [0.212, -0.22, 0.541],
      ],
      0.014,
    );
    for (let i = 0; i < 3; i++)
      ell(
        head,
        earthy,
        [0.02 + i * 0.053, 0.627 + i * 0.015, 0.075 + i * 0.035],
        [0.097, 0.192 - i * 0.019, 0.12],
      ).rotation.z = -0.38 + i * 0.28;
    const hands = [-1, 1].map((side) => {
      const arm = group(animal, [side * 0.32, -0.25, 0.23]);
      ell(arm, brown, [0, -0.249, 0.016], [0.1, 0.298, 0.12]);
      ell(arm, "#c7854f", [0, -0.5, 0.061], [0.122, 0.1, 0.102]);
      toes(arm, 0, -0.544, 0.151, "#dc9a5f", 0.087);
      return { arm, side };
    });
    const nextWave = occasional(1.45, 2.2);
    return {
      object,
      animate(t) {
        const wave = Math.sin(Math.PI * nextWave(t)) ** 2;
        head.rotation.z = 0.08 * Math.sin(t * 1.04);
        head.rotation.y = 0.16 * Math.sin(t * 0.77);
        hands.forEach(({ arm, side }) => {
          arm.rotation.z = side * (0.086 + wave * (side === 1 ? 2.35 : 0.25));
          arm.rotation.x =
            side === 1 ? wave * (0.46 + 0.38 * Math.sin(t * 12)) : 0;
        });
      },
    };
  }
  if (subject === "horn") {
    const purple = "#8c7bb8",
      light = "#a89acc",
      deep = "#7464a5",
      leaves = ["#459458", "#68aa62", "#3e7957"];
    const bowl = group(object, [-0.49, -0.06, 0]);
    bowl.rotation.x = 0.36;
    const profile = [
      new T.Vector2(0.094, -0.7),
      new T.Vector2(0.104, -0.53),
      new T.Vector2(0.147, -0.38),
      new T.Vector2(0.222, -0.21),
      new T.Vector2(0.348, -0.075),
      new T.Vector2(0.527, 0.035),
      new T.Vector2(0.677, 0.1),
      new T.Vector2(0.748, 0.154),
      new T.Vector2(0.749, 0.204),
      new T.Vector2(0.706, 0.201),
      new T.Vector2(0.61, 0.123),
      new T.Vector2(0.465, 0.055),
      new T.Vector2(0.291, -0.082),
      new T.Vector2(0.157, -0.332),
      new T.Vector2(0.081, -0.63),
    ];
    const bell = mesh(
      bowl,
      new T.LatheGeometry(profile, 72),
      purple,
      [0, 0, 0],
    );
    bell.scale.z = 0.82;
    const lip = mesh(
      bowl,
      new T.TorusGeometry(0.737, 0.038, 14, 72),
      light,
      [0, 0.166, 0],
    );
    lip.rotation.x = Math.PI / 2;
    lip.scale.y = 0.82;
    pipe(
      object,
      purple,
      [
        [-0.49, -0.63, 0],
        [-0.44, -1.0, -0.003],
        [-0.22, -1.296, -0.011],
        [0.11, -1.425, 0.015],
        [0.525, -1.339, 0.028],
        [0.806, -1.031, 0.043],
        [0.86, -0.69, 0.032],
        [0.69, -0.391, 0.03],
        [0.431, -0.277, 0.041],
        [0.154, -0.305, 0.043],
        [-0.041, -0.492, 0.047],
        [-0.042, -0.661, 0.05],
        [0.325, -0.919, 0.058],
        [0.742, -1.141, 0.069],
      ],
      0.059,
    );
    pipe(
      object,
      purple,
      [
        [-0.404, -1.018, 0.064],
        [-0.18, -0.832, 0.072],
        [0.028, -0.838, 0.084],
        [0.305, -1.012, 0.092],
        [0.876, -1.302, 0.1],
      ],
      0.067,
    );
    pipe(
      object,
      purple,
      [
        [-0.331, -1.084, 0.078],
        [-0.133, -1.194, 0.087],
        [0.08, -1.173, 0.095],
        [0.122, -1.048, 0.09],
      ],
      0.066,
    );
    pipe(
      object,
      deep,
      [
        [0.71, -1.159, 0.11],
        [0.85, -0.935, 0.11],
        [0.985, -0.59, 0.12],
        [1.09, -0.233, 0.135],
      ],
      0.034,
    );
    const mouthpiece = mesh(
      object,
      new T.CylinderGeometry(0.068, 0.031, 0.082, 28),
      deep,
      [1.1, -0.199, 0.139],
    );
    mouthpiece.rotation.z = -0.31;
    for (let i = 0; i < 3; i++) {
      const valve = group(object, [0.47 + i * 0.115, -0.954 - i * 0.08, 0.138]);
      pipe(
        valve,
        light,
        [
          [0, 0, 0],
          [0.1, 0.152, 0.037],
        ],
        0.027,
      );
      ell(
        valve,
        deep,
        [0.105, 0.147, 0.048],
        [0.073, 0.043, 0.055],
      ).rotation.z = -0.42;
    }
    function flower(
      parent: T.Group,
      at: XYZ,
      r: number,
      color: string,
      count: number,
    ) {
      const blossom = group(parent, at);
      for (let i = 0; i < count; i++) {
        const phase = (i / count) * Math.PI * 2;
        const petal = ell(
          blossom,
          color,
          [Math.cos(phase) * r * 0.53, Math.sin(phase) * r * 0.51, 0.035],
          [r * 0.29, r * 0.58, r * 0.13],
        );
        petal.rotation.z = phase - Math.PI / 2;
      }
      ell(
        blossom,
        color === "#f5ce48" ? "#d96340" : "#ecc147",
        [0, 0, 0.085],
        [r * 0.26, r * 0.25, r * 0.12],
      );
      return blossom;
    }
    const sprigs: Array<{ stem: T.Group; phase: number }> = [];
    for (let i = 0; i < 19; i++) {
      const side = i % 2 ? 1 : -1,
        f = i / 18;
      const stem = group(object, [-0.49, 0.085, 0.13 + (i % 4) * 0.035]);
      const dx = side * (0.37 + 0.6 * (1 - f)),
        dy = 0.18 + 0.69 * f;
      pipe(
        stem,
        leaves[i % 3],
        [
          [0, 0, 0],
          [dx * 0.39, dy * 0.55, 0],
          [dx, dy, 0],
        ],
        0.015,
      );
      for (let j = 1; j < 5; j++) {
        const v = j / 5,
          sgn = j % 2 ? 1 : -1;
        const blade = ell(
          stem,
          leaves[(i + j) % 3],
          [dx * v + sgn * 0.044, dy * (v + 0.11), 0.015],
          [0.055, 0.155 - 0.012 * j, 0.024],
        );
        blade.rotation.z = -Math.atan2(dx, dy) + sgn * 0.49;
      }
      sprigs.push({ stem, phase: i * 0.81 });
    }
    const flowers = [
      flower(object, [-1.07, 0.36, 0.48], 0.22, "#ea7036", 7),
      flower(object, [-0.05, 0.34, 0.48], 0.207, "#ed913d", 7),
      flower(object, [-0.48, 0.21, 0.56], 0.156, "#f5ce48", 8),
      flower(object, [-0.35, -0.11, 0.53], 0.184, "#f5ce48", 8),
      flower(object, [-1.31, 0.66, 0.32], 0.14, "#ef8a3c", 7),
      flower(object, [0.13, 0.92, 0.31], 0.172, "#9d84c5", 5),
      flower(object, [-0.34, 1.17, 0.24], 0.109, "#e95f4f", 7),
      flower(object, [-1.25, 1.52, 0.23], 0.161, "#f5ce48", 7),
      flower(object, [0.29, -0.33, 0.181], 0.138, "#e95f4f", 7),
      flower(object, [0.104, -1.144, 0.221], 0.137, "#ef8a3c", 6),
      flower(object, [-0.92, 0.74, 0.36], 0.13, "#f3aa75", 6),
    ];
    // Three miniature birds follow the same composition as the botanical reference.
    const tinyBirds = [
      [-0.67, 1.4],
      [-1.13, 0.98],
      [-0.43, 0.65],
    ].map(([x, y], i) => {
      const g = group(object, [x, y, 0.34]);
      ell(g, "#ea86a8", [0, 0, 0], [0.227, 0.108, 0.075]).rotation.z =
        0.1 - i * 0.11;
      ell(g, "#76a765", [-0.22, 0.1, 0.017], [0.096, 0.087, 0.073]);
      ell(g, "#e994b7", [-0.23, 0.108, 0.08], [0.059, 0.053, 0.016]);
      ell(g, "#51415b", [-0.245, 0.12, 0.096], [0.019, 0.021, 0.012]);
      const beak = mesh(
        g,
        new T.ConeGeometry(0.027, 0.092, 4),
        "#e4a541",
        [-0.339, 0.087, 0.028],
      );
      beak.rotation.z = Math.PI / 2;
      const wing = group(g, [0.01, 0.024, 0.052]);
      for (let k = 0; k < 5; k++) {
        ell(
          wing,
          ["#e68bae", "#626257", "#8c759c", "#eac684", "#62a36b"][k],
          [0.13 + k * 0.042, 0.132 + k * 0.049, 0.013 - k * 0.01],
          [0.057, 0.203, 0.031],
        ).rotation.z = -0.49 - k * 0.15;
      }
      for (let k = 0; k < 3; k++)
        ell(
          g,
          k === 1 ? "#526653" : "#d980a5",
          [0.23 + k * 0.055, 0.012 + k * 0.048, -0.038],
          [0.134, 0.042, 0.03],
        ).rotation.z = 0.58 + k * 0.22;
      return { g, wing, x, y };
    });
    const notes = [
      [-1.53, 1.24],
      [-0.91, 1.57],
      [-0.09, 1.43],
      [-1.57, 0.88],
      [0.32, 1.08],
      [-0.81, 0.91],
    ].map(([x, y], i) => {
      const n = group(object, [x, y, 0.18]);
      ell(n, "#55544d", [0, 0, 0], [0.038, 0.028, 0.023]).rotation.z = 0.35;
      pipe(
        n,
        "#55544d",
        [
          [0.024, 0.01, 0],
          [0.017, 0.096, 0],
          [0.011, 0.151, 0],
          [0.073, 0.125, 0],
        ],
        0.009,
      );
      n.rotation.z = i % 2 ? -0.29 : 0.29;
      return { n, y };
    });
    return {
      object,
      animate(t) {
        sprigs.forEach(
          ({ stem, phase }) =>
            (stem.rotation.z = 0.042 * Math.sin(t * 1.65 + phase)),
        );
        flowers.forEach((item, i) => {
          item.rotation.z = 0.09 * Math.sin(t * 1.41 + i);
          item.rotation.y = 0.12 * Math.sin(t * 1.13 + i);
        });
        tinyBirds.forEach(({ g, wing, x, y }, i) => {
          g.position.x = x + 0.034 * Math.sin(t * 2.4 + i * 2.07);
          g.position.y = y + 0.031 * Math.sin(t * 2.4 + i * 2.07 - 0.6);
          wing.rotation.x = 0.32 * Math.sin(t * 13 + i);
          wing.rotation.z = 0.15 * Math.sin(t * 13 + i - 0.6);
        });
        notes.forEach(
          ({ n, y }, i) => (n.position.y = y + 0.043 * Math.sin(t * 2 - i)),
        );
      },
    };
  }

  if (subject === "proof") {
    const leaf = group(object, [0, -0.17, 0]);
    pipe(
      leaf,
      "#6c785e",
      [
        [-0.57, -0.64, 0],
        [-0.14, -0.26, 0],
        [0.26, 0.36, 0.01],
      ],
      0.024,
    );
    for (let j = 0; j < 9; j++) {
      const angle = (j - 4) * 0.24;
      ell(
        leaf,
        j % 2 ? "#9da77c" : "#b5bc8c",
        [0.26 + Math.sin(angle) * 0.39, 0.24 + Math.cos(angle) * 0.36, 0.045],
        [0.135, 0.43, 0.032],
      ).rotation.z = -angle;
    }
    ell(leaf, "#c6a7cb", [-0.35, -0.2, 0.04], [0.17, 0.29, 0.032]).rotation.z =
      0.65;
    return { object, animate: () => {} };
  }
  if (subject === "mira" || subject === "jamie" || subject === "alex") {
    const presenter = group(object, [0, -0.1, 0]);
    const hair =
      subject === "mira"
        ? "#3d303b"
        : subject === "jamie"
          ? "#342e3a"
          : "#8b5e4a";
    const skin =
      subject === "mira"
        ? "#d7a185"
        : subject === "jamie"
          ? "#b88465"
          : "#ecc4a4";
    const shirt =
      subject === "jamie"
        ? "#677f70"
        : subject === "alex"
          ? "#9c7287"
          : "#756b9b";
    ell(presenter, shirt, [0, -1.06, -0.1], [0.88, 0.61, 0.38]);
    ell(presenter, skin, [0, -0.55, 0.036], [0.21, 0.32, 0.21]);
    const head = group(presenter, [0, 0.13, 0]);
    ell(
      head,
      hair,
      [0, 0.07, -0.16],
      [0.53, subject === "jamie" ? 0.66 : 0.77, 0.46],
    );
    ell(head, skin, [0, 0.04, 0.12], [0.43, 0.56, 0.365]);
    for (const side of [-1, 1]) {
      ell(head, skin, [side * 0.41, 0.047, 0.115], [0.083, 0.127, 0.083]);
      ell(
        head,
        "#b87573",
        [side * 0.247, -0.075, 0.408],
        [0.091, 0.056, 0.021],
      );
      const brow = ell(
        head,
        hair,
        [side * 0.164, 0.197, 0.448],
        [0.112, 0.023, 0.019],
      );
      brow.rotation.z = -side * 0.085;
      eyes(head, side * 0.16, 0.102, 0.469);
    }
    ell(head, skin, [0.01, -0.021, 0.485], [0.06, 0.108, 0.098]);
    pipe(
      head,
      "#825769",
      [
        [-0.121, -0.173, 0.415],
        [0, -0.215, 0.453],
        [0.12, -0.177, 0.416],
      ],
      0.023,
    );
    const mouth = ell(
      head,
      "#624054",
      [0, -0.198, 0.446],
      [0.084, 0.029, 0.026],
    );
    if (subject === "jamie") {
      for (let i = 0; i < 8; i++)
        ell(
          head,
          hair,
          [-0.38 + i * 0.108, 0.49 + Math.sin((i / 7) * Math.PI) * 0.15, 0.25],
          [0.139, 0.17, 0.19],
        );
    } else {
      ell(head, hair, [-0.21, 0.46, 0.31], [0.31, 0.151, 0.155]).rotation.z =
        0.43;
      ell(head, hair, [0.23, 0.43, 0.28], [0.28, 0.145, 0.17]).rotation.z =
        -0.55;
      if (subject === "mira")
        ell(head, hair, [-0.405, 0.075, 0.02], [0.14, 0.58, 0.21]).rotation.z =
          -0.08;
    }
    for (const side of [-1, 1]) {
      pipe(
        presenter,
        "#dcd0e3",
        [
          [side * 0.24, -0.602, 0.2],
          [side * 0.13, -0.76, 0.345],
          [0, -0.82, 0.36],
        ],
        0.018,
      );
    }
    return {
      object,
      animate(t) {
        head.rotation.y = 0.1 * Math.sin(t * 1.3);
        head.rotation.z = 0.037 * Math.sin(t * 2.1);
        mouth.scale.y =
          0.012 +
          0.024 *
            Math.max(0, Math.sin(t * 9.5)) *
            (0.5 + 0.5 * Math.sin(t * 2.2));
      },
    };
  }
  if (subject === "trail") {
    const route = new T.CubicBezierCurve3(
      new T.Vector3(-1.55, -0.35, 0),
      new T.Vector3(-0.67, 1.15, 0),
      new T.Vector3(0.52, -0.69, 0.2),
      new T.Vector3(1.56, 0.3, 0),
    );
    const line = route.getPoints(65).map((p) => [p.x, p.y, p.z - 0.11] as XYZ);
    pipe(object, "#ba9ebd", line, 0.009);
    const cards = ["#f7e7cd", "#ded0e9", "#d8dfc4"].map((color, i) => {
      const card = group(object, [0, 0, 0]);
      box(card, "#b595bc", [0, 0, -0.024], [0.49, 0.58, 0.038]);
      box(card, color, [0, 0, 0], [0.48, 0.57, 0.04]);
      for (let j = 0; j < 3; j++)
        box(
          card,
          dark,
          [-0.065, 0.172 - j * 0.065, 0.025],
          [0.22 - j * 0.026, 0.014, 0.006],
        );
      if (i === 1)
        for (let j = 0; j < 3; j++)
          box(
            card,
            lilac,
            [-0.115 + j * 0.106, -0.105, 0.025],
            [0.065, 0.16 + j * 0.036, 0.035],
          );
      else
        ell(
          card,
          i === 2 ? "#98a783" : "#d4a379",
          [0, -0.1, 0.023],
          [0.1, 0.105, 0.024],
        );
      return card;
    });
    return {
      object,
      animate(t) {
        cards.forEach((card, i) => {
          const progress = (t * 0.102 + i / 3 + 0.11) % 1;
          card.position.copy(route.getPointAt(progress));
          const tangent = route.getTangentAt(progress);
          card.rotation.z = 0.33 * Math.atan2(tangent.y, tangent.x);
          card.rotation.y = 0.18 * Math.sin(progress * Math.PI * 2);
          card.scale.setScalar(Math.min(1, progress * 10, (1 - progress) * 10));
        });
      },
    };
  }
  const unit = group(object, [0, -0.08, 0]);
  unit.rotation.x = 0.36;
  unit.rotation.y = -0.36;
  if (subject === "capture") {
    mesh(
      unit,
      new T.CylinderGeometry(0.69, 0.78, 0.58, 40),
      dark,
      [0, -0.44, 0],
    ).rotation.x = Math.PI / 2;
    mesh(
      unit,
      new T.CylinderGeometry(0.57, 0.57, 0.11, 40),
      cream,
      [0, -0.44, 0.34],
    ).rotation.x = Math.PI / 2;
    const reed = mesh(
      unit,
      new T.CylinderGeometry(0.4, 0.4, 0.13, 32),
      lilac,
      [0, -0.44, 0.43],
    );
    reed.rotation.x = Math.PI / 2;
    return {
      object,
      animate(t) {
        reed.position.z = 0.43 + 0.06 * Math.sin(t * 4.5);
      },
    };
  }
  if (subject === "source") {
    const papers = Array.from({ length: 4 }, (_, i) => {
      const sheet = group(unit, [0, 0.23 - i * 0.13, i * 0.09]);
      box(sheet, i === 3 ? cream : "#bba5ce", [0, 0, 0], [1.19, 1.4, 0.05]);
      for (let line = 0; line < 4; line++)
        box(
          sheet,
          dark,
          [-0.13, 0.3 - line * 0.17, 0.029],
          [0.55 - line * 0.047, 0.025, 0.009],
        );
      return sheet;
    });
    return {
      object,
      animate(t) {
        papers.forEach(
          (sheet, i) =>
            (sheet.rotation.z = (i - 1.5) * (0.15 + 0.08 * Math.sin(t * 2))),
        );
      },
    };
  }
  box(unit, dark, [0, 0, -0.06], [1.6, 1.15, 0.19]);
  box(unit, cream, [0, 0, 0.052], [1.43, 0.96, 0.05]);
  const bars = Array.from({ length: 4 }, (_, i) =>
    box(
      unit,
      i % 2 ? "#9ca681" : lilac,
      [-0.48 + i * 0.31, -0.24, 0.087],
      [0.16, 0.34, 0.045],
    ),
  );
  return {
    object,
    animate(t) {
      bars.forEach((bar, i) => {
        bar.scale.y = 0.62 + i * 0.34 + Math.sin(t * 2 - i * 0.54) * 0.18;
        bar.position.y = -0.27 + bar.scale.y * 0.17;
      });
    },
  };
}
