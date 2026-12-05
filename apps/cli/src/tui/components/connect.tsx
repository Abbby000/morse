import { Box, Text } from "ink";
import type { ReactNode } from "react";
import { formatTokens, truncate } from "@morse/ui/format";
import { GLYPH } from "@morse/ui/glyphs";
import { useContentWidth } from "../terminal/content-width";
import { useTheme } from "../theme";
import { hyperlinkLabel } from "../terminal/osc";
import type { AppState } from "../types";

const MASK = "••••••••••••";

type Slice<T> = { readonly items: readonly T[]; readonly offset: number };

/** Keep the selected row on screen when the list is taller than the pane. */
function visibleSlice<T>(
  items: readonly T[],
  selected: number,
  size: number,
): Slice<T> {
  if (size <= 0 || items.length === 0) return { items: [], offset: 0 };
  if (items.length <= size) return { items, offset: 0 };
  const offset = Math.min(
    Math.max(0, selected - Math.floor(size / 2)),
    items.length - size,
  );
  return { items: items.slice(offset, offset + size), offset };
}

export function ConnectOverlayView({
  state,
  availableRows = 14,
}: {
  state: AppState;
  availableRows?: number;
}): ReactNode {
  const overlay = state.connect;
  const theme = useTheme();
  const columns = useContentWidth();
  if (overlay === null) return null;
  const width = Math.max(20, columns - 4);
  const chromeRows =
    4 + (overlay.busy ? 1 : 0) + (overlay.message === null ? 0 : 1);
  const listRows = Math.max(1, availableRows - chromeRows);

  return (
    <Box flexDirection="column" marginTop={1}>
      <Text bold color={theme.color.accent.hex}>
        connect · {overlay.view?.backend ?? "codex"}
      </Text>
      {overlay.step.kind === "provider" ? (
        <ProviderStep state={state} width={width} rows={listRows} />
      ) : null}
      {overlay.step.kind === "secret" ? <SecretStep state={state} /> : null}
      {overlay.step.kind === "model" ? (
        <ModelStep state={state} width={width} rows={listRows} />
      ) : null}
      {overlay.busy ? (
        <Text color={theme.color.warning.hex}>working · please wait</Text>
      ) : null}
      {overlay.message === null ? null : (
        <Text color={theme.color.danger.hex}>
          {truncate(overlay.message, width)}
        </Text>
      )}
    </Box>
  );
}

function ProviderStep({
  state,
  width,
  rows,
}: {
  state: AppState;
  width: number;
  rows: number;
}): ReactNode {
  const overlay = state.connect;
  const theme = useTheme();
  if (overlay === null || overlay.step.kind !== "provider") return null;
  const step = overlay.step;
  const view = visibleSlice(overlay.providers, step.selected, rows);
  return (
    <Box flexDirection="column">
      <Text color={theme.color.textMuted.hex}>choose a provider</Text>
      {view.items.map((provider, index) => {
        const selected = view.offset + index === step.selected;
        return (
          <Text key={provider.id}>
            <Text
              color={
                selected ? theme.color.accent.hex : theme.color.textFaint.hex
              }
            >
              {selected ? GLYPH.active : GLYPH.idle} {view.offset + index + 1}
            </Text>
            <Text
              color={
                selected ? theme.color.text.hex : theme.color.textMuted.hex
              }
            >
              {`  ${provider.label} · ${provider.id}`}
            </Text>
          </Text>
        );
      })}
      <Text color={theme.color.textFaint.hex}>
        {truncate("enter select · number jumps · esc cancel", width)}
      </Text>
    </Box>
  );
}

function SecretStep({ state }: { state: AppState }): ReactNode {
  const overlay = state.connect;
  const theme = useTheme();
  if (overlay === null || overlay.step.kind !== "secret") return null;
  const step = overlay.step;
  const provider = overlay.providers.find(
    (item) => item.id === step.providerId,
  );
  const label = provider?.label ?? step.providerId;
  return (
    <Box flexDirection="column">
      <Text color={theme.color.textMuted.hex}>{`${label} API key`}</Text>
      <Text color={theme.color.text.hex}>{`key ${MASK}`}</Text>
      {provider === undefined ? null : (
        <Text color={theme.color.textFaint.hex}>
          {hyperlinkLabel(provider.keyHelpUrl)}
        </Text>
      )}
      <Text color={theme.color.textFaint.hex}>enter save · esc cancel</Text>
    </Box>
  );
}

function ModelStep({
  state,
  width,
  rows,
}: {
  state: AppState;
  width: number;
  rows: number;
}): ReactNode {
  const overlay = state.connect;
  const theme = useTheme();
  if (overlay === null || overlay.step.kind !== "model") return null;
  const step = overlay.step;
  if (step.models.length === 0) {
    return <Text color={theme.color.warning.hex}>no models were returned</Text>;
  }
  const view = visibleSlice(step.models, step.selected, rows);
  return (
    <Box flexDirection="column">
      <Text color={theme.color.textMuted.hex}>choose a model</Text>
      {view.items.map((model, index) => {
        const selected = view.offset + index === step.selected;
        return (
          <Text key={model.ref}>
            <Text
              color={
                selected ? theme.color.accent.hex : theme.color.textFaint.hex
              }
            >
              {selected ? GLYPH.active : GLYPH.idle} {view.offset + index + 1}
            </Text>
            <Text
              color={
                selected ? theme.color.text.hex : theme.color.textMuted.hex
              }
            >
              {`  ${model.ref} · ${model.displayName} · ${formatTokens(model.contextWindow)} ctx`}
            </Text>
          </Text>
        );
      })}
      <Text color={theme.color.textFaint.hex}>
        {truncate("enter use · number jumps · esc cancel", width)}
      </Text>
    </Box>
  );
}
