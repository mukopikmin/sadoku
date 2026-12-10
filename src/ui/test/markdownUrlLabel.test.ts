import { describe, expect, it } from "vitest";
import { fitMarkdownUrl, getMarkdownUrl } from "../markdown/renderers/urlLabel";

const fit = (address: string, width: number) => {
  const url = getMarkdownUrl(address, address);
  if (!url) throw new Error(`Expected a web URL: ${address}`);
  return fitMarkdownUrl(url, (candidate) => candidate.length <= width);
};

describe("Markdown URL labels", () => {
  it("keeps a URL that fits as written", () => {
    const url = "https://docs.example.com/pages?lang=ja#intro";
    expect(fit(url, url.length)).toBe(url);
  });

  it("keeps the full hostname and both ends of a long path", () => {
    for (const page of ["overview", "settings"]) {
      const url = `https://admin.docs.example.com/projects/long-project-name/pages/${page}`;
      expect(fit(url, 44)).toBe(`admin.docs.example.com/projects/…/${page}`);
    }
  });

  it("keeps a distinguishing query parameter or fragment when it fits", () => {
    for (const id of ["alpha", "bravo"]) {
      const url = `https://docs.example.com/view?id=${id}&tracking=some-very-long-value`;
      expect(fit(url, 32)).toBe(`docs.example.com/view?id=${id}…`);
    }
    const url =
      "https://docs.example.com/view?tracking=some-very-long-value#details";
    expect(fit(url, 32)).toBe("docs.example.com/view…#details");
    expect(
      fit(
        "https://docs.example.com/view?tracking=some-very-long-value&id=alpha",
        32,
      ),
    ).toBe("docs.example.com/view?…&id=alpha");
  });

  it("drops the path tail if only the hostname and omission marker fit", () => {
    expect(fit("https://docs.example.com/projects/settings", 18)).toBe(
      "docs.example.com/…",
    );
  });

  it("allows a hostname wider than the available space to wrap in full", () => {
    expect(fit("https://long.subdomain.docs.example.com/path", 12)).toBe(
      "long.subdomain.docs.example.com/…",
    );
    expect(fit("https://long.subdomain.docs.example.com", 12)).toBe(
      "long.subdomain.docs.example.com",
    );
  });

  it("leaves authored link labels, email addresses, and anchors alone", () => {
    expect(getMarkdownUrl("the guide", "https://example.com")).toBeUndefined();
    expect(
      getMarkdownUrl("https://other.example.com", "https://example.com"),
    ).toBeUndefined();
    expect(
      getMarkdownUrl("hello@example.com", "mailto:hello@example.com"),
    ).toBeUndefined();
    expect(getMarkdownUrl("#heading", "#heading")).toBeUndefined();
  });
});
