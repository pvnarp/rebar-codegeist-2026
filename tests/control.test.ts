import { describe, expect, it } from "vitest";
import { firedOn, TRIGGERS } from "./fired-on";

describe("how the rule pack reads controls and clauses", () => {
  it.each([
    [
      "client-amount-tampering",
      "We don't validate the amount, but malformed JSON is rejected.",
      "The app sends the refund amount.",
    ],
    [
      "public-endpoint-rate-limit",
      "The endpoint has no throttling, so bad requests are rejected by validation.",
      "The public API serves the app.",
    ],
    [
      "inbound-callback-spoofing",
      "Requests without a signature are not rejected.",
      "The provider calls our callback endpoint.",
    ],
    [
      "inbound-callback-spoofing",
      "Signature verification is not implemented.",
      "The provider calls our callback endpoint.",
    ],
    [
      "admin-action-audit",
      "Changes are not recorded in an audit log.",
      "Staff can edit orders from the admin screen.",
    ],
  ])(
    "%s fires when a rejection elsewhere doesn't state the control: %s",
    (id, ...texts) => {
      expect(firedOn(...texts)).toEqual([id]);
    },
  );

  it.each([
    [
      "The amount is checked against the original order.",
      "The app sends the refund amount.",
    ],
    [
      "We reject requests without a valid signature.",
      "The provider calls our callback endpoint.",
    ],
  ])("is suppressed by a control in other word orders: %s", (...texts) => {
    expect(firedOn(...texts)).toEqual([]);
  });

  it.each([
    [
      "inbound-callback-spoofing",
      "We don't reject requests without a signature.",
    ],
    [
      "inbound-callback-spoofing",
      "Requests without a signature are never rejected.",
    ],
    ["inbound-callback-spoofing", "Signature verification isn't implemented."],
    ["inbound-callback-spoofing", "Signature checks have not been built."],
    [
      "inbound-callback-spoofing",
      "Requests without a signature are accepted and malformed bodies are rejected.",
    ],
    ["client-amount-tampering", "The amount is not checked against the order."],
    ["client-amount-tampering", "The total isn't verified by the server."],
    ["client-amount-tampering", "We check the item but not the amount."],
    ["public-endpoint-rate-limit", "We plan to add rate limiting later."],
  ])("%s fires when the control is negated or planned: %s", (id, control) => {
    const trigger = {
      "inbound-callback-spoofing": "The provider calls our callback endpoint.",
      "client-amount-tampering": "The app sends the refund amount.",
      "public-endpoint-rate-limit": "The public API serves the app.",
    }[id];
    expect(firedOn(control, trigger ?? "")).toEqual([id]);
  });

  it.each([
    "Requests that don't carry a signature are rejected.",
    "Every webhook carries an HMAC signature that is never shared.",
  ])("is suppressed by a callback control stated this way: %s", (control) => {
    expect(
      firedOn(control, "The provider calls our callback endpoint."),
    ).toEqual([]);
  });

  it.each([
    "We store card numbers; they are encrypted with KMS.",
    "We store card numbers, but only in tokenized form.",
    "We save passwords, but hashed with bcrypt.",
  ])("does not flag storage a later clause makes safe: %s", (sentence) => {
    expect(firedOn(sentence)).toEqual([]);
  });

  it("fires on admins in the plural", () => {
    expect(
      firedOn("Admins can change a user's email address from the console."),
    ).toEqual(["admin-action-audit"]);
  });

  it("flags card storage stated after a safe clause", () => {
    expect(
      firedOn(
        "We never log passwords, but we store card numbers in the orders table.",
      ),
    ).toEqual(["sensitive-data-at-rest"]);
  });

  it.each([
    ["public-endpoint-rate-limit", "Rate limiting: not yet"],
    ["inbound-callback-spoofing", "Signature verification: not implemented"],
    [
      "inbound-callback-spoofing",
      "Webhook signatures, for now, aren't verified.",
    ],
    ["client-amount-tampering", "We validate the amount, but only in the app."],
    [
      "inbound-callback-spoofing",
      "Signature mismatches are logged but not rejected.",
    ],
    [
      "inbound-callback-spoofing",
      "Neither the signature nor the timestamp is checked.",
    ],
    ["client-amount-tampering", "Nothing verifies the amount on the server."],
    [
      "public-endpoint-rate-limit",
      "Rate limiting is out of scope for this release.",
    ],
    [
      "inbound-callback-spoofing",
      "Signature verification is disabled in production.",
    ],
    ["public-endpoint-rate-limit", "We should add rate limiting."],
    ["public-endpoint-rate-limit", "Open question: do we need rate limiting?"],
    ["public-endpoint-rate-limit", "Rate limiting hasn't been approved yet."],
    [
      "inbound-callback-spoofing",
      "The HMAC key isn't shared with the provider yet.",
    ],
    ["inbound-callback-spoofing", "Unsigned callbacks are no longer rejected."],
    ["inbound-callback-spoofing", "The provider sends unsigned callbacks."],
  ])("%s fires when the control is absent or unsettled: %s", (id, control) => {
    expect(firedOn(control, TRIGGERS[id] ?? "")).toEqual([id]);
  });

  it.each(["We never process unsigned callbacks."])(
    "is suppressed by a callback control stated as: %s",
    (control) => {
      expect(
        firedOn(control, TRIGGERS["inbound-callback-spoofing"] ?? ""),
      ).toEqual([]);
    },
  );

  it.each([
    "We store card numbers in the orders table, but passwords are hashed with bcrypt.",
    "We log full card numbers; passwords are hashed.",
  ])("flags card storage when only other data is protected: %s", (sentence) => {
    expect(firedOn(sentence)).toEqual(["sensitive-data-at-rest"]);
  });
  it.each([
    ["public-endpoint-rate-limit", "Rate limiting: No"],
    ["admin-action-audit", "Audit log: No"],
    ["inbound-callback-spoofing", "Webhook signature verification: No"],
    ["public-endpoint-rate-limit", "Rate limiting: Missing"],
    ["public-endpoint-rate-limit", "Rate limiting is planned for phase 2."],
    [
      "public-endpoint-rate-limit",
      "Rate limiting will be added in a future release.",
    ],
    ["public-endpoint-rate-limit", "We will add rate limiting before launch."],
    ["admin-action-audit", "Audit logging is on the roadmap."],
    ["public-endpoint-rate-limit", "Rate limiting is pending."],
    ["public-endpoint-rate-limit", "Rate limiting is turned off."],
    [
      "public-endpoint-rate-limit",
      "It's unclear whether rate limiting applies.",
    ],
    [
      "client-amount-tampering",
      "The app validates the amount before sending it.",
    ],
    ["client-amount-tampering", "The amount is validated on the client."],
  ])("%s fires on a table row, plan or client check: %s", (id, control) => {
    expect(firedOn(control, TRIGGERS[id] ?? "")).toEqual([id]);
  });

  it.each([
    [
      "client-amount-tampering",
      "The server checks the amount against the original charge, so a refund can never exceed it.",
    ],
    [
      "client-amount-tampering",
      "The amount is checked on the server, not in the app.",
    ],
    [
      "public-endpoint-rate-limit",
      "The API is rate limited per account, so one customer can't starve the others.",
    ],
  ])("%s is suppressed despite a result clause: %s", (id, control) => {
    expect(firedOn(control, TRIGGERS[id] ?? "")).toEqual([]);
  });

  it("is suppressed by a second approver and no self-approval", () => {
    expect(
      firedOn(
        "A second approver is required, and requesters can never approve their own refunds.",
        "Any agent can approve a refund, including one they created.",
      ),
    ).toEqual([]);
  });

  it("does not flag card storage when the stored value is encrypted", () => {
    expect(
      firedOn("We store card numbers, but the stored value is encrypted."),
    ).toEqual([]);
  });
  it.each([
    "We store full card numbers, but the audit logs are hashed.",
    "We keep full card details in the orders table; saved sessions are encrypted.",
  ])("flags card storage when another thing is protected: %s", (sentence) => {
    expect(firedOn(sentence)).toEqual(["sensitive-data-at-rest"]);
  });

  it.each([
    [
      "public-endpoint-rate-limit",
      "Quotas are enforced per plan, with rate limiting per account.",
    ],
    [
      "public-endpoint-rate-limit",
      "Pending refunds are rate limited per account.",
    ],
    [
      "client-amount-tampering",
      "Refunds in progress are checked against the original charge amount.",
    ],
    ["client-amount-tampering", "The amount is checked on the app server."],
    [
      "client-amount-tampering",
      "The amount is checked in the app's middleware on the server.",
    ],
    [
      "public-endpoint-rate-limit",
      "Requests are throttled, so the future load is safe.",
    ],
  ])("%s is suppressed by a control with a status word: %s", (id, control) => {
    expect(firedOn(control, TRIGGERS[id] ?? "")).toEqual([]);
  });
});
