import { PROTOCOL_LABELS, activateBlockReason, providerBadge, safeText } from './adminProviderModel.js';
import type { ProviderProfile, ProviderRoster } from './adminProviderModel.js';

type ProviderField = 'label' | 'model' | 'baseUrl' | 'protocol' | 'apiKey' | 'timeoutMs' | 'maxDecisionsPerGame';
type ProviderAction = 'edit' | 'test' | 'activate';
type ProviderForm = Record<ProviderField, string>;

export function providerElement<T extends HTMLElement = HTMLElement>(selector: string) {
  return globalThis.document?.querySelector?.<T>(selector) || null;
}

export function announce(message: string) {
  const target = providerElement('[data-document-announcer]');
  if (target) target.textContent = message;
}

export function setStatus(message: string, tone = '') {
  const target = providerElement('[data-admin-provider-test-status]');
  if (!target) return;
  target.textContent = message;
  target.classList.remove('green', 'warning');
  if (tone) target.classList.add(tone);
}

function formatEndpoint(value: unknown) {
  try {
    const url = new URL(String(value || ''));
    return `${url.host}${url.pathname.replace(/\/+$/, '') || '/'}`;
  } catch {
    return safeText(value, '-', 120);
  }
}

export function field(name: ProviderField) { return providerElement<HTMLInputElement | HTMLSelectElement>(`[data-admin-provider-field="${name}"]`); }
export function setField(name: ProviderField, value: string | number | null) {
  const element = field(name);
  if (element) element.value = String(value ?? '');
}
export function readForm(): ProviderForm {
  const value = (name: ProviderField) => field(name)?.value ?? '';
  return {
    label: value('label'), model: value('model'), baseUrl: value('baseUrl'), protocol: value('protocol'),
    apiKey: value('apiKey'), timeoutMs: value('timeoutMs'), maxDecisionsPerGame: value('maxDecisionsPerGame'),
  };
}
export function fillForm(profile: ProviderProfile | null) {
  const fields: Partial<ProviderProfile> = profile ?? {};
  setField('label', fields.label || '');
  setField('model', fields.model || '');
  setField('baseUrl', fields.baseUrl || '');
  setField('protocol', fields.protocol || 'auto');
  setField('apiKey', '');
  setField('timeoutMs', fields.timeoutMs || 4000);
  setField('maxDecisionsPerGame', fields.maxDecisionsPerGame || 240);
  updateSaveState(Boolean(fields.readOnly));
  updateKeyPlaceholder(fields);
}

function updateSaveState(readOnly: boolean) {
  const save = providerElement<HTMLButtonElement>('[data-admin-provider-save]');
  const saveReason = providerElement('[data-admin-provider-save-reason]');
  if (saveReason) saveReason.hidden = !readOnly;
  if (!save) return;
  save.disabled = readOnly;
  if (readOnly) save.setAttribute('aria-describedby', 'admin-provider-save-reason');
  else save.removeAttribute('aria-describedby');
}

function updateKeyPlaceholder(profile: Partial<ProviderProfile>) {
  const key = providerElement<HTMLInputElement>('[data-admin-provider-field="apiKey"]');
  if (key) key.placeholder = profile.readOnly ? 'Environment key is write-only' : profile.keyConfigured ? 'Leave blank to keep the existing key' : 'Paste a server-side key';
}

function createButton(label: string, action: ProviderAction, profile: ProviderProfile, disabled = false, reasonId = '') {
  const button = globalThis.document.createElement('button');
  button.type = 'button';
  button.className = 'btn-dark';
  button.dataset.adminProviderAction = action;
  button.dataset.profileId = profile.id;
  button.disabled = disabled;
  button.textContent = label;
  button.setAttribute('aria-label', `${label} ${profile.label}`);
  if (disabled && reasonId) button.setAttribute('aria-describedby', reasonId);
  return button;
}

function setActiveField(selector: string, value: string) {
  const target = providerElement(selector);
  if (target) target.textContent = value;
}

export function renderActive(model: ProviderRoster) {
  const active = model.active;
  const verdict = providerBadge(active, model.provider);
  const badge = providerElement('[data-admin-provider-state]');
  if (badge) { badge.textContent = verdict.label; badge.dataset.state = verdict.state; }
  setActiveField('[data-admin-provider-active-label]', active?.label || 'NO PROFILE ACTIVE');
  setActiveField('[data-admin-provider-active-model]', active?.model || '-');
  setActiveField('[data-admin-provider-active-format]', active ? PROTOCOL_LABELS[active.detectedProtocol || active.protocol] : 'AUTO · UNTESTED');
  setActiveField('[data-admin-provider-active-url]', active ? formatEndpoint(active.baseUrl) : '-');
  setActiveField('[data-admin-provider-active-key]', active?.keyConfigured ? 'CONFIGURED · WRITE-ONLY' : 'NOT CONFIGURED');
  updateProviderNote(model, verdict.notInUse);
}

function updateProviderNote(model: ProviderRoster, notInUse: boolean) {
  const active = model.active;
  const healthState = safeText(model.provider?.state || '', '', 40).toLowerCase();
  const note = providerElement('[data-admin-provider-active-note]');
  if (note) {
    if (notInUse) note.textContent = 'This profile is saved but the server is not using it (no usable key was loaded). Bots use the deterministic house brain.';
    else if (healthState === 'quota-exhausted') note.textContent = 'Credits are exhausted. AI requests are disabled until another provider is activated.';
    else if (healthState === 'cooldown' || healthState === 'open') note.textContent = 'The provider is cooling down. Bots continue with the deterministic house brain.';
    else if (active?.lastTest?.ok) note.textContent = `Last test passed in ${active.lastTest.latencyMs}ms. Game actions remain server-authoritative.`;
    else note.textContent = 'AI failures always return to the deterministic house brain.';
  }
}

export function renderProfiles(model: ProviderRoster) {
  const list = providerElement('[data-admin-provider-list]');
  if (!list) return;
  list.replaceChildren();
  if (!model.profiles.length) {
    const empty = globalThis.document.createElement('p');
    empty.className = 'admin-provider-empty';
    empty.textContent = 'NO SAVED PROFILES · CREATE ONE TO TEST A PROVIDER';
    list.append(empty);
    return;
  }
  model.profiles.forEach((profile, index) => {
    const row = globalThis.document.createElement('article');
    row.className = `admin-provider-row${model.active?.id === profile.id ? ' is-active' : ''}`;
    row.dataset.profileId = profile.id;
    const copy = globalThis.document.createElement('div');
    copy.className = 'admin-provider-row-copy';
    const title = globalThis.document.createElement('strong');
    title.textContent = profile.label;
    const modelLine = globalThis.document.createElement('span');
    modelLine.textContent = `${profile.model || 'NO MODEL'} · ${PROTOCOL_LABELS[profile.detectedProtocol || profile.protocol]}`;
    const meta = globalThis.document.createElement('small');
    meta.textContent = `${profile.source === 'environment' ? 'ENVIRONMENT DEFAULT' : profile.keyConfigured ? 'KEY CONFIGURED' : 'KEY MISSING'}${profile.lastTest?.ok ? ` · TESTED ${profile.lastTest.latencyMs}MS` : ' · NOT TESTED'}`;
    copy.append(title, modelLine, meta);
    const actions = globalThis.document.createElement('div');
    actions.className = 'admin-provider-row-actions';
    if (!profile.readOnly) {
      const reason = activateBlockReason(profile, model);
      const reasonId = `admin-provider-reason-${index}`;
      actions.append(createButton('EDIT', 'edit', profile));
      actions.append(createButton('TEST', 'test', profile, model.testing || model.saving, reason ? reasonId : ''));
      actions.append(createButton('ACTIVATE', 'activate', profile, Boolean(reason), reasonId));
      if (reason) {
        const note = globalThis.document.createElement('p');
        note.className = 'admin-provider-action-reason t-micro ink-3';
        note.id = reasonId;
        note.textContent = reason;
        copy.append(note);
      }
    } else {
      const badge = globalThis.document.createElement('span');
      badge.className = 't-micro ink-3';
      badge.textContent = 'READ-ONLY';
      actions.append(badge);
    }
    row.append(copy, actions);
    list.append(row);
  });
}
