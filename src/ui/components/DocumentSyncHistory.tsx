import {
  Button,
  CloseButton,
  Dialog,
  IconButton,
  Link,
  List,
  Portal,
  Stack,
  Text,
} from "@chakra-ui/react";
import { RefreshCw } from "lucide-react";
import { useDocumentSyncHistory } from "../hooks/useDocumentSyncHistory";
import { Tooltip } from "./ui/tooltip";

const SyncHistoryBody = ({ documentId }: { documentId: number }) => {
  const history = useDocumentSyncHistory(documentId);
  if (history.status === "loading") {
    return <Text role="status">Loading sync history…</Text>;
  }
  if (history.status === "error") {
    return (
      <Stack align="start" gap="3">
        <Text role="alert">Could not load sync history.</Text>
        <Button size="sm" variant="outline" onClick={history.retry}>
          Retry
        </Button>
      </Stack>
    );
  }
  if (history.status === "empty") return <Text>No sync history yet.</Text>;
  return (
    <Stack align="start" gap="4">
      <List.Root as="ol" role="list" variant="plain" gap="3" maxW="full">
        {history.events.map(({ id, url, syncedAt }) => (
          <List.Item key={id.toString()}>
            <Stack gap="1">
              <Text asChild color="fg.muted" fontSize="sm">
                <time dateTime={syncedAt}>
                  {new Date(syncedAt).toLocaleString()}
                </time>
              </Text>
              <Link
                overflowWrap="anywhere"
                href={url}
                target="_blank"
                rel="noreferrer"
              >
                {url}
              </Link>
            </Stack>
          </List.Item>
        ))}
      </List.Root>
      {history.nextPageError && (
        <Text role="alert">Could not load older syncs.</Text>
      )}
      {history.more && (
        <Button
          size="sm"
          variant="outline"
          disabled={history.fetching}
          loading={history.loadingMore}
          loadingText="Loading older syncs…"
          onClick={history.more}
        >
          Load older syncs
        </Button>
      )}
    </Stack>
  );
};

export const DocumentSyncHistory = ({ documentId }: { documentId: number }) => (
  <Dialog.Root
    lazyMount
    unmountOnExit
    placement="center"
    scrollBehavior="inside"
  >
    <Tooltip content="Sync history">
      <span style={{ display: "inline-flex" }}>
        <Dialog.Trigger asChild>
          <IconButton
            aria-label="Sync history"
            type="button"
            size="sm"
            variant="outline"
          >
            <RefreshCw aria-hidden="true" />
          </IconButton>
        </Dialog.Trigger>
      </span>
    </Tooltip>
    <Portal>
      <Dialog.Backdrop />
      <Dialog.Positioner>
        <Dialog.Content>
          <Dialog.Header>
            <Dialog.Title>Sync history</Dialog.Title>
          </Dialog.Header>
          <Dialog.Body pb="6">
            <Dialog.Context>
              {({ open }) =>
                open && <SyncHistoryBody documentId={documentId} />
              }
            </Dialog.Context>
          </Dialog.Body>
          <Dialog.CloseTrigger asChild>
            <CloseButton aria-label="Close sync history" size="sm" />
          </Dialog.CloseTrigger>
        </Dialog.Content>
      </Dialog.Positioner>
    </Portal>
  </Dialog.Root>
);
