export type ItemCatalogId = 'prison-key' | 'parlor-bond' | 'silver-keepsake';

export type ItemCatalogEntry<Id extends ItemCatalogId = ItemCatalogId> = Readonly<{
  id: Id;
  name: string;
  description: string;
  bankSellValue: number;
  redeemValue: number;
  actionLabel: 'Use' | 'Redeem' | null;
  maturityRounds: number;
}>;

type ItemCatalog = { readonly [Id in ItemCatalogId]: ItemCatalogEntry<Id> };

// Shared presentation metadata. Instance values and eligibility are server owned.
export const ITEM_CATALOG = Object.freeze({
  'prison-key': Object.freeze({ id: 'prison-key', name: 'Prison Key', description: 'Leave prison before rolling using one Get Out of Prison card.', bankSellValue: 25, redeemValue: 0, actionLabel: 'Use', maturityRounds: 0 }),
  'parlor-bond': Object.freeze({ id: 'parlor-bond', name: 'Parlor Bond', description: 'Redeem for $800 after two rounds, or sell to the bank for $400.', bankSellValue: 400, redeemValue: 800, actionLabel: 'Redeem', maturityRounds: 2 }),
  'silver-keepsake': Object.freeze({ id: 'silver-keepsake', name: 'Silver Keepsake', description: 'A collectible worth $600 when sold to the bank.', bankSellValue: 600, redeemValue: 0, actionLabel: null, maturityRounds: 0 })
} satisfies ItemCatalog);
