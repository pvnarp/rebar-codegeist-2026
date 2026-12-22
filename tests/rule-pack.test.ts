import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { adfToBlocks, type AdfNode } from "../src/page/adf-text";
import { applyRules } from "../src/draft/rule-pack";
import { RULES } from "../src/draft/rules";
import { toSentences } from "../src/page/sentences";

/** Runs the pack on some sentences and returns the rule ids that fired. */
function firedOn(...texts: string[]): string[] {
  return applyRules(toSentences(texts)).map(({ id }) => id);
}

describe("rule pack", () => {
  it.each([
    [
      "inbound-callback-spoofing",
      "The provider calls our /orders/callback endpoint when done.",
    ],
    [
      "public-endpoint-rate-limit",
      "The Orders API is public, so the app calls the endpoint directly.",
    ],
    [
      "client-amount-tampering",
      "The app calls POST /orders with the item and the price.",
    ],
    [
      "admin-action-audit",
      "Staff can delete any account from the admin screen.",
    ],
    [
      "self-approval",
      "Any manager can approve an expense, including one they created.",
    ],
    [
      "sensitive-data-at-rest",
      "We keep the full card details on the order record.",
    ],
  ])("%s fires on a matching sentence", (id, sentence) => {
    expect(firedOn(sentence)).toEqual([id]);
  });

  it.each([
    [
      "Every webhook carries an HMAC signature.",
      "The partner sends a webhook when the order ships.",
    ],
    ["Each caller has a rate limit.", "The public API serves the app."],
    [
      "The server checks the amount against the original charge.",
      "The app sends the refund amount.",
    ],
    [
      "Every admin action writes an audit record.",
      "Staff can edit orders from the admin screen.",
    ],
    [
      "Separation of duties applies to refunds.",
      "Any agent can approve a refund.",
    ],
  ])("is suppressed when the page describes the control: %s", (...texts) => {
    expect(firedOn(...texts)).toEqual([]);
  });

  it.each([
    [
      "public-endpoint-rate-limit",
      "There is no rate limit today.",
      "The public API serves the app.",
    ],
    [
      "admin-action-audit",
      "Admin actions are not audited.",
      "Staff can edit orders from the admin screen.",
    ],
    [
      "client-amount-tampering",
      "The service does not check the amount against the charge.",
      "The app sends the refund amount.",
    ],
  ])(
    "%s still fires when the page says the control is missing",
    (id, ...texts) => {
      expect(firedOn(...texts)).toEqual([id]);
    },
  );

  it.each([
    [
      "inbound-callback-spoofing",
      "Requests without a valid signature are rejected.",
    ],
    [
      "inbound-callback-spoofing",
      "Webhooks with a missing or bad HMAC are dropped.",
    ],
    ["inbound-callback-spoofing", "Unsigned callbacks are never processed."],
    [
      "public-endpoint-rate-limit",
      "The public API is rate limited and never accepts more than 100 calls a minute.",
    ],
    [
      "public-endpoint-rate-limit",
      "Throttling applies to every caller, with no exceptions.",
    ],
    ["admin-action-audit", "Audit records can't be edited or deleted."],
    [
      "client-amount-tampering",
      "The service never trusts the amount: it checks the amount against the original charge.",
    ],
    ["self-approval", "No one can approve their own request."],
  ])(
    "%s is suppressed by a control stated with a negative word: %s",
    (id, control) => {
      const trigger = {
        "inbound-callback-spoofing":
          "The provider calls our callback endpoint.",
        "public-endpoint-rate-limit": "The public API serves the app.",
        "admin-action-audit": "Staff can edit orders from the admin screen.",
        "client-amount-tampering": "The app sends the refund amount.",
        "self-approval":
          "Any agent can approve a refund, including one they created.",
      }[id];
      expect(firedOn(control, trigger ?? "")).toEqual([]);
    },
  );

  it.each([
    ["Rate limits are missing.", "The public API serves the app."],
    ["Callbacks are not signed.", "The provider calls our callback endpoint."],
  ])("still fires when a control is negated after it: %s", (...texts) => {
    expect(firedOn(...texts)).toHaveLength(1);
  });

  it.each([
    [
      "client-amount-tampering",
      "The refund amount comes from the request body.",
    ],
    [
      "admin-action-audit",
      "Administrators can delete user accounts from the admin console.",
    ],
  ])("%s fires on: %s", (id, sentence) => {
    expect(firedOn(sentence)).toEqual([id]);
  });

  it.each([
    "Users log in with their email and password.",
    "Users log into the portal with a password.",
    "The dashboard shows the total number of requests per day.",
    "Engineers debug in the browser console and update the config.",
  ])("does not fire on ordinary design text: %s", (sentence) => {
    expect(firedOn(sentence)).toEqual([]);
  });

  it("flags full card storage even when another clause says no", () => {
    expect(
      firedOn(
        "Refund records store full card numbers and no one reviews access.",
      ),
    ).toEqual(["sensitive-data-at-rest"]);
  });

  it.each([
    "We store only a tokenized card number.",
    "We don't keep passwords anywhere.",
    "No card numbers are stored.",
    "Card numbers are never written to disk or logged.",
    "We never store full card details.",
    "The record keeps the last four digits of the card number.",
  ])("does not flag safe card storage: %s", (sentence) => {
    expect(firedOn(sentence)).toEqual([]);
  });

  it("does not treat a signed-in check as a signed callback", () => {
    expect(
      firedOn(
        "It checks that the customer is signed in.",
        "The provider calls our callback endpoint.",
      ),
    ).toEqual(["inbound-callback-spoofing"]);
  });

  it("does not flag approval without a self-approval hint", () => {
    expect(
      firedOn(
        "Refunds over $200 wait for approval.",
        "Do partial refunds need their own approval limit?",
      ),
    ).toEqual([]);
  });

  it("cites at most three sentences per threat", () => {
    const threats = applyRules(
      toSentences(
        Array.from({ length: 5 }, (_, i) => `Webhook ${i + 1} arrives.`),
      ),
    );
    expect(threats).toHaveLength(1);
    expect(threats[0]?.source).toEqual(["s1", "s2", "s3"]);
  });

  it("orders threats by severity, most severe first", () => {
    const threats = applyRules(
      toSentences([
        "Staff can delete accounts from the admin screen.",
        "The public API serves the app.",
      ]),
    );
    expect(threats.map(({ severity }) => severity)).toEqual(["High", "Medium"]);
  });

  describe("general rules", () => {
    it.each([
      [
        "secrets-in-config-or-logs",
        "The payment API key is hardcoded in the config file.",
      ],
      [
        "secrets-in-config-or-logs",
        "The worker logs the bearer token on every request.",
      ],
      [
        "internal-call-no-auth",
        "The billing service calls the internal API to update balances.",
      ],
      [
        "file-upload-unchecked",
        "Customers upload a photo of the damaged item.",
      ],
      [
        "user-url-fetch",
        "Users paste an image URL and the server downloads it for the preview.",
      ],
      ["token-no-expiry", "API tokens never expire."],
      ["data-no-retention", "We keep every chat transcript forever."],
      ["data-no-retention", "There is no retention policy for raw events."],
      ["shared-admin-account", "All admins share one login."],
      [
        "service-traffic-unencrypted",
        "Services talk to each other over plain HTTP on the private network.",
      ],
    ])("%s fires on: %s", (id, sentence) => {
      expect(firedOn(sentence)).toEqual([id]);
    });

    it.each([
      "Engineers update the config when a feature ships.",
      "Passwords are never logged.",
      "We do not put API keys in the repo.",
      "The team owns several internal tools.",
      "Users download their invoices as PDF files.",
      "The page links to the help center.",
      "Sessions expire after 30 minutes.",
      "Refund records are kept for seven years for finance.",
      "Admins can view the shared dashboard.",
      "Admins never share accounts.",
      "The services are deployed every week.",
    ])("does not fire on: %s", (sentence) => {
      expect(firedOn(sentence)).toEqual([]);
    });

    it.each([
      [
        "Secrets are loaded from a vault at start-up.",
        "The API key is in the config file.",
      ],
      [
        "Every internal call carries a signed service token.",
        "The billing service calls the internal API.",
      ],
      [
        "Uploads are limited to 5 MB and to JPEG and PNG file types.",
        "Customers upload a photo of the damaged item.",
      ],
      [
        "The fetcher blocks private and internal addresses.",
        "Users paste an image URL and the server downloads it.",
      ],
      ["API keys are rotated every 90 days.", "API keys never expire."],
      [
        "Transcripts are deleted after 90 days.",
        "We keep every chat transcript forever.",
      ],
      [
        "Every admin has a named account through single sign-on.",
        "All admins share one login.",
      ],
      [
        "All service-to-service calls use mutual TLS.",
        "Services talk to each other on the private network.",
      ],
    ])("stays quiet when the page states the control: %s", (...texts) => {
      expect(firedOn(...texts)).toEqual([]);
    });

    it.each([
      [
        "internal-call-no-auth",
        "Internal calls need no authentication.",
        "The billing service calls the internal API.",
      ],
      [
        "service-traffic-unencrypted",
        "Traffic is not encrypted today.",
        "Services talk to each other on the private network.",
      ],
      [
        "file-upload-unchecked",
        "There is no size limit yet.",
        "Customers upload a photo of the damaged item.",
      ],
    ])(
      "%s still fires when the page says the control is missing",
      (id, ...texts) => {
        expect(firedOn(...texts)).toEqual([id]);
      },
    );

    it("keeps quiet on a meeting-notes page", () => {
      expect(
        firedOn(
          "Attendees: Priya, Sam and Lee.",
          "Sam shared the slides from the planning session.",
          "We agreed to move the launch to March.",
          "Lee will send the notes and the links to the team.",
          "Next meeting is on Tuesday.",
        ),
      ).toEqual([]);
    });

    it("keeps the six existing titles word for word", () => {
      const titles = new Map(RULES.map(({ id, title }) => [id, title]));
      expect([
        titles.get("inbound-callback-spoofing"),
        titles.get("public-endpoint-rate-limit"),
        titles.get("client-amount-tampering"),
        titles.get("admin-action-audit"),
        titles.get("self-approval"),
        titles.get("sensitive-data-at-rest"),
      ]).toEqual([
        "Inbound callback can be spoofed",
        "Public endpoint has no rate limit",
        "Amount sent by the client is trusted",
        "Admin actions leave no audit record",
        "People can approve their own requests",
        "Stored records expose sensitive data in full",
      ]);
    });
  });

  it("gives every rule complete threat text", () => {
    for (const rule of RULES) {
      expect(rule.attackStory.length).toBeGreaterThan(0);
      expect(rule.acceptanceCriteria.length).toBeGreaterThan(0);
      expect(rule.when.length).toBeGreaterThan(0);
    }
    expect(new Set(RULES.map(({ id }) => id)).size).toBe(RULES.length);
  });
});

describe("admin-action-audit needs a named screen or console", () => {
  const sample = (path: string): ReturnType<typeof toSentences> =>
    toSentences(
      adfToBlocks(
        JSON.parse(
          readFileSync(new URL(`../${path}`, import.meta.url), "utf8"),
        ) as AdfNode,
      ),
    );

  it("does not fire on the KEP-277 sample, which names no admin screen", () => {
    const threats = applyRules(sample("docs/evidence/sample-kep-277.adf.json"));
    expect(threats.map(({ id }) => id)).not.toContain("admin-action-audit");
    expect(threats.map(({ part }) => part)).not.toContain("Admin screen");
  });

  it.each([
    "Admins can change a user's email address.",
    "Administrators can delete user accounts.",
    "Cluster administrators should provide instructions for how to disable container creation.",
  ])("keeps quiet when no screen is named: %s", (sentence) => {
    expect(firedOn(sentence)).toEqual([]);
  });

  it("names the part as the page does", () => {
    const sso = applyRules(sample("docs/evidence/sample-sso.adf.json")).find(
      ({ id }) => id === "admin-action-audit",
    );
    expect(sso?.part).toBe("Users screen");
    const refunds = applyRules(sample("samples/refunds-service.adf.json")).find(
      ({ id }) => id === "admin-action-audit",
    );
    expect(refunds?.part).toBe("Admin screen");
  });
});

describe("part names caught from the page", () => {
  const partOn = (sentence: string): string | undefined =>
    applyRules(toSentences([sentence])).find(
      ({ id }) => id === "admin-action-audit",
    )?.part;

  it("drops a leading preposition from the part name", () => {
    expect(partOn("Admins can delete accounts on screen.")).toBe("Screen");
  });

  it.each([
    ["Staff can delete any account from the admin screen.", "Admin screen"],
    ["Admins can delete accounts from the Users screen.", "Users screen"],
  ])("keeps a real name: %s", (sentence, part) => {
    expect(partOn(sentence)).toBe(part);
  });

  it("skips a sentence that names nothing but prepositions and articles", () => {
    const [admin] = RULES.filter(({ id }) => id === "admin-action-audit");
    if (admin === undefined) {
      throw new Error("admin-action-audit is missing");
    }
    const rule = { ...admin, partFrom: /\b(on the|the users)\b/i };
    const threats = applyRules(
      toSentences([
        "Admins can delete accounts on the admin screen.",
        "Admins can delete accounts from the Users screen.",
      ]),
      [rule],
    );
    expect(threats.map(({ part }) => part)).toEqual(["Users"]);
    expect(threats[0]?.source).toEqual(["s2"]);
  });
});
