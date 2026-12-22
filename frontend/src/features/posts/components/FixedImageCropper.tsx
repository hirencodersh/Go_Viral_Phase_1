import { useEffect, useRef, useState, type PointerEvent, type SyntheticEvent } from "react";
import type { Area } from "react-easy-crop";

interface Props {
  image: string;
  aspect: number;
  initialArea?: Area | null;
  disabled?: boolean;
  onCropComplete: (area: Area, userInitiated?: boolean) => void;
}

interface Selection {
  x: number;
  y: number;
  width: number;
  height: number;
}

interface DragState {
  pointerId: number;
  mode: "move" | "resize";
  startX: number;
  startY: number;
  selection: Selection;
}

const clamp = (value: number, min: number, max: number) =>
  Math.min(max, Math.max(min, value));

export function FixedImageCropper({ image, aspect, initialArea, disabled = false, onCropComplete }: Props) {
  const stageRef = useRef<HTMLDivElement>(null);
  const dragRef = useRef<DragState | null>(null);
  const onCropCompleteRef = useRef(onCropComplete);
  const [dimensions, setDimensions] = useState<{ width: number; height: number } | null>(null);
  const [selection, setSelection] = useState<Selection | null>(null);
  onCropCompleteRef.current = onCropComplete;

  useEffect(() => {
    setDimensions(null);
    setSelection(null);
  }, [image]);

  useEffect(() => {
    if (!dimensions) return;
    const { width, height } = dimensions;
    const imageAspect = width / height;
    if (initialArea && Math.abs(initialArea.width / initialArea.height - aspect) < 0.02) {
      const restored = {
        x: initialArea.x / width,
        y: initialArea.y / height,
        width: initialArea.width / width,
        height: initialArea.height / height,
      };
      setSelection(restored);
      onCropCompleteRef.current(initialArea);
      return;
    }
    const selectionWidth = Math.min(0.8, (0.8 * aspect) / imageAspect);
    const next = {
      x: (1 - selectionWidth) / 2,
      y: 0.1,
      width: selectionWidth,
      height: (selectionWidth * imageAspect) / aspect,
    };
    setSelection(next);
    onCropCompleteRef.current({
      x: next.x * width,
      y: next.y * height,
      width: next.width * width,
      height: next.height * height,
    });
  }, [aspect, dimensions, initialArea?.x, initialArea?.y, initialArea?.width, initialArea?.height]);

  const handleImageLoad = (event: SyntheticEvent<HTMLImageElement>) => {
    const width = event.currentTarget.naturalWidth;
    const height = event.currentTarget.naturalHeight;
    setDimensions({ width, height });
  };

  const beginDrag = (event: PointerEvent<HTMLElement>, mode: DragState["mode"]) => {
    if (disabled || !selection) return;
    event.preventDefault();
    event.stopPropagation();
    event.currentTarget.setPointerCapture(event.pointerId);
    dragRef.current = {
      pointerId: event.pointerId,
      mode,
      startX: event.clientX,
      startY: event.clientY,
      selection,
    };
  };

  const updateDrag = (event: PointerEvent<HTMLDivElement>) => {
    const drag = dragRef.current;
    const stage = stageRef.current;
    if (!drag || drag.pointerId !== event.pointerId || !stage || !dimensions) return;
    const bounds = stage.getBoundingClientRect();
    const deltaX = (event.clientX - drag.startX) / bounds.width;
    const deltaY = (event.clientY - drag.startY) / bounds.height;
    let next: Selection;
    if (drag.mode === "move") {
      next = {
        ...drag.selection,
        x: clamp(drag.selection.x + deltaX, 0, 1 - drag.selection.width),
        y: clamp(drag.selection.y + deltaY, 0, 1 - drag.selection.height),
      };
    } else {
      const imageAspect = dimensions.width / dimensions.height;
      const aspectScale = Math.max(deltaX, deltaY * aspect / imageAspect);
      const width = clamp(drag.selection.width + aspectScale, 0.12, Math.min(1 - drag.selection.x, (1 - drag.selection.y) * aspect / imageAspect));
      next = { ...drag.selection, width, height: width * imageAspect / aspect };
    }
    setSelection(next);
    onCropComplete({
      x: next.x * dimensions.width,
      y: next.y * dimensions.height,
      width: next.width * dimensions.width,
      height: next.height * dimensions.height,
    }, true);
  };

  const endDrag = (event: PointerEvent<HTMLDivElement>) => {
    if (dragRef.current?.pointerId === event.pointerId) dragRef.current = null;
  };

  const handleWheel = (event: WheelEvent) => {
    event.preventDefault();
    if (disabled || !selection || !dimensions) return;
    const imageAspect = dimensions.width / dimensions.height;
    const centerX = selection.x + selection.width / 2;
    const centerY = selection.y + selection.height / 2;
    const maxWidth = Math.min(
      2 * centerX,
      2 * (1 - centerX),
      2 * centerY * aspect / imageAspect,
      2 * (1 - centerY) * aspect / imageAspect
    );
    const width = clamp(selection.width * (event.deltaY < 0 ? 1.08 : 1 / 1.08), 0.12, maxWidth);
    const next = {
      x: centerX - width / 2,
      y: centerY - (width * imageAspect / aspect) / 2,
      width,
      height: width * imageAspect / aspect,
    };
    setSelection(next);
    onCropComplete({
      x: next.x * dimensions.width,
      y: next.y * dimensions.height,
      width: next.width * dimensions.width,
      height: next.height * dimensions.height,
    }, true);
  };

  useEffect(() => {
    const stage = stageRef.current;
    if (!stage) return;
    stage.addEventListener("wheel", handleWheel, { passive: false });
    return () => stage.removeEventListener("wheel", handleWheel);
  }, [disabled, selection, dimensions, aspect]);

  return (
    <div
      ref={stageRef}
      className="fixed-image-crop-stage"
      style={dimensions ? { aspectRatio: `${dimensions.width} / ${dimensions.height}` } : undefined}
      aria-label="Image with movable and resizable crop selection. Scroll over the image to zoom the crop."
    >
      <img src={image} alt="Crop preview" onLoad={handleImageLoad} draggable={false} />
      {selection && (
        <div
          className={`fixed-image-crop-selection${disabled ? " disabled" : ""}`}
          style={{ left: `${selection.x * 100}%`, top: `${selection.y * 100}%`, width: `${selection.width * 100}%`, height: `${selection.height * 100}%` }}
          onPointerDown={(event) => beginDrag(event, "move")}
          onPointerMove={updateDrag}
          onPointerUp={endDrag}
          onPointerCancel={endDrag}
          role="group"
          aria-label="Crop selection; drag to move"
        >
          <span
            className="fixed-image-crop-resize"
            onPointerDown={(event) => beginDrag(event, "resize")}
            aria-label="Resize crop selection"
            role="button"
            tabIndex={disabled ? -1 : 0}
          />
        </div>
      )}
    </div>
  );
}
