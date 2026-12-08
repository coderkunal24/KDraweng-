import React from 'react';
import {Box, Copy, Eye, EyeOff, RotateCcw, Trash2, X} from 'lucide-react';
import type {
  CanvasElement,
  Shape2DKind,
  Solid3DKind,
  StrokeStyle,
} from '../types/kdraw';
import {isFreehandClosedContour} from '../utils/geometry';
import {getSolidVariantPair} from '../utils/projection3d';

export interface ActiveStyleSettings {
  strokeColor: string;
  strokeWidth: number;
  strokeOpacity: number;
  strokeStyle: StrokeStyle;
  fillColor: string;
  fillOpacity: number;
  fontSize: number;
  showLabels: boolean;
}

interface PropertiesPanelProps {
  isOpen: boolean;
  onClose: () => void;
  selectedElement: CanvasElement | null;
  styleSettings: ActiveStyleSettings;
  onUpdateStyle: (patch: Partial<ActiveStyleSettings>) => void;
  onUpdateElement: (id: string, updater: (el: CanvasElement) => CanvasElement) => void;
  onConvertTo3D: (id: string) => void;
  onDuplicateElement: (id: string) => void;
  onDeleteElement: (id: string) => void;
  activeTool: string;
  selected2DKind: Shape2DKind;
  onSelect2DKind: (kind: Shape2DKind) => void;
  selected3DKind: Solid3DKind;
  onSelect3DKind: (kind: Solid3DKind) => void;
  onInsertShape2D: (kind: Shape2DKind) => void;
  onInsertSolid3D: (kind: Solid3DKind) => void;
}

const SWATCHES = [
  '#0F172A',
  '#FFFFFF',
  '#2563EB',
  '#059669',
  '#D97706',
  '#DC2626',
  '#7C3AED',
  '#D4AF37',
];

const DEPTH_PRESETS = [1.0, 2.5, 4.0, 6.0];

const SHAPES_2D: Array<{kind: Shape2DKind; label: string}> = [
  {kind: 'segment', label: 'Segment'},
  {kind: 'circle', label: 'Circle'},
  {kind: 'angle', label: 'Angle'},
  {kind: 'triangle', label: 'Triangle'},
  {kind: 'rectangle', label: 'Rectangle'},
  {kind: 'pentagon', label: 'Pentagon'},
  {kind: 'hexagon', label: 'Hexagon'},
];

const SOLIDS_3D: Array<{kind: Solid3DKind; label: string}> = [
  {kind: 'cube', label: 'Cube'},
  {kind: 'rectangular-prism', label: 'Rect Prism'},
  {kind: 'cylinder', label: 'Cylinder'},
  {kind: 'cone', label: 'Cone'},
  {kind: 'sphere', label: 'Sphere'},
  {kind: 'pyramid', label: 'Pyramid'},
  {kind: 'triangular-prism', label: 'Tri Prism'},
  {kind: 'polygon-prism', label: 'Hex Prism'},
];

export const PropertiesPanel: React.FC<PropertiesPanelProps> = ({
  isOpen,
  onClose,
  selectedElement,
  styleSettings,
  onUpdateStyle,
  onUpdateElement,
  onConvertTo3D,
  onDuplicateElement,
  onDeleteElement,
  activeTool,
  selected2DKind,
  onSelect2DKind,
  selected3DKind,
  onSelect3DKind,
  onInsertShape2D,
  onInsertSolid3D,
}) => {
  if (!isOpen) return null;

  const canConvert2DTo3D =
    selectedElement &&
    ((selectedElement.type === 'shape-2d' &&
      selectedElement.kind !== 'segment' &&
      selectedElement.kind !== 'angle') ||
      (selectedElement.type === 'freehand' && isFreehandClosedContour(selectedElement)));

  // Active values come from selected element if present, else global style settings
  const currentStrokeColor =
    selectedElement && 'strokeColor' in selectedElement
      ? selectedElement.strokeColor
      : selectedElement?.type === 'text'
        ? selectedElement.color
        : styleSettings.strokeColor;

  const currentStrokeWidth =
    selectedElement && 'strokeWidth' in selectedElement
      ? selectedElement.strokeWidth
      : styleSettings.strokeWidth;

  const currentStrokeOpacity =
    selectedElement && 'strokeOpacity' in selectedElement
      ? selectedElement.strokeOpacity
      : styleSettings.strokeOpacity;

  const currentStrokeStyle =
    selectedElement && 'strokeStyle' in selectedElement
      ? selectedElement.strokeStyle
      : styleSettings.strokeStyle;

  const currentFillColor =
    selectedElement && 'fillColor' in selectedElement
      ? selectedElement.fillColor
      : styleSettings.fillColor;

  const currentFillOpacity =
    selectedElement && 'fillOpacity' in selectedElement
      ? selectedElement.fillOpacity
      : styleSettings.fillOpacity;

  const currentFontSize =
    selectedElement?.type === 'text' ? selectedElement.fontSize : styleSettings.fontSize;

  const currentShowLabels =
    selectedElement && 'showLabels' in selectedElement
      ? selectedElement.showLabels
      : styleSettings.showLabels;

  const handleStrokeColor = (color: string) => {
    onUpdateStyle({strokeColor: color});
    if (!selectedElement) return;
    onUpdateElement(selectedElement.id, (el) => {
      if (el.type === 'text') return {...el, color};
      if ('strokeColor' in el) return {...el, strokeColor: color};
      return el;
    });
  };

  const handleStrokeWidth = (w: number) => {
    onUpdateStyle({strokeWidth: w});
    if (!selectedElement) return;
    onUpdateElement(selectedElement.id, (el) =>
      'strokeWidth' in el ? {...el, strokeWidth: w} : el
    );
  };

  const handleStrokeOpacity = (op: number) => {
    onUpdateStyle({strokeOpacity: op});
    if (!selectedElement) return;
    onUpdateElement(selectedElement.id, (el) =>
      'strokeOpacity' in el ? {...el, strokeOpacity: op} : el
    );
  };

  const handleStrokeStyle = (style: StrokeStyle) => {
    onUpdateStyle({strokeStyle: style});
    if (!selectedElement) return;
    onUpdateElement(selectedElement.id, (el) =>
      'strokeStyle' in el ? {...el, strokeStyle: style} : el
    );
  };

  const handleFillColor = (color: string) => {
    onUpdateStyle({fillColor: color});
    if (!selectedElement) return;
    onUpdateElement(selectedElement.id, (el) =>
      'fillColor' in el ? {...el, fillColor: color} : el
    );
  };

  const handleFillOpacity = (op: number) => {
    onUpdateStyle({fillOpacity: op});
    if (!selectedElement) return;
    onUpdateElement(selectedElement.id, (el) =>
      'fillOpacity' in el ? {...el, fillOpacity: op} : el
    );
  };

  const solidVariantPair =
    selectedElement?.type === 'solid-3d' ? getSolidVariantPair(selectedElement.kind) : null;

  return (
    <aside className="z-30 flex flex-col w-72 max-h-[calc(100vh-128px)] rounded-xl border border-slate-700/80 bg-[#141820]/96 shadow-2xl backdrop-blur-md overflow-hidden">
      <div className="flex items-center justify-between px-3.5 py-2.5 border-b border-slate-800">
        <span className="font-display text-xs font-semibold tracking-wide text-slate-200">
          {selectedElement
            ? `Inspector · ${selectedElement.type.replace('-', ' ')}`
            : activeTool === 'shape-2d'
              ? '2D Shapes Library'
              : activeTool === 'solid-3d'
                ? '3D Solids Library'
                : 'Tool Properties'}
        </span>
        <button
          onClick={onClose}
          className="rounded-md p-1 text-slate-400 hover:bg-slate-800 hover:text-white transition-colors cursor-pointer"
          aria-label="Close inspector"
        >
          <X className="w-3.5 h-3.5" />
        </button>
      </div>

      <div className="kdraw-scroll overflow-y-auto p-3.5 space-y-4">
        {/* Prominent Convert 2D to 3D Action */}
        {canConvert2DTo3D && selectedElement && (
          <div className="rounded-lg border border-[#D4AF37]/45 bg-[#D4AF37]/10 p-3 space-y-2">
            <div className="text-xs font-medium text-amber-200">
              Extrude selected 2D geometry into a 3D solid with dashed hidden edges.
            </div>
            <button
              onClick={() => onConvertTo3D(selectedElement.id)}
              className="w-full flex items-center justify-center gap-2 rounded-lg bg-[#D4AF37] px-3 py-2 text-xs font-semibold text-[#0F1115] hover:bg-[#E5C158] transition-colors cursor-pointer shadow-md"
            >
              <Box className="w-4 h-4" />
              <span>Convert 2D to 3D</span>
            </button>
          </div>
        )}

        {/* 3D Solid Extrusion & Orientation Controls */}
        {selectedElement?.type === 'solid-3d' && (
          <div className="space-y-3 border-b border-slate-800 pb-3.5">
            {solidVariantPair && (
              <div className="space-y-1.5">
                <div className="text-[11px] font-medium text-slate-400">3D Solid Variant</div>
                <div className="grid grid-cols-2 gap-1.5">
                  {solidVariantPair.options.map((opt) => (
                    <button
                      key={opt.kind}
                      onClick={() =>
                        onUpdateElement(selectedElement.id, (el) =>
                          el.type === 'solid-3d' ? {...el, kind: opt.kind} : el
                        )
                      }
                      className={`rounded-md px-2 py-1.5 text-[11px] font-medium transition-colors cursor-pointer ${
                        selectedElement.kind === opt.kind
                          ? 'bg-[#D4AF37] text-[#0F1115] font-semibold'
                          : 'bg-[#1E232D] text-slate-300 hover:bg-slate-700'
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>
            )}

            <div className="space-y-1.5">
              <div className="flex items-center justify-between text-[11px]">
                <span className="text-slate-400">Extrusion Depth</span>
                <span className="font-mono text-amber-300 tabular-nums">
                  {selectedElement.depthCm.toFixed(1)} cm
                </span>
              </div>
              <input
                type="range"
                min={0.5}
                max={8.0}
                step={0.1}
                value={selectedElement.depthCm}
                onChange={(e) => {
                  const val = parseFloat(e.target.value);
                  onUpdateElement(selectedElement.id, (el) =>
                    el.type === 'solid-3d' ? {...el, depthCm: val} : el
                  );
                }}
                className="w-full accent-[#D4AF37] cursor-pointer"
              />
              <div className="flex items-center gap-1">
                {DEPTH_PRESETS.map((preset) => (
                  <button
                    key={preset}
                    onClick={() =>
                      onUpdateElement(selectedElement.id, (el) =>
                        el.type === 'solid-3d' ? {...el, depthCm: preset} : el
                      )
                    }
                    className={`flex-1 rounded py-1 text-[10px] font-mono transition-colors cursor-pointer ${
                      Math.abs(selectedElement.depthCm - preset) < 0.05
                        ? 'bg-[#2563EB] text-white'
                        : 'bg-[#1E232D] text-slate-300 hover:bg-slate-700'
                    }`}
                  >
                    {preset}cm
                  </button>
                ))}
              </div>
            </div>

            <div className="space-y-1.5">
              <div className="flex items-center justify-between text-[11px]">
                <span className="text-slate-400">3D Tilt (Yaw / Pitch)</span>
                <button
                  onClick={() =>
                    onUpdateElement(selectedElement.id, (el) =>
                      el.type === 'solid-3d'
                        ? {...el, localYaw: 0, localPitch: 0, localRoll: 0}
                        : el
                    )
                  }
                  className="flex items-center gap-1 text-[10px] text-[#D4AF37] hover:underline cursor-pointer"
                >
                  <RotateCcw className="w-3 h-3" />
                  Reset
                </button>
              </div>
              <div className="grid grid-cols-2 gap-2">
                <label className="text-[10px] text-slate-400">
                  Yaw ({Math.round(selectedElement.localYaw)}°)
                  <input
                    type="range"
                    min={-180}
                    max={180}
                    value={selectedElement.localYaw}
                    onChange={(e) => {
                      const val = Number(e.target.value);
                      onUpdateElement(selectedElement.id, (el) =>
                        el.type === 'solid-3d' ? {...el, localYaw: val} : el
                      );
                    }}
                    className="w-full accent-[#2563EB] cursor-pointer"
                  />
                </label>
                <label className="text-[10px] text-slate-400">
                  Pitch ({Math.round(selectedElement.localPitch)}°)
                  <input
                    type="range"
                    min={-90}
                    max={90}
                    value={selectedElement.localPitch}
                    onChange={(e) => {
                      const val = Number(e.target.value);
                      onUpdateElement(selectedElement.id, (el) =>
                        el.type === 'solid-3d' ? {...el, localPitch: val} : el
                      );
                    }}
                    className="w-full accent-[#2563EB] cursor-pointer"
                  />
                </label>
              </div>
            </div>
          </div>
        )}

        {/* 2D Shapes Quick Picker */}
        {(activeTool === 'shape-2d' || !selectedElement) && (
          <div className="space-y-2 border-b border-slate-800 pb-3.5">
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-medium text-slate-400">Insert 2D Plane Figure</span>
            </div>
            <div className="grid grid-cols-2 gap-1.5">
              {SHAPES_2D.map((item) => (
                <button
                  key={item.kind}
                  onClick={() => {
                    onSelect2DKind(item.kind);
                    onInsertShape2D(item.kind);
                  }}
                  className={`rounded-md px-2.5 py-1.5 text-left text-xs transition-colors cursor-pointer ${
                    activeTool === 'shape-2d' && selected2DKind === item.kind
                      ? 'bg-[#2563EB] text-white font-medium'
                      : 'bg-[#1E232D] text-slate-200 hover:bg-slate-700'
                  }`}
                >
                  {item.label}
                </button>
              ))}
            </div>
          </div>
        )}

        {/* 3D Solids Quick Picker */}
        {(activeTool === 'solid-3d' || !selectedElement) && (
          <div className="space-y-2 border-b border-slate-800 pb-3.5">
            <span className="text-[11px] font-medium text-slate-400 block">Insert 3D Solid</span>
            <div className="grid grid-cols-2 gap-1.5">
              {SOLIDS_3D.map((item) => (
                <button
                  key={item.kind}
                  onClick={() => {
                    onSelect3DKind(item.kind);
                    onInsertSolid3D(item.kind);
                  }}
                  className={`rounded-md px-2.5 py-1.5 text-left text-xs transition-colors cursor-pointer ${
                    activeTool === 'solid-3d' && selected3DKind === item.kind
                      ? 'bg-[#D4AF37] text-[#0F1115] font-semibold'
                      : 'bg-[#1E232D] text-slate-200 hover:bg-slate-700'
                  }`}
                >
                  {item.label}
                </button>
              ))}
            </div>
          </div>
        )}

        {/* Border / Stroke Color & Width & Style */}
        <div className="space-y-2.5">
          <div className="flex items-center justify-between text-[11px]">
            <span className="font-medium text-slate-400">Border / Ink Color</span>
            <input
              type="color"
              value={currentStrokeColor}
              onChange={(e) => handleStrokeColor(e.target.value)}
              className="h-5 w-7 cursor-pointer rounded border border-slate-700 bg-transparent"
              aria-label="Custom stroke color"
            />
          </div>
          <div className="flex flex-wrap gap-1.5">
            {SWATCHES.map((col) => (
              <button
                key={col}
                onClick={() => handleStrokeColor(col)}
                className={`h-6 w-6 rounded-md border transition-transform cursor-pointer ${
                  currentStrokeColor.toLowerCase() === col.toLowerCase()
                    ? 'scale-110 border-[#D4AF37] ring-2 ring-[#D4AF37]/40'
                    : 'border-slate-600'
                }`}
                style={{backgroundColor: col}}
                aria-label={`Color ${col}`}
              />
            ))}
          </div>

          <div className="space-y-1">
            <div className="flex justify-between text-[11px]">
              <span className="text-slate-400">Stroke Width</span>
              <span className="font-mono text-slate-200 tabular-nums">{currentStrokeWidth}px</span>
            </div>
            <input
              type="range"
              min={1}
              max={16}
              step={0.5}
              value={currentStrokeWidth}
              onChange={(e) => handleStrokeWidth(parseFloat(e.target.value))}
              className="w-full accent-[#D4AF37] cursor-pointer"
            />
          </div>

          <div className="space-y-1">
            <div className="flex justify-between text-[11px]">
              <span className="text-slate-400">Border Opacity</span>
              <span className="font-mono text-slate-200 tabular-nums">
                {Math.round(currentStrokeOpacity * 100)}%
              </span>
            </div>
            <input
              type="range"
              min={0.1}
              max={1}
              step={0.05}
              value={currentStrokeOpacity}
              onChange={(e) => handleStrokeOpacity(parseFloat(e.target.value))}
              className="w-full accent-[#D4AF37] cursor-pointer"
            />
          </div>

          <div className="grid grid-cols-3 gap-1">
            {(['solid', 'dashed', 'dotted'] as StrokeStyle[]).map((st) => (
              <button
                key={st}
                onClick={() => handleStrokeStyle(st)}
                className={`rounded-md py-1.5 text-[11px] font-medium capitalize transition-colors cursor-pointer ${
                  currentStrokeStyle === st
                    ? 'bg-[#2563EB] text-white'
                    : 'bg-[#1E232D] text-slate-300 hover:bg-slate-700'
                }`}
              >
                {st}
              </button>
            ))}
          </div>
        </div>

        {/* Fill Controls */}
        <div className="space-y-2 border-t border-slate-800 pt-3">
          <div className="flex items-center justify-between text-[11px]">
            <span className="font-medium text-slate-400">Shape Fill Color</span>
            <input
              type="color"
              value={currentFillColor}
              onChange={(e) => handleFillColor(e.target.value)}
              className="h-5 w-7 cursor-pointer rounded border border-slate-700 bg-transparent"
              aria-label="Custom fill color"
            />
          </div>
          <div className="space-y-1">
            <div className="flex justify-between text-[11px]">
              <span className="text-slate-400">Fill Opacity</span>
              <span className="font-mono text-slate-200 tabular-nums">
                {Math.round(currentFillOpacity * 100)}%
              </span>
            </div>
            <input
              type="range"
              min={0}
              max={0.9}
              step={0.05}
              value={currentFillOpacity}
              onChange={(e) => handleFillOpacity(parseFloat(e.target.value))}
              className="w-full accent-[#2563EB] cursor-pointer"
            />
          </div>
        </div>

        {/* Labels & Text Size */}
        <div className="space-y-2.5 border-t border-slate-800 pt-3">
          <button
            onClick={() => {
              const next = !currentShowLabels;
              onUpdateStyle({showLabels: next});
              if (selectedElement && 'showLabels' in selectedElement) {
                onUpdateElement(selectedElement.id, (el) =>
                  'showLabels' in el ? {...el, showLabels: next} : el
                );
              }
            }}
            className={`w-full flex items-center justify-between rounded-lg px-3 py-2 text-xs font-medium transition-colors cursor-pointer ${
              currentShowLabels
                ? 'bg-[#059669]/20 text-emerald-300 border border-[#059669]/40'
                : 'bg-[#1E232D] text-slate-300 border border-slate-700'
            }`}
          >
            <span>Angle & Length Labels</span>
            {currentShowLabels ? <Eye className="w-3.5 h-3.5" /> : <EyeOff className="w-3.5 h-3.5" />}
          </button>

          <div className="space-y-1">
            <div className="flex justify-between text-[11px]">
              <span className="text-slate-400">Text Font Size</span>
              <span className="font-mono text-slate-200 tabular-nums">{currentFontSize}px</span>
            </div>
            <input
              type="range"
              min={12}
              max={64}
              step={2}
              value={currentFontSize}
              onChange={(e) => {
                const sz = Number(e.target.value);
                onUpdateStyle({fontSize: sz});
                if (selectedElement?.type === 'text') {
                  onUpdateElement(selectedElement.id, (el) =>
                    el.type === 'text' ? {...el, fontSize: sz} : el
                  );
                }
              }}
              className="w-full accent-[#D4AF37] cursor-pointer"
            />
          </div>
        </div>

        {/* Selected Object Actions */}
        {selectedElement && (
          <div className="flex items-center gap-2 border-t border-slate-800 pt-3">
            <button
              onClick={() => onDuplicateElement(selectedElement.id)}
              className="flex-1 flex items-center justify-center gap-1.5 rounded-lg bg-[#1E232D] px-3 py-2 text-xs font-medium text-slate-200 hover:bg-slate-700 transition-colors cursor-pointer"
            >
              <Copy className="w-3.5 h-3.5" />
              <span>Duplicate</span>
            </button>
            <button
              onClick={() => onDeleteElement(selectedElement.id)}
              className="flex-1 flex items-center justify-center gap-1.5 rounded-lg bg-red-950/60 border border-red-800/50 px-3 py-2 text-xs font-medium text-red-300 hover:bg-red-900/60 transition-colors cursor-pointer"
            >
              <Trash2 className="w-3.5 h-3.5" />
              <span>Delete</span>
            </button>
          </div>
        )}
      </div>
    </aside>
  );
};
