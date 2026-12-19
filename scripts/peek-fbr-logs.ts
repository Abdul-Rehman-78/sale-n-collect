import { db } from "../src/lib/db";

async function main() {
  const logs = await db.fbrSubmissionLog.findMany({
    orderBy: { submittedAt: "desc" },
    take: 3,
  });
  for (const l of logs) {
    console.log("---", l.attemptNumber, l.httpStatus, l.submittedAt);
    console.log("REQUEST:", l.requestPayload?.slice(0, 2000));
    console.log("RESPONSE:", l.responsePayload);
  }
}

main().catch(console.error);
