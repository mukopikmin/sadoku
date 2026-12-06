import { Box, chakra, Flex, Grid, Text } from "@chakra-ui/react";
import { Bot, CircleAlert } from "lucide-react";
import type { ReactNode } from "react";

export const CommentHeader = ({
  createdAt,
  isBot,
  reviewRequested,
  children,
}: {
  createdAt: string;
  isBot: boolean;
  reviewRequested?: boolean;
  children?: ReactNode;
}) => (
  <Grid
    templateColumns="minmax(0, 1fr) auto"
    alignItems="center"
    columnGap="2"
    rowGap="1"
    pr="8"
    fontSize="xs"
  >
    <Flex align="center" minH="8" minW="0">
      {isBot && (
        <Flex align="center" gap="2" fontWeight="semibold">
          <Bot size={16} aria-hidden="true" />
          <Text>Bot</Text>
        </Flex>
      )}
      {!isBot && children}
    </Flex>
    <chakra.time dateTime={createdAt} color="fg.muted" whiteSpace="nowrap">
      {new Date(createdAt).toLocaleTimeString(undefined, {
        hour: "2-digit",
        minute: "2-digit",
      })}
    </chakra.time>
    {isBot && children && <Box gridColumn="1 / -1">{children}</Box>}
    {isBot && reviewRequested && (
      <Flex
        gridColumn="1 / -1"
        align="center"
        gap="1"
        color="orange.fg"
        fontWeight="semibold"
      >
        <CircleAlert size={14} aria-hidden="true" />
        <Text>Review requested</Text>
      </Flex>
    )}
  </Grid>
);
