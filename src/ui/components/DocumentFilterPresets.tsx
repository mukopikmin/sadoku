import {
  Button,
  Dialog,
  Field,
  HStack,
  Input,
  NativeSelect,
  Portal,
  Text,
} from "@chakra-ui/react";
import { useRef } from "react";
import { useDocumentFilterEditor } from "../hooks/useDocumentFilters";
import type {
  DocumentFilter,
  DocumentFilterCriteria,
} from "../models/documentFilter";
import { ConfirmDialog } from "./ConfirmDialog";

type Props = {
  criteria: DocumentFilterCriteria;
  filters: readonly DocumentFilter[];
  loadError?: string;
  onApply: (filter: DocumentFilter) => void;
  onRetry: () => void;
  pending: boolean;
};

const hasCriteria = (filter: DocumentFilter) =>
  filter.query !== "" || filter.tags.length > 0;

export const DocumentFilterPresets = ({
  criteria,
  filters,
  loadError,
  onApply,
  onRetry,
  pending,
}: Props) => {
  const manager = useDocumentFilterEditor(filters);
  const { editor, selected } = manager;
  const nameInput = useRef<HTMLInputElement>(null);
  const canSave =
    !pending && (criteria.query !== "" || criteria.tagIds.length > 0);
  const saveTitle =
    editor?.type === "save" && editor.id !== undefined
      ? "Update saved filter"
      : "Save document filter";

  return (
    <>
      {(filters.length > 0 || canSave || loadError) && (
        <HStack align="center" gap="2" wrap="wrap">
          {filters.length > 0 && (
            <>
              <NativeSelect.Root size="sm" width="auto" maxW="100%">
                <NativeSelect.Field
                  aria-label="Saved filters"
                  value={selected?.id ?? ""}
                  onChange={(event) =>
                    manager.select(
                      Number(event.currentTarget.value) || undefined,
                    )
                  }
                >
                  <option value="">Saved filters</option>
                  {filters.map((filter) => (
                    <option key={filter.id} value={filter.id}>
                      {hasCriteria(filter)
                        ? filter.name
                        : `${filter.name} (no remaining criteria)`}
                    </option>
                  ))}
                </NativeSelect.Field>
                <NativeSelect.Indicator />
              </NativeSelect.Root>
              {selected && (
                <>
                  <Button
                    disabled={!hasCriteria(selected)}
                    size="sm"
                    variant="outline"
                    onClick={() => onApply(selected)}
                  >
                    Apply
                  </Button>
                  <Button
                    disabled={!canSave}
                    size="sm"
                    variant="ghost"
                    onClick={() => manager.openSave(selected)}
                  >
                    Update…
                  </Button>
                  <Button
                    size="sm"
                    variant="ghost"
                    onClick={() => manager.openDelete(selected)}
                  >
                    Delete…
                  </Button>
                </>
              )}
            </>
          )}
          {canSave && (
            <Button
              size="sm"
              variant="outline"
              onClick={() => manager.openSave()}
            >
              Save filter…
            </Button>
          )}
          {loadError && (
            <>
              <Text color="fg.error" fontSize="sm" role="alert">
                {loadError}
              </Text>
              <Button
                size="sm"
                variant="ghost"
                loading={pending}
                onClick={onRetry}
              >
                Retry loading filters
              </Button>
            </>
          )}
        </HStack>
      )}
      <Dialog.Root
        open={editor?.type === "save"}
        initialFocusEl={() => nameInput.current}
        closeOnEscape={!manager.pending}
        closeOnInteractOutside={!manager.pending}
        onOpenChange={({ open }) => {
          if (!open) manager.close();
        }}
      >
        <Portal>
          <Dialog.Backdrop />
          <Dialog.Positioner>
            <Dialog.Content>
              <form
                onSubmit={(event) => {
                  event.preventDefault();
                  if (canSave) void manager.save(criteria);
                }}
              >
                <Dialog.Header>
                  <Dialog.Title>{saveTitle}</Dialog.Title>
                </Dialog.Header>
                <Dialog.Body>
                  <Field.Root required invalid={Boolean(manager.error)}>
                    <Field.Label>Filter name</Field.Label>
                    <Input
                      ref={nameInput}
                      value={editor?.type === "save" ? editor.name : ""}
                      onChange={(event) =>
                        manager.changeName(event.currentTarget.value)
                      }
                      readOnly={manager.pending}
                    />
                    {manager.error && (
                      <Field.ErrorText role="alert">
                        {manager.error}
                      </Field.ErrorText>
                    )}
                  </Field.Root>
                </Dialog.Body>
                <Dialog.Footer>
                  <Button
                    type="button"
                    variant="outline"
                    disabled={manager.pending}
                    onClick={manager.close}
                  >
                    Cancel
                  </Button>
                  <Button
                    type="submit"
                    loading={manager.pending}
                    disabled={
                      !canSave || editor?.type !== "save" || !editor.name.trim()
                    }
                  >
                    Save
                  </Button>
                </Dialog.Footer>
              </form>
            </Dialog.Content>
          </Dialog.Positioner>
        </Portal>
      </Dialog.Root>
      <ConfirmDialog
        title="Delete saved filter"
        confirmLabel="Delete"
        confirmColorPalette="red"
        open={editor?.type === "delete"}
        isPending={manager.pending}
        onOpenChange={(open) => {
          if (!open) manager.close();
        }}
        onConfirm={manager.remove}
      >
        {editor?.type === "delete" && `Delete “${editor.filter.name}”?`}
        {editor?.type === "delete" && manager.error && (
          <Text as="span" display="block" color="fg.error" role="alert">
            {manager.error}
          </Text>
        )}
      </ConfirmDialog>
    </>
  );
};
