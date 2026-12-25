import Link from "next/link";
import {client} from "@/sanity/client";
import {POSTS_QUERY} from "@/sanity/queries";

const options = {next: {revalidate: 30}};

export async function PostList() {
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
