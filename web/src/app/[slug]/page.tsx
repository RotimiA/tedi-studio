import {PortableText, type PortableTextComponents} from "next-sanity";
import {Image} from "next-sanity/image";
import Link from "next/link";
import {notFound} from "next/navigation";
import {Suspense} from "react";
import {client} from "@/sanity/client";
import {urlFor} from "@/sanity/image";
import {POST_QUERY} from "@/sanity/queries";

const options = {next: {revalidate: 30}};

const components: PortableTextComponents = {
  types: {
    image: ({value}: {value?: {alt?: string; asset?: unknown}}) => {
      if (!value?.asset) return null;
      const src = urlFor(value).width(1600).auto("format").url();
      if (!src) return null;
      return (
        <Image
          src={src}
          alt={value.alt || ""}
          width={1600}
          height={1000}
          className="h-auto w-full"
        />
      );
    },
  },
};

async function Post({params}: {params: Promise<{slug: string}>}) {
  const {slug} = await params;
  const post = await client.fetch(POST_QUERY, {slug}, options);

  if (!post) return notFound();

  return (
    <article className="flex flex-col gap-6">
      <header className="flex flex-col gap-2">
        <h1 className="text-3xl font-semibold tracking-tight">{post.title}</h1>
        {post.publishedAt ? (
          <p className="text-sm">{formatDate(post.publishedAt)}</p>
        ) : null}
      </header>
      {Array.isArray(post.body) && post.body.length > 0 ? (
        <div className="flex flex-col gap-4 leading-7 [&_a]:underline [&_ol]:list-decimal [&_ol]:pl-5 [&_ul]:list-disc [&_ul]:pl-5">
          <PortableText components={components} value={post.body} />
        </div>
      ) : null}
    </article>
  );
}

function formatDate(value: string) {
  const date = new Date(`${value}T00:00:00Z`);
  if (Number.isNaN(date.getTime())) return value;
  return new Intl.DateTimeFormat("en-GB", {
    day: "numeric",
    month: "long",
    year: "numeric",
    timeZone: "UTC",
  }).format(date);
}

export default function PostPage({params}: {params: Promise<{slug: string}>}) {
  return (
    <main className="mx-auto flex w-full max-w-3xl flex-1 flex-col gap-8 px-6 py-16">
      <Link href="/journal" className="text-sm underline">
        Journal
      </Link>
      <Suspense fallback={<p>Loading post…</p>}>
        <Post params={params} />
      </Suspense>
    </main>
  );
}
