import {
  convertPageBlocks,
  hasNarrative,
  plain,
  type ImageBlock,
  type NotionBlock,
  type NotionPage,
  type NotionProperty,
  type TextBlock,
} from "./blocks.ts";

export type PlannedPost = {
  notionPageId: string;
  sourceUpdatedAt: string;
  publishStatus: "draft" | "readyForReview" | "published" | "unpublished";
  title: string;
  slug?: {_type: "slug"; current: string};
  publishedAt?: string;
  contentTypes: string[];
  body: Array<TextBlock | ImageBlock>;
};

export type PostSyncPlan = {
  notionPageId: string;
  sourceUpdatedAt?: string;
  warnings: string[];
  action: "publish" | "draft" | "unpublish" | "withhold" | "reject" | "skip";
  document?: PlannedPost;
  errors?: string[];
};

const WEBSITE_TYPES = new Set(["blog", "tech", "launch", "inspiration"]);
const OFFSITE_TYPES = new Set(["email", "newsletter", "podcast"]);
const RESERVED_SLUGS = new Set(["about", "api", "contact", "journal", "projects"]);

export function planPost(page: NotionPage, blocks: NotionBlock[]): PostSyncPlan {
  const warnings: string[] = [];
  const properties = page.properties ?? {};
  const title = readText(properties.Name).trim();
  const status = readStatus(properties.Status);
  const contentTypes = readMulti(properties["Type of content"]);
  const publishedAt = readDate(properties["Publish date"]?.date?.start);

  if (isOffsiteOnly(contentTypes)) {
    warnings.push("This calendar item is not a website post.");
    return {...basePlan(page, "skip", warnings)};
  }

  const publishStatus = normalizeStatus(status);
  if (publishStatus === "withhold") {
    if (status && !["backlog", "drafting"].includes(status.toLowerCase())) {
      warnings.push("Unknown Status was kept off the website.");
    }
    return basePlan(page, "withhold", warnings);
  }

  const body = convertPageBlocks(blocks, warnings);
  const document: PlannedPost = {
    notionPageId: page.id,
    sourceUpdatedAt: page.last_edited_time ?? "",
    publishStatus,
    title: title || "Untitled",
    slug: slugFromTitle(title),
    publishedAt,
    contentTypes,
    body,
  };

  if (publishStatus === "published") {
    const errors = validatePublication(title, document, page);
    if (errors.length > 0) {
      return {...basePlan(page, "reject", warnings), errors};
    }
    return {...basePlan(page, "publish", warnings), document};
  }

  if (publishStatus === "readyForReview") {
    return {...basePlan(page, "draft", warnings), document};
  }

  return {...basePlan(page, "unpublish", warnings), document};
}

export function slugFromTitle(title: string) {
  const slug = title
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/['’]/g, "")
    .replace(/&/g, " and ")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 96)
    .replace(/-+$/g, "");

  if (!slug || RESERVED_SLUGS.has(slug)) return undefined;
  return {_type: "slug" as const, current: slug};
}

function basePlan(
  page: NotionPage,
  action: PostSyncPlan["action"],
  warnings: string[],
): PostSyncPlan {
  return {
    notionPageId: page.id,
    sourceUpdatedAt: page.last_edited_time,
    action,
    warnings,
  };
}

function validatePublication(
  title: string,
  document: PlannedPost,
  page: NotionPage,
) {
  const errors: string[] = [];
  if (!title) errors.push("A title is required before publishing.");
  if (!document.slug) {
    errors.push("The title must produce a usable URL slug.");
  }
  if (!hasNarrative(document.body)) {
    errors.push("Add the post body before publishing.");
  }
  if (!page.last_edited_time) {
    errors.push("Notion did not provide a last-edited time.");
  }
  return errors;
}

function normalizeStatus(
  value: string,
): PlannedPost["publishStatus"] | "withhold" {
  switch (value.trim().toLowerCase()) {
    case "published":
      return "published";
    case "reviewing":
    case "done":
      return "readyForReview";
    case "unpublished":
      return "unpublished";
    default:
      return "withhold";
  }
}

function isOffsiteOnly(contentTypes: string[]) {
  if (contentTypes.length === 0) return false;
  const normalized = contentTypes.map((item) => item.trim().toLowerCase());
  if (normalized.some((item) => WEBSITE_TYPES.has(item))) return false;
  return normalized.every((item) => OFFSITE_TYPES.has(item));
}

function readText(property: NotionProperty | undefined) {
  if (!property) return "";
  if (property.type === "title") return plain(property.title);
  if (property.type === "rich_text") return plain(property.rich_text);
  return plain(property.title ?? property.rich_text);
}

function readStatus(property: NotionProperty | undefined) {
  return property?.status?.name?.trim() ?? "";
}

function readMulti(property: NotionProperty | undefined) {
  return (property?.multi_select ?? [])
    .map((item) => item.name?.trim() ?? "")
    .filter(Boolean);
}

function readDate(value: string | null | undefined) {
  if (!value) return undefined;
  const date = value.slice(0, 10);
  return /^\d{4}-\d{2}-\d{2}$/.test(date) ? date : undefined;
}
