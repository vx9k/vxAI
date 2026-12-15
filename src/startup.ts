import type { Logger } from "./logger.js";
import { OpenRouterError, type OpenRouterKeyInfo } from "./openrouter.js";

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
      limitUsd: info.limit ?? undefined,
      limitRemainingUsd: info.limitRemaining ?? undefined,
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
