import { z } from "zod";

export const videoWatchSignalSchema = z.object({
  signal: z.enum(["watching", "stopped"]),
  playbackTime: z.number().finite().min(0).max(86_400),
  playbackRate: z.number().finite().min(0).max(16),
}).strict();
