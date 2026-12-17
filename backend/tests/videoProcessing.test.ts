import { spawnSync } from "child_process";
import { existsSync, mkdtempSync, rmSync } from "fs";
import { tmpdir } from "os";
import path from "path";
import {
  buildVideoEncodeArgs,
  getVideoPosterTimestamp,
} from "../src/services/videoProcessing";

const sampleInput = {
  inputPath: "input.mp4",
  outputPath: "output.mp4",
  trimStart: 0.1,
  trimEnd: 0.15,
  includeAudio: true,
  encodingPreset: "veryfast",
};

describe("buildVideoEncodeArgs", () => {
  it("seeks on the input before -i and limits the output duration after -i", () => {
    const args = buildVideoEncodeArgs(sampleInput);
    const seekIndex = args.indexOf("-ss");
    const inputIndex = args.indexOf("-i");
    const durationIndex = args.indexOf("-t");

    expect(args[seekIndex + 1]).toBe("0.100");
    expect(durationIndex).toBeGreaterThan(inputIndex);
    expect(args[durationIndex + 1]).toBe("0.050");
    expect(seekIndex).toBeLessThan(inputIndex);
    expect(args[inputIndex + 1]).toBe("input.mp4");
    expect(args[args.length - 1]).toBe("output.mp4");
    expect(args).toEqual(expect.arrayContaining(["-map", "0:v:0", "-map", "0:a?", "-c:a", "aac"]));
    expect(args).toEqual(expect.arrayContaining(["-avoid_negative_ts", "make_zero"]));
  });

  it("drops audio when sound is disabled", () => {
    const args = buildVideoEncodeArgs({ ...sampleInput, includeAudio: false });
    expect(args).toContain("-an");
    expect(args).not.toContain("0:a?");
    expect(args).not.toContain("aac");
  });

  it("keeps trim times in milliseconds and validates the requested window", () => {
    const args = buildVideoEncodeArgs({
      ...sampleInput,
      trimStart: 1.2,
      trimEnd: 2.5,
    });
    expect(args[args.indexOf("-ss") + 1]).toBe("1.200");
    expect(args[args.indexOf("-t") + 1]).toBe("1.300");
  });
});

describe("getVideoPosterTimestamp", () => {
  it("returns a timestamp relative to the trimmed clip", () => {
    expect(getVideoPosterTimestamp(1.25, 1, 2)).toBeCloseTo(0.25);
    expect(getVideoPosterTimestamp(1, 1, 2)).toBe(0);
  });

  it("clamps cover frames inside very short clips", () => {
    expect(getVideoPosterTimestamp(0.1, 0.1, 0.05)).toBe(0);
    expect(getVideoPosterTimestamp(0.15, 0.1, 0.05)).toBe(0);
    expect(getVideoPosterTimestamp(5, 0, 0.6)).toBeCloseTo(0.55);
    expect(getVideoPosterTimestamp(0.2, 0.1, 0.6)).toBeCloseTo(0.1);
  });
});

const findBinary = (envName: string, fallbackPath: string, command: string) => {
  const configured = process.env[envName]?.trim();
  if (configured && existsSync(configured)) return configured;
  if (existsSync(fallbackPath)) return fallbackPath;
  const probe = spawnSync(command, ["-version"], { stdio: "ignore" });
  return probe.status === 0 ? command : null;
};

const ffmpegPath = findBinary(
  "FFMPEG_PATH",
  "C:\\ffmpeg-9.1-essentials_build\\bin\\ffmpeg.exe",
  "ffmpeg"
);
const ffprobePath = findBinary(
  "FFPROBE_PATH",
  "C:\\ffmpeg-9.1-essentials_build\\bin\\ffprobe.exe",
  "ffprobe"
);

const describeWithFfmpeg = ffmpegPath && ffprobePath ? describe : describe.skip;

interface ProbeResult {
  format?: { duration?: string };
  streams?: Array<{ codec_type?: string; nb_read_frames?: string }>;
}

const probeFile = (filePath: string): ProbeResult => {
  const result = spawnSync(
    ffprobePath!,
    [
      "-v",
      "error",
      "-count_frames",
      "-show_entries",
      "format=duration:stream=codec_type,nb_read_frames",
      "-of",
      "json",
      filePath,
    ],
    { encoding: "utf8" }
  );
  if (result.status !== 0) {
    throw new Error(`ffprobe failed: ${result.stderr}`);
  }
  return JSON.parse(result.stdout) as ProbeResult;
};

describeWithFfmpeg("trimmed video export with ffmpeg", () => {
  let workDir = "";
  let sourcePath = "";

  beforeAll(() => {
    jest.setTimeout(60_000);
    workDir = mkdtempSync(path.join(tmpdir(), "go-viral-trim-test-"));
    sourcePath = path.join(workDir, "source.mp4");
    const source = spawnSync(
      ffmpegPath!,
      [
        "-y",
        "-f",
        "lavfi",
        "-i",
        "testsrc=size=320x240:rate=30:duration=3",
        "-f",
        "lavfi",
        "-i",
        "sine=frequency=440:duration=3",
        "-shortest",
        "-c:v",
        "libx264",
        "-pix_fmt",
        "yuv420p",
        "-preset",
        "ultrafast",
        "-c:a",
        "aac",
        sourcePath,
      ],
      { encoding: "utf8" }
    );
    if (source.status !== 0) {
      throw new Error(`Could not create test video: ${source.stderr}`);
    }
  });

  afterAll(() => {
    if (workDir) rmSync(workDir, { recursive: true, force: true });
  });

  const runExport = (
    name: string,
    trimStart: number,
    trimEnd: number,
    includeAudio: boolean
  ) => {
    const outputPath = path.join(workDir, `${name}.mp4`);
    const args = buildVideoEncodeArgs({
      inputPath: sourcePath,
      outputPath,
      trimStart,
      trimEnd,
      includeAudio,
      encodingPreset: "ultrafast",
    });
    const result = spawnSync(ffmpegPath!, args, { encoding: "utf8" });
    if (result.status !== 0) {
      throw new Error(`ffmpeg export failed: ${result.stderr}`);
    }
    return { outputPath, ...probeFile(outputPath) };
  };

  it("exports only a ~0.05s clip for a 0.10s-0.15s trim instead of the full 3s source", () => {
    const shortClip = runExport("short", 0.1, 0.15, true);
    const duration = Number(shortClip.format?.duration);
    const videoStream = shortClip.streams?.find(
      (stream) => stream.codec_type === "video"
    );
    const audioStream = shortClip.streams?.find(
      (stream) => stream.codec_type === "audio"
    );
    const frames = Number(videoStream?.nb_read_frames);

    expect(Number.isFinite(duration)).toBe(true);
    expect(duration).toBeGreaterThan(0.02);
    expect(duration).toBeLessThan(0.5);
    expect(frames).toBeGreaterThanOrEqual(1);
    expect(frames).toBeLessThanOrEqual(4);
    expect(audioStream).toBeDefined();
  });

  it("omits audio when sound is disabled", () => {
    const mutedClip = runExport("muted", 0.1, 0.15, false);
    const duration = Number(mutedClip.format?.duration);
    const audioStream = mutedClip.streams?.find(
      (stream) => stream.codec_type === "audio"
    );
    expect(audioStream).toBeUndefined();
    expect(duration).toBeLessThan(0.5);
  });

  it("exports a longer 0.5s-2.0s trim at about 1.5s", () => {
    const longClip = runExport("long", 0.5, 2.0, true);
    const duration = Number(longClip.format?.duration);
    const videoStream = longClip.streams?.find(
      (stream) => stream.codec_type === "video"
    );
    const frames = Number(videoStream?.nb_read_frames);
    expect(duration).toBeGreaterThan(1.35);
    expect(duration).toBeLessThan(1.65);
    expect(frames).toBeGreaterThanOrEqual(40);
    expect(frames).toBeLessThanOrEqual(50);
  });
});
