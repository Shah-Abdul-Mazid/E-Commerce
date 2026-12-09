function getProcessEnv(): Record<string, string | undefined> | undefined {
  return (globalThis as { process?: { env?: Record<string, string | undefined> } }).process?.env;
}

function getDefaultSiteUrl(): string {
  const env = getProcessEnv();
  const raw = env?.PROJECT_URL || env?.VITE_PROJECT_URL || "";
  return raw.trim().replace(/\/+$/, "");
}

function getDefaultProjectName(): string {
  const env = getProcessEnv();
  const raw = env?.PROJECT_NAME || env?.VITE_PROJECT_NAME || "";
  return raw.trim();
}

function getDisplayHost(siteUrl: string): string {
  if (!siteUrl) return "";
  try {
    return new URL(siteUrl).host;
  } catch {
    return siteUrl.replace(/^https?:\/\//i, "").replace(/\/+$/, "");
  }
}

export type SitemapImage = {
  loc: string;
  title?: string;
  caption?: string;
};

export type PublicRouteEntry = {
  path: string;
  lastmod: string;
  changefreq: "always" | "hourly" | "daily" | "weekly" | "monthly" | "yearly" | "never";
  priority: string;
  images?: SitemapImage[];
};

const CACHE_CONTROL = "public, max-age=3600, s-maxage=3600, stale-while-revalidate=86400";

function escapeText(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}

function sanitizeComment(comment: string): string {
  // XML 1.0 forbids "--" inside comment bodies
  return comment.replace(/--+/g, "-");
}

export function getPublicRoutes(
  buildTimestamp?: string,
  siteUrl: string = getDefaultSiteUrl(),
  projectName: string = getDefaultProjectName(),
): PublicRouteEntry[] {
  const timestamp = buildTimestamp || new Date().toISOString();
  const cleanSiteUrl = siteUrl.trim().replace(/\/+$/, "");
  const titlePrefix = projectName.trim();

  // Publicly accessible canonical routes only; private dashboard and internal APIs are excluded.
  const routes: PublicRouteEntry[] = [
    {
      path: "/",
      lastmod: timestamp,
      changefreq: "weekly",
      priority: "1.0",
      images: [
        {
          loc: `${cleanSiteUrl}/ezopy.png`,
          title: `${titlePrefix} - AI Tools Marketplace & B.Sc. CSE Academic Hub`,
          caption:
            "Premium AI subscriptions, 4-year B.Sc. CSE academic curriculum resources, and SSLCommerz / DBBL NexusPay billing portal.",
        },
      ],
    },
  ];

  return routes.filter((entry) => {
    const cleanPath = entry.path.startsWith("/") ? entry.path : `/${entry.path}`;
    return (
      !cleanPath.startsWith("/dashboard") &&
      !cleanPath.startsWith("/api") &&
      !cleanPath.startsWith("/edge-api")
    );
  });
}

export function buildSitemapXml(
  routes: PublicRouteEntry[],
  siteUrl: string = getDefaultSiteUrl(),
  projectName: string = getDefaultProjectName(),
): string {
  const cleanSiteUrl = siteUrl.trim().replace(/\/+$/, "");
  const cleanProjectName = projectName.trim();
  const hasImages = routes.some((route) => route.images && route.images.length > 0);
  const namespaces = hasImages
    ? 'xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:image="http://www.google.com/schemas/sitemap-image/1.1"'
    : 'xmlns="http://www.sitemaps.org/schemas/sitemap/0.9"';

  const headerLines = [
    "=========================================================================",
    `${cleanProjectName} - Dynamic XML Sitemap`,
    `Public Canonical URLs: ${routes.length} | Standard: sitemaps.org 0.9`,
    "Engineer  : Engr. Shah Abdul Mazid (AI & ML Engineer)",
    "Portfolio : https://shahabdulmazidezan.me",
    "GitHub    : https://github.com/Shah-Abdul-Mazid",
    "LinkedIn  : https://linkedin.com/in/shahabdulmazid",
    "=========================================================================",
  ]
    .map((line) => `<!-- ${sanitizeComment(line)} -->`)
    .join("\n");

  const urlNodes = routes
    .map((route) => {
      const normalizedPath = route.path === "/" ? "" : route.path.replace(/\/+$/, "");
      const loc = `${cleanSiteUrl}${normalizedPath}`;

      const imageNodes = (route.images ?? [])
        .map((img) => {
          const titleTag = img.title ? `\n      <image:title>${escapeText(img.title)}</image:title>` : "";
          const captionTag = img.caption
            ? `\n      <image:caption>${escapeText(img.caption)}</image:caption>`
            : "";
          return [
            "    <image:image>",
            `      <image:loc>${escapeText(img.loc)}</image:loc>${titleTag}${captionTag}`,
            "    </image:image>",
          ].join("\n");
        })
        .join("\n");

      return [
        "  <url>",
        `    <loc>${escapeText(loc)}</loc>`,
        `    <lastmod>${escapeText(route.lastmod)}</lastmod>`,
        `    <changefreq>${route.changefreq}</changefreq>`,
        `    <priority>${route.priority}</priority>`,
        imageNodes,
        "  </url>",
      ]
        .filter(Boolean)
        .join("\n");
    })
    .join("\n");

  return [
    '<?xml version="1.0" encoding="UTF-8"?>',
    headerLines,
    `<urlset ${namespaces}>`,
    urlNodes,
    "</urlset>",
    "",
  ].join("\n");
}

export function buildSitemapHtml(
  routes: PublicRouteEntry[],
  siteUrl: string = getDefaultSiteUrl(),
  projectName: string = getDefaultProjectName(),
): string {
  const cleanSiteUrl = siteUrl.trim().replace(/\/+$/, "");
  const safeSiteUrl = escapeText(cleanSiteUrl);
  const safeProjectName = escapeText(projectName.trim());
  const safeHost = escapeText(getDisplayHost(cleanSiteUrl));

  const rows = routes
    .map((route) => {
      const normalizedPath = route.path === "/" ? "" : route.path.replace(/\/+$/, "");
      const loc = `${cleanSiteUrl}${normalizedPath}`;
      const safeLoc = escapeText(loc);
      return `
        <tr>
          <td><a class="url-link" href="${safeLoc}">${safeLoc}</a></td>
          <td><span class="priority-pill">${escapeText(route.priority)}</span></td>
          <td class="freq-text">${escapeText(route.changefreq)}</td>
          <td>${escapeText(route.lastmod)}</td>
        </tr>`;
    })
    .join("");

  const urlCountLabel =
    routes.length === 1 ? "1 Canonical Public URL" : `${routes.length} Canonical Public URLs`;

  return `<!DOCTYPE html>
<html lang="en">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <title>XML Sitemap - ${safeProjectName}</title>
    <style>
      :root { color-scheme: dark; }
      * { box-sizing: border-box; }
      body {
        margin: 0;
        padding: 32px 20px 48px;
        background: #08090d;
        color: #e2e8f0;
        font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Inter, sans-serif;
        line-height: 1.5;
      }
      .container { max-width: 980px; margin: 0 auto; }
      .header-card {
        background: #101218;
        border: 1px solid rgba(255, 255, 255, 0.1);
        border-radius: 12px;
        padding: 24px 28px;
        margin-bottom: 24px;
        box-shadow: 0 20px 45px rgba(0, 0, 0, 0.35);
      }
      .badge-row {
        display: flex;
        flex-wrap: wrap;
        align-items: center;
        justify-content: space-between;
        gap: 12px;
        margin-bottom: 12px;
      }
      .badge {
        display: inline-block;
        padding: 4px 10px;
        border-radius: 6px;
        font-size: 12px;
        font-weight: 600;
        background: rgba(56, 189, 248, 0.12);
        color: #7dd3fc;
        border: 1px solid rgba(56, 189, 248, 0.25);
      }
      .count-badge {
        display: inline-block;
        padding: 4px 10px;
        border-radius: 6px;
        font-size: 12px;
        font-weight: 600;
        background: rgba(16, 185, 129, 0.12);
        color: #6ee7b7;
        border: 1px solid rgba(16, 185, 129, 0.25);
      }
      h1 { margin: 0 0 6px; font-size: 24px; font-weight: 600; color: #ffffff; }
      .subtitle { margin: 0 0 18px; font-size: 14px; color: #94a3b8; }
      .credits {
        display: flex;
        flex-wrap: wrap;
        align-items: center;
        gap: 10px 18px;
        padding-top: 14px;
        border-top: 1px solid rgba(255, 255, 255, 0.08);
        font-size: 13px;
        color: #cbd5e1;
      }
      .credits strong { color: #ffffff; }
      .credit-links { display: flex; flex-wrap: wrap; gap: 10px; }
      .pill-link {
        display: inline-block;
        padding: 5px 12px;
        border-radius: 6px;
        background: rgba(255, 255, 255, 0.04);
        border: 1px solid rgba(255, 255, 255, 0.12);
        color: #38bdf8;
        text-decoration: none;
        font-size: 12px;
        font-weight: 500;
      }
      .pill-link:hover {
        background: rgba(56, 189, 248, 0.14);
        border-color: rgba(56, 189, 248, 0.4);
      }
      .table-card {
        background: #101218;
        border: 1px solid rgba(255, 255, 255, 0.1);
        border-radius: 12px;
        overflow-x: auto;
      }
      table { width: 100%; border-collapse: collapse; text-align: left; font-size: 13px; }
      thead th {
        padding: 13px 18px;
        font-size: 11px;
        font-weight: 600;
        text-transform: uppercase;
        letter-spacing: 0.06em;
        color: #94a3b8;
        background: rgba(255, 255, 255, 0.03);
        border-bottom: 1px solid rgba(255, 255, 255, 0.08);
      }
      tbody td {
        padding: 14px 18px;
        border-bottom: 1px solid rgba(255, 255, 255, 0.05);
        color: #cbd5e1;
      }
      tbody tr:last-child td { border-bottom: none; }
      tbody tr:hover { background: rgba(255, 255, 255, 0.025); }
      .url-link {
        color: #7dd3fc;
        text-decoration: none;
        font-weight: 500;
        word-break: break-all;
      }
      .url-link:hover { text-decoration: underline; color: #bae6fd; }
      .priority-pill {
        display: inline-block;
        padding: 2px 8px;
        border-radius: 999px;
        font-size: 12px;
        font-weight: 600;
        background: rgba(14, 165, 233, 0.14);
        color: #7dd3fc;
      }
      .freq-text { text-transform: capitalize; color: #94a3b8; }
      .footer {
        margin-top: 16px;
        display: flex;
        justify-content: space-between;
        flex-wrap: wrap;
        gap: 8px;
        font-size: 12px;
        color: #64748b;
      }
      .footer a { color: #38bdf8; text-decoration: none; }
      .footer a:hover { text-decoration: underline; }
    </style>
  </head>
  <body>
    <div class="container">
      <div class="header-card">
        <div class="badge-row">
          <span class="badge">Sitemaps 0.9 Standard</span>
          <span class="count-badge">${urlCountLabel}</span>
        </div>
        <h1>${safeProjectName} - XML Sitemap</h1>
        <p class="subtitle">
          Public crawler index for
          <a class="url-link" href="${safeSiteUrl}" target="_blank" rel="noopener noreferrer">
            ${safeHost}
          </a>.
          Private dashboard and internal API endpoints are excluded.
        </p>
        <div class="credits">
          <span>Engineered by <strong>Engr. Shah Abdul Mazid</strong> (AI &amp; ML Engineer)</span>
          <div class="credit-links">
            <a class="pill-link" href="https://shahabdulmazidezan.me" target="_blank" rel="noopener noreferrer">Portfolio</a>
            <a class="pill-link" href="https://github.com/Shah-Abdul-Mazid" target="_blank" rel="noopener noreferrer">GitHub</a>
            <a class="pill-link" href="https://linkedin.com/in/shahabdulmazid" target="_blank" rel="noopener noreferrer">LinkedIn</a>
            <a class="pill-link" href="/sitemap.xml?format=xml">Raw XML</a>
          </div>
        </div>
      </div>

      <div class="table-card">
        <table>
          <thead>
            <tr>
              <th>URL</th>
              <th>Priority</th>
              <th>Change Freq</th>
              <th>Last Modified</th>
            </tr>
          </thead>
          <tbody>${rows}
          </tbody>
        </table>
      </div>

      <div class="footer">
        <span>Generated for <a href="${safeSiteUrl}">${safeProjectName}</a></span>
        <span>Search crawlers automatically receive <code>application/xml</code></span>
      </div>
    </div>
  </body>
</html>`;
}

export function renderSitemapPayload(options: {
  format?: string | null;
  accept?: string;
  userAgent?: string;
  buildTimestamp?: string;
  siteUrl?: string;
  projectName?: string;
}): { body: string; headers: Record<string, string> } {
  const siteUrl = (options.siteUrl ?? getDefaultSiteUrl()).trim().replace(/\/+$/, "");
  const projectName = (options.projectName ?? getDefaultProjectName()).trim();
  const routes = getPublicRoutes(options.buildTimestamp, siteUrl, projectName);
  const accept = options.accept ?? "";
  const userAgent = options.userAgent ?? "";
  const isCrawler = /bot|crawler|spider|slurp|bingpreview|google/i.test(userAgent);

  if (options.format !== "xml" && !isCrawler && accept.includes("text/html")) {
    return {
      body: buildSitemapHtml(routes, siteUrl, projectName),
      headers: {
        "Content-Type": "text/html; charset=utf-8",
        "Cache-Control": CACHE_CONTROL,
        Vary: "Accept",
      },
    };
  }

  return {
    body: buildSitemapXml(routes, siteUrl, projectName),
    headers: {
      "Content-Type": "application/xml; charset=utf-8",
      "Cache-Control": CACHE_CONTROL,
      Vary: "Accept",
    },
  };
}
