import { Flex, IconButton, Text } from "@chakra-ui/react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Check } from "lucide-react";
import { createContext, useContext } from "react";
import { applySuggestion } from "../api/suggestions";
import { Tooltip } from "../components/ui/tooltip";
import {
  documentCommentsQueryKey,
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
  const apply = useMutation({
    mutationFn: () => applySuggestion(documentId, commentId, replacement),
    onSuccess: async () => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: previewDocumentsQueryKey }),
        queryClient.invalidateQueries({ queryKey: documentCommentsQueryKey }),
      ]);
    },
  });
  return (
    <Flex align="center" gap="2" wrap="wrap">
      {apply.isError && (
        <Text role="alert" textStyle="sm" color="fg.error">
          {apply.error.message}
        </Text>
      )}
      {apply.isSuccess ? (
        <Text role="status" textStyle="sm">
          Applied to {apply.data}
        </Text>
      ) : (
        <Tooltip content="Apply suggestion">
          <IconButton
            aria-busy={apply.isPending}
            aria-label="Apply suggestion"
            type="button"
            size="xs"
            variant="ghost"
            loading={apply.isPending}
            disabled={apply.isPending}
            onClick={() => apply.mutate()}
          >
            <Check aria-hidden="true" />
          </IconButton>
        </Tooltip>
      )}
    </Flex>
  );
};
