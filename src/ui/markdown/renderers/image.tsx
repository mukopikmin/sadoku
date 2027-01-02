import { Box, chakra } from "@chakra-ui/react";
import {
  createContext,
  useCallback,
  useContext,
  useRef,
  useState,
  type ComponentProps,
} from "react";
import { createPortal } from "react-dom";
import { documentImageUrl } from "../../api/document";
import { MediaZoomDialog } from "../MediaZoomDialog";
import type { MarkdownComponentProps } from "../rendererTypes";
import { LinkedImageZoomHost } from "./link";

export const LocalDocumentImageContext = createContext<number | undefined>(
  undefined,
);

const isLoaded = (image: HTMLImageElement) =>
  image.complete && image.naturalWidth > 0 && image.naturalHeight > 0;

export const MarkdownImage = ({
  node: _node,
  "data-standalone-image": standalone,
  src,
  ...props
}: MarkdownComponentProps<"img">) =>
  standalone && src ? (
    <ZoomableMarkdownImage {...props} src={src} />
  ) : (
    <chakra.img maxW="100%" h="auto" {...props} src={src} />
  );

const ZoomableMarkdownImage = ({
  src,
  onLoad,
  onError,
  ...props
}: ComponentProps<"img"> & { src: string }) => {
  const sourceRef = useRef<HTMLImageElement>(null);
  const [loadedSrc, setLoadedSrc] = useState<string>();
  const linkZoomHost = useContext(LinkedImageZoomHost);
  const setSource = useCallback(
    (source: HTMLImageElement | null) => {
      sourceRef.current = source;
      if (source) setLoadedSrc(isLoaded(source) ? src : undefined);
    },
    [src],
  );
  const image = (
    <chakra.img
      maxW="100%"
      minW="0"
      h="auto"
      {...props}
      ref={setSource}
      src={src}
      onLoad={(event) => {
        setLoadedSrc(isLoaded(event.currentTarget) ? src : undefined);
        onLoad?.(event);
      }}
      onError={(event) => {
        setLoadedSrc(undefined);
        onError?.(event);
      }}
    />
  );
  const zoom = (
    <MediaZoomDialog
      key={src}
      alt={props.alt}
      disabled={loadedSrc !== src}
      getSource={() => {
        const source = sourceRef.current;
        return source && isLoaded(source) ? source : null;
      }}
      kind="image"
    />
  );

  // A linked image's button belongs next to the link in the DOM.
  if (linkZoomHost !== undefined) {
    return (
      <>
        {image}
        {linkZoomHost && createPortal(zoom, linkZoomHost)}
      </>
    );
  }
  return (
    <Box
      as="span"
      display="inline-flex"
      alignItems="center"
      maxW="100%"
      verticalAlign="middle"
    >
      {image}
      {zoom}
    </Box>
  );
};

export const DocumentMarkdownImage = ({
  src,
  ...props
}: MarkdownComponentProps<"img">) => {
  const documentId = useContext(LocalDocumentImageContext);
  const relative = src && !/^(?:[/\\?#]|[a-z][a-z\d+.-]*:)/i.test(src);
  return (
    <MarkdownImage
      {...props}
      src={
        documentId !== undefined && relative
          ? documentImageUrl(documentId, src)
          : src
      }
    />
  );
};
