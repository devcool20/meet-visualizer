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
  | "trail";
type XYZ = [number, number, number];
export type Rig = {
  object: T.Group;
  animate: (time: number) => void;
  beak?: T.Object3D;
  signalOut?: T.Object3D;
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
  function taper(
    parent: T.Group,
    color: string,
    points: XYZ[],
    r0: number,
    r1: number,
  ) {
    const curve = new T.CatmullRomCurve3(
      points.map((p) => new T.Vector3(...p)),
    );
    const geometry = new T.TubeGeometry(curve, 40, 1, 12, false);
    const positions = geometry.attributes.position;
    for (let i = 0; i <= 40; i++) {
      const center = curve.getPointAt(i / 40),
        radius = T.MathUtils.lerp(r0, r1, i / 40);
      for (let j = 0; j <= 12; j++) {
        const n = i * 13 + j;
        positions.setXYZ(
          n,
          center.x + radius * (positions.getX(n) - center.x),
          center.y + radius * (positions.getY(n) - center.y),
          center.z + radius * (positions.getZ(n) - center.z),
        );
      }
    }
    geometry.computeVertexNormals();
    return mesh(parent, geometry, color, [0, 0, 0]);
  }
  function plate(parent: T.Group, at: XYZ, wide: number, depth: number) {
    const base = mesh(
      parent,
      new T.CylinderGeometry(wide * 0.97, wide, 0.095, 54),
      "#b3a298",
      at,
    );
    base.scale.z = depth;
    ell(
      parent,
      "#dbc9b7",
      [at[0], at[1] + 0.047, at[2]],
      [wide * 0.965, 0.027, wide * depth * 0.96],
    );
  }
  function occasional(duration: number, rest: number) {
    let start = rest + Math.random() * 1.8;
    return (t: number) => {
      if (t >= start + duration) start = t + rest + Math.random() * 3.5;
      return t >= start ? (t - start) / duration : 0;
    };
  }
  if (subject === "bird" || subject === "courier") {
    const flying = subject === "courier";
    if (!flying) {
      plate(object, [0, -0.92, 0], 0.98, 0.59);
      taper(
        object,
        "#856750",
        [
          [-0.38, -0.86, -0.14],
          [-0.32, -0.79, -0.06],
          [-0.21, -0.75, 0.055],
          [-0.01, -0.749, 0.17],
          [0.25, -0.76, 0.27],
          [0.39, -0.75, 0.32],
        ],
        0.045,
        0.026,
      );
      taper(
        object,
        "#8c7255",
        [
          [0.16, -0.765, 0.225],
          [0.25, -0.72, 0.25],
          [0.35, -0.69, 0.27],
        ],
        0.026,
        0.01,
      );
    }
    const bird = group(object, [0, flying ? -0.09 : -0.185, 0.045]);
    const navy = "#29494f",
      teal = "#4c777a",
      ginger = "#b76c4a",
      buff = "#e8cf9b";
    const body = ell(bird, teal, [-0.16, -0.08, 0], [0.6, 0.365, 0.31]);
    body.rotation.z = 0.22;
    ell(bird, buff, [0.08, -0.16, 0.085], [0.372, 0.277, 0.265]).rotation.z =
      0.37;
    const head = group(bird, [0.31, 0.155, 0.035]);
    ell(head, teal, [0, 0, 0], [0.328, 0.304, 0.293]);
    ell(head, ginger, [0.181, -0.088, 0.153], [0.13, 0.107, 0.121]);
    ell(head, buff, [0.137, -0.137, 0.066], [0.151, 0.095, 0.198]);
    eyes(head, 0.102, 0.075, 0.279);
    const beak = group(head, [0.451, -0.034, 0.021]);
    const bill = mesh(
      head,
      new T.ConeGeometry(0.077, 0.227, 8),
      "#664b40",
      [0.33, -0.018, 0.023],
    );
    bill.rotation.z = -Math.PI / 2;
    const tail = group(bird, [-0.49, -0.08, -0.02]);
    for (let j = 0; j < 3; j++)
      ell(
        tail,
        j === 1 ? navy : teal,
        [-0.365, -0.092, j * 0.083 - 0.075],
        [0.394, 0.062, 0.074],
      ).rotation.z = 0.195 + j * 0.07;
    const wings = [-1, 1].map((side) => {
      const shoulder = group(bird, [-0.12, 0.011, side * 0.227]);
      ell(shoulder, navy, [-0.15, 0, 0], [0.355, 0.174, 0.091]).rotation.z =
        0.25;
      for (let j = 0; j < 5; j++)
        ell(
          shoulder,
          j % 2 ? "#5d8683" : "#3f696c",
          [-0.24 - j * 0.05, 0.035 - j * 0.044, side * 0.069],
          [0.224, 0.04, 0.021],
        ).rotation.z = 0.22 + j * 0.115;
      return { shoulder, side };
    });
    const legs = [-1, 1].map((side) => {
      const leg = group(bird, [-0.09 + 0.065 * side, -0.33, side * 0.122]);
      pipe(
        leg,
        "#935c42",
        [
          [0, 0, 0],
          [0.035, -0.152, 0.009],
          [0.02, -0.266, 0.021],
        ],
        0.027,
      );
      for (let i = 0; i < 3; i++)
        pipe(
          leg,
          "#935c42",
          [
            [0.02, -0.262, 0.02],
            [0.09, -0.265, 0.026 + i * 0.024],
            [0.144, -0.266, 0.025 + i * 0.03],
          ],
          0.014,
        );
      return leg;
    });
    const alert = occasional(0.8, 2.7);
    return {
      object,
      beak: flying ? beak : undefined,
      animate(t) {
        const look = Math.sin(Math.PI * alert(t)) ** 2;
        const stroke = Math.sin(t * 18),
          glide = 0.42 + 0.58 * Math.pow(Math.max(0, Math.cos(t * 1.7)), 2);
        head.rotation.y = flying ? 0 : -0.36 * look;
        head.rotation.z = flying
          ? 0.022 * Math.sin(t * 18 - 0.7)
          : -0.11 * look;
        tail.rotation.z = 0.08 * Math.sin(t * 2.5);
        if (flying) {
          bird.rotation.z = 0.028 * Math.sin(t * 18 - 0.7);
          wings.forEach(({ shoulder, side }) => {
            shoulder.rotation.x = side * (0.71 + stroke * 0.71 * glide);
            shoulder.rotation.y = side * (0.25 + 0.36 * stroke);
            shoulder.rotation.z = -0.38 + 0.33 * stroke * glide;
          });
          legs.forEach((leg) => (leg.rotation.z = -1));
        } else {
          wings.forEach(
            ({ shoulder, side }) =>
              (shoulder.rotation.y = 0.045 * side * Math.sin(t * 2.4)),
          );
        }
      },
    };
  }
  if (subject === "elephant") {
    plate(object, [0, -0.93, 0], 1.14, 0.62);
    const animal = group(object, [-0.1, -0.12, 0]);
    animal.rotation.y = -0.22;
    const slip = "#868194",
      sage = "#aba8b9",
      inside = "#ad7881",
      warm = "#d1a6a3";
    ell(animal, slip, [-0.27, -0.26, 0], [0.56, 0.455, 0.398]);
    const neck = group(animal, [0.26, 0.111, 0.03]);
    ell(neck, sage, [0.05, 0.036, 0], [0.425, 0.415, 0.36]);
    const ears = [-1, 1].map((side) => {
      const ear = group(neck, [-0.12, 0.096, side * 0.26]);
      ell(
        ear,
        slip,
        [-0.126, -0.016, side * 0.042],
        [0.3, 0.34, 0.087],
      ).rotation.z = 0.29;
      ell(
        ear,
        warm,
        [-0.142, -0.026, side * 0.102],
        [0.245, 0.276, 0.038],
      ).rotation.z = 0.3;
      ell(
        ear,
        inside,
        [-0.037, -0.07, side * 0.127],
        [0.093, 0.141, 0.026],
      ).rotation.z = -0.29;
      return { ear, side };
    });
    const trunk = group(neck, [0.343, -0.078, 0.021]);
    ell(neck, sage, [0.288, -0.038, 0.036], [0.159, 0.152, 0.133]);
    taper(
      trunk,
      sage,
      [
        [0, 0.02, 0],
        [0.056, -0.143, 0.052],
        [0.049, -0.397, 0.106],
        [0.151, -0.503, 0.121],
        [0.284, -0.421, 0.114],
        [0.302, -0.313, 0.108],
      ],
      0.135,
      0.06,
    );
    ell(trunk, sage, [0.306, -0.308, 0.11], [0.06, 0.058, 0.06]);
    ell(trunk, "#6d5b6f", [0.332, -0.265, 0.116], [0.024, 0.01, 0.031]);
    eyes(neck, 0.164, 0.07, 0.321);
    for (const side of [-1, 1]) {
      taper(
        neck,
        "#e1cdb0",
        [
          [0.28, -0.125, side * 0.224],
          [0.402, -0.202, side * 0.228],
          [0.5, -0.149, side * 0.22],
        ],
        0.043,
        0.008,
      );
      ell(animal, slip, [-0.48, -0.59, side * 0.245], [0.172, 0.221, 0.16]);
      ell(animal, sage, [0.1, -0.53, side * 0.243], [0.142, 0.282, 0.134]);
      ell(animal, slip, [0.129, -0.727, side * 0.251], [0.167, 0.071, 0.141]);
      for (let k = 0; k < 3; k++)
        ell(
          animal,
          "#d0bdaf",
          [0.239, -0.75, side * 0.251 + (k - 1) * 0.049],
          [0.042, 0.028, 0.018],
        );
    }
    taper(
      animal,
      slip,
      [
        [-0.74, -0.273, 0],
        [-0.91, -0.394, 0.037],
        [-0.89, -0.565, 0.08],
        [-0.977, -0.613, 0.1],
      ],
      0.047,
      0.012,
    );
    ell(animal, "#706779", [-0.984, -0.622, 0.1], [0.038, 0.057, 0.031]);
    const reach = occasional(1.3, 2.7);
    return {
      object,
      animate(t) {
        const lift = Math.sin(Math.PI * reach(t)) ** 2;
        trunk.rotation.z = 0.51 * lift + 0.047 * Math.sin(t * 1.35);
        neck.rotation.z = 0.043 * Math.sin(t * 0.91) + 0.11 * lift;
        ears.forEach(({ ear, side }) => {
          ear.rotation.y =
            side * (0.08 + 0.12 * Math.sin(t * 1.34) + lift * 0.22);
        });
      },
    };
  }
  if (subject === "monkey") {
    plate(object, [0, -0.965, 0], 1.12, 0.62);
    const clay = "#93614e",
      deepClay = "#754b40",
      gold = "#d49c76",
      oat = "#ead0a7";
    const animal = group(object, [0.06, -0.08, 0.095]);
    animal.rotation.y = -0.18;
    ell(animal, deepClay, [0, -0.359, 0], [0.332, 0.39, 0.26]);
    ell(animal, gold, [0, -0.407, 0.184], [0.227, 0.291, 0.124]);
    taper(
      animal,
      deepClay,
      [
        [-0.238, -0.538, -0.11],
        [-0.59, -0.69, -0.095],
        [-0.867, -0.421, 0.015],
        [-0.755, -0.203, 0.14],
        [-0.578, -0.295, 0.182],
        [-0.633, -0.405, 0.192],
      ],
      0.072,
      0.031,
    );
    ell(animal, deepClay, [-0.637, -0.41, 0.194], [0.033, 0.032, 0.031]);
    const head = group(animal, [0, 0.24, 0.027]);
    ell(head, clay, [0, 0.044, 0], [0.494, 0.448, 0.354]);
    for (const side of [-1, 1]) {
      ell(head, deepClay, [side * 0.475, 0.057, 0.043], [0.157, 0.169, 0.086]);
      ell(head, gold, [side * 0.498, 0.055, 0.1], [0.111, 0.12, 0.052]);
      ell(
        head,
        oat,
        [side * 0.167, 0.055, 0.268],
        [0.214, 0.25, 0.116],
      ).rotation.z = side * 0.21;
      eyes(head, side * 0.155, 0.076, 0.385);
      ell(animal, clay, [side * 0.273, -0.62, 0.072], [0.179, 0.163, 0.166]);
      ell(animal, gold, [side * 0.284, -0.764, 0.167], [0.136, 0.072, 0.155]);
    }
    ell(head, oat, [0, -0.15, 0.296], [0.283, 0.158, 0.143]);
    ell(head, "#a76854", [0, -0.068, 0.425], [0.092, 0.041, 0.039]);
    pipe(
      head,
      deepClay,
      [
        [-0.112, -0.161, 0.423],
        [-0.031, -0.198, 0.445],
        [0.073, -0.185, 0.433],
        [0.121, -0.144, 0.423],
      ],
      0.01,
    );
    for (let i = 0; i < 3; i++)
      ell(
        head,
        deepClay,
        [-0.12 + i * 0.082, 0.447 + i * 0.012, 0.026],
        [0.071, 0.12, 0.083],
      ).rotation.z = -0.43 + i * 0.13;
    const arm = group(animal, [0.282, -0.232, 0.126]);
    taper(
      arm,
      clay,
      [
        [0, 0, 0],
        [0.187, -0.148, 0.017],
        [0.206, -0.335, 0.119],
        [0.17, -0.407, 0.163],
      ],
      0.094,
      0.062,
    );
    ell(arm, gold, [0.162, -0.408, 0.169], [0.071, 0.085, 0.077]);
    ell(arm, "#a4a375", [0.164, -0.503, 0.2], [0.092, 0.091, 0.09]);
    taper(
      arm,
      "#77734e",
      [
        [0.174, -0.447, 0.2],
        [0.199, -0.422, 0.205],
      ],
      0.012,
      0.006,
    );
    taper(
      animal,
      clay,
      [
        [-0.263, -0.223, 0.036],
        [-0.398, -0.389, 0.084],
        [-0.39, -0.623, 0.233],
      ],
      0.087,
      0.066,
    );
    ell(animal, gold, [-0.388, -0.655, 0.252], [0.079, 0.075, 0.085]);
    const sniff = occasional(1.5, 2.8);
    return {
      object,
      animate(t) {
        const up = Math.sin(Math.PI * sniff(t)) ** 2;
        arm.rotation.z = 1.37 * up;
        arm.rotation.x = -0.65 * up;
        head.rotation.z = -0.1 + 0.24 * up + 0.049 * Math.sin(t * 1.08);
        head.rotation.y = 0.25 * up;
      },
    };
  }
  if (subject === "tortoise") {
    plate(object, [0, -0.86, 0], 1.27, 0.57);
    const body = group(object, [0.16, -0.18, -0.012]);
    const moss = "#7c8965",
      lightMoss = "#a4a77d",
      shell = "#ac7556",
      rim = "#855d4d";
    const top = mesh(
      body,
      new T.SphereGeometry(1, 48, 24, 0, Math.PI * 2, 0, Math.PI * 0.52),
      shell,
      [0, -0.18, 0],
    );
    top.scale.set(0.77, 0.67, 0.55);
    ell(body, rim, [0, -0.246, 0.006], [0.822, 0.145, 0.587]);
    ell(body, "#d6ab79", [0, -0.35, 0], [0.721, 0.116, 0.489]);
    function shellPoint(x: number, y: number): XYZ {
      return [
        x,
        y,
        0.554 *
          Math.sqrt(
            Math.max(0.0, 1 - (x / 0.77) ** 2 - ((y + 0.18) / 0.67) ** 2),
          ) +
          0.005,
      ];
    }
    const scutes: [number, number][][] = [
      [
        [-0.18, 0.34],
        [0.18, 0.34],
        [0.35, 0.14],
        [0.19, -0.068],
        [-0.19, -0.068],
        [-0.35, 0.14],
        [-0.18, 0.34],
      ],
      [
        [-0.18, 0.34],
        [-0.267, 0.433],
        [-0.33, 0.449],
      ],
      [
        [0.18, 0.34],
        [0.267, 0.433],
        [0.33, 0.449],
      ],
      [
        [-0.35, 0.14],
        [-0.5, 0.175],
        [-0.64, 0.126],
      ],
      [
        [0.35, 0.14],
        [0.5, 0.175],
        [0.64, 0.126],
      ],
      [
        [-0.19, -0.068],
        [-0.245, -0.167],
        [-0.24, -0.207],
      ],
      [
        [0.19, -0.068],
        [0.245, -0.167],
        [0.24, -0.207],
      ],
    ];
    for (const points of scutes) {
      const line = new T.CatmullRomCurve3(
        points.map(([x, y]) => new T.Vector3(x, y, 0)),
      );
      pipe(
        body,
        "#825842",
        line.getPoints(20).map((p) => shellPoint(p.x, p.y)),
        0.008,
      );
    }
    const neck = group(body, [-0.54, -0.209, 0.027]);
    taper(
      neck,
      moss,
      [
        [0, 0, 0],
        [-0.236, 0.005, 0.04],
        [-0.363, 0.183, 0.044],
        [-0.427, 0.222, 0.09],
      ],
      0.156,
      0.139,
    );
    const head = ell(
      neck,
      lightMoss,
      [-0.507, 0.229, 0.103],
      [0.276, 0.189, 0.208],
    );
    head.rotation.z = 0.12;
    eyes(neck, -0.515, 0.278, 0.303);
    ell(neck, "#5f6a4e", [-0.742, 0.219, 0.219], [0.017, 0.016, 0.014]);
    pipe(
      neck,
      "#5b6950",
      [
        [-0.681, 0.172, 0.235],
        [-0.598, 0.146, 0.284],
        [-0.52, 0.174, 0.302],
      ],
      0.009,
    );
    taper(
      body,
      moss,
      [
        [0.667, -0.287, 0],
        [0.891, -0.284, 0.036],
        [0.944, -0.223, 0.08],
      ],
      0.062,
      0.012,
    );
    const feet = [
      [-0.45, -0.376, 0.328],
      [0.4, -0.375, 0.32],
      [-0.46, -0.365, -0.28],
      [0.43, -0.364, -0.29],
    ].map(([x, y, z]) => {
      const leg = group(body, [x, y, z]);
      ell(leg, moss, [0, -0.053, 0], [0.111, 0.173, 0.13]);
      ell(leg, lightMoss, [-0.058, -0.212, 0.024], [0.158, 0.071, 0.132]);
      for (let i = 0; i < 3; i++)
        ell(
          leg,
          "#dac199",
          [-0.162, -0.231, i * 0.051 - 0.025],
          [0.038, 0.021, 0.019],
        );
      return { leg, x, y };
    });
    return {
      object,
      animate(t) {
        const progress = t * 0.79;
        feet.forEach(({ leg, x, y }, i) => {
          const stride = (progress + [0, 0.5, 0.75, 0.25][i]) % 1;
          const swing = Math.max(0, (stride - 0.72) / 0.28);
          leg.position.x =
            x +
            (stride < 0.72
              ? -0.062 + (0.124 * stride) / 0.72
              : 0.062 - 0.124 * swing);
          leg.position.y = y + 0.06 * Math.sin(Math.PI * swing);
        });
        neck.rotation.z = 0.088 * Math.sin(progress * 2 * Math.PI - 0.6);
        body.rotation.z = 0.018 * Math.sin(progress * 2 * Math.PI);
      },
    };
  }
  if (subject === "horn") {
    const wood = "#6d4845",
      trim = "#9b6f61",
      brass = "#d0a272",
      enamel = "#8776a9",
      inner = "#58415f";
    const rounded = (w: number, h: number, d: number, r: number) => {
      const outline = new T.Shape();
      const x = -w / 2,
        y = -h / 2;
      outline
        .moveTo(x + r, y)
        .lineTo(x + w - r, y)
        .quadraticCurveTo(x + w, y, x + w, y + r)
        .lineTo(x + w, y + h - r)
        .quadraticCurveTo(x + w, y + h, x + w - r, y + h)
        .lineTo(x + r, y + h)
        .quadraticCurveTo(x, y + h, x, y + h - r)
        .lineTo(x, y + r)
        .quadraticCurveTo(x, y, x + r, y);
      const geometry = new T.ExtrudeGeometry(outline, {
        depth: d,
        bevelEnabled: true,
        bevelSize: 0.033,
        bevelThickness: 0.026,
        bevelSegments: 3,
        curveSegments: 10,
      });
      geometry.translate(0, 0, -d / 2);
      return geometry;
    };
    const plinth = group(object, [-0.27, -0.88, 0.038]);
    plinth.rotation.y = -0.16;
    mesh(plinth, rounded(1.73, 0.3, 0.81, 0.1), wood, [0, 0, 0]);
    mesh(plinth, rounded(1.78, 0.047, 0.854, 0.09), trim, [0, 0.166, 0]);
    for (const x of [-0.67, 0.67]) {
      const foot = mesh(
        plinth,
        new T.CylinderGeometry(0.108, 0.124, 0.069, 22),
        inner,
        [x, -0.204, 0.27],
      );
      foot.scale.z = 0.88;
    }
    const strip = mesh(
      plinth,
      rounded(0.56, 0.102, 0.02, 0.033),
      brass,
      [0.25, 0.006, 0.445],
    );
    strip.scale.set(0.84, 0.83, 0.6);
    for (const x of [-0.068, 0.49])
      ell(plinth, wood, [x, 0.008, 0.459], [0.025, 0.02, 0.015]);
    for (let j = 0; j < 3; j++)
      pipe(
        plinth,
        "#b38765",
        [
          [0.04, 0.003 + j * 0.017, 0.463],
          [0.17, 0.003 + j * 0.017, 0.465],
          [0.35, 0.003 + j * 0.017, 0.463],
        ],
        0.003,
      );
    const motor = mesh(
      object,
      new T.CylinderGeometry(0.103, 0.145, 0.28, 30),
      brass,
      [-0.68, -0.6, 0],
    );
    motor.rotation.z = -0.08;
    taper(
      object,
      trim,
      [
        [-1.33, -0.338, 0.058],
        [-0.97, -0.368, 0.029],
        [-0.62, -0.371, -0.043],
        [-0.29, -0.137, -0.043],
        [0.03, 0.2, 0.016],
      ],
      0.087,
      0.132,
    );
    pipe(
      object,
      brass,
      [
        [-1.29, -0.28, 0.08],
        [-0.99, -0.315, 0.086],
        [-0.611, -0.309, 0.049],
        [-0.274, -0.079, 0.045],
      ],
      0.02,
    );
    const sleeve = mesh(
      object,
      new T.TorusGeometry(0.079, 0.02, 12, 40),
      brass,
      [-1.336, -0.336, 0.058],
    );
    sleeve.rotation.y = Math.PI * 0.45;
    const bell = group(object, [0.41, 0.28, 0.16]);
    bell.rotation.set(0.36, 0, -0.9);
    const signalOut = group(bell, [0, 0.42, 0.043]);
    const surface = mesh(
      bell,
      new T.LatheGeometry(
        new T.SplineCurve([
          new T.Vector2(0.106, -0.71),
          new T.Vector2(0.14, -0.49),
          new T.Vector2(0.236, -0.28),
          new T.Vector2(0.38, -0.086),
          new T.Vector2(0.549, 0.096),
          new T.Vector2(0.7, 0.203),
          new T.Vector2(0.733, 0.248),
          new T.Vector2(0.731, 0.289),
          new T.Vector2(0.697, 0.289),
          new T.Vector2(0.655, 0.213),
          new T.Vector2(0.5, 0.1),
          new T.Vector2(0.325, -0.055),
          new T.Vector2(0.166, -0.25),
          new T.Vector2(0.076, -0.59),
        ]).getPoints(64),
        74,
      ),
      enamel,
      [0, 0, 0],
    );
    const cavity = mesh(
      bell,
      new T.LatheGeometry(
        new T.SplineCurve([
          new T.Vector2(0.065, -0.57),
          new T.Vector2(0.137, -0.304),
          new T.Vector2(0.304, -0.075),
          new T.Vector2(0.498, 0.102),
          new T.Vector2(0.647, 0.222),
          new T.Vector2(0.701, 0.28),
        ]).getPoints(56),
        68,
      ),
      inner,
      [0, 0.008, 0],
    );
    cavity.material.side = T.DoubleSide;
    for (const [radius, y, r] of [
      [0.727, 0.269, 0.032],
      [0.692, 0.197, 0.013],
      [0.205, -0.35, 0.018],
    ]) {
      const loop = mesh(bell, new T.TorusGeometry(radius, r, 9, 72), brass, [
        0,
        y,
        0,
      ]);
      loop.rotation.x = Math.PI / 2;
    }
    for (let i = 0; i < 8; i++) {
      const angle = (i / 8) * 2 * Math.PI;
      const rib = Array.from({ length: 8 }, (_, j) => {
        const x = 0.31 + j * 0.048;
        return [
          Math.sin(angle) * x,
          -0.21 + 0.059 * j,
          Math.cos(angle) * x,
        ] as XYZ;
      });
      pipe(bell, "#b49cc2", rib, 0.01);
    }
    surface.material.roughness = 0.45;
    return {
      object,
      signalOut,
      animate(t) {
        bell.scale.setScalar(1 + 0.009 * Math.sin(t * 7));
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
