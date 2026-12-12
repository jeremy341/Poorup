import type { createItemApi } from './typed-src/itemApi.js';
export type { InventoryGame, InventoryPlayer } from './typed-src/itemApi.js';

export const inventoryValue: ReturnType<typeof createItemApi>['inventoryValue'];
export const itemApi: ReturnType<typeof createItemApi>['itemApi'];
