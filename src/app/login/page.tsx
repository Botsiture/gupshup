import { redirect } from "next/navigation";
import AuthForm from "@/components/AuthForm";
import { getViewer } from "@/server/auth";
import { ensureSeed } from "@/server/seed";

export const dynamic = "force-dynamic";

export default async function LoginPage() {
  await ensureSeed();
  if (await getViewer()) redirect("/");
  return <AuthForm />;
}
