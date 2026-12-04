// Compatibility entry for the typed item mixin and its existing collaborators.
import { ITEM_CATALOG } from '../public/itemCatalog.js';
import { bankSaleQuote } from './bankAccountApi.js';
import { createItemApi } from './typed/itemApi.js';

export const { inventoryValue, itemApi } = createItemApi(ITEM_CATALOG, bankSaleQuote);
