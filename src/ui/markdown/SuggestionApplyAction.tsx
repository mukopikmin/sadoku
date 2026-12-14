import { Button, Flex, Text } from "@chakra-ui/react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { createContext, useContext } from "react";
import { applySuggestion } from "../api/suggestions";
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
        <Button
          type="button"
          size="xs"
          variant="outline"
          loading={apply.isPending}
          disabled={apply.isPending}
          loadingText="Applying suggestion"
          onClick={() => apply.mutate()}
        >
          Apply suggestion
        </Button>
      )}
    </Flex>
  );
};
