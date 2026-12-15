import type { Logger } from "./logger.js";
import {
  OpenRouterError,
  type OpenRouterKeyInfo,
  type OpenRouterModelInfo,
} from "./openrouter.js";

export interface KeyValidator {
  validateKey(signal?: AbortSignal): Promise<OpenRouterKeyInfo>;
}

export interface KeyCheckOptions {
  enabled: boolean;
  logger: Logger;
}

/**
 * Validate the OpenRouter API key before connecting to Fluxer.
 * Returns the key metadata, or null when the check is disabled.
 */
export async function verifyOpenRouterKey(
  ai: KeyValidator,
  options: KeyCheckOptions,
): Promise<OpenRouterKeyInfo | null> {
  if (!options.enabled) {
    options.logger.debug("Skipping OpenRouter API key validation");
    return null;
  }

  try {
    const info = await ai.validateKey();
    options.logger.info("OpenRouter API key is valid", {
      label: info.label ?? "unnamed",
      freeTier: info.isFreeTier ?? undefined,
      usageUsd: info.usage ?? undefined,
      usageMonthlyUsd: info.usageMonthly ?? undefined,
      limitUsd: info.limit ?? undefined,
      limitRemainingUsd: info.limitRemaining ?? undefined,
      freeModelRequestsRemaining: info.freeModelRequestsRemaining ?? undefined,
    });
    return info;
  } catch (error) {
    if (error instanceof OpenRouterError && error.status === 401) {
      const detail = error.message.replace(/^OpenRouter returned HTTP 401:?\s*/, "").trim().replace(/\.+$/, "");
      const suffix = detail ? `: ${detail}` : "";
      throw new Error(
        `OpenRouter rejected OPENROUTER_API_KEY (HTTP 401${suffix}). Check the key for typos or create a new one at https://openrouter.ai/keys.`,
        { cause: error },
      );
    }

    const reason = error instanceof Error ? error.message : String(error);
    throw new Error(`Could not validate OPENROUTER_API_KEY: ${reason}`, { cause: error });
  }
}

export interface ModelFetcher {
  fetchModel(slug: string, signal?: AbortSignal): Promise<OpenRouterModelInfo>;
}

export interface ModelCheckOptions {
  model: string;
  historyMaxTokens: number;
  maxTokens: number;
  logger: Logger;
  /** When false, a 404 only warns (custom gateways may not expose /model). */
  strict?: boolean;
}

function usdPerMillion(perToken: number | null): number | null {
  return perToken === null ? null : perToken * 1_000_000;
}

/**
 * Check the primary model against the public catalog before Fluxer connects.
 *
 * A missing model is a configuration error worth failing on; a transient
 * catalog failure must not keep a working deployment offline, so it only warns.
 */
export async function verifyOpenRouterModel(
  ai: ModelFetcher,
  options: ModelCheckOptions,
): Promise<OpenRouterModelInfo | null> {
  let info: OpenRouterModelInfo;
  try {
    info = await ai.fetchModel(options.model);
  } catch (error) {
    if (error instanceof OpenRouterError && error.status === 404) {
      if (options.strict === false) {
        options.logger.warn("OPENROUTER_MODEL was not found in the catalog; continuing", {
          model: options.model,
        });
        return null;
      }
      throw new Error(
        "OPENROUTER_MODEL \"" + options.model + "\" was not found in the OpenRouter catalog. Check the slug at https://openrouter.ai/models.",
        { cause: error },
      );
    }
    options.logger.warn("Could not validate OPENROUTER_MODEL; continuing", {
      model: options.model,
      error: error instanceof Error ? error.message : String(error),
    });
    return null;
  }

  options.logger.info("OpenRouter model is available", {
    model: info.id,
    name: info.name ?? undefined,
    contextLength: info.contextLength ?? undefined,
    maxCompletionTokens: info.maxCompletionTokens ?? undefined,
    promptUsdPerMillion: usdPerMillion(info.promptPricePerToken) ?? undefined,
    completionUsdPerMillion: usdPerMillion(info.completionPricePerToken) ?? undefined,
  });

  if (
    info.contextLength !== null &&
    info.contextLength > 0 &&
    info.contextLength < options.historyMaxTokens + options.maxTokens
  ) {
    options.logger.warn("OPENROUTER_MODEL may not fit the configured context budget", {
      model: info.id,
      contextLength: info.contextLength,
      historyMaxTokens: options.historyMaxTokens,
      maxTokens: options.maxTokens,
    });
  }

  if (info.inputModalities.length > 0 && !info.inputModalities.includes("text")) {
    options.logger.warn("OPENROUTER_MODEL does not advertise text input", {
      model: info.id,
      inputModalities: info.inputModalities,
    });
  }

  return info;
}
