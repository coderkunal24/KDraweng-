import type {
  CameraAngles,
  FreehandElement,
  Point2D,
  Point3D,
  Shape2DElement,
  Solid3DElement,
  Solid3DKind,
  ViewPreset,
} from '../types/kdraw';
import {
  cmToPx,
  degToRad,
  getElementBounds,
  getRegularPolygonVertices,
  getShape2DPolygon,
  rdpSimplify,
} from './geometry';

export const VIEW_PRESET_ANGLES: Record<ViewPreset, CameraAngles> = {
  isometric: {yaw: -35.26, pitch: 28, roll: 0},
  front: {yaw: 0, pitch: 0, roll: 0},
  top: {yaw: 0, pitch: 90, roll: 0},
  right: {yaw: -90, pitch: 0, roll: 0},
  left: {yaw: 90, pitch: 0, roll: 0},
};

export const VIEW_PRESET_META: Record<
  ViewPreset,
  {label: string; plane: string; shortcut: string}
> = {
  front: {label: 'View: Front', plane: 'X–Y Plane', shortcut: '1 / Shift+F'},
  top: {label: 'View: Top', plane: 'X–Z Plane', shortcut: '2 / Shift+T'},
  right: {label: 'View: Right Side', plane: 'Z–Y Plane', shortcut: '3 / Shift+S'},
  left: {label: 'View: Left Side', plane: 'Z–Y Plane', shortcut: '3 / Shift+S'},
  isometric: {label: 'View: 3D Isometric', plane: 'X–Y–Z Space', shortcut: '4 / Shift+I'},
};

export function lerpAngle(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

export function rotatePoint3D(p: Point3D, yawDeg: number, pitchDeg: number, rollDeg = 0): Point3D {
  const ry = degToRad(yawDeg);
  const rx = degToRad(pitchDeg);
  const rz = degToRad(rollDeg);

  // Roll around Z
  const cz = Math.cos(rz);
  const sz = Math.sin(rz);
  const x1 = p.x * cz - p.y * sz;
  const y1 = p.x * sz + p.y * cz;
  const z1 = p.z;

  // Yaw around Y
  const cy = Math.cos(ry);
  const sy = Math.sin(ry);
  const x2 = x1 * cy + z1 * sy;
  const y2 = y1;
  const z2 = -x1 * sy + z1 * cy;

  // Pitch around X (tilt forward when positive)
  const cx = Math.cos(rx);
  const sx = Math.sin(rx);
  const x3 = x2;
  const y3 = y2 * cx - z2 * sx;
  const z3 = y2 * sx + z2 * cx;

  return {x: x3, y: y3, z: z3};
}

export function projectSolidPoint(
  p: Point3D,
  solid: Solid3DElement,
  camera: CameraAngles
): Point3D {
  // First apply object's local orientation
  const localRot = rotatePoint3D(p, solid.localYaw, solid.localPitch, solid.localRoll);
  // Apply global viewpoint camera
  const viewRot = rotatePoint3D(localRot, camera.yaw, camera.pitch, camera.roll);
  // Apply 2D canvas rotation if rotated with selection handle
  const canvasRot = rotatePoint3D(viewRot, 0, 0, solid.rotation);
  return {
    x: solid.x + canvasRot.x,
    y: solid.y + canvasRot.y,
    z: canvasRot.z,
  };
}

export interface ProjectedEdge {
  a: Point2D;
  b: Point2D;
  hidden: boolean;
  zMid: number;
}

export interface ProjectedFace {
  points: Point2D[];
  frontFacing: boolean;
  zAvg: number;
  lightFactor: number;
}

export interface ProjectedSolidGeometry {
  faces: ProjectedFace[];
  edges: ProjectedEdge[];
  curvedOutline?: {
    type: 'sphere' | 'cylinder' | 'cone';
    center: Point2D;
    rx: number;
    ry: number;
  };
}

function buildExtrudedMesh(
  base2D: Point2D[],
  depthPx: number
): {vertices: Point3D[]; faces: number[][]; edges: Array<{i: number; j: number; adjFaces: number[]}>} {
  const n = base2D.length;
  const hz = depthPx / 2;
  const vertices: Point3D[] = [];
  // Front cap (z = +hz), Back cap (z = -hz)
  for (let i = 0; i < n; i++) {
    vertices.push({x: base2D[i].x, y: base2D[i].y, z: hz});
  }
  for (let i = 0; i < n; i++) {
    vertices.push({x: base2D[i].x, y: base2D[i].y, z: -hz});
  }

  // Ensure front cap winding is CCW in screen XY (meaning normal points +Z when viewed from front)
  let signedArea = 0;
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n;
    signedArea += base2D[i].x * base2D[j].y - base2D[j].x * base2D[i].y;
  }
  const ccw = signedArea > 0;

  const faces: number[][] = [];
  // Face 0: front cap (+Z)
  const frontIdx = Array.from({length: n}, (_, i) => (ccw ? i : n - 1 - i));
  faces.push(frontIdx);
  // Face 1: back cap (-Z)
  const backIdx = Array.from({length: n}, (_, i) => (ccw ? n + (n - 1 - i) : n + i));
  faces.push(backIdx);

  // Side quads
  for (let i = 0; i < n; i++) {
    const next = (i + 1) % n;
    if (ccw) {
      faces.push([i, n + i, n + next, next]);
    } else {
      faces.push([next, n + next, n + i, i]);
    }
  }

  const edgeMap = new Map<string, {i: number; j: number; adjFaces: number[]}>();
  const addEdge = (u: number, v: number, faceId: number) => {
    const a = Math.min(u, v);
    const b = Math.max(u, v);
    const key = `${a}-${b}`;
    let entry = edgeMap.get(key);
    if (!entry) {
      entry = {i: a, j: b, adjFaces: []};
      edgeMap.set(key, entry);
    }
    entry.adjFaces.push(faceId);
  };

  faces.forEach((f, faceId) => {
    for (let k = 0; k < f.length; k++) {
      addEdge(f[k], f[(k + 1) % f.length], faceId);
    }
  });

  return {vertices, faces, edges: Array.from(edgeMap.values())};
}

function buildPyramidMesh(
  base2D: Point2D[],
  heightPx: number
): {vertices: Point3D[]; faces: number[][]; edges: Array<{i: number; j: number; adjFaces: number[]}>} {
  const n = base2D.length;
  const hy = heightPx / 2;
  // Lay base on X-Z plane so Front View shows triangle, Top View shows base polygon!
  const vertices: Point3D[] = base2D.map((p) => ({x: p.x, y: hy, z: p.y}));
  const apexIdx = n;
  vertices.push({x: 0, y: -hy, z: 0});

  let signedArea = 0;
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n;
    signedArea += base2D[i].x * base2D[j].y - base2D[j].x * base2D[i].y;
  }
  const ccw = signedArea > 0;

  const faces: number[][] = [];
  // Base face (facing +Y down)
  faces.push(Array.from({length: n}, (_, i) => (ccw ? i : n - 1 - i)));

  for (let i = 0; i < n; i++) {
    const next = (i + 1) % n;
    if (ccw) {
      faces.push([next, i, apexIdx]);
    } else {
      faces.push([i, next, apexIdx]);
    }
  }

  const edgeMap = new Map<string, {i: number; j: number; adjFaces: number[]}>();
  faces.forEach((f, faceId) => {
    for (let k = 0; k < f.length; k++) {
      const u = f[k];
      const v = f[(k + 1) % f.length];
      const a = Math.min(u, v);
      const b = Math.max(u, v);
      const key = `${a}-${b}`;
      let entry = edgeMap.get(key);
      if (!entry) {
        entry = {i: a, j: b, adjFaces: []};
        edgeMap.set(key, entry);
      }
      entry.adjFaces.push(faceId);
    }
  });

  return {vertices, faces, edges: Array.from(edgeMap.values())};
}

/**
 * Generates projected faces & edges with accurate hidden-back-edge classification
 */
export function projectSolid3D(
  solid: Solid3DElement,
  camera: CameraAngles
): ProjectedSolidGeometry {
  const hw = solid.width / 2;
  const hh = solid.height / 2;
  const depthPx = cmToPx(solid.depthCm);

  if (solid.kind === 'sphere') {
    const r = Math.min(hw, hh);
    const faces: ProjectedFace[] = [];
    const edges: ProjectedEdge[] = [];
    const rings = 24;

    // Equator (XZ), Prime Meridian (XY), Orthogonal Meridian (YZ)
    const loops: Point3D[][] = [
      Array.from({length: rings}, (_, i) => {
        const a = (i * Math.PI * 2) / rings;
        return {x: Math.cos(a) * r, y: 0, z: Math.sin(a) * r};
      }),
      Array.from({length: rings}, (_, i) => {
        const a = (i * Math.PI * 2) / rings;
        return {x: 0, y: Math.cos(a) * r, z: Math.sin(a) * r};
      }),
      Array.from({length: rings}, (_, i) => {
        const a = (i * Math.PI * 2) / rings;
        return {x: Math.cos(a) * r, y: Math.sin(a) * r, z: 0};
      }),
    ];

    for (const loop of loops) {
      const projLoop = loop.map((pt) => projectSolidPoint(pt, solid, camera));
      for (let i = 0; i < rings; i++) {
        const a = projLoop[i];
        const b = projLoop[(i + 1) % rings];
        const zMid = (a.z + b.z) / 2;
        edges.push({
          a: {x: a.x, y: a.y},
          b: {x: b.x, y: b.y},
          hidden: zMid < -2,
          zMid,
        });
      }
    }

    return {
      faces,
      edges,
      curvedOutline: {
        type: 'sphere',
        center: {x: solid.x, y: solid.y},
        rx: r,
        ry: r,
      },
    };
  }

  if (solid.kind === 'cylinder') {
    const rx = hw;
    const rz = Math.max(16, depthPx / 2);
    const hy = hh;
    const segs = 28;

    const topPts: Point3D[] = [];
    const botPts: Point3D[] = [];
    for (let i = 0; i < segs; i++) {
      const a = (i * Math.PI * 2) / segs;
      const px = Math.cos(a) * rx;
      const pz = Math.sin(a) * rz;
      topPts.push(projectSolidPoint({x: px, y: -hy, z: pz}, solid, camera));
      botPts.push(projectSolidPoint({x: px, y: hy, z: pz}, solid, camera));
    }

    // Compute normals of caps using cross product of 2 chords
    const topFront =
      (topPts[8].x - topPts[0].x) * (topPts[16].y - topPts[0].y) -
      (topPts[8].y - topPts[0].y) * (topPts[16].x - topPts[0].x) < 0;
    const botFront =
      (botPts[8].x - botPts[0].x) * (botPts[16].y - botPts[0].y) -
      (botPts[8].y - botPts[0].y) * (botPts[16].x - botPts[0].x) > 0;

    const faces: ProjectedFace[] = [
      {
        points: topPts.map((p) => ({x: p.x, y: p.y})),
        frontFacing: topFront,
        zAvg: topPts.reduce((s, p) => s + p.z, 0) / segs,
        lightFactor: 0.9,
      },
      {
        points: botPts.map((p) => ({x: p.x, y: p.y})),
        frontFacing: botFront,
        zAvg: botPts.reduce((s, p) => s + p.z, 0) / segs,
        lightFactor: 0.45,
      },
    ];

    const edges: ProjectedEdge[] = [];
    const axisDir = (() => {
      const pTop = projectSolidPoint({x: 0, y: -hy, z: 0}, solid, camera);
      const pBot = projectSolidPoint({x: 0, y: hy, z: 0}, solid, camera);
      const dx = pBot.x - pTop.x;
      const dy = pBot.y - pTop.y;
      const len = Math.hypot(dx, dy) || 1;
      return {x: -dy / len, y: dx / len};
    })();

    // Find silhouette extremes along axis normal
    let minProj = Infinity,
      maxProj = -Infinity,
      minIdx = 0,
      maxIdx = 0;

    for (let i = 0; i < segs; i++) {
      const next = (i + 1) % segs;
      const topZ = (topPts[i].z + topPts[next].z) / 2;
      const botZ = (botPts[i].z + botPts[next].z) / 2;
      const topFrontEdge = topFront || topZ > 0;
      const botFrontEdge = botFront || botZ > 0;

      edges.push({
        a: {x: topPts[i].x, y: topPts[i].y},
        b: {x: topPts[next].x, y: topPts[next].y},
        hidden: !topFrontEdge,
        zMid: topZ,
      });
      edges.push({
        a: {x: botPts[i].x, y: botPts[i].y},
        b: {x: botPts[next].x, y: botPts[next].y},
        hidden: !botFrontEdge,
        zMid: botZ,
      });

      const dot = (topPts[i].x - solid.x) * axisDir.x + (topPts[i].y - solid.y) * axisDir.y;
      if (dot < minProj) {
        minProj = dot;
        minIdx = i;
      }
      if (dot > maxProj) {
        maxProj = dot;
        maxIdx = i;
      }
    }

    // Add outer silhouette side generators if cylinder has screen height
    if (Math.hypot(topPts[minIdx].x - botPts[minIdx].x, topPts[minIdx].y - botPts[minIdx].y) > 4) {
      edges.push({
        a: {x: topPts[minIdx].x, y: topPts[minIdx].y},
        b: {x: botPts[minIdx].x, y: botPts[minIdx].y},
        hidden: false,
        zMid: (topPts[minIdx].z + botPts[minIdx].z) / 2,
      });
      edges.push({
        a: {x: topPts[maxIdx].x, y: topPts[maxIdx].y},
        b: {x: botPts[maxIdx].x, y: botPts[maxIdx].y},
        hidden: false,
        zMid: (topPts[maxIdx].z + botPts[maxIdx].z) / 2,
      });
    }

    return {faces, edges};
  }

  if (solid.kind === 'cone') {
    const rx = hw;
    const rz = Math.max(16, depthPx / 2);
    const hy = hh;
    const segs = 28;
    const apex = projectSolidPoint({x: 0, y: -hy, z: 0}, solid, camera);
    const basePts: Point3D[] = [];
    for (let i = 0; i < segs; i++) {
      const a = (i * Math.PI * 2) / segs;
      basePts.push(
        projectSolidPoint({x: Math.cos(a) * rx, y: hy, z: Math.sin(a) * rz}, solid, camera)
      );
    }

    const baseFront =
      (basePts[8].x - basePts[0].x) * (basePts[16].y - basePts[0].y) -
      (basePts[8].y - basePts[0].y) * (basePts[16].x - basePts[0].x) > 0;

    const faces: ProjectedFace[] = [
      {
        points: basePts.map((p) => ({x: p.x, y: p.y})),
        frontFacing: baseFront,
        zAvg: basePts.reduce((s, p) => s + p.z, 0) / segs,
        lightFactor: 0.55,
      },
    ];

    const edges: ProjectedEdge[] = [];
    const baseCenter = projectSolidPoint({x: 0, y: hy, z: 0}, solid, camera);
    const dx = baseCenter.x - apex.x;
    const dy = baseCenter.y - apex.y;
    const len = Math.hypot(dx, dy) || 1;
    const axisNormal = {x: -dy / len, y: dx / len};

    let minProj = Infinity,
      maxProj = -Infinity,
      minIdx = 0,
      maxIdx = 0;

    for (let i = 0; i < segs; i++) {
      const next = (i + 1) % segs;
      const bz = (basePts[i].z + basePts[next].z) / 2;
      edges.push({
        a: {x: basePts[i].x, y: basePts[i].y},
        b: {x: basePts[next].x, y: basePts[next].y},
        hidden: !(baseFront || bz > 0),
        zMid: bz,
      });

      const dot = (basePts[i].x - baseCenter.x) * axisNormal.x + (basePts[i].y - baseCenter.y) * axisNormal.y;
      if (dot < minProj) {
        minProj = dot;
        minIdx = i;
      }
      if (dot > maxProj) {
        maxProj = dot;
        maxIdx = i;
      }
    }

    if (len > 4) {
      edges.push({
        a: {x: apex.x, y: apex.y},
        b: {x: basePts[minIdx].x, y: basePts[minIdx].y},
        hidden: false,
        zMid: (apex.z + basePts[minIdx].z) / 2,
      });
      edges.push({
        a: {x: apex.x, y: apex.y},
        b: {x: basePts[maxIdx].x, y: basePts[maxIdx].y},
        hidden: false,
        zMid: (apex.z + basePts[maxIdx].z) / 2,
      });
    }

    return {faces, edges};
  }

  // Polyhedral solids: cube, rectangular-prism, pyramid, triangular-prism, polygon-prism, extruded-contour
  let mesh: {vertices: Point3D[]; faces: number[][]; edges: Array<{i: number; j: number; adjFaces: number[]}>};

  if (solid.kind === 'cube' || solid.kind === 'rectangular-prism') {
    const base = [
      {x: -hw, y: -hh},
      {x: hw, y: -hh},
      {x: hw, y: hh},
      {x: -hw, y: hh},
    ];
    mesh = buildExtrudedMesh(base, solid.kind === 'cube' ? solid.width : depthPx);
  } else if (solid.kind === 'triangular-prism') {
    const base =
      solid.basePoints && solid.basePoints.length >= 3
        ? solid.basePoints
        : [
            {x: 0, y: -hh},
            {x: hw, y: hh},
            {x: -hw, y: hh},
          ];
    mesh = buildExtrudedMesh(base, depthPx);
  } else if (solid.kind === 'pyramid') {
    const sides = solid.sides ?? 4;
    const base =
      solid.basePoints && solid.basePoints.length >= 3
        ? solid.basePoints
        : sides === 4
          ? [
              {x: -hw, y: -depthPx / 2},
              {x: hw, y: -depthPx / 2},
              {x: hw, y: depthPx / 2},
              {x: -hw, y: depthPx / 2},
            ]
          : getRegularPolygonVertices(sides, hw, Math.max(20, depthPx / 2));
    mesh = buildPyramidMesh(base, solid.height);
  } else if (solid.kind === 'polygon-prism') {
    const sides = solid.sides ?? 6;
    const base =
      solid.basePoints && solid.basePoints.length >= 3
        ? solid.basePoints
        : getRegularPolygonVertices(sides, hw, hh);
    mesh = buildExtrudedMesh(base, depthPx);
  } else {
    // extruded-contour
    const base =
      solid.basePoints && solid.basePoints.length >= 3
        ? solid.basePoints
        : getRegularPolygonVertices(6, hw, hh);
    mesh = buildExtrudedMesh(base, depthPx);
  }

  const projVerts = mesh.vertices.map((v) => projectSolidPoint(v, solid, camera));

  const faceFrontFlags: boolean[] = [];
  const projectedFaces: ProjectedFace[] = mesh.faces.map((f) => {
    const pts = f.map((idx) => ({x: projVerts[idx].x, y: projVerts[idx].y}));
    // Compute 2D signed area in screen space (Y-down: CCW in math is negative area, wait:
    // +X right, +Y down, +Z towards viewer. Right-handed normal: (p1-p0) x (p2-p0) has Z > 0 when
    // (p1-p0).x*(p2-p0).y - (p1-p0).y*(p2-p0).x > 0! Let's check:
    // Top-left (-1,-1), Bottom-left (-1,1), Bottom-right (1,1):
    // v1 = (0, 2), v2 = (2, 2) => 0*2 - 2*2 = -4. Wait: in screen coords (+Y down), (+1,+1) is bottom-right,
    // so CCW in right-handed +Z-out-of-screen means (-1,-1)->(-1,1)->(1,1) actually wraps +Z?
    // Right-hand rule: X right, Y down => X cross Y = +Z INTO the screen!
    // Wait: if X is right, Y is down, Z into screen, then towards viewer is -Z, OR if Z is out of screen it's left-handed!
    // Let's compute explicit 3D cross product in view-space (projVerts) so winding is independent of axis handedness!
    const a = projVerts[f[0]];
    const b = projVerts[f[1]];
    const c = projVerts[f[2]];
    const ux = b.x - a.x,
      uy = b.y - a.y,
      uz = b.z - a.z;
    const vx = c.x - a.x,
      vy = c.y - a.y,
      vz = c.z - a.z;
    // Cross product in our Y-down, Z-toward-viewer frame:
    // Front face (0:(-1,-1,+z), 1:(-1,+1,+z), 2:(+1,+1,+z)) in ccw=false vs ccw=true:
    // In buildExtrudedMesh, ccw = signedArea > 0. For rect [(-1,-1),(1,-1),(1,1),(-1,1)],
    // signedArea = (-1*-1 - 1*-1) + (1*1 - 1*-1) + (1*1 - -1*1) + (-1*-1 - -1*1) = 2+2+2+2 = +8 (>0).
    // So face 0 has [0,1,2,3]: a=(-1,-1), b=(1,-1), c=(1,1) => u=(2,0,0), v=(2,2,0) => u.x*v.y - u.y*v.x = +4!
    // That means a positive 2D cross product (nz > 0) corresponds to the +Z front cap!
    const nz = ux * vy - uy * vx;
    const nx = uy * vz - uz * vy;
    const ny = uz * vx - ux * vz;
    const nLen = Math.hypot(nx, ny, nz) || 1;
    const frontFacing = nz >= -0.001;
    faceFrontFlags.push(frontFacing);
    const zAvg = f.reduce((s, idx) => s + projVerts[idx].z, 0) / f.length;
    // Subtle directional lighting from top-left-front
    const lightFactor = Math.max(0.25, Math.min(1, 0.55 + (-nx * 0.3 - ny * 0.4 + nz * 0.5) / nLen));
    return {points: pts, frontFacing, zAvg, lightFactor};
  });

  // Sort faces back-to-front (painter's algorithm)
  projectedFaces.sort((a, b) => a.zAvg - b.zAvg);

  const projectedEdges: ProjectedEdge[] = mesh.edges.map((e) => {
    const p1 = projVerts[e.i];
    const p2 = projVerts[e.j];
    const hasFrontFace = e.adjFaces.some((fIdx) => faceFrontFlags[fIdx]);
    return {
      a: {x: p1.x, y: p1.y},
      b: {x: p2.x, y: p2.y},
      hidden: !hasFrontFace,
      zMid: (p1.z + p2.z) / 2,
    };
  });

  // Draw hidden edges first, then visible edges
  projectedEdges.sort((a, b) => (a.hidden === b.hidden ? a.zMid - b.zMid : a.hidden ? -1 : 1));

  return {faces: projectedFaces, edges: projectedEdges};
}

/**
 * Converts a selected 2D Shape or closed Freehand Contour into an extruded 3D Solid
 */
export function convert2DTo3DSolid(
  element: Shape2DElement | FreehandElement,
  defaultDepthCm = 3.0
): Solid3DElement {
  const b = getElementBounds(element);

  if (element.type === 'freehand') {
    const rel = element.points.map((p) => ({x: p.x - b.cx, y: p.y - b.cy}));
    const simplified = rdpSimplify(rel, Math.max(6, Math.hypot(b.width, b.height) * 0.03));
    return {
      id: crypto.randomUUID(),
      type: 'solid-3d',
      kind: 'extruded-contour',
      x: b.cx,
      y: b.cy,
      width: b.width,
      height: b.height,
      depthCm: defaultDepthCm,
      localYaw: 0,
      localPitch: 0,
      localRoll: 0,
      rotation: element.rotation,
      basePoints: simplified.length >= 3 ? simplified : rel,
      strokeColor: element.strokeColor,
      strokeWidth: Math.max(2, element.strokeWidth),
      strokeOpacity: element.strokeOpacity,
      fillColor: element.fillOpacity > 0 ? element.fillColor : element.strokeColor,
      fillOpacity: Math.max(0.18, element.fillOpacity),
      showLabels: false,
    };
  }

  // Shape2DElement
  let kind: Solid3DKind = 'rectangular-prism';
  let basePoints: Point2D[] | undefined = undefined;
  let sides: number | undefined = undefined;

  switch (element.kind) {
    case 'circle':
      kind = 'cylinder';
      break;
    case 'triangle':
      kind = 'triangular-prism';
      basePoints = getShape2DPolygon(element);
      break;
    case 'rectangle':
      kind =
        Math.abs(element.width - element.height) < 12 ? 'cube' : 'rectangular-prism';
      break;
    case 'pentagon':
      kind = 'polygon-prism';
      sides = 5;
      basePoints = getShape2DPolygon(element);
      break;
    case 'hexagon':
      kind = 'polygon-prism';
      sides = 6;
      basePoints = getShape2DPolygon(element);
      break;
    case 'polygon':
      kind = 'extruded-contour';
      basePoints = getShape2DPolygon(element);
      break;
    default:
      kind = 'rectangular-prism';
      break;
  }

  return {
    id: crypto.randomUUID(),
    type: 'solid-3d',
    kind,
    x: element.x,
    y: element.y,
    width: Math.max(40, element.width),
    height: Math.max(40, element.height),
    depthCm:
      kind === 'cube'
        ? Math.max(0.5, Math.min(8.0, Number((element.width / 40).toFixed(1))))
        : defaultDepthCm,
    localYaw: 0,
    localPitch: 0,
    localRoll: 0,
    rotation: element.rotation,
    basePoints,
    sides,
    strokeColor: element.strokeColor,
    strokeWidth: Math.max(2, element.strokeWidth),
    strokeOpacity: element.strokeOpacity,
    fillColor: element.fillOpacity > 0 ? element.fillColor : element.strokeColor,
    fillOpacity: Math.max(0.18, element.fillOpacity),
    showLabels: element.showLabels,
  };
}

/**
 * Returns variant toggle options for a 3D solid (Cylinder <-> Sphere, Triangular Prism <-> Pyramid, Cube <-> Rectangular Prism)
 */
export function getSolidVariantPair(kind: Solid3DKind): {
  options: Array<{kind: Solid3DKind; label: string}>;
} | null {
  if (kind === 'cylinder' || kind === 'sphere' || kind === 'cone') {
    return {
      options: [
        {kind: 'cylinder', label: 'Cylinder'},
        {kind: 'sphere', label: 'Sphere'},
        {kind: 'cone', label: 'Cone'},
      ],
    };
  }
  if (kind === 'triangular-prism' || kind === 'pyramid') {
    return {
      options: [
        {kind: 'triangular-prism', label: 'Triangular Prism'},
        {kind: 'pyramid', label: 'Pyramid'},
      ],
    };
  }
  if (kind === 'cube' || kind === 'rectangular-prism') {
    return {
      options: [
        {kind: 'cube', label: 'Cube'},
        {kind: 'rectangular-prism', label: 'Rectangular Prism'},
      ],
    };
  }
  return null;
}
