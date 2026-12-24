# Engagement Credit reconciliation

Run from `social-media-platform/backend` with a read-capable `MONGO_URI` in the
process environment:

```powershell
$env:MONGO_URI = "<read-capable MongoDB connection string>"
npm run credits:reconcile
```

The script reads every document in `posts`, including deleted posts, and
compares `engagementCredits` with the sum of records in `engagementcredits`
whose type is `fire`, `watch15`, or `watch30`, whose value is exactly `1`, and
whose `createdAt` is a BSON date. A malformed or otherwise invalid credit
record is excluded from the calculated total and counted in
`invalidCreditRecords`.

The script uses aggregation reads only. It does not call the application
database bootstrap (which runs migrations), create indexes, or update posts or
credits. Exit status is `0` when all totals match and no invalid credit records
are found, `2` when a mismatch or invalid credit record is found, and `1` for
connection or execution errors.

Example:

```text
postId | storedTotal | calculatedTotal | mismatch | invalidCreditRecords
607f1f77bcf86cd799439012 | 3 | 3 | false | 0
607f1f77bcf86cd799439013 | 5 | 4 | true | 0
Checked 2 posts; 1 mismatches; 0 invalid credit records.
```

For a mismatch, retain the report and inspect that post's credit records and
transaction logs. Any correction should be a separately reviewed migration
that records the post ID, old value, new value, source credit IDs, operator,
timestamp, and reason in an audit log. Do not run an unlogged counter update.
