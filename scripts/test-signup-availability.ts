/**
 * Local verification for signup duplicate checks.
 * Usage: node --env-file=.env.local ./node_modules/tsx/dist/cli.mjs scripts/test-signup-availability.ts
 */
import { findSignupAvailabilityIssues } from "../src/lib/signup-availability";

async function main() {
  const cases = [
    {
      label: "duplicate email (seed admin)",
      input: { email: "ayesha@noortraders.pk", ntn: "9999999-9", strn: "" },
      expectField: "email" as const,
    },
    {
      label: "duplicate NTN (seed company)",
      input: { email: "new-user@example.com", ntn: "1234567-8", strn: "" },
      expectField: "ntn" as const,
    },
    {
      label: "duplicate NTN without dash",
      input: { email: "another@example.com", ntn: "12345678", strn: "" },
      expectField: "ntn" as const,
    },
    {
      label: "fresh signup details",
      input: { email: `fresh-${Date.now()}@example.com`, ntn: "8888888-8", strn: "" },
      expectField: null,
    },
  ];

  let failed = 0;
  for (const test of cases) {
    const issues = await findSignupAvailabilityIssues(test.input);
    const field = issues[0]?.field ?? null;
    const ok = test.expectField ? field === test.expectField : issues.length === 0;
    console.log(`${ok ? "PASS" : "FAIL"} ${test.label}`);
    if (!ok) {
      failed += 1;
      console.log("  expected:", test.expectField ?? "no issues");
      console.log("  got:", issues);
    }
  }

  if (failed) {
    process.exit(1);
  }

  console.log("\nAll signup availability checks passed.");
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
