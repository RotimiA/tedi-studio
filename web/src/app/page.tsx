import Link from "next/link";
import {Suspense} from "react";
import {ProjectList} from "@/components/project-list";
import {client} from "@/sanity/client";
import {POSTS_QUERY} from "@/sanity/queries";

const options = {next: {revalidate: 30}};

async function PostList() {
  const posts = await client.fetch(POSTS_QUERY, {}, options);

  if (posts.length === 0) {
    return <p>No posts yet.</p>;
  }

  return (
    <ul className="flex flex-col gap-3">
      {posts.map((post) => {
        if (!post.slug) return null;

        return (
          <li key={post._id} className="flex flex-col gap-1">
            <Link href={`/${post.slug}`} className="text-lg underline">
              {post.title}
            </Link>
            {post.publishedAt ? (
              <p className="text-sm">{formatDate(post.publishedAt)}</p>
            ) : null}
          </li>
        );
      })}
    </ul>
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

export default function HomePage() {
  return (
    <main className="mx-auto flex w-full max-w-3xl flex-1 flex-col gap-12 px-6 py-16">
      <section className="flex flex-col gap-6">
        <h1 className="text-3xl font-semibold tracking-tight">Projects</h1>
        <Suspense fallback={<p>Loading projects…</p>}>
          <ProjectList />
        </Suspense>
      </section>
      <section className="flex flex-col gap-6">
        <h2 className="text-2xl font-semibold tracking-tight">Posts</h2>
        <Suspense fallback={<p>Loading posts…</p>}>
          <PostList />
        </Suspense>
      </section>
    </main>
  );
}
