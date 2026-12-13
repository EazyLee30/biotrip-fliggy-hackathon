export const dynamic = "force-dynamic";

/** Redirect legacy /api/film/v3 links to the current v4 release without immutable caching. */
export async function GET(request: Request) {
  return new Response(null, {
    status: 302,
    headers: {
      Location: new URL("/api/film/v4", request.url).toString(),
      "Cache-Control": "no-store",
    },
  });
}

export const HEAD = GET;
