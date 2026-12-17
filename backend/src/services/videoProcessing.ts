export interface VideoEncodeArgsInput {
  inputPath: string;
  outputPath: string;
  trimStart: number;
  trimEnd: number;
  includeAudio: boolean;
  encodingPreset: string;
}

/**
 * Build the ffmpeg arguments used to export a trimmed video.
 *
 * Input seeking (`-ss` before `-i`) is frame-accurate when transcoding and
 * avoids decoding the whole source from the beginning. The duration limit
 * (`-t`) must remain an output option, so it is placed after the input.
 */
export function buildVideoEncodeArgs(input: VideoEncodeArgsInput): string[] {
  const clipDuration = input.trimEnd - input.trimStart;
  return [
    "-y",
    "-ss",
    input.trimStart.toFixed(3),
    "-i",
    input.inputPath,
    "-t",
    clipDuration.toFixed(3),
    "-map",
    "0:v:0",
    ...(input.includeAudio ? ["-map", "0:a?"] : []),
    "-map_metadata",
    "-1",
    "-map_chapters",
    "-1",
    "-filter_threads",
    "2",
    "-vf",
    "scale='min(1080,iw)':-2,fps=30",
    "-c:v",
    "libx264",
    "-threads",
    "2",
    "-preset",
    input.encodingPreset,
    "-crf",
    "23",
    "-pix_fmt",
    "yuv420p",
    ...(input.includeAudio ? ["-c:a", "aac", "-b:a", "128k"] : ["-an"]),
    "-movflags",
    "+faststart",
    "-avoid_negative_ts",
    "make_zero",
    input.outputPath,
  ];
}

/**
 * Pick a seek position inside the processed clip for frame extraction.
 * Short clips must stay inside the available output frames.
 */
export function getVideoPosterTimestamp(
  coverTime: number,
  trimStart: number,
  clipDuration: number
): number {
  const latestFrameTime = Math.max(0, clipDuration - 0.05);
  return Math.min(Math.max(0, coverTime - trimStart), latestFrameTime);
}
