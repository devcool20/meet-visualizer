import * as T from "three";

export type Subject =
  | "bird"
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
export type Rig = { object: T.Group; animate: (time: number) => void };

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
    dark = "#796091",
    pale = "#e0caeb";
  function eyes(parent: T.Group, x: number, y: number, z: number) {
    ell(parent, plum, [x, y, z], [0.045, 0.057, 0.026]);
    ell(
      parent,
      "#fff4d6",
      [x + 0.012, y + 0.024, z + 0.023],
      [0.013, 0.015, 0.01],
    );
  }
  function featherWing(
    parent: T.Group,
    at: XYZ,
    size: number,
    body: string,
    feather: string,
  ) {
    const shoulder = group(parent, at);
    shoulder.scale.setScalar(size);
    ell(shoulder, body, [-0.21, 0.26, 0], [0.4, 0.29, 0.1]).rotation.z = 0.76;
    const tip = group(shoulder, [-0.22, 0.39, 0]);
    for (let j = 0; j < 5; j++) {
      const f = ell(
        tip,
        feather,
        [-0.1 - j * 0.077, 0.3 - j * 0.06, -j * 0.012],
        [0.095, 0.38 - j * 0.035, 0.052],
      );
      f.rotation.z = 0.55 + j * 0.13;
    }
    return { shoulder, tip };
  }
  if (subject === "bird") {
    const body = group(object, [0, -0.02, 0]);
    ell(body, "#d7a177", [-0.31, -0.06, 0], [0.65, 0.35, 0.31]).rotation.z =
      0.19;
    ell(body, cream, [-0.23, -0.14, 0.15], [0.5, 0.25, 0.23]).rotation.z = 0.19;
    for (let j = 0; j < 3; j++)
      ell(
        body,
        dark,
        [-0.98, -0.19, j * 0.086 - 0.09],
        [0.49, 0.09, 0.065],
      ).rotation.z = 0.3 - j * 0.13;
    ell(body, "#edc992", [0.23, 0.13, 0], [0.33, 0.33, 0.29]);
    ell(body, "#f0b992", [0.3, 0.05, 0.245], [0.15, 0.1, 0.035]);
    eyes(body, 0.36, 0.2, 0.258);
    eyes(body, 0.36, 0.2, -0.258);
    const beak = mesh(
      body,
      new T.ConeGeometry(0.105, 0.34, 4),
      "#bf784d",
      [0.67, 0.09, 0],
    );
    beak.rotation.z = -Math.PI / 2;
    const wings = [
      featherWing(body, [-0.19, 0.03, -0.23], 0.97, dark, lilac),
      featherWing(body, [-0.21, 0.03, 0.245], 1.04, lilac, pale),
    ];
    return {
      object,
      animate(t) {
        const beat = Math.sin(t * 12),
          glide = 0.44 + 0.56 * Math.pow(Math.max(0, Math.cos(t * 1.65)), 0.7);
        wings.forEach(({ shoulder, tip }, i) => {
          shoulder.rotation.x = (i ? 1 : -1) * (0.26 + beat * 0.6 * glide);
          shoulder.rotation.z = -0.18 + beat * 0.42 * glide;
          tip.rotation.z = Math.sin(t * 12 - 0.57) * 0.25 * glide;
          tip.rotation.y = 0.24 * (1 - beat);
        });
      },
    };
  }
  if (subject === "elephant") {
    const body = group(object, [-0.13, -0.19, 0]);
    ell(body, lilac, [-0.25, 0.04, 0], [0.79, 0.53, 0.5]);
    ell(body, "#c3a6d7", [0.43, 0.16, 0.04], [0.47, 0.42, 0.43]);
    const legs = [
      [-0.67, -0.26, -0.26],
      [-0.57, -0.31, 0.3],
      [0.2, -0.27, -0.29],
      [0.22, -0.3, 0.31],
    ].map((at) => {
      const leg = group(body, at as XYZ);
      ell(leg, dark, [0, -0.16, 0], [0.13, 0.23, 0.14]);
      ell(leg, "#c0a5d4", [0.017, -0.33, 0.015], [0.16, 0.095, 0.15]);
      return leg;
    });
    const trunk = group(body, [0.67, 0.09, 0.069]);
    pipe(
      trunk,
      "#c3a6d7",
      [
        [0, 0, 0],
        [0.14, -0.3, 0.01],
        [0.2, -0.57, 0.03],
        [0.43, -0.55, 0.02],
        [0.48, -0.38, 0.02],
      ],
      0.11,
    );
    ell(trunk, dark, [0.49, -0.37, 0.02], [0.09, 0.035, 0.079]);
    const ear = group(body, [0.22, 0.14, 0.32]);
    ell(ear, dark, [0, 0, 0.01], [0.3, 0.34, 0.12]);
    ell(ear, "#dcaabc", [0.015, -0.015, 0.105], [0.238, 0.27, 0.044]);
    eyes(body, 0.64, 0.23, 0.431);
    ell(body, "#d69bb3", [0.587, 0.103, 0.413], [0.079, 0.055, 0.026]);
    pipe(
      body,
      cream,
      [
        [0.68, 0.01, 0.29],
        [0.82, -0.06, 0.34],
        [0.94, -0.02, 0.35],
      ],
      0.035,
    );
    const wings = [
      featherWing(body, [-0.42, 0.33, -0.31], 1, cream, "#e4c8a9"),
      featherWing(body, [-0.43, 0.31, 0.36], 1.1, cream, "#f4dfbe"),
    ];
    const pouch = box(
      body,
      "#a46b75",
      [-0.29, -0.29, 0.477],
      [0.36, 0.27, 0.15],
    );
    pouch.rotation.z = 0.11;
    box(body, "#edd0a7", [-0.29, -0.1, 0.51], [0.3, 0.23, 0.07]).rotation.z =
      0.11;
    return {
      object,
      animate(t) {
        const flap = Math.sin(t * 5.3);
        body.position.y = -0.19 + 0.11 * Math.sin(t * 5.3 - 0.7);
        wings.forEach(({ shoulder, tip }, i) => {
          shoulder.rotation.x = (i ? 1 : -1) * (0.31 + flap * 0.53);
          shoulder.rotation.z = 0.39 * flap;
          tip.rotation.z = 0.21 * Math.sin(t * 5.3 - 0.7);
        });
        ear.rotation.y = 0.15 * Math.sin(t * 5.3 - 0.65);
        trunk.rotation.z = 0.13 * Math.sin(t * 5.3 - 1);
        legs.forEach(
          (leg, i) =>
            (leg.rotation.z = -0.23 + 0.19 * Math.sin(t * 5.3 - i * 0.62)),
        );
      },
    };
  }
  if (subject === "tortoise") {
    const shell = group(object, [-0.17, -0.09, 0]);
    const dome = mesh(
      shell,
      new T.SphereGeometry(1, 40, 20, 0, Math.PI * 2, 0, Math.PI * 0.52),
      "#b78750",
      [-0.1, -0.25, 0],
    );
    dome.scale.set(0.83, 0.85, 0.58);
    function shellPoint(x: number, y: number): XYZ {
      const z =
        0.58 *
        Math.sqrt(
          Math.max(
            0.01,
            1 - ((x + 0.1) / 0.83) ** 2 - ((y + 0.25) / 0.85) ** 2,
          ),
        );
      return [x, y, z + 0.009];
    }
    for (const [x, y, r] of [
      [-0.48, -0.05, 0.19],
      [-0.16, -0.07, 0.21],
      [0.19, -0.07, 0.18],
      [-0.3, 0.23, 0.19],
      [0.05, 0.23, 0.18],
      [-0.13, 0.46, 0.15],
    ]) {
      const seam = Array.from({ length: 7 }, (_, i) => {
        const a = ((i % 6) * Math.PI) / 3;
        return shellPoint(x + r * Math.cos(a), y + r * 0.83 * Math.sin(a));
      });
      pipe(shell, "#89653f", seam, 0.013);
    }
    ell(shell, cream, [-0.06, -0.3, 0.01], [0.83, 0.13, 0.56]);
    box(
      shell,
      "#f0dac1",
      [-0.15, 0.63, 0.016],
      [0.45, 0.062, 0.29],
    ).rotation.z = -0.19;
    const neck = group(object, [0.52, -0.26, 0]);
    ell(neck, "#9fad76", [0.2, 0.02, 0], [0.34, 0.17, 0.21]);
    ell(neck, "#b6bf87", [0.55, 0.1, 0.014], [0.26, 0.21, 0.22]);
    eyes(neck, 0.63, 0.154, 0.21);
    const legs = [
      [-0.69, -0.36, -0.32],
      [0.31, -0.36, -0.29],
      [-0.72, -0.36, 0.33],
      [0.31, -0.36, 0.34],
    ].map((at) => {
      const leg = group(object, at as XYZ);
      ell(leg, "#9bac7b", [0.015, -0.1, 0], [0.18, 0.18, 0.19]);
      ell(leg, "#c0c790", [0.08, -0.23, 0.018], [0.22, 0.075, 0.16]);
      return leg;
    });
    return {
      object,
      animate(t) {
        const gait = t * 5;
        legs.forEach((leg, i) => {
          const phase = gait + [0, Math.PI, Math.PI * 1.5, Math.PI * 0.5][i];
          leg.rotation.z = 0.21 * Math.sin(phase);
          leg.position.y = -0.36 + 0.085 * Math.max(0, Math.cos(phase));
        });
        shell.rotation.z = 0.025 * Math.sin(gait);
        neck.position.x = 0.52 + 0.07 * Math.sin(gait - 0.5);
      },
    };
  }
  if (subject === "monkey") {
    const bark = "#a07763",
      clay = "#9f6d82",
      muzzle = "#e7ba93";
    pipe(
      object,
      bark,
      [
        [0.85, -1.42, 0.09],
        [0.91, -0.5, 0.04],
        [0.92, 0.37, 0.05],
        [1.01, 1.4, 0.12],
      ],
      0.12,
    );
    pipe(
      object,
      bark,
      [
        [-0.9, -0.44, 0.04],
        [-0.36, -0.42, 0.1],
        [0.42, -0.43, 0.12],
        [0.92, -0.35, 0.08],
      ],
      0.095,
    );
    for (let j = 0; j < 5; j++)
      ell(
        object,
        j % 2 ? "#a3a982" : "#c2c09b",
        [0.52 + j * 0.17, 1.02 + Math.sin(j * 1.9) * 0.21, -0.09 + j * 0.04],
        [0.33, 0.14, 0.083],
      ).rotation.z = 0.61 - j * 0.34;
    pipe(
      object,
      clay,
      [
        [-0.36, -0.19, 0],
        [-0.78, -0.32, -0.04],
        [-0.89, 0.06, 0],
        [-0.7, 0.16, 0.06],
        [-0.61, 0.03, 0.12],
      ],
      0.081,
    );
    ell(object, clay, [-0.15, -0.17, 0.14], [0.34, 0.48, 0.26]);
    ell(object, muzzle, [-0.15, -0.18, 0.34], [0.24, 0.31, 0.13]);
    ell(object, clay, [-0.15, 0.4, 0.15], [0.42, 0.38, 0.294]);
    ell(object, muzzle, [-0.15, 0.38, 0.375], [0.33, 0.28, 0.13]);
    for (const side of [-1, 1]) {
      ell(object, clay, [-0.15 + side * 0.39, 0.39, 0.16], [0.15, 0.17, 0.102]);
      ell(
        object,
        "#cfa098",
        [-0.15 + side * 0.41, 0.39, 0.237],
        [0.09, 0.11, 0.033],
      );
      eyes(object, -0.15 + side * 0.126, 0.425, 0.489);
      const thigh = ell(
        object,
        clay,
        [-0.15 + side * 0.25, -0.39, 0.19],
        [0.15, 0.26, 0.14],
      );
      thigh.rotation.z = side * 0.43;
      ell(
        object,
        muzzle,
        [-0.15 + side * 0.37, -0.56, 0.27],
        [0.13, 0.11, 0.15],
      );
    }
    pipe(
      object,
      "#755061",
      [
        [-0.26, 0.28, 0.492],
        [-0.14, 0.24, 0.502],
        [-0.033, 0.28, 0.49],
      ],
      0.015,
    );
    const arm = [-1, 1].map((side) => {
      const pivot = group(object, [-0.15 + side * 0.25, 0.03, 0.23]);
      const segment = ell(pivot, clay, [0, 0.17, 0], [0.081, 0.23, 0.087]);
      const hand = ell(pivot, muzzle, [0, 0.39, 0], [0.092, 0.1, 0.072]);
      return { pivot, segment, hand, side };
    });
    const fruit = ["#d17d68", "#e5aa60", "#a4ad79"].map((color) =>
      ell(object, color, [0, 0, 0.36], [0.085, 0.085, 0.085]),
    );
    return {
      object,
      animate(t) {
        for (const { pivot, side } of arm) {
          const pass = (t / 1.15 + (side === 1 ? 1 : 0)) % (2 / 3);
          pivot.rotation.z =
            -side * (0.92 + 0.32 * Math.sin(pass * Math.PI * 3));
          pivot.position.y = 0.035 - 0.07 * Math.cos(pass * Math.PI * 3);
        }
        fruit.forEach((ball, i) => {
          const f = (t / 1.15 + (i * 2) / 3) % 2,
            p = f % 1,
            d = f < 1 ? 1 : -1;
          ball.position.x = -0.15 + d * (p * 1.42 - 0.71);
          ball.position.y = 0.29 + 3.99 * p * (1 - p);
        });
      },
    };
  }
  if (subject === "horn") {
    const brass = "#af7551";
    pipe(
      object,
      brass,
      [
        [-1.36, -0.43, 0],
        [-0.91, -0.42, 0],
        [-0.48, -0.32, 0],
        [-0.14, -0.04, -0.04],
        [0.31, 0.25, -0.34],
      ],
      0.115,
    );
    const inlet = mesh(
      object,
      new T.TorusGeometry(0.109, 0.025, 10, 32),
      cream,
      [-1.36, -0.43, 0],
    );
    inlet.rotation.y = Math.PI * 0.39;
    mesh(
      object,
      new T.CylinderGeometry(0.07, 0.105, 0.85, 24),
      brass,
      [-0.25, -0.59, -0.025],
    );
    mesh(
      object,
      new T.CylinderGeometry(0.38, 0.49, 0.115, 48),
      dark,
      [-0.25, -1.035, 0],
    );
    mesh(
      object,
      new T.CylinderGeometry(0.26, 0.375, 0.095, 48),
      brass,
      [-0.25, -0.95, 0],
    );
    mesh(
      object,
      new T.CylinderGeometry(0.106, 0.105, 0.07, 32),
      cream,
      [-0.25, -0.28, -0.025],
    );
    mesh(
      object,
      new T.CylinderGeometry(0.106, 0.105, 0.07, 32),
      cream,
      [-0.25, -0.8, -0.025],
    );
    const bell = group(object, [0.37, 0.26, -0.085]);
    bell.rotation.y = 0.51;
    bell.rotation.x = -0.12;
    bell.rotation.z = -0.17;
    const rings = 32,
      sectors = 96,
      coords: number[] = [],
      indices: number[] = [],
      colors: number[] = [];
    for (let row = 0; row <= rings; row++) {
      const p = row / rings;
      for (let k = 0; k <= sectors; k++) {
        const a = (k / sectors) * Math.PI * 2;
        const radius =
          (0.095 + 0.7 * p) * (1 + 0.047 * Math.cos(a * 8) * p * p);
        coords.push(
          radius * Math.cos(a) * 0.94,
          radius * Math.sin(a) * 1.1,
          p ** 2.7 * 0.54,
        );
        const c = new T.Color("#63476e").lerp(
          new T.Color("#e2c8e8"),
          p ** 0.65 * (0.9 + 0.08 * Math.cos(a * 8)),
        );
        colors.push(c.r, c.g, c.b);
        if (row && k) {
          const n = row * (sectors + 1) + k;
          indices.push(
            n - sectors - 2,
            n - 1,
            n,
            n - sectors - 2,
            n,
            n - sectors - 1,
          );
        }
      }
    }
    const surface = new T.BufferGeometry();
    surface.setIndex(indices);
    surface.setAttribute("position", new T.Float32BufferAttribute(coords, 3));
    surface.setAttribute("color", new T.Float32BufferAttribute(colors, 3));
    surface.computeVertexNormals();
    bell.add(
      new T.Mesh(
        surface,
        new T.MeshStandardMaterial({
          vertexColors: true,
          side: T.DoubleSide,
          roughness: 0.51,
        }),
      ),
    );
    for (let i = 0; i < 8; i++) {
      const a = (i * Math.PI) / 4 + 0.07;
      pipe(
        bell,
        "#d8bade",
        Array.from({ length: 8 }, (_, j) => {
          const p = 0.3 + (0.7 * j) / 7,
            r = 0.095 + 0.7 * p;
          return [
            r * Math.cos(a) * 0.94,
            r * Math.sin(a) * 1.1,
            p ** 2.7 * 0.54 + 0.012,
          ] as XYZ;
        }),
        0.011,
      );
    }
    ell(bell, plum, [0, 0, 0], [0.103, 0.1, 0.046]);
    return {
      object,
      animate: (time) => {
        bell.scale.setScalar(1 + 0.024 * Math.sin(time * 8));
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
