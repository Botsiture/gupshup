import { redirect } from "next/navigation";
import AuthForm from "@/components/AuthForm";
import { getViewer } from "@/server/auth";

export const dynamic = "force-dynamic";

export default async function LoginPage() {
  if (await getViewer()) redirect("/");
  return <AuthForm />;
}
