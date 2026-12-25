import { Button, HStack, Text } from "@chakra-ui/react";
import { useState } from "react";
import { useDocumentFilterMutations } from "../hooks/useDocumentFilter";
import type {
  DocumentFilter,
  DocumentFilterCriteria,
} from "../models/documentFilter";
import { ConfirmDialog } from "./ConfirmDialog";
import { toaster } from "./ui/toaster";

type Props = {
  criteria: DocumentFilterCriteria;
  savedFilter?: DocumentFilter | null;
  loadError?: string;
  onApply: (filter: DocumentFilter) => void;
  onRetry: () => void;
  loading: boolean;
};

export const SavedDocumentFilter = ({
  criteria,
  savedFilter,
  loadError,
  onApply,
  onRetry,
  loading,
}: Props) => {
  const { save, remove } = useDocumentFilterMutations();
  const [confirmDelete, setConfirmDelete] = useState(false);
  const hasCriteria = criteria.query !== "" || criteria.tagIds.length > 0;
  const busy = loading || save.isPending || remove.isPending;
  const canApply =
    savedFilter && (savedFilter.query !== "" || savedFilter.tags.length > 0);
  return (
    <>
      {(hasCriteria || savedFilter || loadError) && (
        <HStack align="center" gap="2" wrap="wrap">
          {hasCriteria && (
            <Button
              disabled={busy || Boolean(loadError)}
              loading={save.isPending}
              size="sm"
              variant="outline"
              onClick={() =>
                save.mutate(criteria, {
                  onSuccess: () =>
                    toaster.create({ title: "Filter saved", type: "success" }),
                })
              }
            >
              {savedFilter ? "Replace saved filter" : "Save filter"}
            </Button>
          )}
          {savedFilter && (
            <>
              <Button
                disabled={busy || Boolean(loadError) || !canApply}
                size="sm"
                variant="outline"
                onClick={() => onApply(savedFilter)}
              >
                Apply saved filter
              </Button>
              <Button
                disabled={busy || Boolean(loadError)}
                size="sm"
                variant="ghost"
                onClick={() => {
                  save.reset();
                  setConfirmDelete(true);
                }}
              >
                Delete saved filter
              </Button>
              {!canApply && (
                <Text color="fg.muted" fontSize="sm">
                  The saved filter has no remaining criteria.
                </Text>
              )}
            </>
          )}
          {save.error && (
            <Text color="fg.error" fontSize="sm" role="alert">
              {save.error.message}
            </Text>
          )}
          {loadError && (
            <>
              <Text color="fg.error" fontSize="sm" role="alert">
                {loadError}
              </Text>
              <Button
                size="sm"
                variant="ghost"
                loading={loading}
                onClick={onRetry}
              >
                Retry loading filter
              </Button>
            </>
          )}
        </HStack>
      )}
      <ConfirmDialog
        title="Delete saved filter"
        confirmLabel="Delete"
        confirmColorPalette="red"
        open={confirmDelete}
        isPending={remove.isPending}
        onOpenChange={(open) => {
          setConfirmDelete(open);
          if (!open) remove.reset();
        }}
        onConfirm={() =>
          remove.mutate(undefined, { onSuccess: () => setConfirmDelete(false) })
        }
      >
        Delete the saved search and tags?
        {remove.error && (
          <Text as="span" display="block" color="fg.error" role="alert">
            {remove.error.message}
          </Text>
        )}
      </ConfirmDialog>
    </>
  );
};
