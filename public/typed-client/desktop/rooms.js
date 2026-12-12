import { connectionView } from './topNav.js';
export const ROOM_PANELS = ['browse', 'create', 'join'];
export function asRoomPanel(value) {
    return ROOM_PANELS.find(panel => panel === value) ?? null;
}
export function matchedRooms(rooms, filter, search) {
    const query = String(search || '').trim().toLowerCase();
    if (filter === 'all' && !query)
        return rooms;
    return rooms.filter(room => {
        if (filter === 'open' && !(room.seats < room.cap))
            return false;
        if (filter === 'live' && room.state !== 'live')
            return false;
        if (!query)
            return true;
        return `${room.name || ''} ${room.visibility === 'private' ? room.code || '' : ''}`.toLowerCase().includes(query);
    });
}
/** Only the fields the directory renders; a public room code must not become searchable. */
export function projectDirectoryRoom(room) {
    return {
        roomId: String(room.roomId || ''),
        code: String(room.code),
        visibility: room.visibility === 'private' ? 'private' : 'public',
        name: String(room.name),
        seats: room.seats,
        cap: room.cap,
        bank: String(room.bank),
        boardVariant: String(room.boardVariant || 'standard-40'),
        addOns: Array.isArray(room.addOns) ? room.addOns.map(String) : [],
        note: String(room.note),
        state: String(room.state),
    };
}
export function paintRoomPanel(document, selected) {
    for (const panel of ROOM_PANELS) {
        const active = panel === selected;
        const button = document.getElementById('rooms-tab-' + panel);
        button?.classList.toggle('is-active', active);
        button?.setAttribute('aria-selected', String(active));
        document.getElementById('rooms-panel-' + panel)?.classList.toggle('is-hidden', !active);
    }
    const title = document.getElementById('rooms-title-text');
    if (title)
        title.textContent = selected === 'browse' ? 'Available Rooms' : selected === 'join' ? 'Join Room' : 'Create Custom Room';
    document.getElementById('rooms-modal')?.setAttribute('aria-describedby', selected === 'join' ? 'join-room-description' : 'rooms-description');
}
export function roomCodeCharacters(value) {
    return String(value || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
}
export function normalizedRoomCode(value) {
    return roomCodeCharacters(value).slice(0, 6);
}
export function isValidRoomCode(code) {
    return /^[A-Z0-9]{6}$/.test(code);
}
export function normalizedAlias(value) {
    return String(value || '').toUpperCase().replace(/[^A-Z0-9 _-]/g, '').slice(0, 12);
}
function accountEntry(account) {
    const displayName = String(account?.displayName || '').trim();
    const username = String(account?.username || '').trim();
    const identity = displayName || (username ? '@' + username : 'ACCOUNT');
    return {
        signedIn: Boolean(account),
        value: account ? identity : 'NO ACCOUNT',
        title: account ? `Open account @${username || displayName}` : 'Open guest profile or create an account',
        ariaLabel: account
            ? `ENTRY: ${identity} — open profile and account settings${username ? `, @${username}` : ''}`
            : 'ENTRY: NO ACCOUNT — open profile and account settings',
    };
}
export function homeSignalModel(input) {
    const status = connectionView(input.status);
    const copy = status.status === 'online' ? 'LIVE SERVER' : status.copy;
    const count = input.directoryCount;
    const loaded = input.directoryLoaded;
    const lobbies = loaded ? `${count} ${count === 1 ? 'LOBBY' : 'LOBBIES'}` : input.directoryLoading ? 'SYNCING…' : '- LOBBIES';
    return {
        entry: accountEntry(input.account),
        sync: {
            status: status.status, copy, ariaLabel: `SYNC: ${copy} — refresh the live room directory`,
        },
        lobbies: {
            loaded, value: lobbies,
            ariaLabel: loaded ? `LOBBIES: ${lobbies} — browse public lobbies` : 'LOBBIES — browse public lobbies',
        },
    };
}
export function renderHomeStatus(document, input, setText) {
    const model = homeSignalModel(input);
    const entry = document.querySelector('[data-home-signal=entry]');
    if (entry) {
        setText(entry.querySelector('#home-signal-entry-value'), model.entry.value);
        entry.dataset.signedIn = String(model.entry.signedIn);
        entry.title = model.entry.title;
        entry.setAttribute('aria-label', model.entry.ariaLabel);
    }
    const sync = document.querySelector('[data-home-signal=sync]');
    if (sync) {
        setText(sync.querySelector('#home-signal-sync-value'), model.sync.copy);
        sync.dataset.connection = model.sync.status;
        sync.setAttribute('aria-label', model.sync.ariaLabel);
    }
    const lobbies = document.querySelector('[data-home-signal=lobbies]');
    if (lobbies) {
        setText(lobbies.querySelector('#home-signal-lobbies-value'), model.lobbies.value);
        lobbies.dataset.loaded = String(model.lobbies.loaded);
        lobbies.setAttribute('aria-label', model.lobbies.ariaLabel);
    }
}
