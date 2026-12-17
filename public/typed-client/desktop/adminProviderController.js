import { isAnalyticsPath } from "./analyticsViewModel.js";
import { setSectionState, setSectionFailure } from './adminPanelState.js';
import { PROTOCOL_LABELS, activateBlockReason, isProviderProtocol, mergeProviderHealth, normalizeProviderProfile, providerFields, safeText } from './adminProviderModel.js';
import { providerElement, announce, setStatus, readForm, fillForm, setField, field, renderActive, renderProfiles } from './adminProviderView.js';
const API_ROOT = '/admin/ai';
const AUDIT_UNSAVED = 'Done, but the audit log could not be saved. Check the audit log file.';
const STALE_TEST = 'The profile changed while the test ran; run the test again.';
// A success status, or the plain audit warning when the action ran but its log entry could not be saved.
function setDone(payload, message) {
    if (payload.audited === false)
        setStatus(AUDIT_UNSAVED, 'warning');
    else
        setStatus(message, 'green');
}
function isStaleProfileTest(status, payload, test) {
    if (status === 409)
        return true;
    if (payload.code === 'PROFILE_CHANGED')
        return true;
    return test.reason === 'stale';
}
function profileTestFailure(status, payload, test) {
    if (isStaleProfileTest(status, payload, test))
        return String(payload.error || STALE_TEST);
    if (test.reason)
        return `CONNECTION TEST FAILED · ${String(test.reason).toUpperCase()}`;
    return String(payload.error || 'Connection test failed.');
}
function profileTestProtocol(value) {
    return isProviderProtocol(value) ? PROTOCOL_LABELS[value] : 'FORMAT DETECTED';
}
function updateTestedProfile(model, value) {
    const testedProfile = normalizeProviderProfile(value);
    if (!testedProfile)
        return;
    model.profiles = model.profiles.map(profile => profile.id === testedProfile.id ? testedProfile : profile);
    if (model.active?.id === testedProfile.id)
        model.active = testedProfile;
}
function applyProviderRoster(model, payload) {
    model.profiles = (Array.isArray(payload.providers) ? payload.providers : []).map(normalizeProviderProfile).filter(profile => profile !== null);
    model.active = normalizeProviderProfile(payload.active);
    model.provider = mergeProviderHealth(model.provider, payload.provider);
    model.loaded = true;
    if (!model.selectedId || !model.profiles.some(profile => profile.id === model.selectedId))
        model.selectedId = model.active?.id || model.profiles[0]?.id || '';
    return model.profiles.find(profile => profile.id === model.selectedId);
}
function announceProviderRoster(model, keepStatus) {
    if (keepStatus)
        return;
    const active = Boolean(model.active);
    setStatus(active ? 'PROVIDER ROSTER LOADED · CREDENTIALS REDACTED' : 'NO ACTIVE PROVIDER · DETERMINISTIC FALLBACK READY', active ? '' : 'warning');
}
function providerWrite(model) {
    const { apiKey, ...fields } = readForm();
    const editing = model.selectedId && model.profiles.some(profile => profile.id === model.selectedId && !profile.readOnly);
    return {
        apiKey,
        path: editing ? `${API_ROOT}/providers/${encodeURIComponent(model.selectedId)}` : `${API_ROOT}/providers`,
        method: editing ? 'PATCH' : 'POST',
        body: apiKey.trim() ? { ...fields, apiKey } : fields,
    };
}
function updateSavedProfile(model, payload) {
    const id = providerFields(payload.profile).id;
    if (typeof id === 'string' && id)
        model.selectedId = id;
    model.touched = false;
}
export function mountAdminAiProvider({ request, confirm, expose }) {
    if (!isAnalyticsPath(globalThis.window?.location?.pathname))
        return false;
    const root = providerElement('[data-admin-provider-roster]');
    const form = providerElement('[data-admin-provider-form]');
    if (!root || !form)
        return false;
    const roster = root;
    const model = { profiles: [], active: null, provider: null, selectedId: '', loaded: false, loading: false, saving: false, testing: false, touched: false };
    function render() { renderActive(model); renderProfiles(model); }
    async function load({ keepStatus = false } = {}) {
        if (model.loading)
            return false;
        model.loading = true;
        setSectionState(roster, 'loading', { message: 'LOADING PROVIDER ROSTER…' });
        try {
            const { ok, status, payload: reply } = await request(`${API_ROOT}/providers`);
            const payload = providerFields(reply);
            if (!ok) {
                setSectionFailure(roster, status, load);
                setStatus(safeText(payload.error, 'PROVIDER ROSTER UNAVAILABLE', 160), 'warning');
                return false;
            }
            // Show the selected profile in the form, unless the operator is in the middle of typing one.
            const selected = applyProviderRoster(model, payload);
            if (selected && !model.touched)
                fillForm(selected);
            announceProviderRoster(model, keepStatus);
            render();
            setSectionState(roster, 'ready');
            return true;
        }
        catch {
            setSectionFailure(roster, 503, load);
            setStatus('PROVIDER ROSTER UNAVAILABLE', 'warning');
            return false;
        }
        finally {
            model.loading = false;
        }
    }
    async function save(event) {
        event.preventDefault();
        if (!providerElement('[data-admin-provider-form]')?.reportValidity?.())
            return;
        model.saving = true;
        render();
        try {
            const { apiKey, path, method, body } = providerWrite(model);
            const { ok, payload: reply } = await request(path, { method, body });
            const payload = providerFields(reply);
            if (!ok)
                throw new Error(String(payload.error || 'Provider profile could not be saved.'));
            updateSavedProfile(model, payload);
            setField('apiKey', '');
            setDone(payload, 'PROFILE SAVED · TEST CONNECTION BEFORE ACTIVATION');
            announce('Provider profile saved. Test it before activation.');
            await load({ keepStatus: true });
            document.dispatchEvent(new CustomEvent('poorup-admin-audit-stale'));
        }
        catch (error) {
            setStatus(safeText(providerFields(error).message, 'PROFILE SAVE FAILED', 160), 'warning');
        }
        finally {
            model.saving = false;
            render();
        }
    }
    async function testProfile(id) {
        if (!id)
            return;
        model.testing = true;
        render();
        try {
            const { ok, status, payload: reply } = await request(`${API_ROOT}/providers/${encodeURIComponent(id)}/test`, { method: 'POST', body: {} });
            const payload = providerFields(reply);
            const test = providerFields(payload.test);
            // A stale result is not a verdict on the provider; keep the server's own wording when available.
            if (!ok)
                throw new Error(profileTestFailure(status, payload, test));
            const protocol = profileTestProtocol(test.protocol);
            updateTestedProfile(model, payload.profile);
            setDone(payload, `${protocol} READY · ${Number(test.latencyMs) || 0}MS`);
            announce(`Provider connection tested successfully. ${protocol}.`);
            render();
        }
        catch (error) {
            setStatus(safeText(providerFields(error).message, 'CONNECTION TEST FAILED', 160), 'warning');
        }
        finally {
            model.testing = false;
            render();
            document.dispatchEvent(new CustomEvent('poorup-admin-audit-stale'));
        }
    }
    async function activateProfile(id) {
        if (!id)
            return;
        model.saving = true;
        render();
        try {
            const { ok, payload: reply } = await request(`${API_ROOT}/providers/${encodeURIComponent(id)}/activate`, { method: 'POST', body: {} });
            const payload = providerFields(reply);
            if (!ok)
                throw new Error(String(payload.error || 'Provider activation failed.'));
            model.provider = mergeProviderHealth(model.provider, providerFields(payload.status).provider);
            const activeProfile = normalizeProviderProfile(payload.active);
            if (activeProfile) {
                model.active = activeProfile;
                model.profiles = model.profiles.map(profile => profile.id === activeProfile.id ? activeProfile : profile);
            }
            setDone(payload, 'PROVIDER ACTIVE · NEW AI DECISIONS USE THIS PROFILE');
            announce('Provider activated.');
            render();
        }
        catch (error) {
            setStatus(safeText(providerFields(error).message, 'PROVIDER ACTIVATION FAILED', 160), 'warning');
        }
        finally {
            model.saving = false;
            render();
            document.dispatchEvent(new CustomEvent('poorup-admin-audit-stale'));
        }
    }
    // The editor is inline, beside the active provider: choosing a profile fills it, New clears it.
    function selectProfile(id) {
        model.selectedId = id ?? '';
        model.touched = false;
        const profile = model.profiles.find(entry => entry.id === id);
        if (profile)
            fillForm(profile);
        renderProfiles(model);
    }
    function newProfile() {
        model.selectedId = '';
        model.touched = false;
        fillForm(null);
        renderProfiles(model);
        setStatus('NEW PROFILE · ENTER A BASE URL, MODEL, AND SERVER-SIDE KEY');
        field('label')?.focus?.();
    }
    // A live push before the roster has been read, or while a change is in flight, would pair a health
    // with the profile from before it: keep the health, and draw once the read or the change settles.
    // Activation changes live bot decisions, so it always goes through the shared confirm surface (CANCEL is focused first).
    function confirmActivate(id) {
        const profile = model.profiles.find(entry => entry.id === id);
        if (!profile || activateBlockReason(profile, model))
            return;
        confirm({
            title: `Activate ${profile.label}?`,
            message: 'New bot decisions in live games will use this provider as soon as it is activated.',
            confirmLabel: 'ACTIVATE PROVIDER',
            mark: false,
            onConfirm: () => void activateProfile(id)
        });
    }
    function runProviderAction(button) {
        const id = button.dataset.profileId;
        const action = button.dataset.adminProviderAction;
        if (action === 'edit') {
            selectProfile(id);
            field('label')?.focus?.();
        }
        else if (action === 'test')
            void testProfile(id);
        else if (action === 'activate')
            confirmActivate(id);
    }
    function onProviderListClick(event) {
        const target = event.target;
        const button = target?.closest?.('[data-admin-provider-action]');
        if (button) {
            runProviderAction(button);
            return;
        }
        const row = target?.closest?.('[data-profile-id]');
        if (row)
            selectProfile(row.dataset.profileId);
    }
    const eventData = (event) => event.detail;
    const onProviderStatus = (event) => {
        model.provider = mergeProviderHealth(model.provider, eventData(event));
        if (model.loaded && !model.saving)
            renderActive(model);
    };
    // The console tells us when the Bots & AI section is shown; the roster is read then, not at page load.
    const onAdminTab = (event) => { if (providerFields(eventData(event)).tab === 'bots')
        void load(); };
    document.addEventListener('poorup-bot-provider-status', onProviderStatus);
    document.addEventListener('poorup-admin-tab', onAdminTab);
    form.addEventListener('submit', save);
    form.addEventListener('input', () => { model.touched = true; });
    providerElement('[data-admin-provider-new]')?.addEventListener('click', newProfile);
    providerElement('[data-admin-provider-list]')?.addEventListener('click', onProviderListClick);
    fillForm(null);
    expose(Object.freeze({
        load,
        destroy() {
            document.removeEventListener('poorup-bot-provider-status', onProviderStatus);
            document.removeEventListener('poorup-admin-tab', onAdminTab);
        },
        get model() { return { ...model, profiles: [...model.profiles] }; },
    }));
    if (providerElement('[data-admin-section][aria-selected="true"]')?.dataset.adminSection === 'bots')
        void load();
    return true;
}
