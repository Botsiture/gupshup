import "@/server/h_core";
import "@/server/h_posts";
import "@/server/h_social";
import "@/server/h_live";
import "@/server/h_push";
import { dispatch } from "@/server/registry";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export const GET = (req: Request) => dispatch(req);
export const POST = (req: Request) => dispatch(req);
export const PATCH = (req: Request) => dispatch(req);
export const PUT = (req: Request) => dispatch(req);
export const DELETE = (req: Request) => dispatch(req);
