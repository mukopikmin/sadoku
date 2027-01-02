import { afterEach, describe, expect, it, vi } from "vitest";
import { LocalDocumentImageContext } from "../markdown/renderers/image";
import { ReadOnlyMarkdownPreview } from "../pages/markdown/ReadOnlyMarkdownPreview";
import { renderMarkdown } from "./markdownPreviewTestUtils";
import { fireEvent, render, screen, waitFor, within } from "./testUtils";

vi.mock("../markdown/mermaid", () => ({
  initializeMermaid: vi.fn(async () => {}),
}));

afterEach(() => vi.restoreAllMocks());

const setLoadedImageSize = (image: HTMLImageElement) => {
  vi.spyOn(image, "complete", "get").mockReturnValue(true);
  vi.spyOn(image, "naturalWidth", "get").mockReturnValue(1200);
  vi.spyOn(image, "naturalHeight", "get").mockReturnValue(800);
  fireEvent.load(image);
};

describe("Markdown image zoom", () => {
  it("fits a loaded standalone image and zooms it without changing the original image", async () => {
    vi.spyOn(HTMLElement.prototype, "clientWidth", "get").mockReturnValue(600);
    vi.spyOn(HTMLElement.prototype, "clientHeight", "get").mockReturnValue(500);
    renderMarkdown('![Screenshot](capture.png "Screen capture")');
    const image = screen.getByRole<HTMLImageElement>("img", {
      name: "Screenshot",
    });
    const trigger = screen.getByRole<HTMLButtonElement>("button", {
      name: "Zoom image (Screenshot)",
    });
    expect(trigger.disabled).toBe(true);
    fireEvent.error(image);
    expect(trigger.disabled).toBe(true);

    setLoadedImageSize(image);
    expect(trigger.disabled).toBe(false);
    trigger.focus();
    fireEvent.click(trigger);
    const dialog = await screen.findByRole("dialog", { name: "Zoomed image" });
    const enlarged = within(dialog).getByRole("img", { name: "Screenshot" });
    expect(enlarged.getAttribute("src")).toBe("capture.png");
    expect(enlarged.getAttribute("title")).toBe("Screen capture");

    const viewport = within(dialog).getByRole("region", {
      name: "Zoomed image viewport",
    });
    expect(viewport.tabIndex).toBe(0);
    const width = () => viewport.style.getPropertyValue("--media-zoom-width");
    expect(width()).toBe("600px");
    fireEvent.click(
      within(dialog).getByRole("button", { name: "Zoom in image" }),
    );
    expect(width()).toBe("750px");
    fireEvent.click(
      within(dialog).getByRole("button", { name: "Zoom out image" }),
    );
    expect(width()).toBe("600px");
    const pinch = new WheelEvent("wheel", {
      ctrlKey: true,
      deltaY: -Math.log(2) / 0.01,
      clientX: 300,
      clientY: 250,
      cancelable: true,
    });
    viewport.dispatchEvent(pinch);
    expect(pinch.defaultPrevented).toBe(true);
    expect(width()).toBe("1200px");
    fireEvent.click(
      within(dialog).getByRole("button", { name: "Fit image to view" }),
    );
    expect(width()).toBe("600px");

    fireEvent.click(
      within(dialog).getByRole("button", { name: "Close image zoom" }),
    );
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    await waitFor(() => expect(document.activeElement).toBe(trigger));
    expect(screen.getByRole("img", { name: "Screenshot" })).toBe(image);
  });

  it("keeps the Zoom button outside a link containing an image", async () => {
    renderMarkdown("[**![Screenshot](capture.png)**](https://example.com)");
    const link = screen.getByRole("link", { name: "Screenshot" });
    const image = within(link).getByRole<HTMLImageElement>("img", {
      name: "Screenshot",
    });
    setLoadedImageSize(image);
    const trigger = screen.getByRole("button", {
      name: "Zoom image (Screenshot)",
    });
    expect(link.getAttribute("href")).toBe("https://example.com");
    expect(link.contains(trigger)).toBe(false);

    fireEvent.click(trigger);
    const dialog = await screen.findByRole("dialog", { name: "Zoomed image" });
    expect(
      within(dialog)
        .getByRole("img", { name: "Screenshot" })
        .getAttribute("src"),
    ).toBe("capture.png");
  });

  it.each([
    ["inline image", "Build ![Badge](badge.png) passed."],
    ["linked inline image", "Build [![Badge](badge.png)](https://example.com)"],
    [
      "link with text and an image",
      "[Build ![Badge](badge.png)](https://example.com)",
    ],
    [
      "second line of a quote paragraph",
      "> Build status\n> ![Badge](badge.png)",
    ],
    ["heading", "## ![Badge](badge.png)"],
    [
      "paragraph with multiple images",
      "![Badge](badge.png) ![Other](other.png)",
    ],
  ])("renders a %s without a Zoom button", (_label, markdown) => {
    renderMarkdown(markdown);
    setLoadedImageSize(
      screen.getByRole<HTMLImageElement>("img", { name: "Badge" }),
    );
    expect(screen.queryByRole("button", { name: /Zoom image/ })).toBeNull();
  });

  it("shows Zoom for a standalone reference image in a list item", () => {
    renderMarkdown(
      "- ![Screenshot][capture]\n- More details\n\n[capture]: capture.png",
    );
    expect(
      screen.getByRole("button", { name: "Zoom image (Screenshot)" }),
    ).not.toBeNull();
  });

  it("opens the document image URL for a local relative image", async () => {
    render(
      <LocalDocumentImageContext.Provider value={23}>
        <ReadOnlyMarkdownPreview
          markdown="![Local capture](./images/capture.png)"
          showHtmlComments
          theme="default"
        />
      </LocalDocumentImageContext.Provider>,
    );
    const image = screen.getByRole<HTMLImageElement>("img", {
      name: "Local capture",
    });
    const src = "/__sadoku/documents/23/image?path=.%2Fimages%2Fcapture.png";
    expect(image.getAttribute("src")).toBe(src);
    setLoadedImageSize(image);
    fireEvent.click(
      screen.getByRole("button", { name: "Zoom image (Local capture)" }),
    );
    const dialog = await screen.findByRole("dialog", { name: "Zoomed image" });
    const enlarged = within(dialog).getByRole("img", { name: "Local capture" });
    expect(enlarged.getAttribute("src")).toBe(src);
  });
});
