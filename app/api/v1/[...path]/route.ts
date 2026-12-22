import { env } from "cloudflare:workers";
import { handleApi } from "@/lib/api/handler";
import type { Bindings } from "@/lib/db/types";
type Context = { params: Promise<{ path: string[] }> };
async function route(request: Request, context: Context) {
  const { path } = await context.params;
  return handleApi(request, path, env as Bindings);
}
export { route as GET, route as POST, route as PATCH, route as DELETE };