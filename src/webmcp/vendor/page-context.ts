// Adapted from ora's src/lib/webmcp-audit/page-context.ts in PR #1947.
// Deviation: a detached DOMParser document replaces cheerio; selectors and bounds are unchanged.
export function pageContextExpression(html: string): string {
  return `(function () {
    var root = new DOMParser().parseFromString(${JSON.stringify(html.slice(0, 500_000))}, "text/html");
    root.querySelectorAll("script, style, noscript, svg, template, [hidden], [aria-hidden='true']").forEach(function (node) { node.remove(); });
    root.querySelectorAll("title, h1, h2, h3, h4, h5, h6, p, div, section, article, nav, header, footer, li, a, button, label, br").forEach(function (node) { node.append(" "); });
    var description = root.querySelector("meta[name='description']");
    var text = ((description ? description.getAttribute("content") || "" : "") + " " + (root.documentElement ? root.documentElement.textContent : "")).replace(/\\s+/g, " ").trim().slice(0, 8000);
    return text || null;
  })()`;
}
