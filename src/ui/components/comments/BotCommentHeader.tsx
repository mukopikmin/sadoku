import { chakra, Flex, Text } from "@chakra-ui/react";
import { Bot, CircleAlert } from "lucide-react";

export const CommentTimestamp = ({ createdAt }: { createdAt: string }) => (
  <chakra.time dateTime={createdAt} color="fg.muted">
    {new Date(createdAt).toLocaleTimeString(undefined, {
      hour: "2-digit",
      minute: "2-digit",
    })}
  </chakra.time>
);

export const BotCommentHeader = ({
  createdAt,
  reviewRequested,
}: {
  createdAt: string;
  reviewRequested?: boolean;
}) => (
  <Flex align="center" wrap="wrap" gap="2" pr="8" fontSize="xs">
    <Flex align="center" gap="2" fontWeight="semibold">
      <Bot size={16} aria-hidden="true" />
      <Text>Bot</Text>
    </Flex>
    <CommentTimestamp createdAt={createdAt} />
    {reviewRequested && (
      <Flex align="center" gap="1" color="orange.fg" fontWeight="semibold">
        <CircleAlert size={14} aria-hidden="true" />
        <Text>Review requested</Text>
      </Flex>
    )}
  </Flex>
);
