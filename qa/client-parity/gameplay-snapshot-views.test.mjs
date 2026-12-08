import assert from 'node:assert/strict';
import { test } from 'node:test';
import { projectAuction, projectFlights, projectRoomActivity, projectRoomSettings, projectVoteKick } from '../../public/typed-client/gameplay/snapshotViews.js';

test('priced flight options and auctions retain only their existing display authority', () => {
  const flights = projectFlights({enabled:true,options:[{tileIndex:15,fare:40,basis:'arrival',payeeId:'seat-b',affordable:true}, null]});
  assert.deepEqual(flights,{enabled:true,defaultFare:100,maxFee:200,options:[{
    tileIndex:15,fare:40,basis:'arrival',payeeId:'seat-b',affordable:true,
  }]});
  const lookup = id => id === 'seat-b' ? 'p2' : null;
  assert.deepEqual(projectAuction({tileIndex:15,startedAt:500,highestBid:30,highestBidderId:'seat-b'},lookup),{
    id:'15:500',active:true,tileIndex:15,bid:30,leaderId:'p2',deadline:null,caps:{},
  });
  const next = projectAuction({tileIndex:15,startedAt:600,endsAt:6600,active:false},lookup);
  assert.equal(next.id,'15:600');
  assert.equal(next.deadline,6600);
  assert.equal(next.active,false);
});

test('open ballot identity and rule overrides stay scoped to the current snapshot', () => {
  const vote = { voteId:'ballot',targetPlayerId:'seat-b',status:'open',openedAt:1,expiresAt:500,yesCount:1.75,requiredYes:2 };
  assert.deepEqual(projectVoteKick(vote), {
    voteId:'ballot',targetPlayerId:'seat-b',status:'open',openedAt:1,expiresAt:500,yesCount:1,requiredYes:2,
    eligibleCount:0,noCount:0,summary:'',
  });
  assert.equal(projectVoteKick({...vote,status:'archived'}),null);
  const ruleset = {boardVariant:'metro-52',overrides:{houseLimit:2,noRentWhileInPrison:false},
    effectiveSettings:{startingCash:2000,vacationCash:false,noRentWhileInPrison:false,hotelLimit:true}};
  const actual = projectRoomSettings({settings:{startingCash:1500,vacationCash:true},ruleset},{
    startingCash:800,boardVariant:'standard-40',marketComplexity:'advanced',vacationPool:true,noRentInJail:true,
  },ruleset);
  assert.equal(actual.settings.startingCash,2000);
  assert.equal(actual.settings.vacationPool,false);
  assert.equal(actual.settings.noRentInJail,false);
  assert.equal(actual.settings.boardVariant,'metro-52');
  assert.deepEqual(actual.settings.rulesetOverrides,[{key:'noRentWhileInPrison',value:false}]);
  assert.equal(Object.hasOwn(actual.ruleset.effectiveSettings,'hotelLimit'),false);
  assert.equal(ruleset.effectiveSettings.hotelLimit,true);
});

test('round activity keeps newest-first source order on ties without mutating incomings', () => {
  const feed = [{text:'Rent paid',createdAt:90},{text:'Roll',timestamp:40},'Scheduled bonus',null];
  const notices = [{text:'Connected',timestamp:40},{text:'Table ready',timestamp:10},false];
  const view = projectRoomActivity(feed,notices);
  assert.deepEqual(view.log,['Rent paid','Roll','Connected','Table ready','Scheduled bonus']);
  assert.deepEqual(view.rawFeed,feed);
  assert.notEqual(view.rawFeed,feed);
  assert.equal(projectRoomActivity(Array.from({length:44},(_,index) => String(index)),[]).log.length,40);
});

test('room setting aliases distinguish explicit flags from empty selections', () => {
  const previous = { vacationPool: true, noRentInJail: true, boardVariant: 'standard-40', marketComplexity: 'advanced' };
  const settings = { vacationCash: false, noRentWhileInPrison: false, boardVariant: '', marketComplexity: 'simple' };
  const ruleset = {
    boardVariant: '',
    overrides: [],
    effectiveSettings: { vacationCash: null, marketComplexity: '', hotelLimit: 12 },
    rulesetOverrides: [{ key: 'houseLimit', value: 24 }, { key: 'custom', value: false }],
  };
  const projected = projectRoomSettings({ settings, ruleset }, previous, ruleset);
  assert.equal(projected.settings.vacationPool, false);
  assert.equal(projected.settings.noRentInJail, false);
  assert.equal(projected.settings.boardVariant, 'standard-40');
  assert.equal(projected.settings.marketComplexity, 'simple');
  assert.deepEqual(projected.settings.rulesetOverrides, []);
  assert.deepEqual(projected.ruleset.rulesetOverrides, [{ key: 'custom', value: false }]);
  assert.equal(Object.hasOwn(projected.ruleset.effectiveSettings, 'hotelLimit'), false);
  assert.equal(ruleset.effectiveSettings.hotelLimit, 12);
});
