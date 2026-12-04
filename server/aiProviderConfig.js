// Compatibility entry for the typed provider domain.
export {
  allowPrivateEndpointsFromEnv, decryptApiKey, DEFAULT_PROVIDER_ENDPOINT, deriveProviderEndpoint,
  detectProtocolFromUrl, encryptApiKey, environmentProviderProfile, normalizeProviderConfig, normalizeProviderUrl,
  ProviderConfigError, PROVIDER_CONFIG_VERSION, PROVIDER_PROTOCOLS, redactProviderConfig,
} from './typed/aiProviderModel.js';
export { createAiProviderStore } from './typed/aiProviderStore.js';
export { createAiProviderManager } from './typed/aiProviderManager.js';
export { extractProviderText, probeProvider } from './typed/aiProviderProbe.js';
