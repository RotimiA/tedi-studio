import {Suspense} from "react";
import {PostList} from "@/components/post-list";

export const metadata = {
  title: "Journal",
};

export default function JournalPage() {
  return (
    <main className="mx-auto flex w-full max-w-3xl flex-1 flex-col gap-8 px-6 py-16">
      <h1 className="text-3xl font-semibold tracking-tight">Journal</h1>
      <Suspense fallback={<p>Loading posts…</p>}>
        <PostList />
      </Suspense>
    </main>
  );
}
