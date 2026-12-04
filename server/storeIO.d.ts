/** Transitional declarations for the existing crash-safe JSON I/O module. */
export const STORE_DIRECTORY_MODE: number;
export const STORE_FILE_MODE: number;
export interface JsonLoadResult {
  value: unknown;
  missing: boolean;
  corrupt: boolean;
}
export function loadJson(filePath: string, validate?: ((value: unknown) => unknown) | null): JsonLoadResult;
export function writeJson(filePath: string, value: unknown): void;
export function clearQuarantineMarker(filePath: string): void;
export function isQuarantinedStore(filePath: string): boolean;
export function readQuarantineMarker(filePath: string): Record<string, unknown> | null;
