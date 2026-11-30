import { Box, Text, useWindowSize } from "ink";
import type { ReactNode } from "react";
import { formatTokens, truncate } from "@morse/ui/format";
import { GLYPH } from "@morse/ui/glyphs";
import { useTheme } from "../theme";
import { hyperlinkLabel } from "../osc";
import type { AppState } from "../types";

const MASK = "••••••••••••";

export function ConnectOverlayView({ state }: { state: AppState }): ReactNode {
  const overlay = state.connect;
  const theme = useTheme();
  const { columns } = useWindowSize();
  if (overlay === null) return null;
  const width = Math.max(20, columns - 4);

  return (
    <Box flexDirection="column" paddingX={1} marginTop={1}>
      <Text bold color={theme.color.accent.hex}>
        connect · {overlay.view?.backend ?? "codex"}
      </Text>
      {overlay.step.kind === "provider" ? (
        <ProviderStep state={state} width={width} />
      ) : null}
      {overlay.step.kind === "secret" ? <SecretStep state={state} /> : null}
      {overlay.step.kind === "model" ? (
        <ModelStep state={state} width={width} />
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
}: {
  state: AppState;
  width: number;
}): ReactNode {
  const overlay = state.connect;
  const theme = useTheme();
  if (overlay === null || overlay.step.kind !== "provider") return null;
  const step = overlay.step;
  return (
    <Box flexDirection="column">
      <Text color={theme.color.textMuted.hex}>choose a provider</Text>
      {overlay.providers.map((provider, index) => {
        const selected = index === step.selected;
        return (
          <Text key={provider.id}>
            <Text
              color={
                selected ? theme.color.accent.hex : theme.color.textFaint.hex
              }
            >
              {selected ? GLYPH.active : GLYPH.idle} {index + 1}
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
}: {
  state: AppState;
  width: number;
}): ReactNode {
  const overlay = state.connect;
  const theme = useTheme();
  if (overlay === null || overlay.step.kind !== "model") return null;
  const step = overlay.step;
  if (step.models.length === 0) {
    return <Text color={theme.color.warning.hex}>no models were returned</Text>;
  }
  return (
    <Box flexDirection="column">
      <Text color={theme.color.textMuted.hex}>choose a model</Text>
      {step.models.map((model, index) => {
        const selected = index === step.selected;
        return (
          <Text key={model.ref}>
            <Text
              color={
                selected ? theme.color.accent.hex : theme.color.textFaint.hex
              }
            >
              {selected ? GLYPH.active : GLYPH.idle} {index + 1}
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
