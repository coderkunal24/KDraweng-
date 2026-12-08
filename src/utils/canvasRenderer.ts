import type {
  BackgroundType,
  CameraAngles,
  CanvasElement,
  FreehandElement,
  ImageElement,
  Point2D,
  Shape2DElement,
  SlidePage,
  Solid3DElement,
  TextElement,
  ViewportTransform,
} from '../types/kdraw';
import {
  PX_PER_CM,
  degToRad,
  dist2D,
  getElementBounds,
  getShape2DPolygon,
  getStrokeDashArray,
  pxToCm,
  radToDeg,
  rotatePoint2D,
} from './geometry';
import {projectSolid3D} from './projection3d';

const imageCache = new Map<string, HTMLImageElement>();

export function getCachedImage(dataUrl: string, onLoad?: () => void): HTMLImageElement | null {
  let img = imageCache.get(dataUrl);
  if (!img) {
    img = new Image();
    img.onload = () => onLoad?.();
    img.src = dataUrl;
    imageCache.set(dataUrl, img);
  }
  return img.complete && img.naturalWidth > 0 ? img : null;
}

export function hexToRgba(hex: string, alpha: number): string {
  const clean = hex.replace('#', '');
  if (clean.length === 3) {
    const r = parseInt(clean[0] + clean[0], 16);
    const g = parseInt(clean[1] + clean[1], 16);
    const b = parseInt(clean[2] + clean[2], 16);
    return `rgba(${r}, ${g}, ${b}, ${alpha})`;
  }
  if (clean.length === 6) {
    const r = parseInt(clean.slice(0, 2), 16);
    const g = parseInt(clean.slice(2, 4), 16);
    const b = parseInt(clean.slice(4, 6), 16);
    return `rgba(${r}, ${g}, ${b}, ${alpha})`;
  }
  return hex;
}

export function drawBackground(
  ctx: CanvasRenderingContext2D,
  bg: BackgroundType,
  viewport: ViewportTransform,
  width: number,
  height: number
) {
  ctx.save();

  if (bg === 'chalkboard') {
    const grad = ctx.createRadialGradient(
      width * 0.5,
      height * 0.45,
      60,
      width * 0.5,
      height * 0.5,
      Math.max(width, height) * 0.75
    );
    grad.addColorStop(0, '#1B3429');
    grad.addColorStop(1, '#11221B');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, width, height);

    // Subtle chalk dust lattice
    ctx.fillStyle = 'rgba(255, 255, 255, 0.025)';
    const step = 48;
    for (let x = ((viewport.x % step) + step) % step; x < width; x += step) {
      for (let y = ((viewport.y % step) + step) % step; y < height; y += step) {
        ctx.fillRect(x, y, 1, 1);
      }
    }
    ctx.restore();
    return;
  }

  // Light paper backgrounds
  ctx.fillStyle = bg === 'plain-white' ? '#FFFFFF' : '#FCFDFE';
  ctx.fillRect(0, 0, width, height);

  if (bg === 'plain-white') {
    ctx.restore();
    return;
  }

  const worldLeft = -viewport.x / viewport.zoom;
  const worldTop = -viewport.y / viewport.zoom;
  const worldRight = (width - viewport.x) / viewport.zoom;
  const worldBottom = (height - viewport.y) / viewport.zoom;

  ctx.translate(viewport.x, viewport.y);
  ctx.scale(viewport.zoom, viewport.zoom);

  if (bg === 'graph-paper') {
    const major = PX_PER_CM; // 1 cm = 40px
    const minor = PX_PER_CM / 5; // 2 mm = 8px

    // Draw minor 2mm grid when zoomed reasonably
    if (viewport.zoom >= 0.45) {
      ctx.beginPath();
      ctx.strokeStyle = 'rgba(37, 99, 235, 0.11)';
      ctx.lineWidth = 0.75 / viewport.zoom;
      const startX = Math.floor(worldLeft / minor) * minor;
      const startY = Math.floor(worldTop / minor) * minor;
      for (let x = startX; x <= worldRight; x += minor) {
        ctx.moveTo(x, worldTop);
        ctx.lineTo(x, worldBottom);
      }
      for (let y = startY; y <= worldBottom; y += minor) {
        ctx.moveTo(worldLeft, y);
        ctx.lineTo(worldRight, y);
      }
      ctx.stroke();
    }

    // Major 1cm grid
    ctx.beginPath();
    ctx.strokeStyle = 'rgba(37, 99, 235, 0.28)';
    ctx.lineWidth = 1.1 / viewport.zoom;
    const startMajorX = Math.floor(worldLeft / major) * major;
    const startMajorY = Math.floor(worldTop / major) * major;
    for (let x = startMajorX; x <= worldRight; x += major) {
      ctx.moveTo(x, worldTop);
      ctx.lineTo(x, worldBottom);
    }
    for (let y = startMajorY; y <= worldBottom; y += major) {
      ctx.moveTo(worldLeft, y);
      ctx.lineTo(worldRight, y);
    }
    ctx.stroke();
  } else if (bg === 'small-grid' || bg === 'large-grid') {
    const spacing = bg === 'small-grid' ? PX_PER_CM * 0.5 : PX_PER_CM * 1.5;
    ctx.beginPath();
    ctx.strokeStyle = bg === 'small-grid' ? 'rgba(100, 116, 139, 0.20)' : 'rgba(100, 116, 139, 0.26)';
    ctx.lineWidth = 1 / viewport.zoom;
    const startX = Math.floor(worldLeft / spacing) * spacing;
    const startY = Math.floor(worldTop / spacing) * spacing;
    for (let x = startX; x <= worldRight; x += spacing) {
      ctx.moveTo(x, worldTop);
      ctx.lineTo(x, worldBottom);
    }
    for (let y = startY; y <= worldBottom; y += spacing) {
      ctx.moveTo(worldLeft, y);
      ctx.lineTo(worldRight, y);
    }
    ctx.stroke();
  } else if (bg === 'isometric-dots') {
    const dx = PX_PER_CM; // 40px horizontal spacing
    const dy = (PX_PER_CM * Math.sqrt(3)) / 2; // 34.64px vertical row spacing
    const startRow = Math.floor(worldTop / dy) - 1;
    const endRow = Math.ceil(worldBottom / dy) + 1;
    const startCol = Math.floor(worldLeft / dx) - 1;
    const endCol = Math.ceil(worldRight / dx) + 1;

    const dotRadius = Math.max(1.2, 1.8 / Math.sqrt(viewport.zoom));
    ctx.fillStyle = 'rgba(51, 65, 85, 0.36)';
    for (let row = startRow; row <= endRow; row++) {
      const y = row * dy;
      const offset = Math.abs(row % 2) === 1 ? dx / 2 : 0;
      for (let col = startCol; col <= endCol; col++) {
        const x = col * dx + offset;
        ctx.beginPath();
        ctx.arc(x, y, dotRadius, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  }

  ctx.restore();
}

function drawFreehand(ctx: CanvasRenderingContext2D, el: FreehandElement) {
  if (el.points.length === 0) return;
  ctx.save();
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.strokeStyle = hexToRgba(el.strokeColor, el.strokeOpacity);
  ctx.lineWidth = el.strokeWidth;
  ctx.setLineDash(getStrokeDashArray(el.strokeStyle, el.strokeWidth));

  ctx.beginPath();
  ctx.moveTo(el.points[0].x, el.points[0].y);
  if (el.points.length === 1) {
    ctx.lineTo(el.points[0].x + 0.1, el.points[0].y + 0.1);
  } else {
    for (let i = 1; i < el.points.length - 1; i++) {
      const midX = (el.points[i].x + el.points[i + 1].x) / 2;
      const midY = (el.points[i].y + el.points[i + 1].y) / 2;
      ctx.quadraticCurveTo(el.points[i].x, el.points[i].y, midX, midY);
    }
    const last = el.points[el.points.length - 1];
    ctx.lineTo(last.x, last.y);
  }
  if (el.closed) {
    ctx.closePath();
    if (el.fillOpacity > 0) {
      ctx.fillStyle = hexToRgba(el.fillColor, el.fillOpacity);
      ctx.fill();
    }
  }
  ctx.stroke();
  ctx.restore();
}

function drawMeasureBadge(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  text: string,
  isDarkBg: boolean
) {
  ctx.save();
  ctx.font = '600 11px "JetBrains Mono", monospace';
  const metrics = ctx.measureText(text);
  const padX = 5;
  const w = metrics.width + padX * 2;
  const h = 18;
  ctx.fillStyle = isDarkBg ? 'rgba(15, 17, 21, 0.88)' : 'rgba(255, 255, 255, 0.92)';
  ctx.strokeStyle = isDarkBg ? 'rgba(212, 175, 55, 0.5)' : 'rgba(37, 99, 235, 0.35)';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.roundRect(x - w / 2, y - h / 2, w, h, 4);
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = isDarkBg ? '#FDE68A' : '#1E40AF';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(text, x, y + 0.5);
  ctx.restore();
}

function drawShape2D(ctx: CanvasRenderingContext2D, el: Shape2DElement, isDarkBg: boolean) {
  ctx.save();
  ctx.translate(el.x, el.y);
  ctx.rotate(degToRad(el.rotation));

  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.strokeStyle = hexToRgba(el.strokeColor, el.strokeOpacity);
  ctx.lineWidth = el.strokeWidth;
  ctx.setLineDash(getStrokeDashArray(el.strokeStyle, el.strokeWidth));

  if (el.kind === 'circle') {
    const rx = el.width / 2;
    const ry = el.height / 2;
    ctx.beginPath();
    ctx.ellipse(0, 0, rx, ry, 0, 0, Math.PI * 2);
    if (el.fillOpacity > 0) {
      ctx.fillStyle = hexToRgba(el.fillColor, el.fillOpacity);
      ctx.fill();
    }
    ctx.stroke();

    if (el.showLabels) {
      // Radius line + readout
      ctx.save();
      ctx.setLineDash([4, 4]);
      ctx.strokeStyle = isDarkBg ? 'rgba(253, 230, 138, 0.7)' : 'rgba(37, 99, 235, 0.65)';
      ctx.lineWidth = 1.25;
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.lineTo(rx, 0);
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(0, 0, 3, 0, Math.PI * 2);
      ctx.fillStyle = isDarkBg ? '#FDE68A' : '#2563EB';
      ctx.fill();
      ctx.restore();

      const rCm = pxToCm((rx + ry) / 2).toFixed(1);
      drawMeasureBadge(ctx, rx / 2, -14, `r = ${rCm} cm`, isDarkBg);
    }
    ctx.restore();
    return;
  }

  const poly = getShape2DPolygon(el);
  if (poly.length < 2) {
    ctx.restore();
    return;
  }

  ctx.beginPath();
  ctx.moveTo(poly[0].x, poly[0].y);
  for (let i = 1; i < poly.length; i++) {
    ctx.lineTo(poly[i].x, poly[i].y);
  }

  const isClosed = el.kind !== 'segment' && el.kind !== 'angle';
  if (isClosed) {
    ctx.closePath();
    if (el.fillOpacity > 0) {
      ctx.fillStyle = hexToRgba(el.fillColor, el.fillOpacity);
      ctx.fill();
    }
  }
  ctx.stroke();

  // Endpoint dots for segment & angle
  if (el.kind === 'segment') {
    ctx.setLineDash([]);
    ctx.fillStyle = hexToRgba(el.strokeColor, el.strokeOpacity);
    for (const p of poly) {
      ctx.beginPath();
      ctx.arc(p.x, p.y, Math.max(3, el.strokeWidth * 1.15), 0, Math.PI * 2);
      ctx.fill();
    }
    if (el.showLabels) {
      const lenCm = pxToCm(dist2D(poly[0], poly[1])).toFixed(1);
      drawMeasureBadge(
        ctx,
        (poly[0].x + poly[1].x) / 2,
        (poly[0].y + poly[1].y) / 2 - 16,
        `${lenCm} cm`,
        isDarkBg
      );
    }
  } else if (el.kind === 'angle' && poly.length >= 3) {
    const [a, v, b] = poly;
    const ang1 = Math.atan2(a.y - v.y, a.x - v.x);
    const ang2 = Math.atan2(b.y - v.y, b.x - v.x);
    let diff = ang1 - ang2;
    while (diff < 0) diff += Math.PI * 2;
    if (diff > Math.PI) diff = Math.PI * 2 - diff;
    const deg = Math.round(radToDeg(diff));

    ctx.save();
    ctx.setLineDash([]);
    ctx.strokeStyle = '#2563EB';
    ctx.fillStyle = 'rgba(37, 99, 235, 0.16)';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(v.x, v.y);
    ctx.arc(v.x, v.y, 26, ang2, ang1, false);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.restore();

    if (el.showLabels) {
      const midAng = (ang1 + ang2) / 2;
      drawMeasureBadge(
        ctx,
        v.x + Math.cos(midAng) * 44,
        v.y + Math.sin(midAng) * 44,
        `${deg}°`,
        isDarkBg
      );
    }
  } else if (el.showLabels && isClosed && poly.length <= 8) {
    // Edge length labels + interior angles
    const n = poly.length;
    const centroid = poly.reduce(
      (acc, p) => ({x: acc.x + p.x / n, y: acc.y + p.y / n}),
      {x: 0, y: 0}
    );

    for (let i = 0; i < n; i++) {
      const p1 = poly[i];
      const p2 = poly[(i + 1) % n];
      const lenPx = dist2D(p1, p2);
      if (lenPx > 28) {
        const mx = (p1.x + p2.x) / 2;
        const my = (p1.y + p2.y) / 2;
        const outX = mx - centroid.x;
        const outY = my - centroid.y;
        const outLen = Math.hypot(outX, outY) || 1;
        drawMeasureBadge(
          ctx,
          mx + (outX / outLen) * 16,
          my + (outY / outLen) * 16,
          `${pxToCm(lenPx).toFixed(1)} cm`,
          isDarkBg
        );
      }

      // Interior angle at vertex p1
      const prev = poly[(i - 1 + n) % n];
      const v1x = prev.x - p1.x;
      const v1y = prev.y - p1.y;
      const v2x = p2.x - p1.x;
      const v2y = p2.y - p1.y;
      const dot = v1x * v2x + v1y * v2y;
      const mag = Math.hypot(v1x, v1y) * Math.hypot(v2x, v2y);
      if (mag > 1) {
        const angDeg = Math.round(radToDeg(Math.acos(Math.max(-1, Math.min(1, dot / mag)))));
        const inX = centroid.x - p1.x;
        const inY = centroid.y - p1.y;
        const inLen = Math.hypot(inX, inY) || 1;
        ctx.save();
        ctx.font = '600 10px "JetBrains Mono", monospace';
        ctx.fillStyle = isDarkBg ? '#93C5FD' : '#2563EB';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(`${angDeg}°`, p1.x + (inX / inLen) * 18, p1.y + (inY / inLen) * 18);
        ctx.restore();
      }
    }
  }

  ctx.restore();
}

function drawSolid3D(
  ctx: CanvasRenderingContext2D,
  el: Solid3DElement,
  camera: CameraAngles,
  isDarkBg: boolean
) {
  const proj = projectSolid3D(el, camera);
  ctx.save();

  // Sphere shading outline
  if (proj.curvedOutline?.type === 'sphere') {
    const {center, rx, ry} = proj.curvedOutline;
    ctx.beginPath();
    ctx.ellipse(center.x, center.y, rx, ry, 0, 0, Math.PI * 2);
    if (el.fillOpacity > 0) {
      const grad = ctx.createRadialGradient(
        center.x - rx * 0.32,
        center.y - ry * 0.32,
        rx * 0.1,
        center.x,
        center.y,
        rx
      );
      grad.addColorStop(0, hexToRgba(el.fillColor, Math.min(0.85, el.fillOpacity * 1.4)));
      grad.addColorStop(1, hexToRgba(el.fillColor, el.fillOpacity * 0.35));
      ctx.fillStyle = grad;
      ctx.fill();
    }
    ctx.strokeStyle = hexToRgba(el.strokeColor, el.strokeOpacity);
    ctx.lineWidth = el.strokeWidth;
    ctx.stroke();
  }

  // Faces
  if (el.fillOpacity > 0) {
    for (const face of proj.faces) {
      if (face.points.length < 3) continue;
      ctx.beginPath();
      ctx.moveTo(face.points[0].x, face.points[0].y);
      for (let i = 1; i < face.points.length; i++) {
        ctx.lineTo(face.points[i].x, face.points[i].y);
      }
      ctx.closePath();
      const shadedAlpha = el.fillOpacity * (face.frontFacing ? 0.55 + face.lightFactor * 0.45 : 0.25);
      ctx.fillStyle = hexToRgba(el.fillColor, Math.min(0.92, shadedAlpha));
      ctx.fill();
    }
  }

  // Edges (hidden back edges dashed, front edges solid)
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  for (const edge of proj.edges) {
    ctx.beginPath();
    ctx.moveTo(edge.a.x, edge.a.y);
    ctx.lineTo(edge.b.x, edge.b.y);
    if (edge.hidden) {
      ctx.setLineDash([5, 5]);
      ctx.strokeStyle = hexToRgba(el.strokeColor, Math.max(0.28, el.strokeOpacity * 0.45));
      ctx.lineWidth = Math.max(1.2, el.strokeWidth * 0.72);
    } else {
      ctx.setLineDash([]);
      ctx.strokeStyle = hexToRgba(el.strokeColor, el.strokeOpacity);
      ctx.lineWidth = el.strokeWidth;
    }
    ctx.stroke();
  }

  if (el.showLabels) {
    const b = getElementBounds(el);
    const label = `${el.kind.replace('-', ' ')} · d=${el.depthCm.toFixed(1)} cm`;
    drawMeasureBadge(ctx, el.x, b.maxY + 14, label, isDarkBg);
  }

  ctx.restore();
}

function drawTextElement(ctx: CanvasRenderingContext2D, el: TextElement) {
  ctx.save();
  ctx.translate(el.x, el.y);
  ctx.rotate(degToRad(el.rotation));
  ctx.font = `500 ${el.fontSize}px "DM Sans", sans-serif`;
  ctx.fillStyle = el.color;
  ctx.textBaseline = 'top';
  ctx.textAlign = 'left';
  const lines = el.text.split('\n');
  lines.forEach((line, idx) => {
    ctx.fillText(line, 0, idx * el.fontSize * 1.32);
  });
  ctx.restore();
}

function drawImageElement(
  ctx: CanvasRenderingContext2D,
  el: ImageElement,
  onImageLoaded?: () => void
) {
  const img = getCachedImage(el.dataUrl, onImageLoaded);
  ctx.save();
  ctx.translate(el.x, el.y);
  ctx.rotate(degToRad(el.rotation));
  const hw = el.width / 2;
  const hh = el.height / 2;
  if (img) {
    ctx.shadowColor = 'rgba(0, 0, 0, 0.25)';
    ctx.shadowBlur = 14;
    ctx.shadowOffsetY = 4;
    ctx.drawImage(img, -hw, -hh, el.width, el.height);
    ctx.shadowColor = 'transparent';
    ctx.strokeStyle = 'rgba(212, 175, 55, 0.45)';
    ctx.lineWidth = 1.5;
    ctx.strokeRect(-hw, -hh, el.width, el.height);
  } else {
    ctx.fillStyle = 'rgba(24, 28, 36, 0.8)';
    ctx.fillRect(-hw, -hh, el.width, el.height);
  }
  ctx.restore();
}

export function drawElement(
  ctx: CanvasRenderingContext2D,
  el: CanvasElement,
  camera: CameraAngles,
  isDarkBg: boolean,
  onImageLoaded?: () => void
) {
  switch (el.type) {
    case 'freehand':
      drawFreehand(ctx, el);
      break;
    case 'shape-2d':
      drawShape2D(ctx, el, isDarkBg);
      break;
    case 'solid-3d':
      drawSolid3D(ctx, el, camera, isDarkBg);
      break;
    case 'text':
      drawTextElement(ctx, el);
      break;
    case 'image':
      drawImageElement(ctx, el, onImageLoaded);
      break;
  }
}

export function drawSelectionOverlay(
  ctx: CanvasRenderingContext2D,
  el: CanvasElement,
  zoom: number
) {
  const b = getElementBounds(el);
  const pad = 10 / zoom;
  const hw = b.width / 2 + pad;
  const hh = b.height / 2 + pad;
  const rotDist = 28 / zoom;
  const handleR = 5.5 / zoom;

  ctx.save();
  ctx.translate(b.cx, b.cy);
  ctx.rotate(degToRad(el.rotation));

  // Selection frame
  ctx.strokeStyle = '#2563EB';
  ctx.lineWidth = 1.5 / zoom;
  ctx.setLineDash([5 / zoom, 3 / zoom]);
  ctx.strokeRect(-hw, -hh, hw * 2, hh * 2);
  ctx.setLineDash([]);

  // Rotation stem
  ctx.beginPath();
  ctx.moveTo(0, -hh);
  ctx.lineTo(0, -hh - rotDist);
  ctx.stroke();

  // Rotation handle
  ctx.beginPath();
  ctx.arc(0, -hh - rotDist, handleR * 1.15, 0, Math.PI * 2);
  ctx.fillStyle = '#D4AF37';
  ctx.fill();
  ctx.strokeStyle = '#0F1115';
  ctx.lineWidth = 1.5 / zoom;
  ctx.stroke();

  // 4 corner scale handles
  const corners: Point2D[] = [
    {x: -hw, y: -hh},
    {x: hw, y: -hh},
    {x: hw, y: hh},
    {x: -hw, y: hh},
  ];
  for (const c of corners) {
    ctx.beginPath();
    ctx.rect(c.x - handleR, c.y - handleR, handleR * 2, handleR * 2);
    ctx.fillStyle = '#FFFFFF';
    ctx.fill();
    ctx.strokeStyle = '#2563EB';
    ctx.lineWidth = 1.5 / zoom;
    ctx.stroke();
  }

  ctx.restore();
}

export function getSelectionHandleAt(
  el: CanvasElement,
  worldPt: Point2D,
  zoom: number
): 'rotate' | 'scale-tl' | 'scale-tr' | 'scale-br' | 'scale-bl' | null {
  const b = getElementBounds(el);
  const pad = 10 / zoom;
  const hw = b.width / 2 + pad;
  const hh = b.height / 2 + pad;
  const rotDist = 28 / zoom;
  const hitR = 12 / zoom;

  const local = rotatePoint2D(worldPt, {x: b.cx, y: b.cy}, -el.rotation);
  const dx = local.x - b.cx;
  const dy = local.y - b.cy;

  if (Math.hypot(dx, dy - (-hh - rotDist)) <= hitR) return 'rotate';
  if (Math.hypot(dx - -hw, dy - -hh) <= hitR) return 'scale-tl';
  if (Math.hypot(dx - hw, dy - -hh) <= hitR) return 'scale-tr';
  if (Math.hypot(dx - hw, dy - hh) <= hitR) return 'scale-br';
  if (Math.hypot(dx - -hw, dy - hh) <= hitR) return 'scale-bl';

  return null;
}

export function exportPageToPNG(
  page: SlidePage,
  camera: CameraAngles,
  viewport: ViewportTransform,
  width: number,
  height: number
) {
  const dpr = 2;
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(800, Math.round(width * dpr));
  canvas.height = Math.max(600, Math.round(height * dpr));
  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  ctx.scale(dpr, dpr);
  drawBackground(ctx, page.background, viewport, width, height);

  ctx.save();
  ctx.translate(viewport.x, viewport.y);
  ctx.scale(viewport.zoom, viewport.zoom);
  const isDarkBg = page.background === 'chalkboard';
  for (const el of page.elements) {
    drawElement(ctx, el, camera, isDarkBg);
  }
  ctx.restore();

  const link = document.createElement('a');
  const safeName = page.title.toLowerCase().replace(/[^a-z0-9]+/g, '-');
  link.download = `KDraw-${safeName || 'slide'}.png`;
  link.href = canvas.toDataURL('image/png');
  link.click();
}
