import {
  advanceWatchState,
  getUnawardedWatchCredits,
  type VideoWatchSignal,
  type WatchStateValues,
} from "../src/services/videoWatch.service";

const secondsAfter = (seconds: number) => new Date(Date.UTC(2026, 11, 24, 0, 0, seconds));
const watching = (playbackTime: number): VideoWatchSignal => ({
  signal: "watching",
  playbackTime,
  playbackRate: 1,
});
const stopped = (playbackTime: number): VideoWatchSignal => ({
  signal: "stopped",
  playbackTime,
  playbackRate: 1,
});

const addContinuousSeconds = (
  state: WatchStateValues,
  fromSecond: number,
  totalSeconds: number
) => {
  let next = state;
  for (let second = 5; second <= totalSeconds; second += 5) {
    next = advanceWatchState(
      next,
      watching(fromSecond + second),
      secondsAfter(fromSecond + second)
    );
  }
  return next;
};

describe("server-authoritative video watch timing", () => {
  it("keeps 10 seconds when the viewer returns after 3 seconds and adds another 10", () => {
    let state: WatchStateValues = {
      qualifyingSeconds: 0,
      lastSignalAt: secondsAfter(0),
      pausedAt: null,
      lastPlaybackTime: 0,
    };
    state = advanceWatchState(state, watching(5), secondsAfter(5));
    state = advanceWatchState(state, watching(10), secondsAfter(10));
    state = advanceWatchState(state, stopped(10), secondsAfter(10));
    state = advanceWatchState(state, watching(10), secondsAfter(13));
    state = advanceWatchState(state, watching(15), secondsAfter(18));
    state = advanceWatchState(state, watching(20), secondsAfter(23));

    expect(state.qualifyingSeconds).toBe(20);
    expect(state.pausedAt).toBeNull();
  });

  it("resets accumulated time when the viewer returns after 8 seconds away", () => {
    let state: WatchStateValues = {
      qualifyingSeconds: 0,
      lastSignalAt: secondsAfter(0),
      pausedAt: null,
      lastPlaybackTime: 0,
    };
    state = advanceWatchState(state, watching(5), secondsAfter(5));
    state = advanceWatchState(state, watching(10), secondsAfter(10));
    state = advanceWatchState(state, stopped(10), secondsAfter(10));
    state = advanceWatchState(state, watching(10), secondsAfter(18));

    expect(state.qualifyingSeconds).toBe(0);
    expect(state.pausedAt).toBeNull();
  });

  it("does not add time for replay after the 30 second timer was reached", () => {
    let state: WatchStateValues = {
      qualifyingSeconds: 0,
      lastSignalAt: secondsAfter(0),
      pausedAt: null,
      lastPlaybackTime: 0,
    };
    state = addContinuousSeconds(state, 0, 30);
    expect(state.qualifyingSeconds).toBe(30);

    state = advanceWatchState(state, stopped(30), secondsAfter(30));
    state = advanceWatchState(state, watching(0), secondsAfter(31));
    state = advanceWatchState(state, watching(5), secondsAfter(36));

    expect(state.qualifyingSeconds).toBe(35);
    expect(getUnawardedWatchCredits(state.qualifyingSeconds, ["watch15", "watch30"], 30))
      .toEqual([]);
  });

  it("awards each milestone only once as the shared timer crosses 15 and 30", () => {
    expect(getUnawardedWatchCredits(14.999, [], 30)).toEqual([]);
    expect(getUnawardedWatchCredits(15, [], 30)).toEqual(["watch15"]);
    expect(getUnawardedWatchCredits(30, ["watch15"], 30)).toEqual(["watch30"]);
    expect(getUnawardedWatchCredits(35, ["watch15", "watch30"], 30)).toEqual([]);
  });

  it("only awards milestones supported by the video's duration", () => {
    expect(getUnawardedWatchCredits(30, [], 14.99)).toEqual([]);
    expect(getUnawardedWatchCredits(30, [], 15)).toEqual(["watch15"]);
    expect(getUnawardedWatchCredits(30, [], 29.99)).toEqual(["watch15"]);
    expect(getUnawardedWatchCredits(30, [], 30)).toEqual(["watch15", "watch30"]);
  });

  it("does not count a fast-forwarded interval or playback above 1x", () => {
    const state: WatchStateValues = {
      qualifyingSeconds: 10,
      lastSignalAt: secondsAfter(10),
      pausedAt: null,
      lastPlaybackTime: 10,
    };

    const fastForwarded = advanceWatchState(
      state,
      watching(20),
      secondsAfter(15)
    );
    expect(fastForwarded.qualifyingSeconds).toBe(10);
    expect(fastForwarded.pausedAt).toEqual(secondsAfter(15));

    const fastRate = advanceWatchState(
      state,
      { signal: "stopped", playbackTime: 15, playbackRate: 2 },
      secondsAfter(15)
    );
    expect(fastRate.qualifyingSeconds).toBe(10);
    expect(fastRate.pausedAt).toEqual(secondsAfter(15));

    const watchAtFastRate = advanceWatchState(
      state,
      { signal: "watching", playbackTime: 15, playbackRate: 2 },
      secondsAfter(15)
    );
    expect(watchAtFastRate.qualifyingSeconds).toBe(10);
    expect(watchAtFastRate.pausedAt).toEqual(secondsAfter(15));
  });

  it("treats a missing heartbeat as away and resets after five seconds", () => {
    const state: WatchStateValues = {
      qualifyingSeconds: 10,
      lastSignalAt: secondsAfter(10),
      pausedAt: null,
      lastPlaybackTime: 10,
    };
    const returnedTooLate = advanceWatchState(
      state,
      watching(23),
      secondsAfter(23)
    );

    expect(returnedTooLate.qualifyingSeconds).toBe(0);
    expect(returnedTooLate.pausedAt).toBeNull();
  });

  it("resets when a delayed heartbeat shows playback stopped for more than five seconds", () => {
    const state: WatchStateValues = {
      qualifyingSeconds: 10,
      lastSignalAt: secondsAfter(10),
      pausedAt: null,
      lastPlaybackTime: 10,
    };
    const paused = advanceWatchState(
      state,
      watching(10),
      secondsAfter(16)
    );

    expect(paused.qualifyingSeconds).toBe(0);
    expect(paused.pausedAt).toEqual(secondsAfter(16));
  });
});
