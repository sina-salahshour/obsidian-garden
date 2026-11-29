export type CoverShape = "react" | "fiber" | "next";
export type Point3 = readonly [x: number, y: number, z: number];

interface Track {
  point: (t: number) => Point3;
  weight: number;
  line: number;
  steps: number;
  dashes?: number[];
  orbit?: number;
}

const tau = 2 * Math.PI;

export function coverShape(slug: string): CoverShape | null {
  switch (slug) {
    case "react-concepts":
      return "react";
    case "react-explain":
      return "fiber";
    case "nextjs":
      return "next";
    default:
      return null;
  }
}

function ring([x, y, z]: Point3, radius: number, weight: number, line: number): Track {
  return {
    point: (t) => [x + radius * Math.cos(t * tau), y + radius * Math.sin(t * tau), z],
    weight,
    line,
    steps: 60,
  };
}

function segment(a: Point3, b: Point3, weight: number, line: number): Track {
  return {
    point: (t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t],
    weight,
    line,
    steps: 1,
  };
}

function react(): Track[] {
  const orbits = [0, Math.PI / 3, (2 * Math.PI) / 3].map((angle, i) => {
    const cos = Math.cos(angle);
    const sin = Math.sin(angle);
    return {
      point(t: number): Point3 {
        const x = Math.cos(t * tau);
        const y = Math.sin(t * tau) * 0.38;
        return [x * cos - y * sin, x * sin + y * cos, Math.sin(t * tau + i * 2) * 0.52];
      },
      weight: 1,
      line: 0.52,
      steps: 64,
      orbit: [0.17, -0.14, 0.19][i],
    };
  });
  return [
    ...orbits,
    {
      // Evenly spaced points on the nucleus, with a front and a back when it turns.
      point: (t) => {
        const z = 2 * t - 1;
        const angle = t * 41 * tau;
        const radius = 0.119 * Math.sqrt(1 - z * z);
        return [radius * Math.cos(angle), radius * Math.sin(angle), z * 0.119];
      },
      weight: 0.28,
      line: 0,
      steps: 0,
    },
  ];
}

function fiber(): Track[] {
  const nodes: Point3[] = [
    [0, -0.79, 0.24],
    [-0.63, -0.11, -0.28],
    [0, -0.11, 0.31],
    [0.63, -0.11, -0.14],
    [-0.94, 0.59, -0.1],
    [-0.62, 0.59, 0.26],
    [-0.31, 0.59, -0.15],
    [0, 0.59, 0.38],
    [0.31, 0.59, -0.15],
    [0.62, 0.59, 0.23],
    [0.94, 0.59, -0.16],
  ];
  const branches = [0, 0, 0, 1, 1, 2, 2, 2, 3, 3].map((parent, i): Track => {
    const [x, y, z] = nodes[parent]!;
    const [nextX, nextY, nextZ] = nodes[i + 1]!;
    return {
      point(t) {
        const bend = t * t * (3 - 2 * t);
        return [
          x + (nextX - x) * bend,
          y + (nextY - y) * t,
          z + (nextZ - z) * bend - 0.12 * Math.sin(Math.PI * t),
        ];
      },
      weight: i < 3 ? 0.45 : 0.33,
      line: 0.48,
      steps: 20,
    };
  });
  const siblings = [
    [1, 2],
    [2, 3],
    [4, 5],
    [6, 7],
    [7, 8],
    [9, 10],
  ].map(([a, b]): Track => ({
    ...segment(nodes[a!]!, nodes[b!]!, 0, 0.26),
    dashes: [2, 4],
  }));
  const junctions = nodes.map((node, i) =>
    ring(node, i === 0 ? 0.11 : i < 4 ? 0.077 : 0.051, i === 0 ? 0.32 : 0.19, 0.78),
  );
  return [...branches, ...siblings, ...junctions];
}

function next(): Track[] {
  const top: Point3 = [-0.32, -0.32, 0.16];
  return [
    ring([0, 0, -0.17], 0.89, 0.47, 0.27),
    ring([0, 0, 0.13], 0.89, 1.64, 0.69),
    segment([-0.32, 0.37, 0.16], top, 0.4, 0.87),
    segment(top, [0.66, 0.6, 0.13], 0.82, 0.87),
    segment([0.32, -0.32, 0.16], [0.32, 0.12, 0.16], 0.3, 0.87),
  ];
}

export function coverTracks(shape: CoverShape): Track[] {
  return { react, fiber, next }[shape]();
}
