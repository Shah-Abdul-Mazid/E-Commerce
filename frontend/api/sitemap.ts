import { renderSitemapPayload } from "../src/lib/sitemap.js";

export function GET(request: Request): Response {
  const url = new URL(request.url);
  const { body, headers } = renderSitemapPayload({
    format: url.searchParams.get("format"),
    accept: request.headers.get("accept") ?? "",
    userAgent: request.headers.get("user-agent") ?? "",
    buildTimestamp: process.env.VITE_BUILD_TIMESTAMP || process.env.NEXT_PUBLIC_BUILD_TIMESTAMP,
    siteUrl: (process.env.PROJECT_URL || process.env.VITE_PROJECT_URL || "").trim().replace(/\/+$/, ""),
    projectName: (process.env.PROJECT_NAME || process.env.VITE_PROJECT_NAME || "").trim(),
  });

  return new Response(body, {
    status: 200,
    headers,
  });
}
