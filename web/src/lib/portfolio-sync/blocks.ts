export type RichText = {
  plain_text?: string;
  href?: string | null;
  text?: {content?: string; link?: {url?: string} | null};
  annotations?: {
    bold?: boolean;
    italic?: boolean;
    strikethrough?: boolean;
    underline?: boolean;
    code?: boolean;
  };
};

export type NotionBlock = {
  id: string;
  type: string;
  has_children?: boolean;
  heading_1?: {rich_text?: RichText[]};
  heading_2?: {rich_text?: RichText[]};
  heading_3?: {rich_text?: RichText[]};
  paragraph?: {rich_text?: RichText[]};
  bulleted_list_item?: {rich_text?: RichText[]};
  numbered_list_item?: {rich_text?: RichText[]};
  quote?: {rich_text?: RichText[]};
  image?: {
    caption?: RichText[];
    file?: {url?: string};
    external?: {url?: string};
  };
};

export type NotionProperty = {
  type?: string;
  title?: RichText[];
  rich_text?: RichText[];
  select?: {name?: string} | null;
  multi_select?: Array<{name?: string}>;
  status?: {name?: string} | null;
  url?: string | null;
  date?: {start?: string | null; end?: string | null} | null;
  files?: Array<{
    name?: string;
    file?: {url?: string};
    external?: {url?: string};
  }>;
};

export type NotionPage = {
  id: string;
  last_edited_time?: string;
  archived?: boolean;
  in_trash?: boolean;
  parent?: {
    type?: string;
    database_id?: string;
    data_source_id?: string;
  };
  properties?: Record<string, NotionProperty>;
};

export type PendingImage = {
  url: string;
  filename: string;
  alt: string;
};

export type TextBlock = {
  _type: "block";
  _key: string;
  style: "normal" | "h2" | "h3" | "h4" | "blockquote";
  listItem?: "bullet" | "number";
  level?: number;
  markDefs: Array<{_key: string; _type: "link"; href: string}>;
  children: Array<{
    _type: "span";
    _key: string;
    text: string;
    marks: string[];
  }>;
};

export type ImageBlock = {
  _type: "image";
  _key: string;
  alt: string;
  _pending: PendingImage;
};

const SKIPPED_BLOCKS = new Set([
  "child_database",
  "child_page",
  "link_to_page",
  "synced_block",
]);

export function convertPageBlocks(blocks: NotionBlock[], warnings: string[]) {
  const selected: NotionBlock[] = [];

  for (const block of blocks) {
    if (SKIPPED_BLOCKS.has(block.type)) {
      warnings.push(`Skipped a ${block.type.replaceAll("_", " ")}.`);
      continue;
    }
    selected.push(block);
  }

  return dropEmptySections(
    selected.flatMap((block, index) => convertBlock(block, index, warnings)),
  );
}

export function convertSelectedBlocks(
  blocks: NotionBlock[],
  warnings: string[],
) {
  return dropEmptySections(
    blocks.flatMap((block, index) => convertBlock(block, index, warnings)),
  );
}

export function hasNarrative(body: Array<TextBlock | ImageBlock>) {
  return body.some((block) => {
    if (block._type === "image") return true;
    if (block.style.startsWith("h")) return false;
    return block.children.some((child) => child.text.trim());
  });
}

export function headingOf(block: NotionBlock) {
  if (block.type === "heading_1") {
    return {level: 1 as const, text: plain(block.heading_1?.rich_text)};
  }
  if (block.type === "heading_2") {
    return {level: 2 as const, text: plain(block.heading_2?.rich_text)};
  }
  if (block.type === "heading_3") {
    return {level: 3 as const, text: plain(block.heading_3?.rich_text)};
  }
  return null;
}

export function plain(rich: RichText[] | undefined) {
  return (rich ?? []).map((item) => item.plain_text ?? item.text?.content ?? "").join("");
}

export function filenameFrom(name: string | undefined, url: string, fallback: string) {
  const fromUrl = url.split("?")[0]?.split("/").pop();
  const raw = name || fromUrl || fallback;
  const cleaned = raw.replace(/[^a-zA-Z0-9._-]/g, "-").replace(/-+/g, "-").slice(0, 120);
  return cleaned || fallback;
}

function convertBlock(
  block: NotionBlock,
  index: number,
  warnings: string[],
): Array<TextBlock | ImageBlock> {
  const key = block.id || `block-${index}`;

  if (block.type === "image") {
    const url = block.image?.file?.url || block.image?.external?.url;
    if (!url) return [];
    const alt = plain(block.image?.caption).trim();
    return [
      {
        _type: "image",
        _key: key,
        alt,
        _pending: {
          url,
          filename: filenameFrom(undefined, url, `${key}.jpg`),
          alt,
        },
      },
    ];
  }

  const style = styleOf(block.type);
  const listItem = listItemOf(block.type);
  if (!style && !listItem) {
    warnings.push(`Skipped an unsupported ${block.type} block.`);
    return [];
  }

  const rich = richTextOf(block);
  const spans = toSpans(rich, key, warnings);
  if (spans.children.length === 0) return [];

  return [
    {
      _type: "block",
      _key: key,
      style: style ?? "normal",
      ...(listItem ? {listItem, level: 1} : {}),
      markDefs: spans.markDefs,
      children: spans.children,
    },
  ];
}

function dropEmptySections(blocks: Array<TextBlock | ImageBlock>) {
  const sections: Array<Array<TextBlock | ImageBlock>> = [];
  let current: Array<TextBlock | ImageBlock> = [];

  for (const block of blocks) {
    if (block._type === "block" && block.style.startsWith("h") && current.length > 0) {
      sections.push(current);
      current = [];
    }
    current.push(block);
  }
  if (current.length > 0) sections.push(current);

  return sections.flatMap((section) => (sectionHasContent(section) ? section : []));
}

function sectionHasContent(section: Array<TextBlock | ImageBlock>) {
  return section.some((block) => {
    if (block._type === "image") return true;
    if (block.style.startsWith("h")) return false;
    return block.children.some((child) => child.text.trim());
  });
}

function toSpans(rich: RichText[] | undefined, key: string, warnings: string[]) {
  const children: TextBlock["children"] = [];
  const markDefs: TextBlock["markDefs"] = [];

  for (const [index, item] of (rich ?? []).entries()) {
    const text = item.plain_text ?? item.text?.content ?? "";
    if (!text) continue;
    const marks: string[] = [];
    if (item.annotations?.bold) marks.push("strong");
    if (item.annotations?.italic) marks.push("em");
    if (item.annotations?.code) marks.push("code");
    if (item.annotations?.underline) marks.push("underline");
    if (item.annotations?.strikethrough) marks.push("strike-through");

    const href = item.href || item.text?.link?.url || "";
    if (href) {
      if (isSafeHref(href)) {
        const markKey = `${key}-a${index}`;
        marks.push(markKey);
        markDefs.push({_key: markKey, _type: "link", href});
      } else {
        warnings.push("Removed an unsafe link.");
      }
    }

    children.push({
      _type: "span",
      _key: `${key}-s${index}`,
      text,
      marks,
    });
  }

  return {children, markDefs};
}

function richTextOf(block: NotionBlock) {
  switch (block.type) {
    case "heading_1":
      return block.heading_1?.rich_text;
    case "heading_2":
      return block.heading_2?.rich_text;
    case "heading_3":
      return block.heading_3?.rich_text;
    case "paragraph":
      return block.paragraph?.rich_text;
    case "bulleted_list_item":
      return block.bulleted_list_item?.rich_text;
    case "numbered_list_item":
      return block.numbered_list_item?.rich_text;
    case "quote":
      return block.quote?.rich_text;
    default:
      return undefined;
  }
}

// The website title is the page heading, so Notion headings step down one level.
function styleOf(type: string): TextBlock["style"] | null {
  switch (type) {
    case "heading_1":
      return "h2";
    case "heading_2":
      return "h3";
    case "heading_3":
      return "h4";
    case "paragraph":
      return "normal";
    case "quote":
      return "blockquote";
    default:
      return null;
  }
}

function listItemOf(type: string): "bullet" | "number" | null {
  if (type === "bulleted_list_item") return "bullet";
  if (type === "numbered_list_item") return "number";
  return null;
}

function isSafeHref(value: string) {
  try {
    const url = new URL(value);
    return url.protocol === "https:" || url.protocol === "http:" || url.protocol === "mailto:";
  } catch {
    return false;
  }
}
