import { isValidRoomCode, normalizedAlias, normalizedRoomCode, roomCodeCharacters } from './rooms.js';
const LONG_ROOM_CODE = 'PASTED ROOM CODE MUST BE 6 CHARACTERS. EXTRA CHARACTERS REMOVED.';
export function createRoomJoinSurface(host) {
    let model = {
        code: '', nickname: '', signedIn: false, pending: false, buttonText: 'Join Room', error: '', invalidCode: false,
    };
    let submitJoin = () => undefined;
    function update(changes) {
        if (!host.isRendered())
            return false;
        model = { ...model, ...changes };
        return host.render({ ...model, onCode, onNickname, onSubmit: submitJoin });
    }
    function onCode(text) {
        const clean = roomCodeCharacters(text);
        update({
            code: clean.slice(0, 6),
            ...(clean.length > 6 ? { error: LONG_ROOM_CODE } : model.error ? { error: '', invalidCode: false } : {}),
        });
    }
    function onNickname(text) {
        update({ nickname: normalizedAlias(text), error: '' });
    }
    return {
        configure(submit) { submitJoin = submit; },
        update,
        paint(account, alias) {
            return update({
                code: normalizedRoomCode(model.code),
                nickname: account ? account.displayName : model.nickname || alias || '',
                signedIn: Boolean(account),
                error: '',
            });
        },
    };
}
export function bindHomeEntry(host) {
    const document = host.document;
    function setJoinError(message) {
        if (host.updateJoinView({ error: message }))
            return;
        const error = document.getElementById('join-form-error');
        if (error)
            error.textContent = message;
    }
    function submitRoomJoin(roomCode, playerName) {
        const code = String(roomCode || '').trim().toUpperCase();
        if (!isValidRoomCode(code)) {
            setJoinError('ENTER A 6-CHARACTER ROOM CODE.');
            document.getElementById('room-join')?.focus({ preventScroll: true });
            return;
        }
        const account = host.getAccount();
        const nickname = normalizedAlias(String(account?.displayName || playerName || '').trim());
        if (!nickname) {
            setJoinError('ENTER THE PLAYER NAME FOR THIS ROOM.');
            document.getElementById('join-nickname')?.focus({ preventScroll: true });
            return;
        }
        setJoinError('');
        host.setAlias(account ? account.displayName : host.saveGuestAlias(nickname));
        host.applyProfileToHomeUI();
        // The modal stays open through the acknowledgement. On a refusal, the
        // same input is still present alongside the error and can be corrected.
        host.enterParlor(code);
    }
    const roomCode = document.querySelector('#room-join');
    const nickname = document.querySelector('#join-nickname');
    if (host.isJoinRendered())
        host.configureJoinView(submitRoomJoin);
    else {
        document.getElementById('join-form')?.addEventListener('submit', event => {
            event.preventDefault();
            submitRoomJoin(roomCode?.value, nickname?.value);
        });
        roomCode?.addEventListener('input', () => {
            const cleaned = roomCodeCharacters(roomCode.value);
            roomCode.value = cleaned.slice(0, 6);
            const error = document.getElementById('join-form-error');
            if (!error)
                return;
            if (cleaned.length > 6) {
                error.textContent = LONG_ROOM_CODE;
                return;
            }
            if (error.textContent) {
                error.textContent = '';
                roomCode.removeAttribute('aria-invalid');
            }
        });
        nickname?.addEventListener('input', () => {
            nickname.value = normalizedAlias(nickname.value);
            const error = document.getElementById('join-form-error');
            if (error)
                error.textContent = '';
        });
    }
    const alias = document.querySelector('#home-alias');
    document.getElementById('home-alias-form')?.addEventListener('submit', event => {
        event.preventDefault();
        const actual = host.saveGuestAlias(alias?.value || '');
        host.setAlias(actual);
        host.renderGuestAliasField(actual ? '' : 'CREATE AN ALIAS BEFORE JOINING A TABLE.');
        if (actual)
            document.getElementById('open-join-btn')?.focus({ preventScroll: true });
    });
    alias?.addEventListener('input', () => {
        const actual = normalizedAlias(alias.value);
        host.setAlias(actual);
        alias.value = actual;
        host.saveGuestAlias(actual);
        host.renderGuestAliasField('');
        host.applyProfileToHomeUI();
    });
}
