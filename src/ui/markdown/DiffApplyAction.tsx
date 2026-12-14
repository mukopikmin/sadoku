import { Button, Flex, Text } from "@chakra-ui/react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { createContext, useContext } from "react";
import { applyFileDiff } from "../api/fileDiff";
import {
  documentCommentsQueryKey,
  previewDocumentsQueryKey,
} from "../hooks/previewQueryKeys";

export const DiffApplyContext = createContext<number | undefined>(undefined);

export const DiffApplyAction = ({ diff }: { diff: string }) => {
  const documentId = useContext(DiffApplyContext);
  if (documentId === undefined || !/^--- .+\n\+\+\+ .+\n@@ /m.test(diff)) {
    return null;
  }
  return <ApplyButton key={documentId} documentId={documentId} diff={diff} />;
};

const ApplyButton = ({
  documentId,
  diff,
}: {
  documentId: number;
  diff: string;
}) => {
  const queryClient = useQueryClient();
  const apply = useMutation({
    mutationFn: () => applyFileDiff(documentId, diff),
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
          loadingText="Applying patch"
          onClick={() => apply.mutate()}
        >
          Apply patch
        </Button>
      )}
    </Flex>
  );
};
