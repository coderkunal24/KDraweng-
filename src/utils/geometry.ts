import type {
  CanvasElement,
  FreehandElement,
  InstrumentState,
  Point2D,
  Shape2DElement,
  SnapResult,
  StrokeStyle,
} from '../types/kdraw';

export const PX_PER_CM = 40;

export function pxToCm(px: number): number {
  return px / PX_PER_CM;
}

export function cmToPx(cm: number): number {
  return cm * PX_PER_CM;
}

export function degToRad(deg: number): number {
  return (deg * Math.PI) / 180;
}

export function radToDeg(rad: number): number {
  return (rad * 180) / Math.PI;
}

export function normalizeDeg(deg: number): number {
  const m = deg % 360;
  return m < 0 ? m + 360 : m;
}

export function rotatePoint2D(pt: Point2D, origin: Point2D, angleDeg: number): Point2D {
  const rad = degToRad(angleDeg);
  const cos = Math.cos(rad);
  const sin = Math.sin(rad);
  const dx = pt.x - origin.x;
  const dy = pt.y - origin.y;
  return {
    x: origin.x + dx * cos - dy * sin,
    y: origin.y + dx * sin + dy * cos,
  };
}

export function dist2D(a: Point2D, b: Point2D): number {
  return Math.hypot(b.x - a.x, b.y - a.y);
}

export function projectPointToSegment(
  p: Point2D,
  a: Point2D,
  b: Point2D
): { closest: Point2D; t: number; dist: number } {
  const vx = b.x - a.x;
  const vy = b.y - a.y;
  const lenSq = vx * vx + vy * vy;
  if (lenSq < 1e-6) {
    return {closest: {...a}, t: 0, dist: dist2D(p, a)};
  }
  let t = ((p.x - a.x) * vx + (p.y - a.y) * vy) / lenSq;
  t = Math.max(0, Math.min(1, t));
  const closest = {x: a.x + t * vx, y: a.y + t * vy};
  return {closest, t, dist: dist2D(p, closest)};
}

/**
 * Computes world-space straight edges of all visible acrylic instruments
 * for emerald edge snapping while drawing.
 */
export function getInstrumentSnapEdges(
  instruments: InstrumentState
): Array<{a: Point2D; b: Point2D; name: string}> {
  const edges: Array<{a: Point2D; b: Point2D; name: string}> = [];

  if (instruments.ruler.visible) {
    const {x, y, angleDeg, lengthCm} = instruments.ruler;
    const lenPx = cmToPx(lengthCm);
    const heightPx = 56;
    const origin = {x, y};
    const topLeft = rotatePoint2D({x, y}, origin, angleDeg);
    const topRight = rotatePoint2D({x: x + lenPx, y}, origin, angleDeg);
    const botLeft = rotatePoint2D({x, y: y + heightPx}, origin, angleDeg);
    const botRight = rotatePoint2D({x: x + lenPx, y: y + heightPx}, origin, angleDeg);
    edges.push({a: topLeft, b: topRight, name: 'Ruler'});
    edges.push({a: botLeft, b: botRight, name: 'Ruler'});
  }

  if (instruments.setSquare.visible) {
    const {x, y, angleDeg, mode, hypotenuseCm} = instruments.setSquare;
    const hypPx = cmToPx(hypotenuseCm);
    let legA = 0;
    let legB = 0;
    if (mode === '45-45-90') {
      legA = hypPx / Math.SQRT2;
      legB = legA;
    } else {
      // 30-60-90: right angle at local (0,0), legA along +X (60° adj -> short leg = hyp/2), legB along -Y (long leg = hyp*sqrt(3)/2)
      legA = hypPx * 0.5;
      legB = hypPx * (Math.sqrt(3) / 2);
    }
    const origin = {x, y};
    const pRight = rotatePoint2D({x, y}, origin, angleDeg);
    const pX = rotatePoint2D({x: x + legA, y}, origin, angleDeg);
    const pY = rotatePoint2D({x, y: y - legB}, origin, angleDeg);
    edges.push({a: pRight, b: pX, name: 'Set Square'});
    edges.push({a: pRight, b: pY, name: 'Set Square'});
    edges.push({a: pX, b: pY, name: 'Set Square'});
  }

  if (instruments.geoTriangle.visible) {
    const {x, y, angleDeg, widthCm} = instruments.geoTriangle;
    const halfW = cmToPx(widthCm) / 2;
    const h = halfW; // 45-45-90 Geo-Triangle
    const origin = {x, y};
    const left = rotatePoint2D({x: x - halfW, y}, origin, angleDeg);
    const right = rotatePoint2D({x: x + halfW, y}, origin, angleDeg);
    const apex = rotatePoint2D({x, y: y - h}, origin, angleDeg);
    edges.push({a: left, b: right, name: 'Geo-Triangle'});
    edges.push({a: left, b: apex, name: 'Geo-Triangle'});
    edges.push({a: right, b: apex, name: 'Geo-Triangle'});
  }

  return edges;
}

export function findInstrumentSnap(
  worldPt: Point2D,
  instruments: InstrumentState,
  zoom: number
): SnapResult | null {
  const threshold = 18 / Math.max(0.25, zoom);
  const edges = getInstrumentSnapEdges(instruments);
  let best: SnapResult | null = null;
  let bestDist = threshold;

  for (const edge of edges) {
    const proj = projectPointToSegment(worldPt, edge.a, edge.b);
    if (proj.dist < bestDist) {
      bestDist = proj.dist;
      const distAlong = dist2D(edge.a, proj.closest);
      best = {
        snappedPoint: proj.closest,
        edgeStart: edge.a,
        edgeEnd: edge.b,
        distPx: proj.dist,
        distAlongEdgeCm: pxToCm(distAlong),
        instrumentName: edge.name,
      };
    }
  }
  return best;
}

/**
 * Ramer-Douglas-Peucker polyline simplification
 */
export function rdpSimplify(points: Point2D[], epsilon: number): Point2D[] {
  if (points.length <= 2) return points;
  let maxDist = 0;
  let index = 0;
  const first = points[0];
  const last = points[points.length - 1];

  for (let i = 1; i < points.length - 1; i++) {
    const d = projectPointToSegment(points[i], first, last).dist;
    if (d > maxDist) {
      maxDist = d;
      index = i;
    }
  }

  if (maxDist > epsilon) {
    const left = rdpSimplify(points.slice(0, index + 1), epsilon);
    const right = rdpSimplify(points.slice(index), epsilon);
    return [...left.slice(0, -1), ...right];
  }
  return [first, last];
}

export function polygonArea(pts: Point2D[]): number {
  let area = 0;
  for (let i = 0; i < pts.length; i++) {
    const j = (i + 1) % pts.length;
    area += pts[i].x * pts[j].y - pts[j].x * pts[i].y;
  }
  return Math.abs(area) / 2;
}

export function getRegularPolygonVertices(
  sides: number,
  radiusX: number,
  radiusY: number,
  startAngleDeg = -90
): Point2D[] {
  const pts: Point2D[] = [];
  for (let i = 0; i < sides; i++) {
    const a = degToRad(startAngleDeg + (i * 360) / sides);
    pts.push({
      x: Math.cos(a) * radiusX,
      y: Math.sin(a) * radiusY,
    });
  }
  return pts;
}

/**
 * Smart Shape Recognition:
 * Converts raw freehand strokes into crisp segments, circles, triangles,
 * rectangles/squares, pentagons, hexagons, or closed contours.
 */
export function recognizeSmartShape(
  rawPoints: Point2D[],
  style: {
    strokeColor: string;
    strokeWidth: number;
    strokeOpacity: number;
    strokeStyle: StrokeStyle;
    fillColor: string;
    fillOpacity: number;
  }
): {shape?: Shape2DElement; closedContour?: boolean} | null {
  if (rawPoints.length < 4) return null;

  let minX = Infinity,
    minY = Infinity,
    maxX = -Infinity,
    maxY = -Infinity;
  let pathLen = 0;

  for (let i = 0; i < rawPoints.length; i++) {
    const p = rawPoints[i];
    if (p.x < minX) minX = p.x;
    if (p.y < minY) minY = p.y;
    if (p.x > maxX) maxX = p.x;
    if (p.y > maxY) maxY = p.y;
    if (i > 0) pathLen += dist2D(rawPoints[i - 1], p);
  }

  const bboxW = maxX - minX;
  const bboxH = maxY - minY;
  const diag = Math.hypot(bboxW, bboxH);
  if (diag < 18 || pathLen < 20) return null;

  const first = rawPoints[0];
  const last = rawPoints[rawPoints.length - 1];
  const endGap = dist2D(first, last);
  const isClosed = endGap < Math.max(28, diag * 0.24);

  // 1. Check Straight Segment (not closed)
  if (!isClosed) {
    const chord = endGap;
    if (chord > 20) {
      let maxPerp = 0;
      for (const p of rawPoints) {
        const d = projectPointToSegment(p, first, last).dist;
        if (d > maxPerp) maxPerp = d;
      }
      if (maxPerp < Math.max(12, chord * 0.085) && pathLen < chord * 1.18) {
        const cx = (first.x + last.x) / 2;
        const cy = (first.y + last.y) / 2;
        return {
          shape: {
            id: crypto.randomUUID(),
            type: 'shape-2d',
            kind: 'segment',
            x: cx,
            y: cy,
            width: Math.max(4, chord),
            height: 4,
            rotation: radToDeg(Math.atan2(last.y - first.y, last.x - first.x)),
            points: [
              {x: -chord / 2, y: 0},
              {x: chord / 2, y: 0},
            ],
            strokeColor: style.strokeColor,
            strokeWidth: style.strokeWidth,
            strokeOpacity: style.strokeOpacity,
            strokeStyle: style.strokeStyle,
            fillColor: style.fillColor,
            fillOpacity: 0,
            showLabels: true,
          },
        };
      }
    }
    return null;
  }

  // Closed shape analysis
  const cx = (minX + maxX) / 2;
  const cy = (minY + maxY) / 2;

  // 2. Check Circle
  const radii = rawPoints.map((p) => dist2D(p, {x: cx, y: cy}));
  const meanR = radii.reduce((acc, r) => acc + r, 0) / radii.length;
  const variance =
    radii.reduce((acc, r) => acc + Math.pow(r - meanR, 2), 0) / radii.length;
  const stdDev = Math.sqrt(variance);
  const aspectRatio = Math.min(bboxW, bboxH) / Math.max(bboxW, bboxH, 1);

  if (stdDev / Math.max(meanR, 1) < 0.16 && aspectRatio > 0.72) {
    const diameter = meanR * 2;
    return {
      shape: {
        id: crypto.randomUUID(),
        type: 'shape-2d',
        kind: 'circle',
        x: cx,
        y: cy,
        width: diameter,
        height: diameter,
        rotation: 0,
        strokeColor: style.strokeColor,
        strokeWidth: style.strokeWidth,
        strokeOpacity: style.strokeOpacity,
        strokeStyle: style.strokeStyle,
        fillColor: style.fillColor,
        fillOpacity: style.fillOpacity,
        showLabels: true,
      },
    };
  }

  // 3. Polygon simplification via RDP on closed loop
  const closedPts = [...rawPoints, rawPoints[0]];
  const eps = Math.max(10, diag * 0.055);
  let simplified = rdpSimplify(closedPts, eps);
  if (simplified.length > 1 && dist2D(simplified[0], simplified[simplified.length - 1]) < eps * 1.2) {
    simplified = simplified.slice(0, -1);
  }

  const relPts = simplified.map((p) => ({x: p.x - cx, y: p.y - cy}));

  if (relPts.length === 3) {
    return {
      shape: {
        id: crypto.randomUUID(),
        type: 'shape-2d',
        kind: 'triangle',
        x: cx,
        y: cy,
        width: Math.max(20, bboxW),
        height: Math.max(20, bboxH),
        rotation: 0,
        points: relPts,
        strokeColor: style.strokeColor,
        strokeWidth: style.strokeWidth,
        strokeOpacity: style.strokeOpacity,
        strokeStyle: style.strokeStyle,
        fillColor: style.fillColor,
        fillOpacity: style.fillOpacity,
        showLabels: true,
      },
    };
  }

  if (relPts.length === 4) {
    // Check if near-axis-aligned rectangle / square
    const areaPoly = polygonArea(relPts);
    const areaBox = bboxW * bboxH;
    if (areaPoly / Math.max(areaBox, 1) > 0.72) {
      const isSquare = Math.abs(bboxW - bboxH) / Math.max(bboxW, bboxH) < 0.14;
      const side = (bboxW + bboxH) / 2;
      return {
        shape: {
          id: crypto.randomUUID(),
          type: 'shape-2d',
          kind: 'rectangle',
          x: cx,
          y: cy,
          width: isSquare ? side : bboxW,
          height: isSquare ? side : bboxH,
          rotation: 0,
          strokeColor: style.strokeColor,
          strokeWidth: style.strokeWidth,
          strokeOpacity: style.strokeOpacity,
          strokeStyle: style.strokeStyle,
          fillColor: style.fillColor,
          fillOpacity: style.fillOpacity,
          showLabels: true,
        },
      };
    }
    return {
      shape: {
        id: crypto.randomUUID(),
        type: 'shape-2d',
        kind: 'polygon',
        x: cx,
        y: cy,
        width: bboxW,
        height: bboxH,
        rotation: 0,
        points: relPts,
        strokeColor: style.strokeColor,
        strokeWidth: style.strokeWidth,
        strokeOpacity: style.strokeOpacity,
        strokeStyle: style.strokeStyle,
        fillColor: style.fillColor,
        fillOpacity: style.fillOpacity,
        showLabels: true,
      },
    };
  }

  if (relPts.length === 5 || relPts.length === 6) {
    return {
      shape: {
        id: crypto.randomUUID(),
        type: 'shape-2d',
        kind: relPts.length === 5 ? 'pentagon' : 'hexagon',
        x: cx,
        y: cy,
        width: bboxW,
        height: bboxH,
        rotation: 0,
        points: relPts,
        strokeColor: style.strokeColor,
        strokeWidth: style.strokeWidth,
        strokeOpacity: style.strokeOpacity,
        strokeStyle: style.strokeStyle,
        fillColor: style.fillColor,
        fillOpacity: style.fillOpacity,
        showLabels: true,
      },
    };
  }

  // Fallback for closed freehand contour
  if (relPts.length >= 3) {
    return {
      closedContour: true,
      shape: {
        id: crypto.randomUUID(),
        type: 'shape-2d',
        kind: 'polygon',
        x: cx,
        y: cy,
        width: bboxW,
        height: bboxH,
        rotation: 0,
        points: relPts,
        strokeColor: style.strokeColor,
        strokeWidth: style.strokeWidth,
        strokeOpacity: style.strokeOpacity,
        strokeStyle: style.strokeStyle,
        fillColor: style.fillColor,
        fillOpacity: style.fillOpacity,
        showLabels: false,
      },
    };
  }

  return null;
}

/**
 * Returns local-space polygon points for any 2D shape.
 */
export function getShape2DPolygon(shape: Shape2DElement): Point2D[] {
  const hw = shape.width / 2;
  const hh = shape.height / 2;

  if (shape.points && shape.points.length >= 2) {
    return shape.points;
  }

  switch (shape.kind) {
    case 'segment':
      return [
        {x: -hw, y: 0},
        {x: hw, y: 0},
      ];
    case 'angle': {
      const arm = Math.max(hw, 60);
      const deg = shape.angleDeg ?? 45;
      const rad = degToRad(-deg);
      return [
        {x: arm * 0.85, y: hh * 0.4},
        {x: -arm * 0.35, y: hh * 0.4},
        {
          x: -arm * 0.35 + Math.cos(rad) * arm * 1.1,
          y: hh * 0.4 + Math.sin(rad) * arm * 1.1,
        },
      ];
    }
    case 'triangle':
      return [
        {x: 0, y: -hh},
        {x: hw, y: hh},
        {x: -hw, y: hh},
      ];
    case 'rectangle':
      return [
        {x: -hw, y: -hh},
        {x: hw, y: -hh},
        {x: hw, y: hh},
        {x: -hw, y: hh},
      ];
    case 'pentagon':
      return getRegularPolygonVertices(5, hw, hh);
    case 'hexagon':
      return getRegularPolygonVertices(6, hw, hh);
    case 'circle':
      return getRegularPolygonVertices(24, hw, hh);
    case 'polygon':
      return getRegularPolygonVertices(6, hw, hh);
  }
}

/**
 * Computes world bounding box for any CanvasElement
 */
export function getElementBounds(el: CanvasElement): {
  cx: number;
  cy: number;
  width: number;
  height: number;
  minX: number;
  minY: number;
  maxX: number;
  maxY: number;
} {
  if (el.type === 'freehand') {
    if (el.points.length === 0) {
      return {cx: 0, cy: 0, width: 10, height: 10, minX: -5, minY: -5, maxX: 5, maxY: 5};
    }
    let minX = Infinity,
      minY = Infinity,
      maxX = -Infinity,
      maxY = -Infinity;
    for (const p of el.points) {
      if (p.x < minX) minX = p.x;
      if (p.y < minY) minY = p.y;
      if (p.x > maxX) maxX = p.x;
      if (p.y > maxY) maxY = p.y;
    }
    const width = Math.max(16, maxX - minX);
    const height = Math.max(16, maxY - minY);
    return {
      cx: (minX + maxX) / 2,
      cy: (minY + maxY) / 2,
      width,
      height,
      minX,
      minY,
      maxX,
      maxY,
    };
  }

  if (el.type === 'text') {
    const lines = (el.text || 'Text').split('\n');
    const maxChars = Math.max(...lines.map((l) => l.length), 4);
    const w = Math.max(48, maxChars * el.fontSize * 0.62);
    const h = Math.max(el.fontSize * 1.4, lines.length * el.fontSize * 1.35);
    return {
      cx: el.x + w / 2,
      cy: el.y + h / 2,
      width: w,
      height: h,
      minX: el.x,
      minY: el.y,
      maxX: el.x + w,
      maxY: el.y + h,
    };
  }

  if (el.type === 'solid-3d') {
    const depthPx = cmToPx(el.depthCm);
    const pad = Math.max(el.width, el.height, depthPx) * 0.25;
    const w = el.width + pad;
    const h = el.height + pad;
    return {
      cx: el.x,
      cy: el.y,
      width: w,
      height: h,
      minX: el.x - w / 2,
      minY: el.y - h / 2,
      maxX: el.x + w / 2,
      maxY: el.y + h / 2,
    };
  }

  const w = Math.max(20, el.width);
  const h = Math.max(20, el.height);
  return {
    cx: el.x,
    cy: el.y,
    width: w,
    height: h,
    minX: el.x - w / 2,
    minY: el.y - h / 2,
    maxX: el.x + w / 2,
    maxY: el.y + h / 2,
  };
}

export function hitTestElement(el: CanvasElement, worldPt: Point2D, tolerance = 12): boolean {
  if (el.type === 'freehand') {
    for (let i = 0; i < el.points.length - 1; i++) {
      if (projectPointToSegment(worldPt, el.points[i], el.points[i + 1]).dist <= tolerance + el.strokeWidth / 2) {
        return true;
      }
    }
    if (el.points.length === 1) {
      return dist2D(worldPt, el.points[0]) <= tolerance + el.strokeWidth;
    }
    return false;
  }

  const b = getElementBounds(el);
  const local = rotatePoint2D(worldPt, {x: b.cx, y: b.cy}, -el.rotation);
  return (
    local.x >= b.cx - b.width / 2 - tolerance &&
    local.x <= b.cx + b.width / 2 + tolerance &&
    local.y >= b.cy - b.height / 2 - tolerance &&
    local.y <= b.cy + b.height / 2 + tolerance
  );
}

/**
 * Checks if a freehand stroke forms a closed contour eligible for 2D->3D extrusion
 */
export function isFreehandClosedContour(el: FreehandElement): boolean {
  if (el.points.length < 6) return false;
  if (el.closed) return true;
  const b = getElementBounds(el);
  const diag = Math.hypot(b.width, b.height);
  const gap = dist2D(el.points[0], el.points[el.points.length - 1]);
  return diag > 24 && gap < Math.max(32, diag * 0.25);
}

export function getStrokeDashArray(style: StrokeStyle, width: number): number[] {
  if (style === 'dashed') return [Math.max(8, width * 3.2), Math.max(5, width * 2.2)];
  if (style === 'dotted') return [Math.max(1.5, width * 0.6), Math.max(5, width * 2.2)];
  return [];
}
