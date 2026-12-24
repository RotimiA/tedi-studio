import {randomUUID} from "node:crypto";
import {writeClient} from "../../sanity/write-client.ts";
import {uploadImage} from "./assets.ts";
import {SyncError} from "./errors.ts";
import {isCurrentOrNewer, pageInSource, type NotionPage} from "./map-project.ts";
import {planPost, type PlannedPost, type PostSyncPlan} from "./map-post.ts";
import {getPage, listPageBlocks, listPostPages} from "./notion.ts";
import type {SyncResult} from "./sync.ts";

type StoredPost = {
  _id: string;
  sourceUpdatedAt?: string;
  slug?: {current?: string};
};

export async function syncPosts(options: {pageId?: string} = {}) {
  if (options.pageId) {
    const page = await getPage(options.pageId);
    if (!page) {
      return [
        reviewResult(
          options.pageId,
          "Notion page was not found. The published post was left unchanged.",
        ),
      ];
    }
    if (page.archived || page.in_trash) {
      return [
        reviewResult(
          page.id,
          "The Notion page is archived. The published post was left unchanged.",
        ),
      ];
    }
    if (!pageInSource(page, sourceIds())) {
      return [
        {
          notionPageId: page.id,
          operation: "skip" as const,
          outcome: "skipped" as const,
          warnings: ["Page is outside the Blog Editorial Calendar."],
        },
      ];
    }
    return [await syncPage(page)];
  }

  const pages = await listPostPages();
  const results: SyncResult[] = [];
  for (const page of pages) {
    if (page.archived || page.in_trash) {
      results.push(
        reviewResult(
          page.id,
          "The Notion page is archived. The published post was left unchanged.",
        ),
      );
      continue;
    }
    results.push(await syncPage(page));
  }
  return results;
}

async function syncPage(page: NotionPage): Promise<SyncResult> {
  try {
    const {blocks, truncated} = await listPageBlocks(page.id);
    if (truncated) {
      const result: SyncResult = {
        notionPageId: page.id,
        operation: "reject",
        outcome: "error",
        errorCategory: "validation",
        errors: ["The Notion page is too large to sync safely."],
      };
      logResult(result);
      return result;
    }

    const plan = planPost(page, blocks);
    const result = await applyPlan(plan);
    logResult(result);
    return result;
  } catch (error) {
    const result: SyncResult = {
      notionPageId: page.id,
      operation: "reject",
      outcome: "error",
      errorCategory: error instanceof SyncError ? error.category : "unexpected",
      errors: [error instanceof SyncError ? error.message : "Sync failed."],
    };
    logResult(result);
    return result;
  }
}

async function applyPlan(plan: PostSyncPlan): Promise<SyncResult> {
  const client = writeClient();
  let existing = await findExisting(client, plan.notionPageId);
  const current = existing.published ?? existing.draft;
  const incoming = plan.sourceUpdatedAt || plan.document?.sourceUpdatedAt;

  if (
    current?.sourceUpdatedAt &&
    incoming &&
    !isCurrentOrNewer(current.sourceUpdatedAt, incoming)
  ) {
    return {
      notionPageId: plan.notionPageId,
      operation: "skip",
      outcome: "skipped",
      warnings: ["A newer copy is already stored."],
    };
  }

  if (plan.action === "skip") {
    return {
      notionPageId: plan.notionPageId,
      operation: "skip",
      outcome: "skipped",
      warnings: plan.warnings,
    };
  }

  if (plan.action === "reject") {
    return {
      notionPageId: plan.notionPageId,
      operation: "reject",
      outcome: "error",
      errorCategory: "validation",
      errors: plan.errors,
      warnings: plan.warnings,
    };
  }

  if (plan.action === "withhold") {
    const latest = await confirmCurrent(client, plan.notionPageId, incoming);
    if (!latest) return staleResult(plan.notionPageId);
    if (!latest.published) {
      if (latest.draft) await client.delete(latest.draft._id);
      return {
        notionPageId: plan.notionPageId,
        operation: "skip",
        outcome: "skipped",
        warnings: plan.warnings,
      };
    }
    await client.delete(latest.published._id);
    if (latest.draft) await client.delete(latest.draft._id);
    return {
      notionPageId: plan.notionPageId,
      operation: "unpublish",
      outcome: "ok",
      previousSlug: latest.published.slug?.current,
      warnings: plan.warnings,
    };
  }

  if (!plan.document) {
    throw new SyncError("Sync plan was missing a document.", "unexpected");
  }

  const slug = existing.published?.slug?.current || existing.draft?.slug?.current || plan.document.slug?.current;
  if (plan.action === "publish" && slug) {
    const conflict = await countSlugConflicts(client, slug, plan.notionPageId);
    if (conflict > 0) {
      return {
        notionPageId: plan.notionPageId,
        operation: "reject",
        outcome: "error",
        errorCategory: "validation",
        errors: ["This slug is already used by another post."],
        warnings: plan.warnings,
      };
    }
  }

  const latest = await confirmCurrent(client, plan.notionPageId, incoming);
  if (!latest) return staleResult(plan.notionPageId);
  existing = latest;

  const payload = await materialize(client, plan.document, slug);
  const previousSlug = existing.published?.slug?.current;

  if (plan.action === "publish") {
    if (existing.published) {
      await patchDocument(client, existing.published._id, payload);
    } else if (existing.draft) {
      const id = existing.draft._id.replace(/^drafts\./, "");
      await client.createOrReplace({_id: id, _type: "post", ...payload.set});
    } else {
      await client.create({_type: "post", ...payload.set});
    }
    if (existing.draft) await client.delete(existing.draft._id).catch(() => undefined);
    return {
      notionPageId: plan.notionPageId,
      operation: "publish",
      outcome: "ok",
      slug,
      previousSlug: previousSlug && previousSlug !== slug ? previousSlug : undefined,
      warnings: plan.warnings,
    };
  }

  const publishedId = existing.published?._id ?? existing.draft?._id.replace(/^drafts\./, "");
  const draftId = publishedId ? `drafts.${publishedId}` : `drafts.${randomUUID()}`;
  await client.createOrReplace({_id: draftId, _type: "post", ...payload.set});
  if (existing.published) await client.delete(existing.published._id);

  return {
    notionPageId: plan.notionPageId,
    operation: plan.action === "unpublish" ? "unpublish" : "draft",
    outcome: "ok",
    previousSlug: existing.published ? previousSlug : undefined,
    warnings: plan.warnings,
  };
}

async function materialize(
  client: ReturnType<typeof writeClient>,
  document: PlannedPost,
  slug: string | undefined,
) {
  const body = [];
  for (const block of document.body) {
    if (block._type === "image") {
      const assetId = await uploadImage(client, block._pending, "body");
      body.push({
        _type: "image" as const,
        _key: block._key,
        alt: block.alt || document.title,
        asset: {_type: "reference" as const, _ref: assetId},
      });
      continue;
    }
    body.push(block);
  }

  const set: Record<string, unknown> = {
    title: document.title,
    notionPageId: document.notionPageId,
    sourceUpdatedAt: document.sourceUpdatedAt,
    lastSyncedAt: new Date().toISOString(),
    publishStatus: document.publishStatus,
    contentTypes: document.contentTypes,
    body,
  };
  const optional: Record<string, unknown> = {
    slug: slug ? {_type: "slug", current: slug} : undefined,
    publishedAt: document.publishedAt,
  };
  const unset: string[] = [];
  for (const [key, value] of Object.entries(optional)) {
    if (value === undefined || value === "") unset.push(key);
    else set[key] = value;
  }

  return {set, unset};
}

async function patchDocument(
  client: ReturnType<typeof writeClient>,
  id: string,
  payload: {set: Record<string, unknown>; unset: string[]},
) {
  const patch = client.patch(id).set(payload.set);
  if (payload.unset.length > 0) patch.unset(payload.unset);
  await patch.commit();
}

async function findExisting(client: ReturnType<typeof writeClient>, notionPageId: string) {
  const docs = await read<StoredPost[]>(
    client,
    `*[_type == "post" && notionPageId == $notionPageId]{ _id, sourceUpdatedAt, slug }`,
    {notionPageId},
  );
  return {
    published: docs.find((doc) => !doc._id.startsWith("drafts.")),
    draft: docs.find((doc) => doc._id.startsWith("drafts.")),
  };
}

async function countSlugConflicts(
  client: ReturnType<typeof writeClient>,
  slug: string,
  notionPageId: string,
) {
  return read<number>(
    client,
    `count(*[_type == "post" && slug.current == $slug && notionPageId != $notionPageId])`,
    {slug, notionPageId},
  );
}

async function read<T>(
  client: ReturnType<typeof writeClient>,
  query: string,
  params: Record<string, unknown>,
) {
  const fetchRaw = client.fetch.bind(client) as unknown as (
    query: string,
    params: Record<string, unknown>,
    options: {perspective: "raw"},
  ) => Promise<T>;
  return fetchRaw(query, params, {perspective: "raw"});
}

async function confirmCurrent(
  client: ReturnType<typeof writeClient>,
  notionPageId: string,
  incoming: string | undefined,
) {
  const latest = await findExisting(client, notionPageId);
  const current = latest.published ?? latest.draft;
  if (
    current?.sourceUpdatedAt &&
    incoming &&
    !isCurrentOrNewer(current.sourceUpdatedAt, incoming)
  ) {
    return null;
  }
  return latest;
}

function staleResult(notionPageId: string): SyncResult {
  return {
    notionPageId,
    operation: "skip",
    outcome: "skipped",
    warnings: ["A newer copy is already stored."],
  };
}

function sourceIds() {
  return {
    dataSourceId: process.env.NOTION_POSTS_DATA_SOURCE_ID,
    databaseId: process.env.NOTION_POSTS_DATABASE_ID,
  };
}

function reviewResult(notionPageId: string, warning: string): SyncResult {
  return {
    notionPageId,
    operation: "review",
    outcome: "ok",
    warnings: [warning],
  };
}

function logResult(result: SyncResult) {
  console.info(
    JSON.stringify({
      scope: "post-sync",
      notionPageId: result.notionPageId,
      operation: result.operation,
      outcome: result.outcome,
      errorCategory: result.errorCategory,
    }),
  );
}
