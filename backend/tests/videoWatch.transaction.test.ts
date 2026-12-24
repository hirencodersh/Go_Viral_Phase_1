import mongoose, { Types } from "mongoose";
import { EngagementCredit } from "../src/models/EngagementCredit";
import { Post } from "../src/models/Post";
import { PostLike } from "../src/models/PostLike";
import { VideoWatchState } from "../src/models/VideoWatchState";
import { videoWatchService } from "../src/services/videoWatch.service";

jest.mock("../src/models/EngagementCredit", () => ({
  EngagementCredit: { create: jest.fn(), find: jest.fn() },
}));
jest.mock("../src/models/Post", () => ({
  Post: { findById: jest.fn(), updateOne: jest.fn() },
}));
jest.mock("../src/models/PostLike", () => ({
  PostLike: { countDocuments: jest.fn() },
}));
jest.mock("../src/models/VideoWatchState", () => ({
  VideoWatchState: {
    findOne: jest.fn(),
    create: jest.fn(),
    updateOne: jest.fn(),
  },
}));

const postId = "607f1f77bcf86cd799439012";
const userId = "507f1f77bcf86cd799439014";
const authorId = "507f1f77bcf86cd799439011";
const postRecord: {
  author: Types.ObjectId;
  mediaType: string;
  status: string;
  durationSeconds: number;
  engagementCredits: number;
} = {
  author: new Types.ObjectId(authorId),
  mediaType: "video",
  status: "active",
  durationSeconds: 60,
  engagementCredits: 0,
};
let watchRecord: Record<string, unknown> | null;
let creditRecords: Array<Record<string, unknown>>;

const withSession = (value: unknown) => ({ session: jest.fn().mockResolvedValue(value) });

describe("videoWatchService transactions", () => {
  beforeEach(() => {
    jest.useFakeTimers();
    jest.setSystemTime(new Date(Date.UTC(2026, 11, 24, 0, 0, 0)));
    watchRecord = null;
    creditRecords = [];
    postRecord.author = new Types.ObjectId(authorId);
    postRecord.mediaType = "video";
    postRecord.status = "active";
    postRecord.durationSeconds = 60;
    postRecord.engagementCredits = 0;

    jest.mocked(Post.findById).mockImplementation((() => ({
      select: (fields: string) => fields.includes("author")
        ? withSession(postRecord)
        : Promise.resolve({ engagementCredits: postRecord.engagementCredits }),
    })) as never);
    jest.mocked(Post.updateOne).mockImplementation((async (
      _filter: unknown,
      update: { $inc: { engagementCredits: number } }
    ) => {
      postRecord.engagementCredits += update.$inc.engagementCredits;
      return { matchedCount: 1 };
    }) as never);
    jest.mocked(VideoWatchState.findOne).mockReturnValue({
      session: jest.fn().mockImplementation(async () => watchRecord),
    } as never);
    jest.mocked(VideoWatchState.create).mockImplementation((async (
      records: Array<Record<string, unknown>>
    ) => {
      watchRecord = { _id: new Types.ObjectId(), ...records[0] };
      return [watchRecord];
    }) as never);
    jest.mocked(VideoWatchState.updateOne).mockImplementation((async (
      _filter: unknown,
      update: { $set: Record<string, unknown> }
    ) => {
      watchRecord = { ...watchRecord, ...update.$set };
      return { matchedCount: 1 };
    }) as never);
    jest.mocked(EngagementCredit.find).mockReturnValue({
      select: () => ({
        session: jest.fn().mockImplementation(async () => creditRecords),
      }),
    } as never);
    jest.mocked(EngagementCredit.create).mockImplementation((async (
      records: Array<Record<string, unknown>>
    ) => {
      creditRecords.push(...records);
      return records;
    }) as never);
    jest.mocked(PostLike.countDocuments).mockResolvedValue(0 as never);
    jest.spyOn(mongoose, "startSession").mockResolvedValue({
      withTransaction: jest.fn(async (callback: () => Promise<void>) => callback()),
      endSession: jest.fn().mockResolvedValue(undefined),
    } as never);
  });

  afterEach(() => {
    jest.useRealTimers();
    jest.restoreAllMocks();
  });

  it("awards watch15 and watch30 once, including after replay", async () => {
    const post = (playbackTime: number, signal: "watching" | "stopped" = "watching") =>
      videoWatchService.signal(postId, userId, {
        signal,
        playbackTime,
        playbackRate: 1,
      });

    await post(0);
    for (const second of [5, 10, 15, 20, 25, 30]) {
      jest.advanceTimersByTime(5_000);
      await post(second);
    }

    expect(creditRecords.map((credit) => credit.type)).toEqual(["watch15", "watch30"]);
    expect(postRecord.engagementCredits).toBe(2);

    await post(30, "stopped");
    jest.advanceTimersByTime(1_000);
    await post(0);
    jest.advanceTimersByTime(5_000);
    const replayResponse = await post(5);

    expect(creditRecords).toHaveLength(2);
    expect(postRecord.engagementCredits).toBe(2);
    expect(replayResponse.awardedCredits).toEqual(["watch15", "watch30"]);
  });

  it("does not award a milestone the video length does not support", async () => {
    postRecord.durationSeconds = 20;
    const post = (playbackTime: number) =>
      videoWatchService.signal(postId, userId, {
        signal: "watching",
        playbackTime,
        playbackRate: 1,
      });

    await post(0);
    for (const second of [5, 10, 15, 20, 25, 30]) {
      jest.advanceTimersByTime(5_000);
      await post(second);
    }

    expect(creditRecords.map((credit) => credit.type)).toEqual(["watch15"]);
    expect(postRecord.engagementCredits).toBe(1);
  });

  it("rejects a viewer's own video before writing state or credits", async () => {
    postRecord.author = new Types.ObjectId(userId);

    await expect(videoWatchService.signal(postId, userId, {
      signal: "watching",
      playbackTime: 0,
      playbackRate: 1,
    })).rejects.toMatchObject({ statusCode: 403 });

    expect(VideoWatchState.create).not.toHaveBeenCalled();
    expect(EngagementCredit.create).not.toHaveBeenCalled();
    expect(Post.updateOne).not.toHaveBeenCalled();
  });
});
