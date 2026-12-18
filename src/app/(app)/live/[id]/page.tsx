"use client";
import { useParams } from "next/navigation";
import LiveRoomClient from "@/components/LiveRoomClient";

export default function LiveRoomPage() {
  const params = useParams<{ id: string }>();
  return <LiveRoomClient roomId={Number(params.id)} />;
}
