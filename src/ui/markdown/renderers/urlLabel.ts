export type MarkdownUrl = {
  label: string;
  host: string;
  path: string;
  suffix: string;
};

export const getMarkdownUrl = (
  label: unknown,
  href: string | undefined,
): MarkdownUrl | undefined => {
  if (typeof label !== "string" || !href) return;
  const parts = /^(?:https?:\/\/|(?=www\.))[^/?#]+([^?#]*)([?#].*)?$/i.exec(
    label,
  );
  if (!parts) return;
  try {
    const destination = new URL(href);
    const address = /^www\./i.test(label)
      ? `${destination.protocol}//${label}`
      : label;
    if (
      !["http:", "https:"].includes(destination.protocol) ||
      new URL(address).href !== destination.href
    ) {
      return;
    }
    const [, path, suffix = ""] = parts;
    return { label, host: destination.host, path, suffix };
  } catch {
    return;
  }
};

export const fitMarkdownUrl = (
  { label, host, path, suffix }: MarkdownUrl,
  fits: (text: string) => boolean,
): string => {
  if (fits(label)) return label;

  const firstBoundary = path.indexOf("/", 1);
  const lastBoundary = path.lastIndexOf(
    "/",
    path.length - (path.endsWith("/") ? 2 : 1),
  );
  const tail = path.slice(lastBoundary + 1);
  const tailEnd = Array.from(tail).slice(-12).join("");
  const suffixMarker = suffix && `${suffix[0]}…`;
  const fragmentStart = suffix.indexOf("#");
  const query = fragmentStart < 0 ? suffix : suffix.slice(0, fragmentStart);
  const fragment = fragmentStart < 0 ? "" : suffix.slice(fragmentStart);
  const suffixHints = [suffix];
  if (query && fragment) suffixHints.push(`…${fragment}`);
  if (query.startsWith("?")) {
    const firstSeparator = query.indexOf("&");
    if (firstSeparator > 0) {
      suffixHints.push(`${query.slice(0, firstSeparator)}…`);
      suffixHints.push(`?…${query.slice(query.lastIndexOf("&"))}`);
    } else if (fragment) {
      suffixHints.push(`${query}…`);
    }
  }

  const paths = [path];
  if (firstBoundary > 0 && firstBoundary < lastBoundary) {
    paths.push(`${path.slice(0, firstBoundary + 1)}…/${tail}`);
  }
  if (lastBoundary > 0) paths.push(`/…/${tail}`);
  if (tailEnd && (tailEnd !== tail || lastBoundary > 0))
    paths.push(`/…${tailEnd}`);

  const candidates = [
    ...paths.flatMap((part) =>
      suffixHints.map((hint) => `${host}${part}${hint}`),
    ),
    ...paths.map((part) => `${host}${part}${suffixMarker}`),
  ];
  // Keep the full host when even the shortest path abbreviation cannot fit.
  return (
    [...new Set(candidates)].find(fits) ??
    `${host}${path ? "/…" : suffixMarker}`
  );
};
