import { Button, Dialog, Portal, Stack } from "@chakra-ui/react";
import { type ComponentProps, type ReactNode, useRef } from "react";

type ConfirmDialogProps = {
  cancelLabel?: string;
  children: ReactNode;
  confirmColorPalette?: ComponentProps<typeof Button>["colorPalette"];
  confirmDisabled?: boolean;
  confirmLabel: string;
  details?: ReactNode;
  isPending?: boolean;
  onConfirm: () => void | Promise<void>;
  onOpenChange: (open: boolean) => void;
  open: boolean;
  title: string;
};

export const ConfirmDialog = ({
  cancelLabel = "Cancel",
  children,
  confirmColorPalette,
  confirmDisabled = false,
  confirmLabel,
  details,
  isPending = false,
  onConfirm,
  onOpenChange,
  open,
  title,
}: ConfirmDialogProps) => {
  const cancelButtonRef = useRef<HTMLButtonElement>(null);

  return (
    <Dialog.Root
      closeOnEscape={!isPending}
      closeOnInteractOutside={!isPending}
      initialFocusEl={() => cancelButtonRef.current}
      onOpenChange={({ open }) => {
        if (!isPending) onOpenChange(open);
      }}
      open={open}
      role="alertdialog"
      scrollBehavior={details ? "inside" : undefined}
    >
      <Portal>
        <Dialog.Backdrop />
        <Dialog.Positioner>
          <Dialog.Content>
            <Dialog.Header>
              <Dialog.Title>{title}</Dialog.Title>
            </Dialog.Header>
            <Dialog.Body>
              <Stack gap="3">
                <Dialog.Description>{children}</Dialog.Description>
                {details}
              </Stack>
            </Dialog.Body>
            <Dialog.Footer>
              <Dialog.ActionTrigger asChild>
                <Button
                  autoFocus
                  disabled={isPending}
                  ref={cancelButtonRef}
                  type="button"
                  variant="outline"
                >
                  {cancelLabel}
                </Button>
              </Dialog.ActionTrigger>
              <Button
                colorPalette={confirmColorPalette}
                disabled={isPending || confirmDisabled}
                loading={isPending}
                loadingText={confirmLabel}
                onClick={() => void onConfirm()}
                type="button"
              >
                {confirmLabel}
              </Button>
            </Dialog.Footer>
          </Dialog.Content>
        </Dialog.Positioner>
      </Portal>
    </Dialog.Root>
  );
};
