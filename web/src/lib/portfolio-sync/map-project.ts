import {
  convertSelectedBlocks,
  filenameFrom,
  hasNarrative,
  headingOf,
  plain,
  type ImageBlock,
  type NotionBlock,
  type NotionPage,
  type NotionProperty,
  type PendingImage,
  type TextBlock,
} from "./blocks.ts";

export type {
  ImageBlock,
  NotionBlock,
  NotionPage,
  NotionProperty,
  PendingImage,
  RichText,
  TextBlock,
} from "./blocks.ts";

export type PlannedDocument = {
  notionPageId: string;
  sourceUpdatedAt: string;
  portfolioStatus: "draft" | "readyForReview" | "published" | "unpublished";
  title: string;
  slug?: {_type: "slug"; current: string};
  summary?: string;
  description?: string;
  objective?: string;
  role?: string;
  disciplines: string[];
  tools: string[];
  deliverablesText?: string;
  outcomesText?: string;
  projectStatus?: string;
  startDate?: string;
  endDate?: string;
  projectUrl?: string;
  hero?: PendingImage;
  body: Array<TextBlock | ImageBlock>;
};

export type SyncPlan = {
  notionPageId: string;
  sourceUpdatedAt?: string;
  warnings: string[];
  action: "publish" | "draft" | "unpublish" | "withhold" | "reject";
  document?: PlannedDocument;
  errors?: string[];
};

const PRIVATE_HEADING =
  /\b(tasks?|docs?|documents?|clients?|internal|private)\b/i;
const PORTFOLIO_HEADING = /^portfolio case study$/i;
const STRUCTURAL_BLOCKS = new Set(["column_list", "column"]);
const SKIPPED_BLOCKS = new Set([
  "child_database",
  "child_page",
  "link_to_page",
  "synced_block",
]);

export function isNotionPageId(value: string) {
  return (
    /^[0-9a-f]{32}$/i.test(value) ||
    /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(
      value,
    )
  );
}

export function pageInSource(
  page: NotionPage,
  ids: {dataSourceId?: string; databaseId?: string},
) {
  const parent = page.parent;
  if (!parent) return false;
  return (
    sameId(parent.data_source_id, ids.dataSourceId) ||
    sameId(parent.database_id, ids.databaseId)
  );
}

function sameId(left?: string, right?: string) {
  if (!left || !right) return false;
  return left.replaceAll("-", "").toLowerCase() === right.replaceAll("-", "").toLowerCase();
}

export function isCurrentOrNewer(existing: string | undefined, incoming: string) {
  if (!existing) return true;
  const previous = Date.parse(existing);
  const next = Date.parse(incoming);
  if (Number.isNaN(next)) return false;
  if (Number.isNaN(previous)) return true;
  return next >= previous;
}

export function toSourceProject(page: NotionPage, blocks: NotionBlock[]) {
  const properties = page.properties ?? {};
  return {
    page,
    title: readText(properties.Title),
    slug: readText(properties.Slug),
    summary: readText(properties.Summary),
    description: readText(properties.Description),
    objective: readText(properties["Problem/Objective"]),
    role: readSelect(properties.Role),
    disciplines: readMulti(properties.Type),
    tools: readMulti(properties["Tools & Technologies"]),
    deliverablesText: readText(properties.Deliverables),
    outcomesText: readText(properties["Outcomes / Results"]),
    projectStatus: readStatus(properties.Status),
    projectUrl: readUrl(properties.URL),
    startDate: readDate(properties.Dates?.date?.start),
    endDate: readDate(properties.Dates?.date?.end),
    portfolioStatus: readSelect(properties["Portfolio Status"]),
    hero: readHero(properties["Hero Image"]),
    blocks,
  };
}

export function planProject(
  page: NotionPage,
  blocks: NotionBlock[],
): SyncPlan {
  const source = toSourceProject(page, blocks);
  const warnings: string[] = [];
  const portfolioStatus = normalizeStatus(source.portfolioStatus);

  if (portfolioStatus === "draft") {
    return basePlan(page, "withhold", warnings);
  }

  if (portfolioStatus === "unknown") {
    warnings.push("Unknown Portfolio Status was kept off the website.");
    return basePlan(page, "withhold", warnings);
  }

  const document = buildDocument(
    source,
    portfolioStatus,
    convertBlocks(source.blocks, warnings),
  );

  if (portfolioStatus === "published") {
    const errors = validatePublication(source, document);
    if (errors.length > 0) {
      return {...basePlan(page, "reject", warnings), errors};
    }
    return {...basePlan(page, "publish", warnings), document};
  }

  if (portfolioStatus === "readyForReview") {
    return {...basePlan(page, "draft", warnings), document};
  }

  return {...basePlan(page, "unpublish", warnings), document};
}

function basePlan(
  page: NotionPage,
  action: SyncPlan["action"],
  warnings: string[],
): SyncPlan {
  return {
    notionPageId: page.id,
    sourceUpdatedAt: page.last_edited_time,
    action,
    warnings,
  };
}

function buildDocument(
  source: ReturnType<typeof toSourceProject>,
  portfolioStatus: PlannedDocument["portfolioStatus"],
  body: Array<TextBlock | ImageBlock>,
): PlannedDocument {
  const slug = source.slug.trim();
  return {
    notionPageId: source.page.id,
    sourceUpdatedAt: source.page.last_edited_time ?? "",
    portfolioStatus,
    title: source.title.trim() || "Untitled",
    slug: isValidSlug(slug) ? {_type: "slug", current: slug} : undefined,
    summary: emptyToUndefined(source.summary),
    description: emptyToUndefined(source.description),
    objective: emptyToUndefined(source.objective),
    role: emptyToUndefined(source.role),
    disciplines: source.disciplines,
    tools: source.tools,
    deliverablesText: emptyToUndefined(source.deliverablesText),
    outcomesText: emptyToUndefined(source.outcomesText),
    projectStatus: emptyToUndefined(source.projectStatus),
    startDate: source.startDate,
    endDate: source.endDate,
    projectUrl: publicHttpUrl(source.projectUrl),
    hero: source.hero ?? undefined,
    body,
  };
}

function validatePublication(
  source: ReturnType<typeof toSourceProject>,
  document: PlannedDocument,
) {
  const errors: string[] = [];
  if (!source.title.trim()) errors.push("A title is required before publishing.");
  if (!source.slug.trim()) errors.push("A slug is required before publishing.");
  else if (!isValidSlug(source.slug.trim())) {
    errors.push("Slug must use lowercase letters, numbers, and hyphens.");
  }
  if (source.projectUrl.trim() && !document.projectUrl) {
    errors.push("Project URL must be a public http(s) address.");
  }
  if (!hasNarrative(document.body)) {
    errors.push("Add a case study before publishing.");
  }
  if (!source.page.last_edited_time) {
    errors.push("Notion did not provide a last-edited time.");
  }
  return errors;
}

function convertBlocks(blocks: NotionBlock[], warnings: string[]) {
  return convertSelectedBlocks(selectPublishableBlocks(blocks, warnings), warnings);
}

function selectPublishableBlocks(blocks: NotionBlock[], warnings: string[]) {
  const hasPortfolioSection = blocks.some((block) => {
    const heading = headingOf(block);
    return heading ? PORTFOLIO_HEADING.test(heading.text) : false;
  });
  let include = !hasPortfolioSection;
  const selected: NotionBlock[] = [];

  for (const block of blocks) {
    if (SKIPPED_BLOCKS.has(block.type)) {
      warnings.push(`Skipped a ${block.type.replaceAll("_", " ")}.`);
      continue;
    }

    const heading = headingOf(block);
    if (heading) {
      const isMajor = heading.level <= 2;
      if (hasPortfolioSection && isMajor) {
        include = PORTFOLIO_HEADING.test(heading.text);
      } else if (PRIVATE_HEADING.test(heading.text)) {
        include = false;
      } else if (!hasPortfolioSection && isMajor) {
        include = true;
      }
    }

    if (!include || STRUCTURAL_BLOCKS.has(block.type)) continue;
    if (heading && PRIVATE_HEADING.test(heading.text)) continue;
    if (heading && PORTFOLIO_HEADING.test(heading.text)) continue;
    selected.push(block);
  }

  return selected;
}

function normalizeStatus(
  value: string,
): PlannedDocument["portfolioStatus"] | "unknown" {
  switch (value.trim().toLowerCase()) {
    case "draft":
    case "":
      return "draft";
    case "ready for review":
      return "readyForReview";
    case "published":
      return "published";
    case "unpublished":
      return "unpublished";
    default:
      return "unknown";
  }
}

function readText(property: NotionProperty | undefined) {
  if (!property) return "";
  if (property.type === "title") return plain(property.title);
  if (property.type === "rich_text") return plain(property.rich_text);
  return plain(property.title ?? property.rich_text);
}

function readSelect(property: NotionProperty | undefined) {
  return property?.select?.name?.trim() ?? "";
}

function readStatus(property: NotionProperty | undefined) {
  return property?.status?.name?.trim() ?? "";
}

function readMulti(property: NotionProperty | undefined) {
  return (property?.multi_select ?? [])
    .map((item) => item.name?.trim() ?? "")
    .filter(Boolean);
}

function readUrl(property: NotionProperty | undefined) {
  return property?.url?.trim() ?? "";
}

function readDate(value: string | null | undefined) {
  if (!value) return undefined;
  const date = value.slice(0, 10);
  return /^\d{4}-\d{2}-\d{2}$/.test(date) ? date : undefined;
}

function readHero(property: NotionProperty | undefined): PendingImage | null {
  const file = property?.files?.find((item) => item.file?.url || item.external?.url);
  const url = file?.file?.url || file?.external?.url;
  if (!file || !url) return null;
  return {
    url,
    filename: filenameFrom(file.name, url, "hero.jpg"),
    alt: "",
  };
}

function emptyToUndefined(value: string) {
  const trimmed = value.trim();
  return trimmed ? trimmed : undefined;
}

function isValidSlug(value: string) {
  return /^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(value);
}

function publicHttpUrl(value: string) {
  if (!value) return undefined;
  try {
    const url = new URL(value);
    if (url.protocol !== "https:" && url.protocol !== "http:") return undefined;
    if (!url.hostname || url.username || url.password) return undefined;
    return url.toString();
  } catch {
    return undefined;
  }
}
