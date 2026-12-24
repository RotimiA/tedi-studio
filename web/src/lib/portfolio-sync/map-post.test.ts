import assert from "node:assert/strict";
import test from "node:test";
import {planPost, slugFromTitle} from "./map-post.ts";
import type {NotionBlock, NotionPage} from "./blocks.ts";

function page(overrides: Partial<NotionPage> = {}): NotionPage {
  return {
    id: "2c2cf752-d448-805a-a726-cf1fb6f5e347",
    last_edited_time: "2026-03-13T11:34:08.973Z",
    properties: {
      Name: {type: "title", title: [{plain_text: "Introducing TEDI Studio"}]},
      Status: {type: "status", status: {name: "Published"}},
      "Type of content": {
        type: "multi_select",
        multi_select: [{name: "Blog"}],
      },
      "Publish date": {type: "date", date: {start: "2026-03-13"}},
    },
    ...overrides,
  };
}

function text(value: string) {
  return {plain_text: value, href: null};
}

const body: NotionBlock[] = [
  {
    id: "heading",
    type: "heading_1",
    heading_1: {rich_text: [text("Welcome to TEDI Studio")]},
  },
  {
    id: "para",
    type: "paragraph",
    paragraph: {rich_text: [text("The studio starts here.")]},
  },
];

test("published blog posts become Sanity documents", () => {
  const plan = planPost(page(), body);

  assert.equal(plan.action, "publish");
  assert.equal(plan.document?.slug?.current, "introducing-tedi-studio");
  assert.equal(plan.document?.publishedAt, "2026-03-13");
  assert.equal(plan.document?.publishStatus, "published");
  assert.match(JSON.stringify(plan.document?.body), /The studio starts here/);
});

test("backlog posts stay off the website", () => {
  const plan = planPost(
    page({
      properties: {
        ...page().properties,
        Status: {type: "status", status: {name: "Backlog"}},
      },
    }),
    body,
  );

  assert.equal(plan.action, "withhold");
  assert.equal(plan.document, undefined);
});

test("reviewing and done posts sync as drafts", () => {
  for (const status of ["Reviewing", "Done"]) {
    const plan = planPost(
      page({
        properties: {
          ...page().properties,
          Status: {type: "status", status: {name: status}},
        },
      }),
      body,
    );
    assert.equal(plan.action, "draft");
    assert.equal(plan.document?.publishStatus, "readyForReview");
  }
});

test("newsletter-only items are skipped", () => {
  const plan = planPost(
    page({
      properties: {
        ...page().properties,
        "Type of content": {
          type: "multi_select",
          multi_select: [{name: "Newsletter"}],
        },
      },
    }),
    body,
  );

  assert.equal(plan.action, "skip");
});

test("published posts without a body are rejected", () => {
  const plan = planPost(page(), []);
  assert.equal(plan.action, "reject");
  assert.ok(plan.errors?.some((error) => error.includes("body")));
});

test("titles become stable URL slugs", () => {
  assert.equal(
    slugFromTitle("Life At Home #1: Introduction")?.current,
    "life-at-home-1-introduction",
  );
  assert.equal(slugFromTitle("Let's get down to business")?.current, "lets-get-down-to-business");
  assert.equal(slugFromTitle("Projects"), undefined);
});
