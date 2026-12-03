// Public game entry: install existing authority mixins on the checked core,
// preserving their order, and keep the historical Room and GameState exports.
import { GameState } from './typed/gameState.js';
import { globalEventsApi } from './globalEventsApi.js';
import { rentApi } from './rentApi.js';
import { tileApi } from './tileApi.js';
import { airportApi } from './airportApi.js';
import { bankAccountApi } from './bankAccountApi.js';
import { cardApi } from './cardApi.js';
import { itemApi } from './itemApi.js';
import { propertyApi } from './propertyApi.js';
import { AUCTION_DURATION_MS, auctionApi } from './auctionApi.js';
import { economyApi } from './economyApi.js';
import { tradeApi } from './tradeApi.js';
import { sponsorshipApi } from './sponsorshipApi.js';
import { bankruptcyApi } from './bankruptcyApi.js';
import { APPEARANCE_PRESET_COLORS, appearanceApi } from './appearanceApi.js';
import { botApi } from './botApi.js';
import { Room, RoomManager } from './rooms.js';
import { summaryApi } from './summaryApi.js';
import { gamePresentationApi } from './gamePresentationApi.js';
import { gameDebtApi } from './gameDebt.js';
import { gameContractApi } from './gameContracts.js';
import { gamePropertyApi } from './gameProperty.js';
import { gameTurnApi } from './gameTurns.js';
import { gameRoundApi } from './gameRounds.js';

Object.assign(GameState.prototype, globalEventsApi, rentApi, tileApi, airportApi, bankAccountApi, cardApi, itemApi, propertyApi, auctionApi, economyApi, tradeApi, sponsorshipApi, bankruptcyApi, appearanceApi, botApi, summaryApi, gamePresentationApi, gameDebtApi, gameContractApi, gamePropertyApi, gameTurnApi, gameRoundApi);

export { GameState, Room, RoomManager, APPEARANCE_PRESET_COLORS, AUCTION_DURATION_MS };
export { contractPledgesTile } from './gameContracts.js';
