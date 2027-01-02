import { compareTextLines, type LineChange } from "../models/lineDiff";

const diffMarkers: Record<LineChange["kind"], string> = {
  unchanged: " ",
  added: "+",
  removed: "-",
};

export const suggestionDiff = (source: string, replacement: string): string =>
  compareTextLines(source, replacement)
    .map(({ kind, text }) => `${diffMarkers[kind]}${text}`)
    .join("\n");
