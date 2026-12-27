import {
  Button,
  Group,
  HStack,
  IconButton,
  Menu,
  Portal,
  Spinner,
  Text,
} from "@chakra-ui/react";
import { ChevronDown } from "lucide-react";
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
  const actionsDisabled =
    loading || save.isPending || remove.isPending || Boolean(loadError);
  const canApply =
    savedFilter && (savedFilter.query !== "" || savedFilter.tags.length > 0);
  const saveCurrentFilter = () => {
    if (actionsDisabled || !hasCriteria) return;
    save.mutate(criteria, {
      onSuccess: () =>
        toaster.create({ title: "Filter saved", type: "success" }),
    });
  };
  return (
    <>
      {(hasCriteria || savedFilter || loadError) && (
        <HStack align="center" gap="2" wrap="wrap">
          {hasCriteria && !savedFilter && (
            <Button
              disabled={actionsDisabled}
              loading={save.isPending}
              size="sm"
              variant="outline"
              onClick={saveCurrentFilter}
            >
              Save filter
            </Button>
          )}
          {savedFilter && (
            <>
              <Menu.Root positioning={{ placement: "bottom-end" }}>
                <Group attached>
                  <Button
                    disabled={actionsDisabled || !canApply}
                    size="sm"
                    variant="outline"
                    onClick={() => onApply(savedFilter)}
                  >
                    Apply saved filter
                  </Button>
                  <Menu.Trigger asChild>
                    <IconButton
                      aria-label="Saved filter actions"
                      aria-busy={save.isPending}
                      disabled={Boolean(loadError)}
                      size="sm"
                      variant="outline"
                    >
                      {save.isPending ? (
                        <Spinner aria-hidden="true" size="xs" />
                      ) : (
                        <ChevronDown aria-hidden="true" />
                      )}
                    </IconButton>
                  </Menu.Trigger>
                </Group>
                <Portal>
                  <Menu.Positioner>
                    <Menu.Content>
                      <Menu.Item
                        value="replace"
                        disabled={actionsDisabled || !hasCriteria}
                        onClick={saveCurrentFilter}
                      >
                        Replace saved filter
                      </Menu.Item>
                      <Menu.Item
                        value="delete"
                        disabled={actionsDisabled}
                        onClick={() => {
                          if (actionsDisabled) return;
                          save.reset();
                          setConfirmDelete(true);
                        }}
                      >
                        Delete saved filter
                      </Menu.Item>
                    </Menu.Content>
                  </Menu.Positioner>
                </Portal>
              </Menu.Root>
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
