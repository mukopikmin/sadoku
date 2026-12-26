import {
  chakra,
  createListCollection,
  Flex,
  IconButton,
  Select,
  Switch,
  Text,
} from "@chakra-ui/react";
import { useId } from "react";
import type { CodeWrapMode, ThemeMode } from "../../models/theme";
import { FONT_SCALES, getAdjacentFontScales } from "./settingsValidation";

const themes = createListCollection<{ label: string; value: ThemeMode }>({
  items: [
    { label: "Light", value: "light" },
    { label: "Dark", value: "dark" },
  ],
});

type AppearanceSettingsProps = {
  codeWrapMode: CodeWrapMode;
  fontScale: number;
  onCodeWrapModeChange: (value: CodeWrapMode) => void;
  onFontScaleChange: (value: number) => void;
  onThemeModeChange: (value: ThemeMode) => void;
  onWideLayoutChange: (value: boolean) => void;
  onWideTablesChange: (value: boolean) => void;
  onShowHtmlCommentsChange: (value: boolean) => void;
  onShowHighlightBoundariesChange: (value: boolean) => void;
  showHighlightBoundaries: boolean;
  showHtmlComments: boolean;
  themeMode: ThemeMode;
  wideLayout: boolean;
  wideTables: boolean;
  inlineComments: boolean;
  onInlineCommentsChange: (value: boolean) => void;
};

export const AppearanceSettings = ({
  codeWrapMode,
  fontScale,
  onCodeWrapModeChange,
  onFontScaleChange,
  onThemeModeChange,
  onWideLayoutChange,
  onWideTablesChange,
  onShowHtmlCommentsChange,
  onShowHighlightBoundariesChange,
  showHighlightBoundaries,
  showHtmlComments,
  themeMode,
  wideLayout,
  wideTables,
  inlineComments,
  onInlineCommentsChange,
}: AppearanceSettingsProps) => {
  const { decrease, increase } = getAdjacentFontScales(fontScale);
  return (
    <>
      <Flex alignItems="center" justifyContent="space-between" gap="4">
        <chakra.label
          htmlFor="theme-mode"
          id="theme-mode-label"
          textStyle="label"
        >
          Theme
        </chakra.label>
        <Select.Root
          collection={themes}
          ids={{ trigger: "theme-mode" }}
          onValueChange={({ items }) => {
            if (items[0]) onThemeModeChange(items[0].value);
          }}
          positioning={{ strategy: "fixed", sameWidth: true }}
          size="sm"
          value={[themeMode]}
          width="40"
        >
          <Select.HiddenSelect />
          <Select.Control>
            <Select.Trigger aria-labelledby="theme-mode-label">
              <Select.ValueText />
            </Select.Trigger>
            <Select.IndicatorGroup>
              <Select.Indicator />
            </Select.IndicatorGroup>
          </Select.Control>
          <Select.Positioner>
            <Select.Content>
              {themes.items.map((theme) => (
                <Select.Item item={theme} key={theme.value}>
                  <Select.ItemText>{theme.label}</Select.ItemText>
                  <Select.ItemIndicator />
                </Select.Item>
              ))}
            </Select.Content>
          </Select.Positioner>
        </Select.Root>
      </Flex>
      <Flex alignItems="center" justifyContent="space-between" gap="4">
        <Text as="div">
          <Text textStyle="label">Text size</Text>
          <Text color="fg.muted" fontSize="sm">
            Adjust text throughout the preview
          </Text>
        </Text>
        <Flex
          alignItems="center"
          aria-label="Text size controls"
          gap="2"
          role="group"
        >
          <IconButton
            aria-label="Decrease text size"
            disabled={fontScale <= FONT_SCALES[0]}
            onClick={() => onFontScaleChange(decrease)}
            size="sm"
            variant="outline"
          >
            −
          </IconButton>
          <Text aria-live="polite" minW="12" textAlign="center">
            {Math.round(fontScale * 100)}%
          </Text>
          <IconButton
            aria-label="Increase text size"
            disabled={fontScale >= FONT_SCALES.at(-1)!}
            onClick={() => onFontScaleChange(increase)}
            size="sm"
            variant="outline"
          >
            +
          </IconButton>
        </Flex>
      </Flex>
      <LayoutSwitch
        checked={wideLayout}
        label="Wide layout"
        description="Use the available screen width throughout the preview"
        onChange={onWideLayoutChange}
      />
      <LayoutSwitch
        checked={wideTables}
        disabled={wideLayout}
        label="Wide tables"
        description="Let standalone tables extend past the document column when Wide layout is off"
        onChange={onWideTablesChange}
      />
      <LayoutSwitch
        checked={inlineComments}
        label="Inline comments"
        description="Always show comments below the text. When off, comments appear beside the text if there is room and below it otherwise."
        onChange={onInlineCommentsChange}
      />
      <Flex alignItems="center" justifyContent="space-between" gap="4">
        <Text as="div">
          <Text textStyle="label">Wrap code blocks</Text>
          <Text color="fg.muted" fontSize="sm">
            Allow long lines to wrap instead of scrolling horizontally
          </Text>
        </Text>
        <Switch.Root
          checked={codeWrapMode === "wrap"}
          onCheckedChange={({ checked }) =>
            onCodeWrapModeChange(checked ? "wrap" : "scroll")
          }
        >
          <Switch.HiddenInput />
          <Switch.Control>
            <Switch.Thumb />
          </Switch.Control>
          <Switch.Label srOnly>Wrap code blocks</Switch.Label>
        </Switch.Root>
      </Flex>
      <Flex alignItems="center" justifyContent="space-between" gap="4">
        <Text textStyle="label">Show HTML comments</Text>
        <Switch.Root
          checked={showHtmlComments}
          onCheckedChange={({ checked }) => onShowHtmlCommentsChange(checked)}
        >
          <Switch.HiddenInput />
          <Switch.Control>
            <Switch.Thumb />
          </Switch.Control>
          <Switch.Label srOnly>Show HTML comments</Switch.Label>
        </Switch.Root>
      </Flex>
      <Flex alignItems="center" justifyContent="space-between" gap="4">
        <Text as="div">
          <Text fontWeight="medium">Show highlight boundaries</Text>
          <Text color="fg.muted" fontSize="sm">
            Outline all highlight regions to inspect their spacing
          </Text>
        </Text>
        <Switch.Root
          checked={showHighlightBoundaries}
          onCheckedChange={({ checked }) =>
            onShowHighlightBoundariesChange(checked)
          }
        >
          <Switch.HiddenInput />
          <Switch.Control>
            <Switch.Thumb />
          </Switch.Control>
          <Switch.Label srOnly>Show highlight boundaries</Switch.Label>
        </Switch.Root>
      </Flex>
    </>
  );
};

const LayoutSwitch = ({
  checked,
  description,
  disabled,
  label,
  onChange,
}: {
  checked: boolean;
  description: string;
  disabled?: boolean;
  label: string;
  onChange: (checked: boolean) => void;
}) => {
  const descriptionId = useId();
  return (
    <Switch.Root
      checked={checked}
      disabled={disabled}
      onCheckedChange={({ checked }) => onChange(checked)}
      display="flex"
      alignItems="center"
      justifyContent="space-between"
      gap="4"
    >
      <Text as="span">
        <Switch.Label display="block" textStyle="label">
          {label}
        </Switch.Label>
        <Text
          as="span"
          color="fg.muted"
          display="block"
          fontSize="sm"
          id={descriptionId}
        >
          {description}
        </Text>
      </Text>
      <Switch.HiddenInput aria-describedby={descriptionId} />
      <Switch.Control>
        <Switch.Thumb />
      </Switch.Control>
    </Switch.Root>
  );
};
