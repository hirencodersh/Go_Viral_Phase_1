import mongoose from "mongoose";
import dotenv from "dotenv";

// This script intentionally connects directly through Mongoose and performs
// aggregation reads only. It does not call connectDB(), which runs migrations.
dotenv.config();

const CREDIT_TYPES = ["fire", "watch15", "watch30"] as const;

interface ReconciliationRow {
  postId: mongoose.Types.ObjectId;
  storedTotal: number;
  calculatedTotal: number;
  invalidCreditRecords: number;
  mismatch: boolean;
}

const run = async (): Promise<void> => {
  const mongoUri = process.env.MONGO_URI?.trim();
  if (!mongoUri) throw new Error("MONGO_URI is missing from environment variables");

  await mongoose.connect(mongoUri, { serverSelectionTimeoutMS: 10_000 });
  const database = mongoose.connection.db;
  if (!database) throw new Error("MongoDB connection has no selected database");

  const posts = database.collection("posts");
  const credits = database.collection("engagementcredits");
  const rows = (await posts.aggregate<ReconciliationRow>([
    {
      $lookup: {
        from: credits.collectionName,
        let: { currentPostId: "$_id" },
        pipeline: [
          { $match: { $expr: { $eq: ["$postId", "$$currentPostId"] } } },
          {
            $group: {
              _id: null,
              calculatedTotal: {
                $sum: {
                  $cond: [
                    {
                      $and: [
                        { $in: ["$type", CREDIT_TYPES] },
                        { $eq: ["$value", 1] },
                        { $eq: [{ $type: "$createdAt" }, "date"] },
                      ],
                    },
                    "$value",
                    0,
                  ],
                },
              },
              invalidCreditRecords: {
                $sum: {
                  $cond: [
                    {
                      $and: [
                        { $in: ["$type", CREDIT_TYPES] },
                        { $eq: ["$value", 1] },
                        { $eq: [{ $type: "$createdAt" }, "date"] },
                      ],
                    },
                    0,
                    1,
                  ],
                },
              },
            },
          },
        ],
        as: "creditSummary",
      },
    },
    {
      $project: {
        _id: 0,
        postId: "$_id",
        storedTotal: { $ifNull: ["$engagementCredits", 0] },
        calculatedTotal: {
          $ifNull: [{ $arrayElemAt: ["$creditSummary.calculatedTotal", 0] }, 0],
        },
        invalidCreditRecords: {
          $ifNull: [{ $arrayElemAt: ["$creditSummary.invalidCreditRecords", 0] }, 0],
        },
      },
    },
    {
      $set: {
        mismatch: { $ne: ["$storedTotal", "$calculatedTotal"] },
      },
    },
    { $sort: { postId: 1 } },
  ]).toArray()) as ReconciliationRow[];

  console.log("postId | storedTotal | calculatedTotal | mismatch | invalidCreditRecords");
  for (const row of rows) {
    console.log(
      `${row.postId.toString()} | ${row.storedTotal} | ${row.calculatedTotal} | ${row.mismatch} | ${row.invalidCreditRecords}`
    );
  }
  const mismatchCount = rows.filter((row) => row.mismatch).length;
  const invalidCount = rows.reduce((sum, row) => sum + row.invalidCreditRecords, 0);
  console.log(`Checked ${rows.length} posts; ${mismatchCount} mismatches; ${invalidCount} invalid credit records.`);
  if (mismatchCount > 0 || invalidCount > 0) process.exitCode = 2;
};

run()
  .catch((error: unknown) => {
    console.error("Engagement Credit reconciliation failed:", error instanceof Error ? error.message : error);
    process.exitCode = 1;
  })
  .finally(async () => {
    if (mongoose.connection.readyState !== 0) await mongoose.disconnect();
  });
