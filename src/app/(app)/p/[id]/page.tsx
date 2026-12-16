"use client";
import { useParams, useRouter } from "next/navigation";
import { PostDetail } from "@/components/PostModal";

export default function PostPage() {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  return (
    <div className="lite rise" style={{ maxWidth: 1040, margin: "0 auto", overflow: "hidden", borderRadius: 24 }}>
      <PostDetail id={Number(id)} onClose={() => router.push("/")} />
    </div>
  );
}
