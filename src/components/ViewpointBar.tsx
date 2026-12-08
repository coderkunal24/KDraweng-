import React from 'react';
import {Box, RotateCcw} from 'lucide-react';
import type {CameraAngles, ViewPreset} from '../types/kdraw';
import {VIEW_PRESET_META, rotatePoint3D} from '../utils/projection3d';

interface ViewpointBarProps {
  activeView: ViewPreset;
  camera: CameraAngles;
  onSelectView: (preset: ViewPreset) => void;
  onToggleSideView: () => void;
  onResetView: () => void;
}

export const CoordinateTriad: React.FC<{camera: CameraAngles}> = ({camera}) => {
  const len = 24;
  const xEnd = rotatePoint3D({x: len, y: 0, z: 0}, camera.yaw, camera.pitch, camera.roll);
  const yEnd = rotatePoint3D({x: 0, y: -len, z: 0}, camera.yaw, camera.pitch, camera.roll);
  const zEnd = rotatePoint3D({x: 0, y: 0, z: len}, camera.yaw, camera.pitch, camera.roll);

  const axes = [
    {label: 'X', pt: xEnd, color: '#EF4444'},
    {label: 'Y', pt: yEnd, color: '#10B981'},
    {label: 'Z', pt: zEnd, color: '#3B82F6'},
  ].sort((a, b) => a.pt.z - b.pt.z);

  const cx = 36;
  const cy = 36;

  return (
    <div
      className="pointer-events-none select-none rounded-xl border border-slate-700/70 bg-[#0F1115]/90 p-1.5 shadow-xl backdrop-blur-md"
      aria-label="3D Coordinate Triad"
    >
      <svg width={72} height={72} viewBox="0 0 72 72">
        <circle cx={cx} cy={cy} r={30} fill="rgba(24, 28, 36, 0.7)" stroke="rgba(212, 175, 55, 0.2)" strokeWidth={1} />
        {axes.map((ax) => (
          <g key={ax.label}>
            <line
              x1={cx}
              y1={cy}
              x2={cx + ax.pt.x}
              y2={cy + ax.pt.y}
              stroke={ax.color}
              strokeWidth={2}
              strokeLinecap="round"
            />
            <circle cx={cx + ax.pt.x} cy={cy + ax.pt.y} r={3} fill={ax.color} />
            <text
              x={cx + ax.pt.x * 1.28}
              y={cy + ax.pt.y * 1.28 + 3}
              textAnchor="middle"
              fill={ax.color}
              fontSize={9.5}
              fontWeight={700}
              fontFamily="JetBrains Mono, monospace"
            >
              {ax.label}
            </text>
          </g>
        ))}
        <circle cx={cx} cy={cy} r={2.5} fill="#D4AF37" />
      </svg>
    </div>
  );
};

export const ViewpointBar: React.FC<ViewpointBarProps> = ({
  activeView,
  onSelectView,
  onToggleSideView,
  onResetView,
}) => {
  const meta = VIEW_PRESET_META[activeView];
  const isSide = activeView === 'right' || activeView === 'left';

  return (
    <div className="flex items-center gap-1.5 rounded-xl border border-slate-700/80 bg-[#0F1115]/92 px-2.5 py-1.5 shadow-2xl backdrop-blur-md overflow-x-auto max-w-[calc(100vw-24px)]">
      {/* Active View Readout */}
      <div className="flex items-center gap-2 pr-2.5 mr-1 border-r border-slate-700/80 whitespace-nowrap shrink-0">
        <Box className="w-3.5 h-3.5 text-[#D4AF37]" />
        <span className="text-xs font-semibold text-amber-200">{meta.label}</span>
        <span className="text-[11px] text-slate-400 font-mono">{meta.plane}</span>
      </div>

      {/* Viewpoint Buttons */}
      <button
        onClick={() => onSelectView('front')}
        className={`flex items-center gap-1.5 rounded-lg px-2.5 py-1 text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
          activeView === 'front'
            ? 'bg-[#2563EB] text-white'
            : 'text-slate-300 hover:bg-slate-800 hover:text-white'
        }`}
        title="Front View (1 or Shift+F)"
      >
        <span>Front</span>
        <kbd className="hidden sm:inline rounded bg-black/30 px-1 py-0.5 text-[10px] font-mono text-slate-300">
          1
        </kbd>
      </button>

      <button
        onClick={() => onSelectView('top')}
        className={`flex items-center gap-1.5 rounded-lg px-2.5 py-1 text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
          activeView === 'top'
            ? 'bg-[#2563EB] text-white'
            : 'text-slate-300 hover:bg-slate-800 hover:text-white'
        }`}
        title="Top View (2 or Shift+T)"
      >
        <span>Top</span>
        <kbd className="hidden sm:inline rounded bg-black/30 px-1 py-0.5 text-[10px] font-mono text-slate-300">
          2
        </kbd>
      </button>

      <button
        onClick={onToggleSideView}
        className={`flex items-center gap-1.5 rounded-lg px-2.5 py-1 text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
          isSide
            ? 'bg-[#2563EB] text-white'
            : 'text-slate-300 hover:bg-slate-800 hover:text-white'
        }`}
        title="Toggle Right / Left Side View (3 or Shift+S)"
      >
        <span>{activeView === 'left' ? 'Left Side' : 'Right Side'}</span>
        <kbd className="hidden sm:inline rounded bg-black/30 px-1 py-0.5 text-[10px] font-mono text-slate-300">
          3
        </kbd>
      </button>

      <button
        onClick={() => onSelectView('isometric')}
        className={`flex items-center gap-1.5 rounded-lg px-2.5 py-1 text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
          activeView === 'isometric'
            ? 'bg-[#D4AF37] text-[#0F1115] font-semibold'
            : 'text-slate-300 hover:bg-slate-800 hover:text-white'
        }`}
        title="3D Isometric View (4 or Shift+I)"
      >
        <span>3D Iso</span>
        <kbd
          className={`hidden sm:inline rounded px-1 py-0.5 text-[10px] font-mono ${
            activeView === 'isometric' ? 'bg-black/20 text-[#0F1115]' : 'bg-black/30 text-slate-300'
          }`}
        >
          4
        </kbd>
      </button>

      <div className="h-4 w-px bg-slate-700/80 mx-0.5 shrink-0" />

      <button
        onClick={onResetView}
        className="flex items-center gap-1.5 rounded-lg px-2.5 py-1 text-xs font-medium text-slate-300 hover:bg-slate-800 hover:text-white transition-colors whitespace-nowrap shrink-0 cursor-pointer"
        title="Reset View, Zoom & 3D Orientation (0 or Shift+R)"
      >
        <RotateCcw className="w-3.5 h-3.5 text-[#D4AF37]" />
        <span className="hidden md:inline">Reset</span>
        <kbd className="hidden sm:inline rounded bg-black/30 px-1 py-0.5 text-[10px] font-mono text-slate-300">
          0
        </kbd>
      </button>
    </div>
  );
};
