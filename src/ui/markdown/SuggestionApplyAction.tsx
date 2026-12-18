import { IconButton } from "@chakra-ui/react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Check } from "lucide-react";
import { createContext, useContext, useState } from "react";
import { applySuggestion } from "../api/suggestions";
import { ConfirmDialog } from "../components/ConfirmDialog";
import { toaster } from "../components/ui/toaster";
import { Tooltip } from "../components/ui/tooltip";
import {
  documentCommentsQueryKey,
  documentsQueryKey,
  previewDocumentsQueryKey,
} from "../hooks/previewQueryKeys";

export const SuggestionApplyContext = createContext<number | undefined>(
  undefined,
);

export const SuggestionApplyAction = ({
  commentId,
  replacement,
}: {
  commentId: number;
  replacement: string;
}) => {
  const documentId = useContext(SuggestionApplyContext);
  if (documentId === undefined) return null;
  return (
    <ApplyButton
      key={documentId}
      documentId={documentId}
      commentId={commentId}
      replacement={replacement}
    />
  );
};

const ApplyButton = ({
  documentId,
  commentId,
  replacement,
}: {
  documentId: number;
  commentId: number;
  replacement: string;
}) => {
  const queryClient = useQueryClient();
  const [confirmOpen, setConfirmOpen] = useState(false);
  const apply = useMutation({
    mutationFn: () => applySuggestion(documentId, commentId, replacement),
    onSuccess: async (path) => {
      setConfirmOpen(false);
      toaster.create({
        title: "Suggestion applied",
        description: `Updated ${path} and resolved the comment.`,
        type: "success",
        closable: true,
      });
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: documentsQueryKey }),
        queryClient.invalidateQueries({ queryKey: previewDocumentsQueryKey }),
        queryClient.invalidateQueries({ queryKey: documentCommentsQueryKey }),
      ]);
    },
    onError: (error) => {
      setConfirmOpen(false);
      toaster.create({
        title: "Could not apply suggestion",
        description: error.message,
        type: "error",
        closable: true,
      });
    },
  });
  return (
    <>
      {!apply.isSuccess && (
        <Tooltip content="Apply suggestion">
          <IconButton
            aria-busy={apply.isPending}
            aria-label="Apply suggestion"
            type="button"
            size="xs"
            variant="ghost"
            loading={apply.isPending}
            disabled={apply.isPending}
            onClick={() => {
              apply.reset();
              setConfirmOpen(true);
            }}
          >
            <Check aria-hidden="true" />
          </IconButton>
        </Tooltip>
      )}
      <ConfirmDialog
        title="Apply suggestion?"
        confirmLabel="Apply suggestion"
        open={confirmOpen}
        isPending={apply.isPending}
        onOpenChange={setConfirmOpen}
        onConfirm={() => apply.mutate()}
      >
        {replacement === ""
          ? "This deletes the lines selected by the comment from the original file."
          : "This replaces the lines selected by the comment in the original file."}
      </ConfirmDialog>
    </>
  );
};
