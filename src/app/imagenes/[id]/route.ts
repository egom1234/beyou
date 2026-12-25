import { getEnv } from "@/db/client";

/** Public photos stored in R2. Each upload gets a new id, so browsers may keep them forever. */
export async function GET(_request: Request, { params }: RouteContext<"/imagenes/[id]">): Promise<Response> {
  const { id } = await params;
  const object = /^[0-9a-f-]{36}$/.test(id) ? await (await getEnv()).IMAGES_BUCKET.get(id) : null;
  if (!object) return new Response("No encontrada", { status: 404 });
  return new Response(object.body, {
    headers: {
      "content-type": object.httpMetadata?.contentType ?? "application/octet-stream",
      "cache-control": "public, max-age=31536000, immutable", "x-content-type-options": "nosniff",
    },
  });
}
