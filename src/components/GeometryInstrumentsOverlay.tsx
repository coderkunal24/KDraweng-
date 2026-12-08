import React, {useRef, useState} from 'react';
import type {
  FreehandElement,
  InstrumentState,
  Point2D,
  Shape2DElement,
  SnapResult,
  StrokeStyle,
  ViewportTransform,
} from '../types/kdraw';
import {
  PX_PER_CM,
  cmToPx,
  degToRad,
  normalizeDeg,
  pxToCm,
  radToDeg,
  rotatePoint2D,
} from '../utils/geometry';

interface GeometryInstrumentsOverlayProps {
  instruments: InstrumentState;
  setInstruments: React.Dispatch<React.SetStateAction<InstrumentState>>;
  viewport: ViewportTransform;
  activeSnap: SnapResult | null;
  snappedStrokeLengthCm: number | null;
  onStampAngle: (shape: Shape2DElement) => void;
  onCommitCompassArc: (element: FreehandElement) => void;
  onCloseInstrument: (key: keyof InstrumentState) => void;
}

const COMPASS_COLORS = ['#0F172A', '#2563EB', '#DC2626', '#059669', '#D97706', '#FFFFFF'];

export const GeometryInstrumentsOverlay: React.FC<GeometryInstrumentsOverlayProps> = ({
  instruments,
  setInstruments,
  viewport,
  activeSnap,
  snappedStrokeLengthCm,
  onStampAngle,
  onCommitCompassArc,
  onCloseInstrument,
}) => {
  const overlayRef = useRef<HTMLDivElement>(null);

  // Active compass sweep arc state (live preview while dragging pencil leg)
  const [compassSweep, setCompassSweep] = useState<{
    startAngleDeg: number;
    currentDeltaDeg: number;
  } | null>(null);

  const screenToWorld = (clientX: number, clientY: number): Point2D => {
    const rect = overlayRef.current?.getBoundingClientRect();
    const sx = clientX - (rect?.left ?? 0);
    const sy = clientY - (rect?.top ?? 0);
    return {
      x: (sx - viewport.x) / viewport.zoom,
      y: (sy - viewport.y) / viewport.zoom,
    };
  };

  // Generic pointer drag helper with pointer capture
  const startDrag = (
    e: React.PointerEvent,
    onMove: (worldPt: Point2D, startWorld: Point2D, dx: number, dy: number) => void,
    onEnd?: (worldPt: Point2D) => void
  ) => {
    e.stopPropagation();
    const target = e.currentTarget as Element;
    try {
      target.setPointerCapture(e.pointerId);
    } catch {
      // ignore if unsupported
    }
    const startWorld = screenToWorld(e.clientX, e.clientY);

    const handleMove = (ev: PointerEvent) => {
      const cur = screenToWorld(ev.clientX, ev.clientY);
      onMove(cur, startWorld, cur.x - startWorld.x, cur.y - startWorld.y);
    };

    const handleUp = (ev: PointerEvent) => {
      const cur = screenToWorld(ev.clientX, ev.clientY);
      onEnd?.(cur);
      window.removeEventListener('pointermove', handleMove);
      window.removeEventListener('pointerup', handleUp);
      window.removeEventListener('pointercancel', handleUp);
    };

    window.addEventListener('pointermove', handleMove);
    window.addEventListener('pointerup', handleUp);
    window.addEventListener('pointercancel', handleUp);
  };

  // ================= RULER =================
  const renderRuler = () => {
    const r = instruments.ruler;
    if (!r.visible) return null;
    const lenPx = cmToPx(r.lengthCm);
    const hPx = 56;
    const totalMm = Math.round(r.lengthCm * 10);

    return (
      <g transform={`translate(${r.x}, ${r.y}) rotate(${r.angleDeg})`} className="pointer-events-auto">
        {/* Acrylic Body */}
        <rect
          x={0}
          y={0}
          width={lenPx}
          height={hPx}
          rx={4}
          fill="rgba(245, 158, 11, 0.24)"
          stroke="#D97706"
          strokeWidth={1.6}
          className="cursor-move"
          onPointerDown={(e) => {
            const origX = r.x;
            const origY = r.y;
            startDrag(e, (_pt, _start, dx, dy) => {
              setInstruments((prev) => ({
                ...prev,
                ruler: {...prev.ruler, x: origX + dx, y: origY + dy},
              }));
            });
          }}
        />
        {/* Specular acrylic highlight */}
        <line
          x1={4}
          y1={3}
          x2={lenPx - 4}
          y2={3}
          stroke="rgba(255, 251, 235, 0.55)"
          strokeWidth={1.5}
          pointerEvents="none"
        />

        {/* Graduated cm & mm ticks along top & bottom edges */}
        <g pointerEvents="none">
          {Array.from({length: totalMm + 1}, (_, mm) => {
            const xPos = (mm / 10) * PX_PER_CM;
            if (xPos > lenPx - 2) return null;
            const isCm = mm % 10 === 0;
            const isHalf = mm % 5 === 0 && !isCm;
            const tickH = isCm ? 15 : isHalf ? 10 : 6;
            return (
              <g key={mm}>
                <line
                  x1={xPos}
                  y1={0}
                  x2={xPos}
                  y2={tickH}
                  stroke="#78350F"
                  strokeWidth={isCm ? 1.4 : 0.8}
                />
                <line
                  x1={xPos}
                  y1={hPx}
                  x2={xPos}
                  y2={hPx - tickH * 0.75}
                  stroke="#78350F"
                  strokeWidth={isCm ? 1.2 : 0.7}
                />
                {isCm && (
                  <text
                    x={xPos}
                    y={26}
                    textAnchor="middle"
                    fill="#451A03"
                    fontSize={10}
                    fontWeight={700}
                    fontFamily="JetBrains Mono, monospace"
                  >
                    {mm / 10}
                  </text>
                )}
              </g>
            );
          })}
        </g>

        {/* Center telemetry readout */}
        <g transform={`translate(${lenPx / 2}, ${hPx / 2 + 8})`} pointerEvents="none">
          <rect
            x={-72}
            y={-10}
            width={144}
            height={18}
            rx={4}
            fill="rgba(15, 17, 21, 0.82)"
            stroke="rgba(212, 175, 55, 0.5)"
            strokeWidth={0.9}
          />
          <text
            x={0}
            y={2.5}
            textAnchor="middle"
            fill="#FDE68A"
            fontSize={10}
            fontWeight={600}
            fontFamily="JetBrains Mono, monospace"
          >
            {`${r.lengthCm.toFixed(1)} cm · ${normalizeDeg(r.angleDeg).toFixed(1)}°`}
          </text>
        </g>

        {/* Close button */}
        <g
          transform={`translate(18, ${hPx / 2})`}
          className="cursor-pointer"
          onPointerDown={(e) => {
            e.stopPropagation();
            onCloseInstrument('ruler');
          }}
        >
          <circle r={9} fill="#0F1115" stroke="#D4AF37" strokeWidth={1.2} />
          <path d="M-3 -3 L3 3 M3 -3 L-3 3" stroke="#FDE68A" strokeWidth={1.5} strokeLinecap="round" />
        </g>

        {/* Rotate Handle (top-right) */}
        <g
          transform={`translate(${lenPx - 24}, -16)`}
          className="cursor-grab active:cursor-grabbing"
          onPointerDown={(e) => {
            const origin = {x: r.x, y: r.y};
            startDrag(e, (pt) => {
              const ang = radToDeg(Math.atan2(pt.y - origin.y, pt.x - origin.x));
              setInstruments((prev) => ({
                ...prev,
                ruler: {...prev.ruler, angleDeg: Math.round(ang * 2) / 2},
              }));
            });
          }}
        >
          <line x1={0} y1={0} x2={0} y2={16} stroke="#D97706" strokeWidth={1.5} />
          <circle r={9} fill="#D4AF37" stroke="#0F1115" strokeWidth={1.5} />
          <path
            d="M-3.5 -1 A4 4 0 1 1 3 2.5"
            fill="none"
            stroke="#0F1115"
            strokeWidth={1.5}
            strokeLinecap="round"
          />
        </g>

        {/* Stretch Length Handle (right edge: 7..30 cm) */}
        <g
          transform={`translate(${lenPx}, ${hPx / 2})`}
          className="cursor-ew-resize"
          onPointerDown={(e) => {
            const origin = {x: r.x, y: r.y};
            const ang = r.angleDeg;
            startDrag(e, (pt) => {
              const local = rotatePoint2D(pt, origin, -ang);
              const cm = Math.max(7, Math.min(30, pxToCm(local.x - origin.x)));
              setInstruments((prev) => ({
                ...prev,
                ruler: {...prev.ruler, lengthCm: Math.round(cm * 10) / 10},
              }));
            });
          }}
        >
          <rect x={-7} y={-14} width={14} height={28} rx={4} fill="#0F1115" stroke="#D4AF37" strokeWidth={1.4} />
          <line x1={-2} y1={-6} x2={-2} y2={6} stroke="#FDE68A" strokeWidth={1.3} />
          <line x1={2} y1={-6} x2={2} y2={6} stroke="#FDE68A" strokeWidth={1.3} />
        </g>
      </g>
    );
  };

  // ================= SET SQUARE =================
  const renderSetSquare = () => {
    const s = instruments.setSquare;
    if (!s.visible) return null;
    const hypPx = cmToPx(s.hypotenuseCm);
    const legA = s.mode === '45-45-90' ? hypPx / Math.SQRT2 : hypPx * 0.5;
    const legB = s.mode === '45-45-90' ? hypPx / Math.SQRT2 : hypPx * (Math.sqrt(3) / 2);

    // Inner cutout triangle
    const inset = 34;
    const inA = Math.max(20, legA - inset * 2);
    const inB = Math.max(20, legB - inset * 2);
    const outerPath = `M 0 0 L ${legA} 0 L 0 ${-legB} Z`;
    const innerPath =
      legA > 90 && legB > 90
        ? `M ${inset * 0.75} ${-inset * 0.75} L ${inset * 0.75 + inA * 0.72} ${-inset * 0.75} L ${inset * 0.75} ${-inset * 0.75 - inB * 0.72} Z`
        : '';

    const cmMaxA = Math.floor(pxToCm(legA));
    const cmMaxB = Math.floor(pxToCm(legB));

    return (
      <g transform={`translate(${s.x}, ${s.y}) rotate(${s.angleDeg})`} className="pointer-events-auto">
        <path
          d={innerPath ? `${outerPath} ${innerPath}` : outerPath}
          fillRule="evenodd"
          fill="rgba(245, 158, 11, 0.24)"
          stroke="#D97706"
          strokeWidth={1.8}
          strokeLinejoin="round"
          className="cursor-move"
          onPointerDown={(e) => {
            const origX = s.x;
            const origY = s.y;
            startDrag(e, (_pt, _start, dx, dy) => {
              setInstruments((prev) => ({
                ...prev,
                setSquare: {...prev.setSquare, x: origX + dx, y: origY + dy},
              }));
            });
          }}
        />

        {/* Right angle symbol + engraved angle labels */}
        <g pointerEvents="none">
          <rect x={0} y={-14} width={14} height={14} fill="none" stroke="#78350F" strokeWidth={1.2} />
          <text x={20} y={-12} fill="#451A03" fontSize={10} fontWeight={700} fontFamily="JetBrains Mono, monospace">
            90°
          </text>
          <text
            x={legA - 36}
            y={-10}
            fill="#451A03"
            fontSize={10}
            fontWeight={700}
            fontFamily="JetBrains Mono, monospace"
          >
            {s.mode === '45-45-90' ? '45°' : '60°'}
          </text>
          <text
            x={10}
            y={-legB + 38}
            fill="#451A03"
            fontSize={10}
            fontWeight={700}
            fontFamily="JetBrains Mono, monospace"
          >
            {s.mode === '45-45-90' ? '45°' : '30°'}
          </text>

          {/* Ticks along leg A (bottom) */}
          {Array.from({length: cmMaxA * 2 + 1}, (_, i) => {
            const x = (i / 2) * PX_PER_CM;
            if (x > legA - 8) return null;
            const isCm = i % 2 === 0;
            return (
              <line
                key={`a-${i}`}
                x1={x}
                y1={0}
                x2={x}
                y2={isCm ? -11 : -6}
                stroke="#78350F"
                strokeWidth={isCm ? 1.2 : 0.8}
              />
            );
          })}

          {/* Ticks along leg B (left) */}
          {Array.from({length: cmMaxB * 2 + 1}, (_, i) => {
            const y = -(i / 2) * PX_PER_CM;
            if (Math.abs(y) > legB - 8) return null;
            const isCm = i % 2 === 0;
            return (
              <line
                key={`b-${i}`}
                x1={0}
                y1={y}
                x2={isCm ? 11 : 6}
                y2={y}
                stroke="#78350F"
                strokeWidth={isCm ? 1.2 : 0.8}
              />
            );
          })}
        </g>

        {/* Mode toggle & telemetry pill inside body */}
        <g
          transform={`translate(${Math.min(legA * 0.34, 95)}, ${-Math.min(legB * 0.3, 62)})`}
          className="cursor-pointer"
          onPointerDown={(e) => {
            e.stopPropagation();
            setInstruments((prev) => ({
              ...prev,
              setSquare: {
                ...prev.setSquare,
                mode: prev.setSquare.mode === '30-60-90' ? '45-45-90' : '30-60-90',
              },
            }));
          }}
        >
          <rect
            x={-48}
            y={-12}
            width={96}
            height={24}
            rx={6}
            fill="#0F1115"
            stroke="#D4AF37"
            strokeWidth={1.1}
          />
          <text
            x={0}
            y={3.5}
            textAnchor="middle"
            fill="#FDE68A"
            fontSize={10}
            fontWeight={600}
            fontFamily="JetBrains Mono, monospace"
          >
            {s.mode === '30-60-90' ? '30-60-90°' : '45-45-90°'}
          </text>
        </g>

        {/* Close button */}
        <g
          transform={`translate(16, -28)`}
          className="cursor-pointer"
          onPointerDown={(e) => {
            e.stopPropagation();
            onCloseInstrument('setSquare');
          }}
        >
          <circle r={9} fill="#0F1115" stroke="#D4AF37" strokeWidth={1.2} />
          <path d="M-3 -3 L3 3 M3 -3 L-3 3" stroke="#FDE68A" strokeWidth={1.5} strokeLinecap="round" />
        </g>

        {/* Rotate handle near apex */}
        <g
          transform={`translate(0, ${-legB - 18})`}
          className="cursor-grab active:cursor-grabbing"
          onPointerDown={(e) => {
            const origin = {x: s.x, y: s.y};
            startDrag(e, (pt) => {
              const ang = radToDeg(Math.atan2(pt.y - origin.y, pt.x - origin.x)) + 90;
              setInstruments((prev) => ({
                ...prev,
                setSquare: {...prev.setSquare, angleDeg: Math.round(ang * 2) / 2},
              }));
            });
          }}
        >
          <line x1={0} y1={0} x2={0} y2={18} stroke="#D97706" strokeWidth={1.5} />
          <circle r={9} fill="#D4AF37" stroke="#0F1115" strokeWidth={1.5} />
        </g>

        {/* Hypotenuse resize handle at right corner */}
        <g
          transform={`translate(${legA}, 0)`}
          className="cursor-nwse-resize"
          onPointerDown={(e) => {
            const origin = {x: s.x, y: s.y};
            const ang = s.angleDeg;
            const ratio = s.mode === '45-45-90' ? Math.SQRT2 : 2;
            startDrag(e, (pt) => {
              const local = rotatePoint2D(pt, origin, -ang);
              const newLegA = Math.max(80, local.x - origin.x);
              const newHypCm = Math.max(8, Math.min(24, pxToCm(newLegA * ratio)));
              setInstruments((prev) => ({
                ...prev,
                setSquare: {...prev.setSquare, hypotenuseCm: Math.round(newHypCm * 10) / 10},
              }));
            });
          }}
        >
          <circle r={8} fill="#0F1115" stroke="#D4AF37" strokeWidth={1.6} />
          <circle r={3} fill="#FDE68A" />
        </g>
      </g>
    );
  };

  // ================= PROTRACTOR (180° / 360°) =================
  const renderProtractor = () => {
    const p = instruments.protractor;
    if (!p.visible) return null;
    const R = cmToPx(p.radiusCm);
    const is360 = p.mode === '360';

    const aRad = degToRad(-p.armADeg);
    const bRad = degToRad(-p.armBDeg);
    const ax = Math.cos(aRad) * (R + 28);
    const ay = Math.sin(aRad) * (R + 28);
    const bx = Math.cos(bRad) * (R + 28);
    const by = Math.sin(bRad) * (R + 28);

    // Measure shortest or swept angle between Arm A & Arm B
    let delta = normalizeDeg(p.armBDeg - p.armADeg);
    if (!is360 && delta > 180) {
      delta = 360 - delta;
    }

    // Arc sector path
    const sectorR = R * 0.56;
    const sweepRaw = normalizeDeg(p.armBDeg - p.armADeg);
    const useCCW = sweepRaw <= 180;
    const sx1 = Math.cos(aRad) * sectorR;
    const sy1 = Math.sin(aRad) * sectorR;
    const sx2 = Math.cos(bRad) * sectorR;
    const sy2 = Math.sin(bRad) * sectorR;
    const largeArc = !is360 ? 0 : sweepRaw > 180 ? 1 : 0;
    const sweepFlag = is360 ? 0 : useCCW ? 0 : 1;
    const sectorPath = `M 0 0 L ${sx1} ${sy1} A ${sectorR} ${sectorR} 0 ${largeArc} ${sweepFlag} ${sx2} ${sy2} Z`;

    return (
      <g transform={`translate(${p.x}, ${p.y}) rotate(${p.angleDeg})`} className="pointer-events-auto">
        {/* Acrylic Protractor Disc / Semi-disc */}
        {is360 ? (
          <circle
            cx={0}
            cy={0}
            r={R}
            fill="rgba(245, 158, 11, 0.22)"
            stroke="#D97706"
            strokeWidth={1.8}
            className="cursor-move"
            onPointerDown={(e) => {
              const origX = p.x;
              const origY = p.y;
              startDrag(e, (_pt, _start, dx, dy) => {
                setInstruments((prev) => ({
                  ...prev,
                  protractor: {...prev.protractor, x: origX + dx, y: origY + dy},
                }));
              });
            }}
          />
        ) : (
          <path
            d={`M ${-R} 0 A ${R} ${R} 0 0 1 ${R} 0 L ${R} 26 L ${-R} 26 Z`}
            fill="rgba(245, 158, 11, 0.22)"
            stroke="#D97706"
            strokeWidth={1.8}
            className="cursor-move"
            onPointerDown={(e) => {
              const origX = p.x;
              const origY = p.y;
              startDrag(e, (_pt, _start, dx, dy) => {
                setInstruments((prev) => ({
                  ...prev,
                  protractor: {...prev.protractor, x: origX + dx, y: origY + dy},
                }));
              });
            }}
          />
        )}

        {/* Degree Ticks */}
        <g pointerEvents="none">
          {Array.from({length: is360 ? 72 : 37}, (_, i) => {
            const deg = i * 5;
            const rad = degToRad(-deg);
            const isMajor = deg % 30 === 0;
            const isTen = deg % 10 === 0;
            const innerR = isMajor ? R - 16 : isTen ? R - 11 : R - 6;
            return (
              <g key={deg}>
                <line
                  x1={Math.cos(rad) * innerR}
                  y1={Math.sin(rad) * innerR}
                  x2={Math.cos(rad) * R}
                  y2={Math.sin(rad) * R}
                  stroke="#78350F"
                  strokeWidth={isMajor ? 1.4 : 0.8}
                />
                {isMajor && !(is360 && deg === 360) && (
                  <text
                    x={Math.cos(rad) * (R - 27)}
                    y={Math.sin(rad) * (R - 27)}
                    textAnchor="middle"
                    dominantBaseline="middle"
                    fill="#451A03"
                    fontSize={9.5}
                    fontWeight={700}
                    fontFamily="JetBrains Mono, monospace"
                  >
                    {deg}°
                  </text>
                )}
              </g>
            );
          })}
          {/* Crosshair */}
          <line x1={-12} y1={0} x2={12} y2={0} stroke="#78350F" strokeWidth={1.2} />
          <line x1={0} y1={-12} x2={0} y2={12} stroke="#78350F" strokeWidth={1.2} />
        </g>

        {/* Blue Angle Sector */}
        <path d={sectorPath} fill="rgba(37, 99, 235, 0.18)" stroke="rgba(37, 99, 235, 0.5)" strokeWidth={1} pointerEvents="none" />

        {/* Angle Arm A */}
        <line x1={0} y1={0} x2={ax} y2={ay} stroke="#2563EB" strokeWidth={2} pointerEvents="none" />
        <g
          transform={`translate(${ax}, ${ay})`}
          className="cursor-pointer"
          onPointerDown={(e) => {
            const origin = {x: p.x, y: p.y};
            const baseAng = p.angleDeg;
            startDrag(e, (pt) => {
              const local = rotatePoint2D(pt, origin, -baseAng);
              let deg = normalizeDeg(-radToDeg(Math.atan2(local.y - origin.y, local.x - origin.x)));
              if (!is360 && deg > 180) deg = deg > 270 ? 0 : 180;
              setInstruments((prev) => ({
                ...prev,
                protractor: {...prev.protractor, armADeg: Math.round(deg)},
              }));
            });
          }}
        >
          <circle r={9} fill="#2563EB" stroke="#FFFFFF" strokeWidth={2} />
        </g>

        {/* Angle Arm B */}
        <line x1={0} y1={0} x2={bx} y2={by} stroke="#2563EB" strokeWidth={2} pointerEvents="none" />
        <g
          transform={`translate(${bx}, ${by})`}
          className="cursor-pointer"
          onPointerDown={(e) => {
            const origin = {x: p.x, y: p.y};
            const baseAng = p.angleDeg;
            startDrag(e, (pt) => {
              const local = rotatePoint2D(pt, origin, -baseAng);
              let deg = normalizeDeg(-radToDeg(Math.atan2(local.y - origin.y, local.x - origin.x)));
              if (!is360 && deg > 180) deg = deg > 270 ? 0 : 180;
              setInstruments((prev) => ({
                ...prev,
                protractor: {...prev.protractor, armBDeg: Math.round(deg)},
              }));
            });
          }}
        >
          <circle r={9} fill="#2563EB" stroke="#FFFFFF" strokeWidth={2} />
        </g>

        {/* Live Telemetry Blue Readout + Stamp + Mode + Close Bar */}
        <g transform={`translate(0, ${is360 ? R + 22 : 48})`}>
          <rect
            x={-118}
            y={-15}
            width={236}
            height={30}
            rx={7}
            fill="#0F1115"
            stroke="#D4AF37"
            strokeWidth={1.1}
          />
          {/* Live blue degree readout */}
          <text
            x={-68}
            y={3.5}
            textAnchor="middle"
            fill="#60A5FA"
            fontSize={12}
            fontWeight={700}
            fontFamily="JetBrains Mono, monospace"
          >
            {`${Math.round(is360 ? sweepRaw : delta)}°`}
          </text>

          {/* 180° / 360° mode toggle */}
          <g
            transform="translate(-14, 0)"
            className="cursor-pointer"
            onPointerDown={(e) => {
              e.stopPropagation();
              setInstruments((prev) => ({
                ...prev,
                protractor: {
                  ...prev.protractor,
                  mode: prev.protractor.mode === '180' ? '360' : '180',
                },
              }));
            }}
          >
            <rect x={-24} y={-10} width={48} height={20} rx={4} fill="#1E293B" stroke="#475569" strokeWidth={0.8} />
            <text x={0} y={3.5} textAnchor="middle" fill="#FDE68A" fontSize={10} fontWeight={600}>
              {is360 ? '360°' : '180°'}
            </text>
          </g>

          {/* Stamp button */}
          <g
            transform="translate(46, 0)"
            className="cursor-pointer"
            onPointerDown={(e) => {
              e.stopPropagation();
              const armLen = R * 0.9;
              const aW = rotatePoint2D(
                {x: p.x + Math.cos(aRad) * armLen, y: p.y + Math.sin(aRad) * armLen},
                {x: p.x, y: p.y},
                p.angleDeg
              );
              const bW = rotatePoint2D(
                {x: p.x + Math.cos(bRad) * armLen, y: p.y + Math.sin(bRad) * armLen},
                {x: p.x, y: p.y},
                p.angleDeg
              );
              onStampAngle({
                id: crypto.randomUUID(),
                type: 'shape-2d',
                kind: 'angle',
                x: p.x,
                y: p.y,
                width: armLen * 2,
                height: armLen * 2,
                rotation: 0,
                points: [
                  {x: aW.x - p.x, y: aW.y - p.y},
                  {x: 0, y: 0},
                  {x: bW.x - p.x, y: bW.y - p.y},
                ],
                angleDeg: Math.round(is360 ? sweepRaw : delta),
                strokeColor: '#2563EB',
                strokeWidth: 2.5,
                strokeOpacity: 1,
                strokeStyle: 'solid',
                fillColor: '#2563EB',
                fillOpacity: 0.12,
                showLabels: true,
              });
            }}
          >
            <rect x={-28} y={-10} width={56} height={20} rx={4} fill="#2563EB" />
            <text x={0} y={3.5} textAnchor="middle" fill="#FFFFFF" fontSize={10} fontWeight={600}>
              Stamp
            </text>
          </g>

          {/* Close button */}
          <g
            transform="translate(98, 0)"
            className="cursor-pointer"
            onPointerDown={(e) => {
              e.stopPropagation();
              onCloseInstrument('protractor');
            }}
          >
            <circle r={9} fill="#1E293B" stroke="#64748B" strokeWidth={1} />
            <path d="M-3 -3 L3 3 M3 -3 L-3 3" stroke="#E2E8F0" strokeWidth={1.4} strokeLinecap="round" />
          </g>
        </g>

        {/* Rotate Handle */}
        <g
          transform={`translate(${R + 14}, 0)`}
          className="cursor-grab active:cursor-grabbing"
          onPointerDown={(e) => {
            const origin = {x: p.x, y: p.y};
            startDrag(e, (pt) => {
              const ang = radToDeg(Math.atan2(pt.y - origin.y, pt.x - origin.x));
              setInstruments((prev) => ({
                ...prev,
                protractor: {...prev.protractor, angleDeg: Math.round(ang * 2) / 2},
              }));
            });
          }}
        >
          <circle r={8} fill="#D4AF37" stroke="#0F1115" strokeWidth={1.5} />
        </g>
      </g>
    );
  };

  // ================= 180° GEO-TRIANGLE =================
  const renderGeoTriangle = () => {
    const g = instruments.geoTriangle;
    if (!g.visible) return null;
    const halfW = cmToPx(g.widthCm) / 2;
    const h = halfW;
    const halfCm = Math.floor(g.widthCm / 2);

    return (
      <g transform={`translate(${g.x}, ${g.y}) rotate(${g.angleDeg})`} className="pointer-events-auto">
        <path
          d={`M ${-halfW} 0 L ${halfW} 0 L 0 ${-h} Z`}
          fill="rgba(245, 158, 11, 0.24)"
          stroke="#D97706"
          strokeWidth={1.8}
          strokeLinejoin="round"
          className="cursor-move"
          onPointerDown={(e) => {
            const origX = g.x;
            const origY = g.y;
            startDrag(e, (_pt, _start, dx, dy) => {
              setInstruments((prev) => ({
                ...prev,
                geoTriangle: {...prev.geoTriangle, x: origX + dx, y: origY + dy},
              }));
            });
          }}
        />

        {/* Perpendicular 90° Axis Indicator + Centered Baseline Ruler + Semicircular 180° Scale */}
        <g pointerEvents="none">
          {/* Perpendicular axis line */}
          <line
            x1={0}
            y1={0}
            x2={0}
            y2={-h}
            stroke="#2563EB"
            strokeWidth={1.3}
            strokeDasharray="4 3"
          />
          <rect x={0} y={-10} width={10} height={10} fill="none" stroke="#2563EB" strokeWidth={1} />

          {/* Centered baseline ruler (-halfCm .. 0 .. +halfCm) */}
          {Array.from({length: halfCm * 20 + 1}, (_, i) => {
            const mm = i - halfCm * 10;
            const x = (mm / 10) * PX_PER_CM;
            const isCm = mm % 10 === 0;
            const isHalf = mm % 5 === 0 && !isCm;
            const tickH = isCm ? 13 : isHalf ? 8 : 4.5;
            return (
              <g key={mm}>
                <line x1={x} y1={0} x2={x} y2={-tickH} stroke="#78350F" strokeWidth={isCm ? 1.2 : 0.7} />
                {isCm && (
                  <text
                    x={x}
                    y={-17}
                    textAnchor="middle"
                    fill="#451A03"
                    fontSize={9}
                    fontWeight={700}
                    fontFamily="JetBrains Mono, monospace"
                  >
                    {Math.abs(mm / 10)}
                  </text>
                )}
              </g>
            );
          })}

          {/* Inner 180° semicircular degree arc */}
          <path
            d={`M ${-halfW * 0.56} -4 A ${halfW * 0.56} ${halfW * 0.56} 0 0 1 ${halfW * 0.56} -4`}
            fill="none"
            stroke="#78350F"
            strokeOpacity={0.6}
            strokeWidth={1}
          />
          {[15, 30, 45, 60, 75, 90, 105, 120, 135, 150, 165].map((deg) => {
            const rad = degToRad(-deg);
            const rOut = halfW * 0.56;
            const rIn = rOut - (deg % 30 === 0 ? 10 : 6);
            return (
              <g key={deg}>
                <line
                  x1={Math.cos(rad) * rIn}
                  y1={Math.sin(rad) * rIn - 4}
                  x2={Math.cos(rad) * rOut}
                  y2={Math.sin(rad) * rOut - 4}
                  stroke="#78350F"
                  strokeWidth={deg % 30 === 0 ? 1.2 : 0.8}
                />
                {deg % 30 === 0 && (
                  <text
                    x={Math.cos(rad) * (rIn - 11)}
                    y={Math.sin(rad) * (rIn - 11) - 4}
                    textAnchor="middle"
                    dominantBaseline="middle"
                    fill="#451A03"
                    fontSize={8.5}
                    fontWeight={700}
                    fontFamily="JetBrains Mono, monospace"
                  >
                    {deg}°
                  </text>
                )}
              </g>
            );
          })}
        </g>

        {/* Live tilt angle readout badge */}
        <g transform="translate(0, 20)" pointerEvents="none">
          <rect x={-52} y={-10} width={104} height={20} rx={5} fill="#0F1115" stroke="#D4AF37" strokeWidth={1} />
          <text
            x={0}
            y={3.5}
            textAnchor="middle"
            fill="#FDE68A"
            fontSize={10}
            fontWeight={600}
            fontFamily="JetBrains Mono, monospace"
          >
            {`Tilt ${normalizeDeg(g.angleDeg).toFixed(1)}°`}
          </text>
        </g>

        {/* Close button */}
        <g
          transform="translate(-44, -44)"
          className="cursor-pointer"
          onPointerDown={(e) => {
            e.stopPropagation();
            onCloseInstrument('geoTriangle');
          }}
        >
          <circle r={9} fill="#0F1115" stroke="#D4AF37" strokeWidth={1.2} />
          <path d="M-3 -3 L3 3 M3 -3 L-3 3" stroke="#FDE68A" strokeWidth={1.4} strokeLinecap="round" />
        </g>

        {/* Rotate handle at apex */}
        <g
          transform={`translate(0, ${-h - 18})`}
          className="cursor-grab active:cursor-grabbing"
          onPointerDown={(e) => {
            const origin = {x: g.x, y: g.y};
            startDrag(e, (pt) => {
              const ang = radToDeg(Math.atan2(pt.y - origin.y, pt.x - origin.x)) + 90;
              setInstruments((prev) => ({
                ...prev,
                geoTriangle: {...prev.geoTriangle, angleDeg: Math.round(ang * 2) / 2},
              }));
            });
          }}
        >
          <line x1={0} y1={0} x2={0} y2={18} stroke="#D97706" strokeWidth={1.5} />
          <circle r={9} fill="#D4AF37" stroke="#0F1115" strokeWidth={1.5} />
        </g>
      </g>
    );
  };

  // ================= TWO-LEG COMPASS =================
  const renderCompass = () => {
    const c = instruments.compass;
    if (!c.visible) return null;
    const rPx = cmToPx(c.radiusCm);
    const rad = degToRad(c.pencilAngleDeg);
    const tipX = Math.cos(rad) * rPx;
    const tipY = Math.sin(rad) * rPx;

    // Hinge crown positioned gracefully above the midpoint
    const midX = tipX / 2;
    const midY = tipY / 2;
    const hingeH = Math.max(85, rPx * 0.72);
    const crownX = midX;
    const crownY = midY - hingeH;

    const dashArr =
      c.style === 'dashed' ? '10 7' : c.style === 'dotted' ? '2 7' : undefined;

    // Live sweep preview path
    const renderSweepPreview = () => {
      if (!compassSweep || Math.abs(compassSweep.currentDeltaDeg) < 1) return null;
      const steps = Math.max(8, Math.ceil(Math.abs(compassSweep.currentDeltaDeg) / 4));
      const pts: string[] = [];
      for (let i = 0; i <= steps; i++) {
        const a = degToRad(
          compassSweep.startAngleDeg + (compassSweep.currentDeltaDeg * i) / steps
        );
        pts.push(`${Math.cos(a) * rPx} ${Math.sin(a) * rPx}`);
      }
      return (
        <path
          d={`M ${pts.join(' L ')}`}
          fill="none"
          stroke={c.color}
          strokeWidth={2.5}
          strokeLinecap="round"
          strokeDasharray={dashArr}
          pointerEvents="none"
        />
      );
    };

    const cycleStyle = () => {
      const order: StrokeStyle[] = ['solid', 'dashed', 'dotted'];
      const next = order[(order.indexOf(c.style) + 1) % order.length];
      setInstruments((prev) => ({
        ...prev,
        compass: {...prev.compass, style: next},
      }));
    };

    return (
      <g transform={`translate(${c.x}, ${c.y})`} className="pointer-events-auto">
        {/* Subtle dashed circle guide */}
        <circle
          cx={0}
          cy={0}
          r={rPx}
          fill="none"
          stroke="rgba(212, 175, 55, 0.28)"
          strokeWidth={1}
          strokeDasharray="4 4"
          pointerEvents="none"
        />

        {renderSweepPreview()}

        {/* Radius measurement line */}
        <line
          x1={0}
          y1={0}
          x2={tipX}
          y2={tipY}
          stroke="#2563EB"
          strokeOpacity={0.45}
          strokeWidth={1.2}
          strokeDasharray="3 3"
          pointerEvents="none"
        />

        {/* Metallic/Amber Compass Legs */}
        <g pointerEvents="none">
          {/* Needle Leg */}
          <line x1={crownX} y1={crownY} x2={0} y2={0} stroke="#CBD5E1" strokeWidth={5} strokeLinecap="round" />
          <line x1={crownX} y1={crownY} x2={0} y2={0} stroke="#0F1115" strokeWidth={1.5} strokeLinecap="round" />
          {/* Pencil Leg */}
          <line x1={crownX} y1={crownY} x2={tipX} y2={tipY} stroke="#D4AF37" strokeWidth={5} strokeLinecap="round" />
          <line x1={crownX} y1={crownY} x2={tipX} y2={tipY} stroke="#78350F" strokeWidth={1.5} strokeLinecap="round" />
          {/* Crown knob */}
          <line x1={crownX} y1={crownY} x2={crownX} y2={crownY - 18} stroke="#D4AF37" strokeWidth={5} strokeLinecap="round" />
          <circle cx={crownX} cy={crownY} r={10} fill="#0F1115" stroke="#D4AF37" strokeWidth={2.2} />
          <circle cx={crownX} cy={crownY} r={3.5} fill="#FDE68A" />
        </g>

        {/* Draggable Needle Pivot */}
        <g
          className="cursor-move"
          onPointerDown={(e) => {
            const origX = c.x;
            const origY = c.y;
            startDrag(e, (_pt, _start, dx, dy) => {
              setInstruments((prev) => ({
                ...prev,
                compass: {...prev.compass, x: origX + dx, y: origY + dy},
              }));
            });
          }}
        >
          <circle r={12} fill="rgba(15, 17, 21, 0.78)" stroke="#D4AF37" strokeWidth={1.6} />
          <circle r={3} fill="#F59E0B" />
        </g>

        {/* Radius Adjuster Handle (at midpoint of leg) */}
        <g
          transform={`translate(${midX}, ${midY})`}
          className="cursor-ew-resize"
          onPointerDown={(e) => {
            const pivot = {x: c.x, y: c.y};
            startDrag(e, (pt) => {
              const dist = Math.hypot(pt.x - pivot.x, pt.y - pivot.y) * 2;
              const cm = Math.max(1.0, Math.min(15.0, pxToCm(dist)));
              setInstruments((prev) => ({
                ...prev,
                compass: {...prev.compass, radiusCm: Math.round(cm * 10) / 10},
              }));
            });
          }}
        >
          <rect x={-28} y={-10} width={56} height={20} rx={5} fill="#0F1115" stroke="#2563EB" strokeWidth={1.2} />
          <text
            x={0}
            y={3.5}
            textAnchor="middle"
            fill="#93C5FD"
            fontSize={10}
            fontWeight={700}
            fontFamily="JetBrains Mono, monospace"
          >
            {`${c.radiusCm.toFixed(1)} cm`}
          </text>
        </g>

        {/* Sweep Pencil Handle (drag around pivot to draw arc/circle) */}
        <g
          transform={`translate(${tipX}, ${tipY})`}
          className="cursor-crosshair"
          onPointerDown={(e) => {
            const pivot = {x: c.x, y: c.y};
            const startAng = c.pencilAngleDeg;
            let prevAng = startAng;
            let accDelta = 0;
            setCompassSweep({startAngleDeg: startAng, currentDeltaDeg: 0});

            startDrag(
              e,
              (pt) => {
                const curAng = radToDeg(Math.atan2(pt.y - pivot.y, pt.x - pivot.x));
                let step = curAng - prevAng;
                if (step > 180) step -= 360;
                if (step < -180) step += 360;
                accDelta += step;
                prevAng = curAng;
                // Clamp max sweep to 360 deg
                const clampedDelta = Math.max(-360, Math.min(360, accDelta));
                setCompassSweep({startAngleDeg: startAng, currentDeltaDeg: clampedDelta});
                setInstruments((prev) => ({
                  ...prev,
                  compass: {...prev.compass, pencilAngleDeg: curAng},
                }));
              },
              () => {
                setCompassSweep((latest) => {
                  if (latest && Math.abs(latest.currentDeltaDeg) >= 3) {
                    const isFull = Math.abs(latest.currentDeltaDeg) >= 348;
                    const sweepDeg = isFull
                      ? latest.currentDeltaDeg >= 0
                        ? 360
                        : -360
                      : latest.currentDeltaDeg;
                    const segments = Math.max(12, Math.round(Math.abs(sweepDeg) / 4));
                    const pts: Point2D[] = [];
                    for (let i = 0; i <= segments; i++) {
                      const a = degToRad(latest.startAngleDeg + (sweepDeg * i) / segments);
                      pts.push({
                        x: pivot.x + Math.cos(a) * rPx,
                        y: pivot.y + Math.sin(a) * rPx,
                      });
                    }
                    onCommitCompassArc({
                      id: crypto.randomUUID(),
                      type: 'freehand',
                      points: pts,
                      closed: isFull,
                      rotation: 0,
                      strokeColor: c.color,
                      strokeWidth: 2.5,
                      strokeOpacity: 1,
                      strokeStyle: c.style,
                      fillColor: c.color,
                      fillOpacity: 0,
                    });
                  }
                  return null;
                });
              }
            );
          }}
        >
          <circle r={11} fill={c.color} stroke="#FFFFFF" strokeWidth={2.2} />
          <circle r={3.5} fill="#FFFFFF" />
        </g>

        {/* Compass Floating Control Strip above crown */}
        <g transform={`translate(${crownX}, ${crownY - 38})`}>
          <rect
            x={-114}
            y={-15}
            width={228}
            height={30}
            rx={7}
            fill="#0F1115"
            stroke="#D4AF37"
            strokeWidth={1.1}
          />
          {COMPASS_COLORS.map((col, idx) => (
            <circle
              key={col}
              cx={-92 + idx * 18}
              cy={0}
              r={6}
              fill={col}
              stroke={c.color === col ? '#D4AF37' : '#475569'}
              strokeWidth={c.color === col ? 2 : 1}
              className="cursor-pointer"
              onPointerDown={(e) => {
                e.stopPropagation();
                setInstruments((prev) => ({
                  ...prev,
                  compass: {...prev.compass, color: col},
                }));
              }}
            />
          ))}
          {/* Cycle Solid / Dashed / Dotted */}
          <g
            transform="translate(44, 0)"
            className="cursor-pointer"
            onPointerDown={(e) => {
              e.stopPropagation();
              cycleStyle();
            }}
          >
            <rect x={-26} y={-10} width={52} height={20} rx={4} fill="#1E293B" stroke="#475569" strokeWidth={0.8} />
            <text x={0} y={3.5} textAnchor="middle" fill="#FDE68A" fontSize={9.5} fontWeight={600}>
              {c.style === 'solid' ? 'Solid' : c.style === 'dashed' ? 'Dashed' : 'Dotted'}
            </text>
          </g>
          {/* Close */}
          <g
            transform="translate(94, 0)"
            className="cursor-pointer"
            onPointerDown={(e) => {
              e.stopPropagation();
              onCloseInstrument('compass');
            }}
          >
            <circle r={9} fill="#1E293B" stroke="#64748B" strokeWidth={1} />
            <path d="M-3 -3 L3 3 M3 -3 L-3 3" stroke="#E2E8F0" strokeWidth={1.4} strokeLinecap="round" />
          </g>
        </g>
      </g>
    );
  };

  return (
    <div ref={overlayRef} className="pointer-events-none absolute inset-0 overflow-hidden z-20">
      <svg className="w-full h-full overflow-visible">
        <g transform={`translate(${viewport.x}, ${viewport.y}) scale(${viewport.zoom})`}>
          {/* Emerald Snap Guide Indicator (#059669) */}
          {activeSnap && (
            <g pointerEvents="none">
              <line
                x1={activeSnap.edgeStart.x}
                y1={activeSnap.edgeStart.y}
                x2={activeSnap.edgeEnd.x}
                y2={activeSnap.edgeEnd.y}
                stroke="#059669"
                strokeWidth={3 / viewport.zoom}
                strokeLinecap="round"
                opacity={0.9}
              />
              <circle
                cx={activeSnap.snappedPoint.x}
                cy={activeSnap.snappedPoint.y}
                r={7 / viewport.zoom}
                fill="rgba(5, 150, 105, 0.25)"
                stroke="#059669"
                strokeWidth={2 / viewport.zoom}
              />
              {snappedStrokeLengthCm !== null && (
                <g
                  transform={`translate(${activeSnap.snappedPoint.x}, ${
                    activeSnap.snappedPoint.y - 24 / viewport.zoom
                  }) scale(${1 / viewport.zoom})`}
                >
                  <rect
                    x={-44}
                    y={-11}
                    width={88}
                    height={22}
                    rx={5}
                    fill="#059669"
                    stroke="#ECFDF5"
                    strokeWidth={1}
                  />
                  <text
                    x={0}
                    y={4}
                    textAnchor="middle"
                    fill="#FFFFFF"
                    fontSize={11}
                    fontWeight={700}
                    fontFamily="JetBrains Mono, monospace"
                  >
                    {`${snappedStrokeLengthCm.toFixed(1)} cm`}
                  </text>
                </g>
              )}
            </g>
          )}

          {renderRuler()}
          {renderSetSquare()}
          {renderProtractor()}
          {renderGeoTriangle()}
          {renderCompass()}
        </g>
      </svg>
    </div>
  );
};
