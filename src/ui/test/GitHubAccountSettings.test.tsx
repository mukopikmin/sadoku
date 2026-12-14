import { afterEach, expect, it, vi } from "vitest";
import { SettingsDialog } from "../components/SettingsDialog";
import { cleanup, fireEvent, render, screen, waitFor } from "./testUtils";

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const settings = {
  codeWrap: "scroll" as const,
  excludedDirectories: [],
  fontScale: 1,
  markdownExtensions: [".md"],
  maxDepth: 8,
  maxFiles: 500,
  showHighlightBoundaries: false,
  showHtmlComments: true,
  theme: "light" as const,
  wideLayout: false,
  wideTables: false,
  inlineComments: false,
};

it("shows the GitHub CLI authenticated account in settings", async () => {
  vi.stubGlobal(
    "fetch",
    vi.fn().mockResolvedValue({
      json: () =>
        Promise.resolve({
          account: {
            avatarUrl: "https://avatars.githubusercontent.com/u/583231",
            login: "octocat",
            name: "The Octocat",
          },
          ok: true,
        }),
      ok: true,
    }),
  );
  const onOpenChange = vi.fn();
  render(
    <SettingsDialog
      onCodeWrapModeChange={vi.fn()}
      onDirectoryLimitsChange={vi.fn()}
      onExcludedDirectoriesChange={vi.fn()}
      onFontScaleChange={vi.fn()}
      onMarkdownExtensionsChange={vi.fn()}
      onOpenChange={onOpenChange}
      onRetry={vi.fn()}
      onShowHighlightBoundariesChange={vi.fn()}
      onShowHtmlCommentsChange={vi.fn()}
      onThemeModeChange={vi.fn()}
      onWideLayoutChange={vi.fn()}
      onWideTablesChange={vi.fn()}
      onInlineCommentsChange={vi.fn()}
      open
      settingsState={{ status: "ready", settings }}
    />,
  );

  expect(await screen.findByText("The Octocat")).toBeTruthy();
  expect(screen.getByText("@octocat")).toBeTruthy();
  expect(
    screen.getByAltText("octocat's GitHub avatar").getAttribute("src"),
  ).toBe("https://avatars.githubusercontent.com/u/583231");
  expect(fetch).toHaveBeenCalledWith("/__sadoku/github-account");

  fireEvent.click(screen.getByRole("button", { name: "Close settings" }));
  await waitFor(() => expect(onOpenChange).toHaveBeenCalledWith(false));
});
