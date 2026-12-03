// Compatibility entry point while server consumers migrate to TypeScript.
export {
  clearQuarantineMarker,
  isQuarantinedStore,
  loadJson,
  readQuarantineMarker,
  STORE_DIRECTORY_MODE,
  STORE_FILE_MODE,
  writeJson,
} from './typed/storeIO.js';
