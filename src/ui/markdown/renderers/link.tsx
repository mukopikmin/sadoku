import { Link } from "@chakra-ui/react";
import type { Element } from "hast";
import { createContext, useMemo, useState, type ReactNode } from "react";
import type { MarkdownComponentProps } from "../rendererTypes";
import { getMarkdownUrl } from "./urlLabel";
import { MarkdownExternalLinkIcon, MarkdownUrlLabel } from "./urlLink";

export const LinkedImageZoomHost = createContext<
  HTMLSpanElement | null | undefined
>(undefined);

const containsImage = (node: Element): boolean =>
  node.children.some(
    (child) =>
      child.type === "element" &&
      (child.tagName === "img" || containsImage(child)),
  );

const LinkWithImageZoom = ({ link }: { link: ReactNode }) => {
  const [host, setHost] = useState<HTMLSpanElement | null>(null);
  return (
    <LinkedImageZoomHost.Provider value={host}>
      {link}
      <span ref={setHost} />
    </LinkedImageZoomHost.Provider>
  );
};

export const MarkdownLink = ({
  children,
  className,
  node,
  ...props
}: MarkdownComponentProps<"a">) => {
  const isHeadingAnchor =
    className?.split(/\s+/).includes("heading-anchor") ?? false;
  const { href, title } = props;
  const isWebLink = !isHeadingAnchor && /^https?:\/\//i.test(href ?? "");
  const url = useMemo(
    () => (isHeadingAnchor ? undefined : getMarkdownUrl(children, href)),
    [children, href, isHeadingAnchor],
  );
  const linkTitle =
    url && title && title !== url.label
      ? `${title}\n${url.label}`
      : (url?.label ?? title);

  const link = (
    <Link
      className={className}
      color={isHeadingAnchor ? "inherit" : "link"}
      display={isHeadingAnchor || isWebLink ? "inline" : undefined}
      draggable={isHeadingAnchor ? false : undefined}
      rel={isHeadingAnchor ? undefined : "noopener noreferrer"}
      target={isHeadingAnchor ? undefined : "_blank"}
      textDecoration="none"
      userSelect={isHeadingAnchor ? "text" : undefined}
      _hover={isHeadingAnchor ? undefined : { textDecoration: "underline" }}
      {...props}
      aria-label={url?.label ?? props["aria-label"]}
      title={linkTitle}
    >
      {url ? (
        <MarkdownUrlLabel url={url} />
      ) : (
        <>
          {children}
          {isWebLink && <MarkdownExternalLinkIcon />}
        </>
      )}
    </Link>
  );
  return node && containsImage(node) ? <LinkWithImageZoom link={link} /> : link;
};
