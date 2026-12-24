# Video watch credit validation

Video playback qualification is signaled to `POST /api/posts/:postId/watch` by
an authenticated video player. The player sends `watching` immediately when
playback qualifies, every five seconds while it remains qualified, and
`stopped` when playback pauses, seeks, ends, moves below 50% visibility, leaves
the foreground tab, or changes away from 1x playback.

The request contains only the signal, the browser's current media position,
and playback rate. It cannot submit elapsed seconds, a milestone, a credit
value, or a post counter. The backend uses its own clock, compares media
position movement with server elapsed time, rejects non-1x or discontinuous
playback, permits at most a two second heartbeat delivery tolerance, and
credits at most five seconds per valid heartbeat. A missing heartbeat breaks
continuity. A paused session resumes its accumulated qualifying time only
within five seconds; longer pauses reset the temporary timer.

The backend checks that the post is an active video and that the viewer is not
its author. It awards `watch15` only when the video's stored duration is at
least 15 seconds, and `watch30` only when the duration is at least 30 seconds.
Watch state and any newly crossed `watch15` or `watch30` credit
records are written with session transactions. The existing unique
`userId + postId + type` credit index prevents repeat awards, while an atomic
post counter increment occurs only when a new credit record is inserted. The
per-user API rate limit is 24 signals per minute. Temporary watch states have a
one-hour TTL based on `lastSignalAt`.

Browser playback, foreground visibility, and intersection measurements are
client-observed facts; a server cannot independently inspect a user's screen
or prove that a browser is rendering a video. The server therefore treats
those signals as eligibility inputs, while independently controlling elapsed
time, media progression checks, milestones, ownership checks, duplicate
prevention, and all credit writes. This blocks ordinary seeking, fast-forward,
background playback, and duplicate requests, but it is not an attestation
against a deliberately scripted client.
