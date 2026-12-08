export type BackgroundType =
  | 'plain-white'
  | 'graph-paper'
  | 'small-grid'
  | 'large-grid'
  | 'isometric-dots'
  | 'chalkboard';

export type ToolType =
  | 'select'
  | 'pen'
  | 'smart-pen'
  | 'eraser'
  | 'text'
  | 'pan'
  | 'shape-2d'
  | 'solid-3d';

export type StrokeStyle = 'solid' | 'dashed' | 'dotted';

export type Shape2DKind =
  | 'segment'
  | 'circle'
  | 'angle'
  | 'triangle'
  | 'rectangle'
  | 'pentagon'
  | 'hexagon'
  | 'polygon';

export type Solid3DKind =
  | 'cube'
  | 'rectangular-prism'
  | 'cylinder'
  | 'cone'
  | 'sphere'
  | 'pyramid'
  | 'triangular-prism'
  | 'polygon-prism'
  | 'extruded-contour';

export type ViewPreset = 'isometric' | 'front' | 'top' | 'right' | 'left';

export interface Point2D {
  x: number;
  y: number;
}

export interface Point3D {
  x: number;
  y: number;
  z: number;
}

export interface CameraAngles {
  yaw: number;   // degrees
  pitch: number; // degrees
  roll: number;  // degrees
}

export interface ViewportTransform {
  x: number; // pan offset X in screen px
  y: number; // pan offset Y in screen px
  zoom: number; // 0.25 .. 4.0
}

export interface BaseElement {
  id: string;
  rotation: number; // degrees in 2D canvas plane
}

export interface FreehandElement extends BaseElement {
  type: 'freehand';
  points: Point2D[];
  closed: boolean;
  strokeColor: string;
  strokeWidth: number;
  strokeOpacity: number;
  strokeStyle: StrokeStyle;
  fillColor: string;
  fillOpacity: number;
}

export interface Shape2DElement extends BaseElement {
  type: 'shape-2d';
  kind: Shape2DKind;
  x: number; // center X in world px
  y: number; // center Y in world px
  width: number;
  height: number;
  points?: Point2D[]; // relative to center (x, y) for polygon/triangle/angle
  angleDeg?: number; // for 'angle' shape
  strokeColor: string;
  strokeWidth: number;
  strokeOpacity: number;
  strokeStyle: StrokeStyle;
  fillColor: string;
  fillOpacity: number;
  showLabels: boolean;
}

export interface Solid3DElement extends BaseElement {
  type: 'solid-3d';
  kind: Solid3DKind;
  x: number; // center X in world px
  y: number; // center Y in world px
  width: number;
  height: number;
  depthCm: number; // 0.5 .. 8.0 cm
  localYaw: number;
  localPitch: number;
  localRoll: number;
  basePoints?: Point2D[]; // relative to center for extruded-contour / polygon-prism
  sides?: number;
  strokeColor: string;
  strokeWidth: number;
  strokeOpacity: number;
  fillColor: string;
  fillOpacity: number;
  showLabels: boolean;
}

export interface TextElement extends BaseElement {
  type: 'text';
  x: number;
  y: number;
  text: string;
  fontSize: number;
  color: string;
}

export interface ImageElement extends BaseElement {
  type: 'image';
  x: number; // center X
  y: number; // center Y
  width: number;
  height: number;
  dataUrl: string;
  label?: string;
}

export type CanvasElement =
  | FreehandElement
  | Shape2DElement
  | Solid3DElement
  | TextElement
  | ImageElement;

export interface SlidePage {
  id: string;
  title: string;
  background: BackgroundType;
  elements: CanvasElement[];
}

export interface RulerState {
  visible: boolean;
  x: number;
  y: number;
  angleDeg: number;
  lengthCm: number; // 7..30
}

export interface SetSquareState {
  visible: boolean;
  x: number;
  y: number;
  angleDeg: number;
  mode: '30-60-90' | '45-45-90';
  hypotenuseCm: number; // 8..24
}

export interface ProtractorState {
  visible: boolean;
  x: number;
  y: number;
  angleDeg: number;
  mode: '180' | '360';
  armADeg: number;
  armBDeg: number;
  radiusCm: number;
}

export interface GeoTriangleState {
  visible: boolean;
  x: number;
  y: number;
  angleDeg: number;
  widthCm: number; // 10..20
}

export interface CompassState {
  visible: boolean;
  x: number; // needle pivot X
  y: number; // needle pivot Y
  radiusCm: number; // 1.0..15.0
  pencilAngleDeg: number;
  color: string;
  style: StrokeStyle;
}

export interface InstrumentState {
  ruler: RulerState;
  setSquare: SetSquareState;
  protractor: ProtractorState;
  geoTriangle: GeoTriangleState;
  compass: CompassState;
}

export interface SnapResult {
  snappedPoint: Point2D;
  edgeStart: Point2D;
  edgeEnd: Point2D;
  distPx: number;
  distAlongEdgeCm: number;
  instrumentName: string;
}

export interface KDrawProjectFile {
  version: 1;
  app: 'KDraw';
  savedAt: string;
  activePageId: string;
  pages: SlidePage[];
}
