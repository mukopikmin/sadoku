import {
  Box,
  Button,
  CloseButton,
  Dialog,
  HStack,
  IconButton,
  Portal,
  VisuallyHidden,
} from "@chakra-ui/react";
import { Minus, Plus } from "lucide-react";
import { useLayoutEffect, useRef, useState } from "react";
import { Tooltip } from "../components/ui/tooltip";
import { initializeMediaZoom, type ZoomSource } from "./mediaZoom";

const useMediaZoom = (source: ZoomSource) => {
  const viewportRef = useRef<HTMLDivElement>(null);
  const zoomRef = useRef<ReturnType<typeof initializeMediaZoom>>(null);

  useLayoutEffect(() => {
    const viewport = viewportRef.current;
    if (!viewport) return;
    const zoom = initializeMediaZoom(viewport, source);
    zoomRef.current = zoom;
    return () => {
      zoom.destroy();
      zoomRef.current = null;
    };
  }, [source]);

  return {
    viewportRef,
    fit: () => zoomRef.current?.fit(),
    zoomIn: () => zoomRef.current?.zoomIn(),
    zoomOut: () => zoomRef.current?.zoomOut(),
  };
};

type MediaKind = "image" | "Mermaid diagram";

const MediaZoomContent = ({
  source,
  kind,
}: {
  source: ZoomSource;
  kind: MediaKind;
}) => {
  const { viewportRef, fit, zoomIn, zoomOut } = useMediaZoom(source);
  return (
    <>
      <Dialog.Header>
        <Dialog.Title asChild>
          <VisuallyHidden>Zoomed {kind}</VisuallyHidden>
        </Dialog.Title>
        <HStack gap="2" flexWrap="wrap" pe="8">
          <Tooltip content="Zoom out">
            <IconButton
              aria-label={`Zoom out ${kind}`}
              onClick={zoomOut}
              size="sm"
              variant="outline"
            >
              <Minus />
            </IconButton>
          </Tooltip>
          <Tooltip content="Zoom in">
            <IconButton
              aria-label={`Zoom in ${kind}`}
              onClick={zoomIn}
              size="sm"
              variant="outline"
            >
              <Plus />
            </IconButton>
          </Tooltip>
          <Button
            aria-label={`Fit ${kind} to view`}
            onClick={fit}
            size="sm"
            variant="outline"
          >
            Fit to view
          </Button>
        </HStack>
      </Dialog.Header>
      <Dialog.CloseTrigger asChild>
        <CloseButton aria-label={`Close ${kind} zoom`} size="sm" />
      </Dialog.CloseTrigger>
      <Dialog.Body display="flex" minH="0">
        <Box
          aria-label={`Zoomed ${kind} viewport`}
          className="media-zoom-scroller"
          flex="1"
          minH="0"
          minW="0"
          overflow="auto"
          overflowAnchor="none"
          ref={viewportRef}
          role="region"
          scrollbarGutter="stable"
          tabIndex={0}
        />
      </Dialog.Body>
    </>
  );
};

export const MediaZoomDialog = ({
  getSource,
  kind,
  alt,
  disabled,
  overlay,
}: {
  getSource: () => ZoomSource | null | undefined;
  kind: MediaKind;
  alt?: string;
  disabled?: boolean;
  overlay?: boolean;
}) => {
  const [source, setSource] = useState<ZoomSource | null>(null);
  const triggerLabel = alt ? `Zoom ${kind} (${alt})` : `Zoom ${kind}`;

  return (
    <Dialog.Root
      lazyMount
      onOpenChange={({ open }) =>
        setSource(open ? (getSource() ?? null) : null)
      }
      open={source !== null}
      size="cover"
      unmountOnExit
    >
      <Tooltip content={`Zoom ${kind}`}>
        <Dialog.Trigger asChild>
          <Button
            aria-label={triggerLabel}
            bg="canvas"
            color="fg"
            disabled={disabled}
            flexShrink="0"
            ms={overlay ? undefined : "1"}
            onClick={(event) => event.stopPropagation()}
            position={overlay ? "absolute" : undefined}
            right={overlay ? "2" : undefined}
            size="xs"
            top={overlay ? "2" : undefined}
            type="button"
            userSelect="none"
            variant="outline"
            verticalAlign="middle"
          >
            Zoom
          </Button>
        </Dialog.Trigger>
      </Tooltip>
      <Portal>
        <Dialog.Backdrop />
        <Dialog.Positioner onClick={(event) => event.stopPropagation()}>
          <Dialog.Content>
            {source && <MediaZoomContent source={source} kind={kind} />}
          </Dialog.Content>
        </Dialog.Positioner>
      </Portal>
    </Dialog.Root>
  );
};
