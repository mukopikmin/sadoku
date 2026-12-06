import { Flex, Stack, Text } from "@chakra-ui/react";
import { Bot, CircleAlert } from "lucide-react";
import type { ReactNode } from "react";

export const CommentHeader = ({
  isBot,
  reviewRequested,
  children,
}: {
  isBot: boolean;
  reviewRequested?: boolean;
  children?: ReactNode;
}) => (
  <Stack gap="1" pr="8" fontSize="xs">
    {isBot && (
      <Flex align="center" gap="2" fontWeight="semibold">
        <Bot size={16} aria-hidden="true" />
        <Text>Bot</Text>
      </Flex>
    )}
    {children}
    {isBot && reviewRequested && (
      <Flex align="center" gap="1" color="orange.fg" fontWeight="semibold">
        <CircleAlert size={14} aria-hidden="true" />
        <Text>Review requested</Text>
      </Flex>
    )}
  </Stack>
);
