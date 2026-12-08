import React, {useEffect, useRef, useState} from 'react';
import {
  Camera,
  Contrast,
  FileSpreadsheet,
  GripHorizontal,
  Pause,
  Play,
  PlusSquare,
  RefreshCw,
  X,
} from 'lucide-react';

interface DocCamPanelProps {
  isOpen: boolean;
  onClose: () => void;
  onPlaceOnBoard: (dataUrl: string, width: number, height: number, label: string) => void;
}

const WORKSHEETS = [
  {id: 0, title: 'Triangle Angle Sum'},
  {id: 1, title: 'Circle Theorems'},
  {id: 2, title: 'Prism Net & Grid'},
] as const;

function drawWorksheetToCanvas(ctx: CanvasRenderingContext2D, worksheetId: number, w: number, h: number) {
  // Paper base
  ctx.fillStyle = '#FAF9F5';
  ctx.fillRect(0, 0, w, h);

  // Subtle notebook margin & grid
  ctx.strokeStyle = 'rgba(148, 163, 184, 0.22)';
  ctx.lineWidth = 1;
  for (let x = 24; x < w; x += 24) {
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.lineTo(x, h);
    ctx.stroke();
  }
  for (let y = 24; y < h; y += 24) {
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(w, y);
    ctx.stroke();
  }

  ctx.strokeStyle = 'rgba(220, 38, 38, 0.25)';
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.moveTo(46, 0);
  ctx.lineTo(46, h);
  ctx.stroke();

  ctx.fillStyle = '#0F172A';
  ctx.font = '700 15px "Outfit", sans-serif';

  if (worksheetId === 0) {
    ctx.fillText('Geometry Lab 1 · Triangle Angle Sum & Medians', 62, 34);
    ctx.font = '400 12px "DM Sans", sans-serif';
    ctx.fillStyle = '#475569';
    ctx.fillText('Measure ∠A, ∠B, ∠C and verify ∠A + ∠B + ∠C = 180°. Construct medians to centroid G.', 62, 54);

    // Triangle ABC
    const A = {x: 130, y: 265};
    const B = {x: 420, y: 275};
    const C = {x: 245, y: 98};

    // Medians (dashed)
    const mAB = {x: (A.x + B.x) / 2, y: (A.y + B.y) / 2};
    const mBC = {x: (B.x + C.x) / 2, y: (B.y + C.y) / 2};
    const mCA = {x: (C.x + A.x) / 2, y: (C.y + A.y) / 2};
    const G = {x: (A.x + B.x + C.x) / 3, y: (A.y + B.y + C.y) / 3};

    ctx.save();
    ctx.setLineDash([5, 4]);
    ctx.strokeStyle = '#2563EB';
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.moveTo(C.x, C.y);
    ctx.lineTo(mAB.x, mAB.y);
    ctx.moveTo(A.x, A.y);
    ctx.lineTo(mBC.x, mBC.y);
    ctx.moveTo(B.x, B.y);
    ctx.lineTo(mCA.x, mCA.y);
    ctx.stroke();
    ctx.restore();

    ctx.strokeStyle = '#0F172A';
    ctx.lineWidth = 2.4;
    ctx.beginPath();
    ctx.moveTo(A.x, A.y);
    ctx.lineTo(B.x, B.y);
    ctx.lineTo(C.x, C.y);
    ctx.closePath();
    ctx.stroke();

    // Centroid dot
    ctx.fillStyle = '#D97706';
    ctx.beginPath();
    ctx.arc(G.x, G.y, 4.5, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = '#0F172A';
    ctx.font = '700 13px "JetBrains Mono", monospace';
    ctx.fillText('A (56°)', A.x - 36, A.y + 20);
    ctx.fillText('B (44°)', B.x - 16, B.y + 20);
    ctx.fillText('C (80°)', C.x - 24, C.y - 12);
    ctx.fillStyle = '#B45309';
    ctx.fillText('G', G.x + 8, G.y - 6);
  } else if (worksheetId === 1) {
    ctx.fillText('Geometry Lab 2 · Circle Theorems & Tangent Chords', 62, 34);
    ctx.font = '400 12px "DM Sans", sans-serif';
    ctx.fillStyle = '#475569';
    ctx.fillText('Verify central angle ∠AOB = 2 × ∠ACB and radius OT ⊥ tangent line PT.', 62, 54);

    const O = {x: 245, y: 188};
    const R = 86;
    ctx.strokeStyle = '#0F172A';
    ctx.lineWidth = 2.2;
    ctx.beginPath();
    ctx.arc(O.x, O.y, R, 0, Math.PI * 2);
    ctx.stroke();

    const pA = {x: O.x + Math.cos(2.4) * R, y: O.y + Math.sin(2.4) * R};
    const pB = {x: O.x + Math.cos(0.45) * R, y: O.y + Math.sin(0.45) * R};
    const pC = {x: O.x + Math.cos(-1.4) * R, y: O.y + Math.sin(-1.4) * R};
    const pT = {x: O.x, y: O.y + R};

    // Central & inscribed angles
    ctx.strokeStyle = '#2563EB';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.moveTo(pA.x, pA.y);
    ctx.lineTo(O.x, O.y);
    ctx.lineTo(pB.x, pB.y);
    ctx.stroke();

    ctx.strokeStyle = '#059669';
    ctx.beginPath();
    ctx.moveTo(pA.x, pA.y);
    ctx.lineTo(pC.x, pC.y);
    ctx.lineTo(pB.x, pB.y);
    ctx.stroke();

    // Tangent at bottom
    ctx.strokeStyle = '#DC2626';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(O.x - 135, pT.y);
    ctx.lineTo(O.x + 135, pT.y);
    ctx.stroke();

    ctx.setLineDash([4, 4]);
    ctx.beginPath();
    ctx.moveTo(O.x, O.y);
    ctx.lineTo(pT.x, pT.y);
    ctx.stroke();
    ctx.setLineDash([]);

    ctx.fillStyle = '#0F172A';
    ctx.font = '700 12px "JetBrains Mono", monospace';
    ctx.fillText('O', O.x - 14, O.y - 6);
    ctx.fillText('A', pA.x - 16, pA.y + 6);
    ctx.fillText('B', pB.x + 8, pB.y + 6);
    ctx.fillText('C', pC.x - 4, pC.y - 10);
    ctx.fillText('T (90°)', pT.x + 8, pT.y + 16);
  } else {
    ctx.fillText('Geometry Lab 3 · Rectangular Prism Net & Surface Area', 62, 34);
    ctx.font = '400 12px "DM Sans", sans-serif';
    ctx.fillStyle = '#475569';
    ctx.fillText('Fold along dashed creases to form a 4 cm × 3 cm × 2 cm rectangular prism.', 62, 54);

    // Cross net
    const ox = 176;
    const oy = 148;
    const bw = 64;
    const bh = 48;
    const bd = 36;

    ctx.fillStyle = 'rgba(37, 99, 235, 0.08)';
    ctx.strokeStyle = '#0F172A';
    ctx.lineWidth = 2;
    // Center strip: Left, Front, Right, Back
    const rects = [
      [ox - bd, oy, bd, bh],
      [ox, oy, bw, bh],
      [ox + bw, oy, bd, bh],
      [ox + bw + bd, oy, bw, bh],
      [ox, oy - bd, bw, bd], // Top
      [ox, oy + bh, bw, bd], // Bottom
    ];
    for (const [rx, ry, rw, rh] of rects) {
      ctx.fillRect(rx, ry, rw, rh);
      ctx.strokeRect(rx, ry, rw, rh);
    }
    ctx.fillStyle = '#1E40AF';
    ctx.font = '600 11px "JetBrains Mono", monospace';
    ctx.fillText('4 cm', ox + bw / 2 - 14, oy + bh / 2 + 4);
    ctx.fillText('3 cm', ox - 32, oy + bh / 2 + 4);
    ctx.fillText('2 cm', ox + bw / 2 - 14, oy - 12);
  }
}

export const DocCamPanel: React.FC<DocCamPanelProps> = ({
  isOpen,
  onClose,
  onPlaceOnBoard,
}) => {
  const [pos, setPos] = useState({x: 84, y: 84});
  const [sourceMode, setSourceMode] = useState<'camera' | 'worksheet'>('worksheet');
  const [worksheetId, setWorksheetId] = useState(0);
  const [frozen, setFrozen] = useState(false);
  const [highContrast, setHighContrast] = useState(false);
  const [camStatus, setCamStatus] = useState<'idle' | 'starting' | 'active' | 'error'>('idle');
  const [camError, setCamError] = useState('');

  const videoRef = useRef<HTMLVideoElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const streamRef = useRef<MediaStream | null>(null);

  const stopCamera = () => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }
  };

  const startCamera = async () => {
    if (!navigator.mediaDevices?.getUserMedia) {
      setCamStatus('error');
      setCamError('Camera API unavailable in this browser.');
      setSourceMode('worksheet');
      return;
    }
    setCamStatus('starting');
    setCamError('');
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: {facingMode: 'environment', width: {ideal: 1280}, height: {ideal: 720}},
        audio: false,
      });
      streamRef.current = stream;
      setSourceMode('camera');
      setCamStatus('active');
      if (videoRef.current) {
        videoRef.current.srcObject = stream;
        await videoRef.current.play();
      }
    } catch {
      setCamStatus('error');
      setCamError('Camera permission denied or no webcam found. Using built-in worksheets.');
      setSourceMode('worksheet');
    }
  };

  useEffect(() => {
    if (!isOpen) {
      stopCamera();
      setCamStatus('idle');
    }
    return () => stopCamera();
  }, [isOpen]);

  // Draw worksheet or live/frozen camera onto preview canvas
  useEffect(() => {
    if (!isOpen) return;
    let raf = 0;

    const renderLoop = () => {
      const canvas = canvasRef.current;
      if (canvas) {
        const ctx = canvas.getContext('2d');
        if (ctx) {
          if (!frozen) {
            ctx.save();
            ctx.filter = highContrast
              ? 'contrast(210%) grayscale(100%) brightness(108%)'
              : 'none';

            if (sourceMode === 'camera' && videoRef.current && videoRef.current.readyState >= 2) {
              ctx.drawImage(videoRef.current, 0, 0, canvas.width, canvas.height);
            } else {
              drawWorksheetToCanvas(ctx, worksheetId, canvas.width, canvas.height);
            }
            ctx.restore();
          }
        }
      }
      if (sourceMode === 'camera' && !frozen) {
        raf = requestAnimationFrame(renderLoop);
      }
    };

    renderLoop();
    return () => cancelAnimationFrame(raf);
  }, [isOpen, sourceMode, worksheetId, frozen, highContrast]);

  // Drag panel by header
  const handleHeaderPointerDown = (e: React.PointerEvent) => {
    e.stopPropagation();
    const startX = e.clientX;
    const startY = e.clientY;
    const orig = {...pos};

    const onMove = (ev: PointerEvent) => {
      const nx = Math.max(8, Math.min(window.innerWidth - 340, orig.x + (ev.clientX - startX)));
      const ny = Math.max(56, Math.min(window.innerHeight - 280, orig.y + (ev.clientY - startY)));
      setPos({x: nx, y: ny});
    };
    const onUp = () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
    };
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
  };

  const handlePlaceOnBoard = () => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    // Ensure high-contrast filter is baked even if frozen
    const out = document.createElement('canvas');
    out.width = canvas.width;
    out.height = canvas.height;
    const octx = out.getContext('2d');
    if (!octx) return;

    if (frozen) {
      octx.drawImage(canvas, 0, 0);
    } else {
      octx.filter = highContrast ? 'contrast(210%) grayscale(100%) brightness(108%)' : 'none';
      if (sourceMode === 'camera' && videoRef.current && videoRef.current.readyState >= 2) {
        octx.drawImage(videoRef.current, 0, 0, out.width, out.height);
      } else {
        drawWorksheetToCanvas(octx, worksheetId, out.width, out.height);
      }
    }

    const label =
      sourceMode === 'camera' ? 'Doc Cam Snapshot' : WORKSHEETS[worksheetId].title;
    onPlaceOnBoard(out.toDataURL('image/png'), 420, 280, label);
  };

  if (!isOpen) return null;

  return (
    <div
      style={{transform: `translate(${pos.x}px, ${pos.y}px)`}}
      className="fixed top-0 left-0 z-40 w-[340px] sm:w-[390px] rounded-xl border border-[#D4AF37]/40 bg-[#141820]/96 shadow-2xl backdrop-blur-md overflow-hidden"
    >
      {/* Hidden video feed */}
      <video ref={videoRef} playsInline muted className="hidden" />

      {/* Draggable Header */}
      <div
        onPointerDown={handleHeaderPointerDown}
        className="flex items-center justify-between px-3 py-2 bg-[#0F1115] border-b border-slate-800 cursor-move select-none"
      >
        <div className="flex items-center gap-2">
          <GripHorizontal className="w-4 h-4 text-[#D4AF37]" />
          <Camera className="w-3.5 h-3.5 text-[#D4AF37]" />
          <span className="font-display text-xs font-semibold text-white">Document Camera</span>
          {frozen && (
            <span className="text-[10px] font-mono text-amber-300">· Frozen</span>
          )}
        </div>
        <button
          onPointerDown={(e) => e.stopPropagation()}
          onClick={onClose}
          className="rounded p-1 text-slate-400 hover:bg-slate-800 hover:text-white transition-colors cursor-pointer"
          aria-label="Close Document Camera"
        >
          <X className="w-3.5 h-3.5" />
        </button>
      </div>

      {/* Source Switcher */}
      <div className="flex items-center gap-1.5 px-3 py-2 border-b border-slate-800 bg-[#181C24]">
        <button
          onClick={() => {
            if (camStatus === 'active') {
              setSourceMode('camera');
            } else {
              startCamera();
            }
          }}
          className={`flex-1 flex items-center justify-center gap-1.5 rounded-md py-1.5 text-xs font-medium transition-colors cursor-pointer ${
            sourceMode === 'camera'
              ? 'bg-[#2563EB] text-white'
              : 'bg-[#0F1115] text-slate-300 hover:bg-slate-800'
          }`}
        >
          <Camera className="w-3.5 h-3.5" />
          <span>{camStatus === 'starting' ? 'Connecting...' : 'Live Camera'}</span>
        </button>

        <button
          onClick={() => {
            setSourceMode('worksheet');
            setFrozen(false);
          }}
          className={`flex-1 flex items-center justify-center gap-1.5 rounded-md py-1.5 text-xs font-medium transition-colors cursor-pointer ${
            sourceMode === 'worksheet'
              ? 'bg-[#D4AF37] text-[#0F1115] font-semibold'
              : 'bg-[#0F1115] text-slate-300 hover:bg-slate-800'
          }`}
        >
          <FileSpreadsheet className="w-3.5 h-3.5" />
          <span>Worksheets</span>
        </button>
      </div>

      {camError && (
        <div className="px-3 py-1.5 bg-amber-950/50 border-b border-amber-800/40 text-[11px] text-amber-200">
          {camError}
        </div>
      )}

      {/* Worksheet Selector Tabs */}
      {sourceMode === 'worksheet' && (
        <div className="flex items-center gap-1 px-3 py-1.5 border-b border-slate-800 bg-[#141820]">
          {WORKSHEETS.map((ws) => (
            <button
              key={ws.id}
              onClick={() => {
                setWorksheetId(ws.id);
                setFrozen(false);
              }}
              className={`flex-1 truncate rounded px-2 py-1 text-[11px] font-medium transition-colors cursor-pointer ${
                worksheetId === ws.id
                  ? 'bg-slate-700 text-amber-200'
                  : 'text-slate-400 hover:bg-slate-800 hover:text-slate-200'
              }`}
            >
              {ws.title}
            </button>
          ))}
        </div>
      )}

      {/* Live Preview Viewport */}
      <div className="relative bg-black p-2">
        <canvas
          ref={canvasRef}
          width={510}
          height={340}
          className="w-full h-auto rounded-lg border border-slate-800 bg-[#FAF9F5]"
        />
      </div>

      {/* Controls Bar */}
      <div className="flex items-center gap-1.5 px-3 py-2.5 bg-[#0F1115] border-t border-slate-800">
        <button
          onClick={() => setFrozen((f) => !f)}
          className={`flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-medium transition-colors cursor-pointer ${
            frozen
              ? 'bg-amber-600 text-white'
              : 'bg-[#1E232D] text-slate-200 hover:bg-slate-700'
          }`}
          title="Freeze / Unfreeze Frame"
        >
          {frozen ? <Play className="w-3.5 h-3.5" /> : <Pause className="w-3.5 h-3.5" />}
          <span>{frozen ? 'Resume' : 'Freeze'}</span>
        </button>

        <button
          onClick={() => setHighContrast((c) => !c)}
          className={`flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-medium transition-colors cursor-pointer ${
            highContrast
              ? 'bg-[#2563EB] text-white'
              : 'bg-[#1E232D] text-slate-200 hover:bg-slate-700'
          }`}
          title="Toggle High-Contrast Worksheet Filter"
        >
          <Contrast className="w-3.5 h-3.5" />
          <span>Contrast</span>
        </button>

        {sourceMode === 'camera' && (
          <button
            onClick={startCamera}
            className="rounded-lg bg-[#1E232D] p-1.5 text-slate-300 hover:bg-slate-700 transition-colors cursor-pointer"
            title="Restart Camera"
          >
            <RefreshCw className="w-3.5 h-3.5" />
          </button>
        )}

        <button
          onClick={handlePlaceOnBoard}
          className="ml-auto flex items-center gap-1.5 rounded-lg bg-[#D4AF37] px-3 py-1.5 text-xs font-semibold text-[#0F1115] hover:bg-[#E5C158] transition-colors cursor-pointer whitespace-nowrap"
        >
          <PlusSquare className="w-3.5 h-3.5" />
          <span>Place on Board</span>
        </button>
      </div>
    </div>
  );
};
