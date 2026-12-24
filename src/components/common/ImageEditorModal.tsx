import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Check,
  FlipHorizontal2,
  FlipVertical2,
  RotateCcw,
  RotateCw,
  SlidersHorizontal,
  X,
} from 'lucide-react';
import {
  MAX_IMAGE_BYTES,
  formatFileSize,
  loadImageElement,
  renderEditedImageFile,
  renderTransformedBaseCanvas,
} from '../../lib/imageOptimizer';

export type CropAspectPreset = 'free' | '1:1' | '4:3' | '16:9' | '3:4';

interface CropRect {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface ImageEditorModalProps {
  file: File | null;
  title?: string;
  defaultAspect?: CropAspectPreset;
  maxOutputDimension?: number;
  queueIndex?: number;
  queueTotal?: number;
  onCancel: () => void;
  onSkip?: () => void;
  onConfirm: (editedFile: File) => void;
}

const ASPECT_OPTIONS: { id: CropAspectPreset; label: string; ratio: number | null }[] = [
  { id: 'free', label: 'Free', ratio: null },
  { id: '1:1', label: '1:1', ratio: 1 },
  { id: '4:3', label: '4:3', ratio: 4 / 3 },
  { id: '16:9', label: '16:9', ratio: 16 / 9 },
  { id: '3:4', label: '3:4', ratio: 3 / 4 },
];

function computeCenteredCrop(naturalRatio: number, targetRatio: number | null): CropRect {
  if (!targetRatio || !Number.isFinite(naturalRatio) || naturalRatio <= 0) {
    return { x: 0, y: 0, w: 1, h: 1 };
  }
  if (naturalRatio > targetRatio) {
    const w = targetRatio / naturalRatio;
    return { x: (1 - w) / 2, y: 0, w, h: 1 };
  }
  const h = naturalRatio / targetRatio;
  return { x: 0, y: (1 - h) / 2, w: 1, h };
}

function clampCrop(rect: CropRect): CropRect {
  const w = Math.max(0.15, Math.min(1, rect.w));
  const h = Math.max(0.15, Math.min(1, rect.h));
  const x = Math.max(0, Math.min(1 - w, rect.x));
  const y = Math.max(0, Math.min(1 - h, rect.y));
  return { x, y, w, h };
}

export function ImageEditorModal({
  file,
  title = 'Crop & Edit Image',
  defaultAspect = 'free',
  maxOutputDimension = 1400,
  queueIndex,
  queueTotal,
  onCancel,
  onSkip,
  onConfirm,
}: ImageEditorModalProps) {
  const [img, setImg] = useState<HTMLImageElement | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [aspect, setAspect] = useState<CropAspectPreset>(defaultAspect);
  const [rotation, setRotation] = useState<0 | 90 | 180 | 270>(0);
  const [flipX, setFlipX] = useState(false);
  const [flipY, setFlipY] = useState(false);
  const [zoom, setZoom] = useState(1);
  const [brightness, setBrightness] = useState(100);
  const [contrast, setContrast] = useState(100);
  const [saturation, setSaturation] = useState(100);
  const [showAdjust, setShowAdjust] = useState(false);
  const [crop, setCrop] = useState<CropRect>({ x: 0, y: 0, w: 1, h: 1 });
  const [estimatedBytes, setEstimatedBytes] = useState<number | null>(null);
  const [saving, setSaving] = useState(false);

  const stageRef = useRef<HTMLDivElement>(null);
  const previewCanvasRef = useRef<HTMLCanvasElement>(null);
  const dragRef = useRef<{
    mode: 'move' | 'se' | 'nw';
    startX: number;
    startY: number;
    origin: CropRect;
  } | null>(null);

  useEffect(() => {
    if (!file) {
      setImg(null);
      setLoadError(null);
      return;
    }
    let cancelled = false;
    const url = URL.createObjectURL(file);
    setLoadError(null);
    setRotation(0);
    setFlipX(false);
    setFlipY(false);
    setZoom(1);
    setBrightness(100);
    setContrast(100);
    setSaturation(100);
    setAspect(defaultAspect);
    setEstimatedBytes(null);
    setShowAdjust(false);

    loadImageElement(url)
      .then((loaded) => {
        if (cancelled) return;
        setImg(loaded);
        const target = ASPECT_OPTIONS.find((o) => o.id === defaultAspect)?.ratio ?? null;
        const natRatio = (loaded.naturalWidth || 1) / (loaded.naturalHeight || 1);
        setCrop(computeCenteredCrop(natRatio, target));
      })
      .catch(() => {
        if (!cancelled) setLoadError('Could not open this image.');
      })
      .finally(() => {
        URL.revokeObjectURL(url);
      });

    return () => {
      cancelled = true;
    };
  }, [file, defaultAspect]);

  const orientedRatio = useMemo(() => {
    if (!img) return 1;
    const rotated = rotation === 90 || rotation === 270;
    const w = rotated ? img.naturalHeight : img.naturalWidth;
    const h = rotated ? img.naturalWidth : img.naturalHeight;
    return Math.max(0.1, w / Math.max(1, h));
  }, [img, rotation]);

  const activeAspectRatio = useMemo(
    () => ASPECT_OPTIONS.find((o) => o.id === aspect)?.ratio ?? null,
    [aspect]
  );

  // Paint transformed preview canvas
  useEffect(() => {
    if (!img || !previewCanvasRef.current) return;
    const rendered = renderTransformedBaseCanvas(
      img,
      rotation,
      flipX,
      flipY,
      brightness,
      contrast,
      saturation,
      900
    );
    const dst = previewCanvasRef.current;
    dst.width = rendered.width;
    dst.height = rendered.height;
    const ctx = dst.getContext('2d');
    if (ctx) {
      ctx.clearRect(0, 0, dst.width, dst.height);
      ctx.drawImage(rendered, 0, 0);
    }
  }, [img, rotation, flipX, flipY, brightness, contrast, saturation]);

  // Debounced live optimized size estimate
  useEffect(() => {
    if (!img || !file) return;
    let cancelled = false;
    const timer = window.setTimeout(() => {
      renderEditedImageFile(
        img,
        file.name,
        { crop, rotation, flipX, flipY, brightness, contrast, saturation },
        MAX_IMAGE_BYTES,
        maxOutputDimension
      )
        .then((out) => {
          if (!cancelled) setEstimatedBytes(out.size);
        })
        .catch(() => {
          if (!cancelled) setEstimatedBytes(null);
        });
    }, 220);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [img, file, crop, rotation, flipX, flipY, brightness, contrast, saturation, maxOutputDimension]);

  const applyAspect = (nextAspect: CropAspectPreset) => {
    setAspect(nextAspect);
    setZoom(1);
    const target = ASPECT_OPTIONS.find((o) => o.id === nextAspect)?.ratio ?? null;
    setCrop(computeCenteredCrop(orientedRatio, target));
  };

  const applyZoom = (nextZoom: number) => {
    const z = Math.max(1, Math.min(3, nextZoom));
    setZoom(z);
    const base = computeCenteredCrop(orientedRatio, activeAspectRatio);
    const w = base.w / z;
    const h = base.h / z;
    const cx = crop.x + crop.w / 2;
    const cy = crop.y + crop.h / 2;
    setCrop(clampCrop({ x: cx - w / 2, y: cy - h / 2, w, h }));
  };

  const handleRotate = (delta: 90 | -90) => {
    const nextRot = (((rotation + delta) % 360) + 360) % 360 as 0 | 90 | 180 | 270;
    setRotation(nextRot);
    setZoom(1);
    if (img) {
      const isRot = nextRot === 90 || nextRot === 270;
      const w = isRot ? img.naturalHeight : img.naturalWidth;
      const h = isRot ? img.naturalWidth : img.naturalHeight;
      setCrop(computeCenteredCrop(w / Math.max(1, h), activeAspectRatio));
    }
  };

  const handleReset = () => {
    setRotation(0);
    setFlipX(false);
    setFlipY(false);
    setZoom(1);
    setBrightness(100);
    setContrast(100);
    setSaturation(100);
    setAspect(defaultAspect);
    if (img) {
      const target = ASPECT_OPTIONS.find((o) => o.id === defaultAspect)?.ratio ?? null;
      const natRatio = (img.naturalWidth || 1) / (img.naturalHeight || 1);
      setCrop(computeCenteredCrop(natRatio, target));
    }
  };

  const startDrag = (
    mode: 'move' | 'se' | 'nw',
    e: React.PointerEvent<HTMLDivElement>
  ) => {
    e.preventDefault();
    e.stopPropagation();
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    dragRef.current = {
      mode,
      startX: e.clientX,
      startY: e.clientY,
      origin: { ...crop },
    };
  };

  const onPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!dragRef.current || !stageRef.current) return;
    const rect = stageRef.current.getBoundingClientRect();
    if (!rect.width || !rect.height) return;
    const dx = (e.clientX - dragRef.current.startX) / rect.width;
    const dy = (e.clientY - dragRef.current.startY) / rect.height;
    const o = dragRef.current.origin;

    if (dragRef.current.mode === 'move') {
      setCrop(clampCrop({ ...o, x: o.x + dx, y: o.y + dy }));
      return;
    }

    if (dragRef.current.mode === 'se') {
      let nextW = Math.max(0.15, Math.min(1 - o.x, o.w + dx));
      let nextH = Math.max(0.15, Math.min(1 - o.y, o.h + dy));
      if (activeAspectRatio) {
        nextH = (nextW * orientedRatio) / activeAspectRatio;
        if (o.y + nextH > 1) {
          nextH = 1 - o.y;
          nextW = (nextH * activeAspectRatio) / orientedRatio;
        }
      }
      setCrop(clampCrop({ x: o.x, y: o.y, w: nextW, h: nextH }));
      return;
    }

    // Top-left resize handle
    let nextW = Math.max(0.15, Math.min(o.x + o.w, o.w - dx));
    let nextH = Math.max(0.15, Math.min(o.y + o.h, o.h - dy));
    if (activeAspectRatio) {
      nextH = (nextW * orientedRatio) / activeAspectRatio;
      if (o.y + o.h - nextH < 0) {
        nextH = o.y + o.h;
        nextW = (nextH * activeAspectRatio) / orientedRatio;
      }
    }
    setCrop(clampCrop({ x: o.x + o.w - nextW, y: o.y + o.h - nextH, w: nextW, h: nextH }));
  };

  const endDrag = () => {
    dragRef.current = null;
  };

  const handleSave = async () => {
    if (!img || !file) return;
    setSaving(true);
    try {
      const edited = await renderEditedImageFile(
        img,
        file.name,
        { crop, rotation, flipX, flipY, brightness, contrast, saturation },
        MAX_IMAGE_BYTES,
        maxOutputDimension
      );
      onConfirm(edited);
    } catch (err) {
      setLoadError(err instanceof Error ? err.message : 'Failed to save image.');
    } finally {
      setSaving(false);
    }
  };

  if (!file) return null;

  return (
    <div
      className="fixed inset-0 z-[120] bg-black/75 flex items-center justify-center p-2"
      role="dialog"
      aria-modal="true"
      aria-label={title}
    >
      <div className="w-full max-w-[520px] max-h-[94vh] overflow-y-auto rounded-[12px] bg-white dark:bg-[#181818] border border-slate-200 dark:border-white/15 shadow-2xl flex flex-col">
        {/* Header */}
        <div className="flex items-center justify-between gap-2 px-3 py-2 border-b border-slate-200 dark:border-white/10">
          <div className="min-w-0 flex items-center gap-2">
            <h3 className="text-[12px] sm:text-[13px] font-bold text-slate-900 dark:text-white truncate">
              {title}
            </h3>
            {queueTotal && queueTotal > 1 && queueIndex !== undefined && (
              <span className="px-1.5 py-0.5 rounded bg-slate-100 dark:bg-white/10 text-[11px] font-semibold text-slate-600 dark:text-[#D4D4D4] tabular-nums shrink-0">
                {queueIndex + 1}/{queueTotal}
              </span>
            )}
          </div>
          <button
            type="button"
            onClick={onCancel}
            aria-label="Close editor"
            className="w-7 h-7 rounded-full flex items-center justify-center text-slate-500 hover:bg-slate-100 dark:text-[#B3B3B3] dark:hover:bg-white/10 cursor-pointer shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Preview + interactive crop box */}
        <div className="bg-slate-950 p-2.5 flex flex-col items-center justify-center gap-2">
          {loadError && (
            <p className="text-[12px] text-red-400 text-center">{loadError}</p>
          )}
          <div
            ref={stageRef}
            onPointerMove={onPointerMove}
            onPointerUp={endDrag}
            onPointerCancel={endDrag}
            className="relative inline-block max-w-full max-h-[300px] sm:max-h-[340px] select-none touch-none overflow-hidden rounded-[6px]"
          >
            <canvas
              ref={previewCanvasRef}
              className="block max-w-full max-h-[300px] sm:max-h-[340px] w-auto h-auto"
            />
            {img && (
              <div
                onPointerDown={(e) => startDrag('move', e)}
                style={{
                  left: `${crop.x * 100}%`,
                  top: `${crop.y * 100}%`,
                  width: `${crop.w * 100}%`,
                  height: `${crop.h * 100}%`,
                  boxShadow: '0 0 0 9999px rgba(0, 0, 0, 0.52)',
                }}
                className="absolute border-2 border-[#00C853] cursor-move"
              >
                {/* Rule-of-thirds guides */}
                <span className="pointer-events-none absolute inset-y-0 left-1/3 border-l border-white/30" />
                <span className="pointer-events-none absolute inset-y-0 left-2/3 border-l border-white/30" />
                <span className="pointer-events-none absolute inset-x-0 top-1/3 border-t border-white/30" />
                <span className="pointer-events-none absolute inset-x-0 top-2/3 border-t border-white/30" />

                {/* Corner handles */}
                <div
                  onPointerDown={(e) => startDrag('nw', e)}
                  className="absolute -left-2 -top-2 w-4 h-4 rounded-full bg-[#00C853] border-2 border-white cursor-nwse-resize"
                />
                <div
                  onPointerDown={(e) => startDrag('se', e)}
                  className="absolute -right-2 -bottom-2 w-4 h-4 rounded-full bg-[#00C853] border-2 border-white cursor-nwse-resize"
                />
              </div>
            )}
          </div>

          {/* Live file size bar */}
          <div className="flex items-center justify-center gap-2 text-[11px] sm:text-[12px] text-white/90 tabular-nums">
            <span>{formatFileSize(file.size)}</span>
            <span>→</span>
            <span
              className={`font-bold ${
                estimatedBytes !== null && estimatedBytes <= MAX_IMAGE_BYTES
                  ? 'text-[#4ADE80]'
                  : 'text-amber-300'
              }`}
            >
              {estimatedBytes !== null ? formatFileSize(estimatedBytes) : 'Optimizing...'}
            </span>
            <span className="text-white/60">(max 1 MB)</span>
          </div>
        </div>

        {/* Controls */}
        <div className="p-2.5 space-y-2 text-[12px]">
          {/* Aspect ratio + Quick transform */}
          <div className="flex flex-wrap items-center justify-between gap-1.5">
            <div className="flex items-center gap-1">
              {ASPECT_OPTIONS.map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => applyAspect(opt.id)}
                  className={`h-[26px] px-2 rounded-[6px] text-[12px] font-semibold border cursor-pointer transition-colors ${
                    aspect === opt.id
                      ? 'bg-[#15803D] text-white border-[#15803D]'
                      : 'bg-slate-50 dark:bg-[#242424] text-slate-700 dark:text-[#D4D4D4] border-slate-200 dark:border-white/10 hover:bg-slate-100'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>

            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={() => handleRotate(-90)}
                aria-label="Rotate left"
                title="Rotate left"
                className="w-[26px] h-[26px] rounded-[6px] border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#242424] flex items-center justify-center text-slate-700 dark:text-white hover:bg-slate-100 cursor-pointer"
              >
                <RotateCcw className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={() => handleRotate(90)}
                aria-label="Rotate right"
                title="Rotate right"
                className="w-[26px] h-[26px] rounded-[6px] border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#242424] flex items-center justify-center text-slate-700 dark:text-white hover:bg-slate-100 cursor-pointer"
              >
                <RotateCw className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={() => setFlipX((v) => !v)}
                aria-label="Flip horizontal"
                title="Flip horizontal"
                className={`w-[26px] h-[26px] rounded-[6px] border flex items-center justify-center cursor-pointer ${
                  flipX
                    ? 'bg-[#E6F4EA] border-[#15803D] text-[#15803D]'
                    : 'border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#242424] text-slate-700 dark:text-white'
                }`}
              >
                <FlipHorizontal2 className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={() => setFlipY((v) => !v)}
                aria-label="Flip vertical"
                title="Flip vertical"
                className={`w-[26px] h-[26px] rounded-[6px] border flex items-center justify-center cursor-pointer ${
                  flipY
                    ? 'bg-[#E6F4EA] border-[#15803D] text-[#15803D]'
                    : 'border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#242424] text-slate-700 dark:text-white'
                }`}
              >
                <FlipVertical2 className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={() => setShowAdjust((v) => !v)}
                aria-label="Adjust image"
                title="Brightness & contrast"
                className={`h-[26px] px-2 rounded-[6px] border inline-flex items-center gap-1 text-[12px] font-semibold cursor-pointer ${
                  showAdjust
                    ? 'bg-[#E6F4EA] border-[#15803D] text-[#15803D]'
                    : 'border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#242424] text-slate-700 dark:text-white'
                }`}
              >
                <SlidersHorizontal className="w-3 h-3" />
                <span>Adjust</span>
              </button>
            </div>
          </div>

          {/* Zoom slider */}
          <label className="flex items-center gap-2 text-[12px] text-slate-600 dark:text-[#B3B3B3]">
            <span className="w-14 shrink-0 font-medium">Zoom</span>
            <input
              type="range"
              min={1}
              max={3}
              step={0.05}
              value={zoom}
              onChange={(e) => applyZoom(Number(e.target.value))}
              className="flex-1 accent-[#15803D]"
            />
            <span className="w-9 text-right tabular-nums">{zoom.toFixed(1)}×</span>
          </label>

          {/* Optional color/tone sliders */}
          {showAdjust && (
            <div className="space-y-1.5 pt-1 border-t border-slate-100 dark:border-white/10">
              <label className="flex items-center gap-2 text-[12px] text-slate-600 dark:text-[#B3B3B3]">
                <span className="w-16 shrink-0">Light</span>
                <input
                  type="range"
                  min={50}
                  max={150}
                  value={brightness}
                  onChange={(e) => setBrightness(Number(e.target.value))}
                  className="flex-1 accent-[#15803D]"
                />
                <span className="w-9 text-right tabular-nums">{brightness}%</span>
              </label>
              <label className="flex items-center gap-2 text-[12px] text-slate-600 dark:text-[#B3B3B3]">
                <span className="w-16 shrink-0">Contrast</span>
                <input
                  type="range"
                  min={50}
                  max={150}
                  value={contrast}
                  onChange={(e) => setContrast(Number(e.target.value))}
                  className="flex-1 accent-[#15803D]"
                />
                <span className="w-9 text-right tabular-nums">{contrast}%</span>
              </label>
              <label className="flex items-center gap-2 text-[12px] text-slate-600 dark:text-[#B3B3B3]">
                <span className="w-16 shrink-0">Color</span>
                <input
                  type="range"
                  min={0}
                  max={200}
                  value={saturation}
                  onChange={(e) => setSaturation(Number(e.target.value))}
                  className="flex-1 accent-[#15803D]"
                />
                <span className="w-9 text-right tabular-nums">{saturation}%</span>
              </label>
            </div>
          )}

          {/* Actions */}
          <div className="flex flex-wrap items-center justify-between gap-1.5 pt-2 border-t border-slate-200 dark:border-white/10">
            <button
              type="button"
              onClick={handleReset}
              className="h-[30px] px-2.5 rounded-[6px] border border-slate-200 dark:border-white/15 text-slate-600 dark:text-[#D4D4D4] text-[12px] font-semibold hover:bg-slate-50 dark:hover:bg-white/5 cursor-pointer"
            >
              Reset
            </button>
            <div className="flex items-center gap-1.5">
              {onSkip && (
                <button
                  type="button"
                  onClick={onSkip}
                  className="h-[30px] px-2.5 rounded-[6px] border border-slate-200 dark:border-white/15 text-slate-700 dark:text-white text-[12px] font-semibold hover:bg-slate-50 dark:hover:bg-white/5 cursor-pointer"
                >
                  Skip
                </button>
              )}
              <button
                type="button"
                onClick={onCancel}
                className="h-[30px] px-2.5 rounded-[6px] border border-slate-200 dark:border-white/15 text-slate-700 dark:text-white text-[12px] font-semibold hover:bg-slate-50 dark:hover:bg-white/5 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={saving || !img}
                onClick={() => void handleSave()}
                className="h-[30px] px-3 rounded-[6px] bg-[#15803D] hover:bg-[#166534] disabled:opacity-50 text-white text-[12px] font-bold inline-flex items-center gap-1 cursor-pointer"
              >
                <Check className="w-3.5 h-3.5" />
                <span>{saving ? 'Saving...' : 'Save & Upload'}</span>
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
