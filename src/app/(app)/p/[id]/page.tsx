"use client";
import { useParams, useRouter } from "next/navigation";
import { useState } from "react";
import PostModal, { PostDetail } from "@/components/PostModal";

export default function PostPage() {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  const [commentsOpen, setCommentsOpen] = useState(false);
  return (
    <div className="post-route">
      <PostDetail
        id={Number(id)}
        mode="post"
        onClose={() => router.back()}
        onOpenComments={() => setCommentsOpen(true)}
      />
      {commentsOpen && <PostModal id={Number(id)} mode="comments" onClose={() => setCommentsOpen(false)} />}
    </div>
  );
}
