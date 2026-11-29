// A guide's table of contents (NAV-04): its h2 headings get an id each, and the list links to them.

const ENTITIES: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", "#39": "'", nbsp: " " };

/** The body with an id on every h2 (an existing id is kept), and the headings in order. */
export function withHeadingIds(html: string): { html: string; headings: { id: string; text: string }[] } {
  const headings: { id: string; text: string }[] = [];
  const out = html.replace(/<h2(\s[^<>]*)?>([\s\S]*?)<\/h2>/gi, (whole, attrs: string | undefined, inner: string) => {
    const text = inner.replace(/<[^<>]*>/g, "").replace(/&(amp|lt|gt|quot|apos|#39|nbsp);/g, (_, name: string) => ENTITIES[name]).replace(/\s+/g, " ").trim();
    if (!text) return whole;
    const own = /\sid\s*=\s*["']([^"']+)["']/i.exec(attrs ?? "")?.[1];
    const id = own ?? `section-${headings.length + 1}`;
    headings.push({ id, text });
    return own ? whole : `<h2${attrs ?? ""} id="${id}">${inner}</h2>`;
  });
  return { html: out, headings };
}
