// Installs the real-client observers used by the live dice smoke. These hooks
// observe existing state and rendering; they do not inject game state.
export async function installDiceInstrumentation(page, reactClient) {
  await page.evaluate(setupPageInstrumentation, reactClient);
}

async function setupPageInstrumentation(reactClient) {
  function assertSharedRoomReceiver() {
    if (reactClient && socket.listeners('update-state').length !== 1) {
      throw new Error('Dice preview must share the single React room receiver');
    }
  }

  function observeRoomIngress() {
    let snapshot = null;
    let emissions = 0;
    roomIngress.observeApplied(next => {
      if (next.room.roomCode !== state.roomCode || state.suppressRoomUpdates) return;
      snapshot = next;
      emissions++;
    });
    return { snapshot: () => snapshot, emissions: () => emissions };
  }

  function createEventSampler(events, snapshotSource) {
    const flags = new Set();
    const elapsed = () => Date.now() + (state.serverTimeOffset || 0) -
      (snapshotSource.snapshot()?.game?.presentation?.startedAt || 0);
    return (name, value) => {
      const id = snapshotSource.snapshot()?.game?.presentation?.id;
      if (!id) return;
      const key = `${id}:${name}:${value ?? ''}`;
      if (flags.has(key)) return;
      flags.add(key);
      events.push({ id, name, value, elapsed: elapsed(), locked: state.presentationBusy });
    };
  }

  function observeOverlay(overlay, sample) {
    new MutationObserver(() => {
      const phase = overlay.getAttribute('data-phase') || 'hidden';
      sample('overlay', phase);
    }).observe(overlay, { attributes: true, attributeFilter: ['data-phase', 'hidden'] });
  }

  function isMovingPieceMutation({ target }) {
    return target.classList?.contains('piece') && target.classList.contains('is-moving');
  }

  function hasMovingPiece(mutations) {
    return mutations.some(isMovingPieceMutation);
  }

  function recordVisibleTotal(sample) {
    const total = document.querySelector('.dice-roll-total.is-visible');
    if (total) sample('existing-total', total.textContent);
  }

  function observeBoard(sample) {
    const onMutations = mutations => {
      if (hasMovingPiece(mutations)) sample('walk', 'start');
      recordVisibleTotal(sample);
    };
    new MutationObserver(onMutations).observe(document.querySelector('.board-area'), {
      attributes: true, attributeFilter: ['class'], childList: true, subtree: true,
    });
  }

  function rollSummary(presentation) {
    return {
      pair: presentation?.dice,
      id: presentation?.id,
      lead: presentation?.segments?.[0]?.offsetMs,
    };
  }

  function summarizeRoom(snapshot) {
    const game = snapshot?.game;
    const presentation = game?.presentation;
    return {
      roomCode: snapshot?.room?.roomCode,
      started: game?.started,
      ...rollSummary(presentation),
      turn: game?.currentPlayerId,
      groups: game?.players?.map(player => [player.id, player.nickname, player.position]),
      locked: state.presentationBusy,
    };
  }

  function createDiagnosticsApi(preview, events, snapshotSource) {
    return {
      preview, events, socket, state,
      snapshot: () => snapshotSource.snapshot(),
      emissions: () => snapshotSource.emissions(),
      summary: () => summarizeRoom(snapshotSource.snapshot()),
    };
  }

  const [{ mountLocalDicePreview }, { socket }, { state }, { roomIngress }] = await Promise.all([
    import('/dice/legacy-preview.js'), import('/clientSocketAdapter.js'), import('/clientState.js'),
    import('/clientRoomProjection.js'),
  ]);
  const preview = mountLocalDicePreview();
  assertSharedRoomReceiver();
  const overlay = document.querySelector('.poorup-dice-stage');
  const snapshotSource = observeRoomIngress();
  const events = [];
  const sample = createEventSampler(events, snapshotSource);
  observeOverlay(overlay, sample);
  observeBoard(sample);
  window.__diceQA = createDiagnosticsApi(preview, events, snapshotSource);
}
