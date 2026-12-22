interface Props {
  aspectRatio?: number;
}

export function PostMediaProcessing({ aspectRatio }: Props) {
  return (
    <div
      className="post-media-processing"
      role="status"
      aria-live="polite"
      style={aspectRatio && Number.isFinite(aspectRatio) ? { aspectRatio } : undefined}
    >
      <span className="post-media-processing-spinner" aria-hidden="true" />
      <span>Applying video edits…</span>
    </div>
  );
}
