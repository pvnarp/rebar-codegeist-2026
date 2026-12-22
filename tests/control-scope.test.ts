import { describe, expect, it } from "vitest";
import { firedOn, TRIGGERS } from "./fired-on";

describe("how the rule pack reads plans, client checks and modifiers", () => {
  it.each([
    ["inbound-callback-spoofing", "Webhook signatures are planned."],
    ["public-endpoint-rate-limit", "Rate limiting is planned."],
    ["admin-action-audit", "Audit logging is planned."],
    ["public-endpoint-rate-limit", "Rate limiting: pending."],
    ["public-endpoint-rate-limit", "Rate limiting is a future enhancement."],
    ["public-endpoint-rate-limit", "We plan rate limiting per account."],
    [
      "inbound-callback-spoofing",
      "Every callback is signed with HMAC, which we plan to add next sprint.",
    ],
    [
      "admin-action-audit",
      "Audit logs are written for every admin action, which is planned for Q3.",
    ],
    [
      "client-amount-tampering",
      "Amounts are validated on the client's device before submit.",
    ],
    [
      "client-amount-tampering",
      "The price is checked in the app's checkout screen.",
    ],
    ["client-amount-tampering", "The total is validated in the UI layer."],
  ])("%s fires on a planned or client-side control: %s", (id, control) => {
    expect(firedOn(control, TRIGGERS[id] ?? "")).toEqual([id]);
  });

  it.each([
    "We store passwords, but salted and hashed with bcrypt.",
    "We store passwords; each one is hashed with argon2.",
  ])("does not flag hashed passwords: %s", (sentence) => {
    expect(firedOn(sentence)).toEqual([]);
  });

  it("flags card storage when only the logs are hashed", () => {
    expect(firedOn("We store full card numbers, but logs are hashed.")).toEqual(
      ["sensitive-data-at-rest"],
    );
  });

  it.each([
    [
      "public-endpoint-rate-limit",
      "Each pricing plan has its own rate limit, enforced by the gateway.",
    ],
    [
      "public-endpoint-rate-limit",
      "Rate limits depend on the customer's plan.",
    ],
    [
      "public-endpoint-rate-limit",
      "Enterprise plans get higher rate limits at the gateway.",
    ],
    [
      "admin-action-audit",
      "Pending approvals and every admin action are written to the audit log.",
    ],
    [
      "admin-action-audit",
      "The audit log records every admin action, which an auditor can review later.",
    ],
  ])(
    "%s accepts a settled control that mentions plans or pending: %s",
    (id, control) => {
      expect(firedOn(control, TRIGGERS[id] ?? "")).toEqual([]);
    },
  );

  it.each([
    "We store full card numbers, but each log line is hashed.",
    "We store full card numbers, but database backups encrypted nightly.",
  ])(
    "flags card storage when the safeguard covers something else: %s",
    (sentence) => {
      expect(firedOn(sentence)).toEqual(["sensitive-data-at-rest"]);
    },
  );
});
