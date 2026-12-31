import { chakra, Icon } from "@chakra-ui/react";
import { ExternalLink } from "lucide-react";
import { useLayoutEffect, useRef, useState } from "react";
import { fitMarkdownUrl, type MarkdownUrl } from "./urlLabel";

const iconSize = "0.875em";
const iconStartGap = "0.1875em";
const iconEndGap = "0.25em";
const iconSpace = `calc(${iconSize} + ${iconStartGap} + ${iconEndGap})`;

const findLineContainer = (link: HTMLElement): HTMLElement | null => {
  let parent = link.parentElement;
  while (parent) {
    const { display } = getComputedStyle(parent);
    if (display !== "inline" && display !== "contents") return parent;
    parent = parent.parentElement;
  }
  return null;
};

const useMarkdownUrlLabel = (url: MarkdownUrl) => {
  const labelRef = useRef<HTMLSpanElement>(null);
  const measurementRef = useRef<HTMLSpanElement>(null);
  const [label, setLabel] = useState(url.label);

  useLayoutEffect(() => {
    const element = labelRef.current;
    const measurement = measurementRef.current;
    const container = element && findLineContainer(element);
    if (!container || !measurement) return;

    const style = getComputedStyle(container);
    let width =
      container.clientWidth -
      parseFloat(style.paddingLeft) -
      parseFloat(style.paddingRight);
    const update = () => {
      if (!(width > 0)) return;
      const fitted = fitMarkdownUrl(url, (candidate) => {
        measurement.textContent = candidate;
        return measurement.getBoundingClientRect().width <= width;
      });
      measurement.textContent = "";
      setLabel(fitted);
    };

    update();
    const observer = new ResizeObserver(([entry]) => {
      width = entry.contentRect.width;
      update();
    });
    observer.observe(container);
    const fonts = container.ownerDocument.fonts;
    fonts?.addEventListener("loadingdone", update);
    return () => {
      observer.disconnect();
      fonts?.removeEventListener("loadingdone", update);
    };
  }, [url]);

  return { label, labelRef, measurementRef };
};

export const MarkdownUrlLabel = ({ url }: { url: MarkdownUrl }) => {
  const { label, labelRef, measurementRef } = useMarkdownUrlLabel(url);
  return (
    <chakra.span
      ref={labelRef}
      display="inline-block"
      maxW="100%"
      position="relative"
      verticalAlign="top"
      dir="ltr"
    >
      {/* Keep the preferred width of auto-sized table columns stable when the label shortens. */}
      <chakra.span
        data-markdown-url-sizer={url.label}
        display="none"
        h="0"
        overflow="hidden"
        overflowWrap="anywhere"
        visibility="hidden"
        pe={iconSpace}
        _before={{ content: "attr(data-markdown-url-sizer)" }}
        aria-hidden="true"
      />
      <chakra.span
        position="absolute"
        inset="0"
        overflow="hidden"
        visibility="hidden"
        aria-hidden="true"
      >
        <chakra.span
          ref={measurementRef}
          display="inline-block"
          whiteSpace="nowrap"
          pe={iconSpace}
        />
      </chakra.span>
      <chakra.span overflowWrap="anywhere">
        {label}
        <MarkdownExternalLinkIcon />
      </chakra.span>
    </chakra.span>
  );
};

export const MarkdownExternalLinkIcon = () => (
  <Icon
    asChild
    display="inline-block"
    boxSize={iconSize}
    ms={iconStartGap}
    me={iconEndGap}
    verticalAlign="-0.125em"
    aria-hidden="true"
  >
    <ExternalLink />
  </Icon>
);
