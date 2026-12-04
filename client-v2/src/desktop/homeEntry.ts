import { isValidRoomCode, normalizedAlias, normalizedRoomCode, roomCodeCharacters } from './rooms.js';

interface HomeAccount {
  readonly displayName: string;
}

interface JoinFields {
  readonly code: string;
  readonly nickname: string;
  readonly signedIn: boolean;
  readonly pending: boolean;
  readonly buttonText: string;
  readonly error: string;
  readonly invalidCode: boolean;
}

export interface RoomJoinPresentation extends JoinFields {
  readonly onCode: (text: string) => void;
  readonly onNickname: (text: string) => void;
  readonly onSubmit: (code: unknown, nickname: unknown) => void;
}

interface JoinSurfaceHost {
  readonly isRendered: () => boolean;
  readonly render: (model: RoomJoinPresentation) => boolean;
}

const LONG_ROOM_CODE = 'PASTED ROOM CODE MUST BE 6 CHARACTERS. EXTRA CHARACTERS REMOVED.';

export function createRoomJoinSurface(host: JoinSurfaceHost) {
  let model: JoinFields = {
    code: '', nickname: '', signedIn: false, pending: false, buttonText: 'Join Room', error: '', invalidCode: false,
  };
  let submitJoin: RoomJoinPresentation['onSubmit'] = () => undefined;

  function update(changes: Partial<JoinFields>): boolean {
    if (!host.isRendered()) return false;
    model = { ...model, ...changes };
    return host.render({ ...model, onCode, onNickname, onSubmit: submitJoin });
  }

  function onCode(text: string): void {
    const clean = roomCodeCharacters(text);
    update({
      code: clean.slice(0, 6),
      ...(clean.length > 6 ? { error: LONG_ROOM_CODE } : model.error ? { error: '', invalidCode: false } : {}),
    });
  }

  function onNickname(text: string): void {
    update({ nickname: normalizedAlias(text), error: '' });
  }

  return {
    configure(submit: RoomJoinPresentation['onSubmit']) { submitJoin = submit; },
    update,
    paint(account: HomeAccount | null | undefined, alias: string): boolean {
      return update({
        code: normalizedRoomCode(model.code),
        nickname: account ? account.displayName : model.nickname || alias || '',
        signedIn: Boolean(account),
        error: '',
      });
    },
  };
}

interface HomeEntryHost {
  readonly document: Document;
  readonly getAccount: () => HomeAccount | null | undefined;
  readonly setAlias: (alias: string) => void;
  readonly saveGuestAlias: (alias: string) => string;
  readonly renderGuestAliasField: (error: string) => void;
  readonly applyProfileToHomeUI: () => void;
  readonly isJoinRendered: () => boolean;
  readonly updateJoinView: (patch: Partial<JoinFields>) => boolean;
  readonly configureJoinView: (submit: RoomJoinPresentation['onSubmit']) => void;
  readonly enterParlor: (code: string) => void;
}

export function bindHomeEntry(host: HomeEntryHost): void {
  const document = host.document;

  function setJoinError(message: string): void {
    if (host.updateJoinView({ error: message })) return;
    const error = document.getElementById('join-form-error');
    if (error) error.textContent = message;
  }

  function submitRoomJoin(roomCode: unknown, playerName: unknown): void {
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

  const roomCode = document.querySelector<HTMLInputElement>('#room-join');
  const nickname = document.querySelector<HTMLInputElement>('#join-nickname');
  if (host.isJoinRendered()) host.configureJoinView(submitRoomJoin);
  else {
    document.getElementById('join-form')?.addEventListener('submit', event => {
      event.preventDefault();
      submitRoomJoin(roomCode?.value, nickname?.value);
    });
    roomCode?.addEventListener('input', () => {
      const cleaned = roomCodeCharacters(roomCode.value);
      roomCode.value = cleaned.slice(0, 6);
      const error = document.getElementById('join-form-error');
      if (!error) return;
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
      if (error) error.textContent = '';
    });
  }

  const alias = document.querySelector<HTMLInputElement>('#home-alias');
  document.getElementById('home-alias-form')?.addEventListener('submit', event => {
    event.preventDefault();
    const actual = host.saveGuestAlias(alias?.value || '');
    host.setAlias(actual);
    host.renderGuestAliasField(actual ? '' : 'CREATE AN ALIAS BEFORE JOINING A TABLE.');
    if (actual) document.getElementById('open-join-btn')?.focus({ preventScroll: true });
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
