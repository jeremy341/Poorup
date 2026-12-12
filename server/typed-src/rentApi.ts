// Rent on GameState as a prototype mixin. The formula itself lives in botRentForecast.js (calculateRentFromFacts) and is shared
// with the bots' forecast, so a bot projecting rent and the engine charging it can never disagree.
import { calculateRentFromFacts, rentFactsFromGame } from '../botRentForecast.js';


import type { RentForecastGame, RentForecastTile } from '../botRentForecast.js';

interface RentMethods {
  diceTotal(): number;
  getPropertyRent(tile: RentForecastTile): number;
  baseTableRent(tile: RentForecastTile): number;
  applyEventRentModifiers(rent: number, tile: RentForecastTile): number;
  calculateRent(tile: RentForecastTile): number;
}

const rentApi: RentMethods & ThisType<RentForecastGame & RentMethods> = {
  diceTotal() {
    return Math.max(2, (this.lastDice?.[0] || 0) + (this.lastDice?.[1] || 0));
  },

  getPropertyRent(tile) {
    if (tile.mortgaged) return 0;
    return calculateRentFromFacts(rentFactsFromGame(this, tile));
  },

  // Table rent before event factors and the rent cap: the base a card
  // multiplier stacks on before applyEventRentModifiers caps the charge once.
  baseTableRent(tile) {
    if (tile.mortgaged) return 0;
    return calculateRentFromFacts({ ...rentFactsFromGame(this, tile), eventFactors: [], rentCap: null });
  },

  applyEventRentModifiers(rent, tile) {
    const facts = rentFactsFromGame(this, tile);
    return calculateRentFromFacts({ ...facts, tile: { type: 'other', rent }, hasFullSet: false, doubleRent: false });
  },

  // The name bot code uses (and stubs in tests) for getPropertyRent.
  calculateRent(tile) {
    return this.getPropertyRent(tile);
  }
};

export { rentApi };
