import { readFileSync } from "node:fs";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { EDIT_ONLY, HIDDEN_STORY, stateOf } from "../src/api/macro-context";
import { textHash } from "../src/draft/text-hash";
import { recordReview } from "../src/api/record-review";
import type { MacroResponse, ReviewedThreat } from "../src/api/types";
import {
  SECTION_TITLE,
  adfToBlocks,
  isReviewSection,
  type AdfNode,
} from "../src/page/adf-text";
import { readAccess, readLocation, readPage } from "../src/page/read-page";
import {
  STORY_LINK_TEXT,
  reviewSection,
  withReviewSection,
} from "../src/page/review-section";
import { toSentences } from "../src/page/sentences";

const requestConfluence = vi.hoisted(() => vi.fn());
const asUser = vi.hoisted(() => vi.fn());
const asApp = vi.hoisted(() => vi.fn());

vi.mock("@forge/api", (): object => ({
  asUser,
  asApp,
  route: (parts: TemplateStringsArray, ...values: unknown[]): string =>
    parts.reduce((path, part, i) => path + String(values[i - 1]) + part),
}));
vi.mock("../src/page/read-page", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../src/page/read-page")>()),
  readAccess: vi.fn(),
  readPage: vi.fn(),
  readLocation: vi.fn(),
}));
vi.mock("../src/api/macro-context", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../src/api/macro-context")>()),
  stateOf: vi.fn(),
}));

const context = {
  accountId: "acct-1",
  extension: { content: { id: "524289", type: "page" } },
};
const NOW = new Date("2026-12-09T15:30:00Z");
const SITE = "https://example.atlassian.net";
/** Stands in for a node a test expected and didn't find. */
const NONE: AdfNode = { type: "missing" };

const threat = (
  id: string,
  status: ReviewedThreat["review"]["status"],
  extra: Partial<ReviewedThreat> = {},
): ReviewedThreat => ({
  id,
  part: "Refunds API",
  stride: "T",
  title: `Threat ${id}`,
  attackStory: ["Step one"],
  likelihood: { level: "medium", why: "Because" },
  impact: { level: "high", why: "Because" },
  severity: "High",
  source: ["s1"],
  mitigation: "Fix it",
  acceptanceCriteria: ["It is fixed"],
  origin: "rule",
  quotes: ["The page says so."],
  review: {
    status,
    dismissReason: status === "dismissed" ? "already_handled" : null,
    reviewedBy: "acct-2",
    reviewedAt: "2026-12-08T10:00:00.000Z",
  },
  current: true,
  story: null,
  ...extra,
});

const story = {
  id: "10001",
  key: "SBX-1",
  status: "new" as const,
  statusName: "To Do",
};

const stateWith = (threats: ReviewedThreat[] | null): MacroResponse => ({
  ok: true,
  state: {
    draft:
      threats === null
        ? null
        : { pageTitle: "Design", pageVersion: 4, notes: [], threats },
    sentences: [],
    ai: null,
    model: null,
    secondLook: null,
    jira: null,
    canEdit: true,
  },
});

const design: AdfNode = {
  type: "paragraph",
  content: [{ type: "text", text: "The partner sends a webhook." }],
};
const macro: AdfNode = { type: "extension", attrs: { extensionKey: "rebar" } };
const heading = (text: string): AdfNode => ({
  type: "heading",
  attrs: { level: 2 },
  content: [{ type: "text", text }],
});
const APPSEC_TEXT = "AppSec signed off on the token rotation design.";
/** A sign-off panel a person wrote, under the same heading Rebar uses. */
const appSecPanel: AdfNode = {
  type: "panel",
  attrs: { panelType: "info" },
  content: [
    heading("Security review"),
    { type: "paragraph", content: [{ type: "text", text: APPSEC_TEXT }] },
  ],
};
const pageWith = (...content: AdfNode[]): object => ({
  title: "Design",
  version: 4,
  doc: { type: "doc", version: 1, content },
});

const reply = (status: number): object => ({
  ok: status >= 200 && status < 300,
  status,
  json: () => Promise.resolve({}),
  text: () => Promise.resolve(""),
});

/** The body of each PUT Rebar sent. */
const puts = (): { path: string; body: Record<string, unknown> }[] =>
  requestConfluence.mock.calls.map(([path, init]) => ({
    path: path as string,
    body: JSON.parse((init as { body: string }).body) as Record<
      string,
      unknown
    >,
  }));

const docOf = (body: Record<string, unknown>): AdfNode =>
  JSON.parse((body.body as { value: string }).value) as AdfNode;

/** All text of a node, in order, with mention ids as @id. */
const textOf = (node: AdfNode): string =>
  node.type === "text"
    ? (node.text ?? "")
    : node.type === "mention"
      ? `@${String(node.attrs?.id)}`
      : (node.content ?? [])
          .map(textOf)
          .join(node.type === "paragraph" ? "" : " ");

beforeEach(() => {
  vi.resetAllMocks();
  vi.spyOn(console, "error").mockImplementation(() => undefined);
  asUser.mockReturnValue({ requestConfluence });
  asApp.mockReturnValue({ requestConfluence: vi.fn() });
  vi.mocked(readAccess).mockResolvedValue({ canEdit: true });
  vi.mocked(readLocation).mockResolvedValue({
    title: "Design",
    url: `${SITE}/wiki/spaces/ENG/pages/524289/Design`,
  });
  vi.mocked(readPage).mockResolvedValue(
    pageWith(macro, design) as Awaited<ReturnType<typeof readPage>>,
  );
  vi.mocked(stateOf).mockResolvedValue(
    stateWith([
      threat("a", "accepted", { story }),
      threat("b", "edited"),
      threat("c", "dismissed"),
      threat("d", "draft"),
    ]),
  );
  requestConfluence.mockResolvedValue(reply(200));
});

describe("recordReview", () => {
  it("appends a Security review section with the date, reviewer, accepted risks with story links, and dismissed risks with reasons", async () => {
    const response = await recordReview(context, NOW);

    expect(response).toMatchObject({ ok: true });
    expect(response.ok && response.notice).toMatch(/Recorded/);
    const [put] = puts();
    expect(put?.path).toBe("/wiki/api/v2/pages/524289");
    expect(put?.body).toMatchObject({
      id: "524289",
      status: "current",
      title: "Design",
      version: { number: 5 },
      body: { representation: "atlas_doc_format" },
    });
    const doc = docOf(put?.body ?? {});
    // The page is kept as it was, and the section goes at the end.
    expect(doc.content?.slice(0, 2)).toEqual([macro, design]);
    const section = doc.content?.[2] ?? NONE;
    expect(isReviewSection(section)).toBe(true);
    const text = textOf(section);
    expect(text).toContain(SECTION_TITLE);
    expect(text).toContain("Dec 9, 2026");
    expect(text).toContain("@acct-1");
    expect(text).toContain("Threat a (High): Story in Jira");
    expect(JSON.stringify(section)).not.toContain("SBX-1");
    expect(text).toContain("Threat b (High): no story yet");
    expect(text).toContain("Threat c: already handled");
    expect(text).not.toContain("Threat d");
    expect(JSON.stringify(section)).toContain(
      `"href":"${SITE}/issues/?jql=${encodeURIComponent("id = 10001")}"`,
    );
  });

  it("replaces the section on a second record instead of adding another", async () => {
    const old = reviewSection({
      at: new Date("2026-12-01T00:00:00Z"),
      reviewer: "acct-9",
      threats: [threat("z", "dismissed")],
      siteUrl: SITE,
    });
    const after: AdfNode = {
      type: "paragraph",
      content: [{ type: "text", text: "Notes after." }],
    };
    vi.mocked(readPage).mockResolvedValue(
      pageWith(design, old, after, old) as Awaited<ReturnType<typeof readPage>>,
    );

    await recordReview(context, NOW);

    const doc = docOf(puts()[0]?.body ?? {});
    const sections = (doc.content ?? []).filter(isReviewSection);
    expect(sections).toHaveLength(1);
    expect(doc.content?.[0]).toEqual(design);
    expect(isReviewSection(doc.content?.[1] ?? NONE)).toBe(true);
    expect(doc.content?.[2]).toEqual(after);
    expect(doc.content).toHaveLength(3);
    const text = textOf(sections[0] ?? NONE);
    expect(text).toContain("@acct-1");
    expect(text).not.toContain("Threat z");
  });

  it("writes as the person who pressed the button, never as the app", async () => {
    await recordReview(context, NOW);

    expect(asUser).toHaveBeenCalled();
    expect(asApp).not.toHaveBeenCalled();
    expect(requestConfluence).toHaveBeenCalledWith(
      "/wiki/api/v2/pages/524289",
      expect.objectContaining({ method: "PUT" }),
    );
  });

  it("refuses people who can't edit the page, and writes nothing", async () => {
    vi.mocked(readAccess).mockResolvedValue({ canEdit: false });

    await expect(recordReview(context, NOW)).resolves.toEqual({
      ok: false,
      message: EDIT_ONLY,
    });
    expect(requestConfluence).not.toHaveBeenCalled();
  });

  it("asks for a draft and a decision first", async () => {
    vi.mocked(stateOf).mockResolvedValue(stateWith(null));
    await expect(recordReview(context, NOW)).resolves.toMatchObject({
      ok: false,
      message: expect.stringMatching(/Draft/) as unknown,
    });
    vi.mocked(stateOf).mockResolvedValue(stateWith([threat("d", "draft")]));
    await expect(recordReview(context, NOW)).resolves.toMatchObject({
      ok: false,
      message: expect.stringMatching(/Accept or dismiss/) as unknown,
    });
    expect(requestConfluence).not.toHaveBeenCalled();
  });

  it("reads the page again and retries once on a conflict", async () => {
    requestConfluence
      .mockResolvedValueOnce(reply(409))
      .mockResolvedValueOnce(reply(200));
    vi.mocked(readPage)
      .mockResolvedValueOnce(
        pageWith(design) as Awaited<ReturnType<typeof readPage>>,
      )
      .mockResolvedValueOnce({
        ...(pageWith(design) as Awaited<ReturnType<typeof readPage>>),
        version: 6,
      });

    await expect(recordReview(context, NOW)).resolves.toMatchObject({
      ok: true,
    });
    expect(puts().map(({ body }) => body.version)).toEqual([
      { number: 5, message: expect.any(String) as unknown },
      { number: 7, message: expect.any(String) as unknown },
    ]);
  });

  it("says so when Confluence won't publish after the retry", async () => {
    requestConfluence.mockResolvedValue(reply(409));

    await expect(recordReview(context, NOW)).resolves.toMatchObject({
      ok: false,
      message: expect.stringMatching(/wouldn't publish/) as unknown,
    });
    expect(requestConfluence).toHaveBeenCalledTimes(2);
  });

  it("passes on a plain message when Confluence refuses the edit", async () => {
    requestConfluence.mockResolvedValue(reply(403));

    await expect(recordReview(context, NOW)).resolves.toMatchObject({
      ok: false,
      message: expect.stringMatching(/can't edit this page/) as unknown,
    });
  });
});

describe("reviewSection", () => {
  it("links a story the reviewer can't browse by its id, with no key", () => {
    const section = reviewSection({
      at: NOW,
      reviewer: "acct-1",
      threats: [
        threat("a", "accepted", { story: { ...story, key: HIDDEN_STORY } }),
      ],
      siteUrl: SITE,
    });
    expect(textOf(section)).toContain(`Threat a (High): ${STORY_LINK_TEXT}`);
    expect(JSON.stringify(section)).toContain(
      `"href":"${SITE}/issues/?jql=${encodeURIComponent("id = 10001")}"`,
    );
  });

  it("keeps threat text as plain text, so it can't add a link", () => {
    const section = reviewSection({
      at: NOW,
      reviewer: "acct-1",
      threats: [threat("a", "dismissed", { title: "See https://evil.test" })],
      siteUrl: SITE,
    });
    expect(textOf(section)).toContain("See https://evil.test");
    expect(JSON.stringify(section)).not.toContain('"link"');
  });

  it("is left out of the page text, so recording never changes the threat model's input", () => {
    const doc: AdfNode = { type: "doc", content: [design] };
    const section = reviewSection({
      at: NOW,
      reviewer: "acct-1",
      threats: [threat("a", "accepted", { story }), threat("c", "dismissed")],
      siteUrl: SITE,
    });
    expect(adfToBlocks(withReviewSection(doc, section))).toEqual(
      adfToBlocks(doc),
    );
  });

  it("only takes a panel with Rebar's lozenge as the section, never one by its heading alone", () => {
    expect(isReviewSection(appSecPanel)).toBe(false);
    expect(
      isReviewSection(
        reviewSection({
          at: NOW,
          reviewer: "acct-1",
          threats: [],
          siteUrl: SITE,
        }),
      ),
    ).toBe(true);
    expect(isReviewSection(heading("Security review"))).toBe(false);
  });
});

describe("a page with its own Security review panel", () => {
  const ownSection = (at: string, reviewer: string): AdfNode =>
    reviewSection({
      at: new Date(at),
      reviewer,
      threats: [threat("a", "accepted", { story })],
      siteUrl: SITE,
    });

  it("keeps the person's panel untouched and adds Rebar's section beside it", async () => {
    vi.mocked(readPage).mockResolvedValue(
      pageWith(design, appSecPanel) as Awaited<ReturnType<typeof readPage>>,
    );

    await recordReview(context, NOW);

    const doc = docOf(puts()[0]?.body ?? {});
    expect(doc.content).toHaveLength(3);
    expect(doc.content?.[0]).toEqual(design);
    expect(doc.content?.[1]).toEqual(appSecPanel);
    expect(isReviewSection(doc.content?.[2] ?? NONE)).toBe(true);
  });

  it("replaces only Rebar's section on a second record", async () => {
    vi.mocked(readPage).mockResolvedValue(
      pageWith(
        appSecPanel,
        design,
        ownSection("2026-12-01T00:00:00Z", "acct-9"),
      ) as Awaited<ReturnType<typeof readPage>>,
    );

    await recordReview(context, NOW);

    const doc = docOf(puts()[0]?.body ?? {});
    expect(doc.content).toHaveLength(3);
    expect(doc.content?.[0]).toEqual(appSecPanel);
    expect(doc.content?.[1]).toEqual(design);
    const rebar = doc.content?.[2] ?? NONE;
    expect(isReviewSection(rebar)).toBe(true);
    expect(textOf(rebar)).toContain("@acct-1");
    expect(textOf(rebar)).not.toContain("@acct-9");
  });

  it("still counts the person's panel text as page text for the threat model", () => {
    const blocks = adfToBlocks({ type: "doc", content: [design, appSecPanel] });
    expect(blocks).toContain(APPSEC_TEXT);
  });

  it("leaves Rebar's own section out of the page text, so the hash is unchanged", () => {
    // The same sentences and hash a draft and the page-updated trigger use.
    const hashOf = (doc: AdfNode): string =>
      textHash({
        pageTitle: "Design",
        sentences: toSentences(adfToBlocks(doc)),
      });
    const before: AdfNode = { type: "doc", content: [design, appSecPanel] };
    const after = withReviewSection(
      before,
      ownSection("2026-12-09T00:00:00Z", "acct-1"),
    );
    expect(after.content).toHaveLength(3);
    expect(hashOf(after)).toBe(hashOf(before));
  });
});

describe("story keys in the section", () => {
  it("never writes a key, even for a recorder who can browse the project", async () => {
    // stateOf hides only keys the recorder can't browse; this one is shown.
    await recordReview(context, NOW);

    const doc = docOf(puts()[0]?.body ?? {});
    const section = doc.content?.[2] ?? NONE;
    expect(textOf(section)).toContain(`Threat a (High): ${STORY_LINK_TEXT}`);
    expect(JSON.stringify(section)).not.toContain(story.key);
    expect(JSON.stringify(section)).toContain(
      `"href":"${SITE}/issues/?jql=${encodeURIComponent("id = 10001")}"`,
    );
  });

  it("names the story without a link when the site address is unknown", () => {
    const section = reviewSection({
      at: NOW,
      reviewer: "acct-1",
      threats: [threat("a", "accepted", { story })],
      siteUrl: null,
    });
    expect(textOf(section)).toContain(`Threat a (High): ${STORY_LINK_TEXT}`);
    expect(JSON.stringify(section)).not.toContain(story.key);
    expect(JSON.stringify(section)).not.toContain('"link"');
  });
});

describe("risks the latest draft no longer finds", () => {
  it("are left out of the section", () => {
    const section = reviewSection({
      at: NOW,
      reviewer: "acct-1",
      threats: [
        threat("a", "accepted", { story }),
        threat("old1", "accepted", { current: false, story }),
        threat("old2", "dismissed", { current: false }),
      ],
      siteUrl: SITE,
    });
    const text = textOf(section);
    expect(text).toContain("Threat a (High)");
    expect(text).not.toContain("Threat old1");
    expect(text).not.toContain("Threat old2");
    expect(text).toContain("Accepted risks (1)");
    expect(text).toContain("Dismissed risks (0)");
  });

  it("don't count as decided, so a review with only those writes nothing", async () => {
    vi.mocked(stateOf).mockResolvedValue(
      stateWith([
        threat("d", "draft"),
        threat("old1", "accepted", { current: false, story }),
        threat("old2", "dismissed", { current: false }),
      ]),
    );

    await expect(recordReview(context, NOW)).resolves.toMatchObject({
      ok: false,
      message: expect.stringMatching(/Accept or dismiss/) as unknown,
    });
    expect(requestConfluence).not.toHaveBeenCalled();
  });
});

describe("a section Rebar wrote before the lozenge", () => {
  const plain = (text: string): AdfNode => ({ type: "text", text });
  const bold = (text: string): AdfNode =>
    ({ type: "text", text, marks: [{ type: "strong" }] }) as AdfNode;
  const para = (...content: AdfNode[]): AdfNode => ({
    type: "paragraph",
    content,
  });
  const item = (...content: AdfNode[]): AdfNode => ({
    type: "listItem",
    content: [para(...content)],
  });
  /** The exact shape commit 466aca0's reviewSection produced. */
  const legacy = (
    recordedLine = "Recorded on 2026-12-08 (UTC) by ",
  ): AdfNode => ({
    type: "panel",
    attrs: { panelType: "note" },
    content: [
      heading("Security review"),
      para(
        plain(recordedLine),
        { type: "mention", attrs: { id: "acct-9" } },
        plain(". Recording again from the Rebar macro replaces this section."),
      ),
      para(bold("Accepted risks (2)")),
      {
        type: "bulletList",
        content: [
          item(plain("Threat y (High): "), {
            type: "text",
            text: "SBX-7",
            marks: [
              {
                type: "link",
                attrs: {
                  href: `${SITE}/issues/?jql=${encodeURIComponent("id = 10007")}`,
                },
              },
            ],
          } as AdfNode),
          item(plain("Threat x (Low): "), plain("no story yet")),
        ],
      },
      para(bold("Dismissed risks (1)")),
      {
        type: "bulletList",
        content: [item(plain("Threat z: already handled"))],
      },
    ],
  });

  it("is replaced once by a new record, not kept beside it", async () => {
    vi.mocked(readPage).mockResolvedValue(
      pageWith(design, legacy(), macro) as Awaited<ReturnType<typeof readPage>>,
    );

    await recordReview(context, NOW);

    const doc = docOf(puts()[0]?.body ?? {});
    expect(doc.content).toHaveLength(3);
    expect(doc.content?.[0]).toEqual(design);
    const rebar = doc.content?.[1] ?? NONE;
    expect(isReviewSection(rebar)).toBe(true);
    expect(textOf(rebar)).toContain("@acct-1");
    expect(JSON.stringify(doc)).not.toContain("SBX-7");
    expect(JSON.stringify(doc)).not.toContain("@acct-9");
    expect(doc.content?.[2]).toEqual(macro);
  });

  it("keeps a person's panel with the same heading and their own content", async () => {
    const person = legacy("Reviewed on 2026-12-08 (UTC) by ");
    vi.mocked(readPage).mockResolvedValue(
      pageWith(design, person, appSecPanel) as Awaited<
        ReturnType<typeof readPage>
      >,
    );

    await recordReview(context, NOW);

    const doc = docOf(puts()[0]?.body ?? {});
    expect(doc.content).toHaveLength(4);
    expect(doc.content?.[1]).toEqual(person);
    expect(doc.content?.[2]).toEqual(appSecPanel);
    expect(isReviewSection(doc.content?.[3] ?? NONE)).toBe(true);
  });

  it("keeps a person's panel that only copies the heading", async () => {
    const copy: AdfNode = {
      type: "panel",
      attrs: { panelType: "note" },
      content: [heading("Security review")],
    };
    vi.mocked(readPage).mockResolvedValue(
      pageWith(design, copy) as Awaited<ReturnType<typeof readPage>>,
    );

    await recordReview(context, NOW);

    const doc = docOf(puts()[0]?.body ?? {});
    expect(doc.content).toHaveLength(3);
    expect(doc.content?.[1]).toEqual(copy);
    expect(isReviewSection(doc.content?.[2] ?? NONE)).toBe(true);
  });
});

describe("why Rebar asks to edit pages", () => {
  it("is explained on the welcome screen and in the README", () => {
    const welcome = readFileSync("static/welcome/src/Welcome.tsx", "utf8");
    const readme = readFileSync("README.md", "utf8");
    expect(welcome).toMatch(/asks to edit pages/);
    expect(welcome).toMatch(/Record review/);
    expect(readme).toMatch(/asks to edit pages \(`write:page:confluence`\)/);
    expect(readme).toMatch(/\*\*Record review\*\*/);
  });
});
