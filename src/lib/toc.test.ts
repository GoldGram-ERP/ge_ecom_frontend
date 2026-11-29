import { describe, expect, it } from "vitest";
import { withHeadingIds } from "./toc";

describe("guide table of contents (NAV-04)", () => {
  it("numbers each h2, keeps an existing id, and lists the plain heading text", () => {
    const { html, headings } = withHeadingIds('<p>x</p><h2>Why <b>gold</b> &amp; bars</h2><h3>a</h3><h2 id="cost">Cost</h2><h2> </h2>');
    expect(headings).toEqual([
      { id: "section-1", text: "Why gold & bars" },
      { id: "cost", text: "Cost" },
    ]);
    expect(html).toBe('<p>x</p><h2 id="section-1">Why <b>gold</b> &amp; bars</h2><h3>a</h3><h2 id="cost">Cost</h2><h2> </h2>');
  });

  it("changes nothing in a body without h2", () => {
    expect(withHeadingIds("<p>only text</p>")).toEqual({ html: "<p>only text</p>", headings: [] });
  });
});
