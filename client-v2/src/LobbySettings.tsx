import type { LobbyRow, LobbySettingsModel } from './contracts';

function fieldLabel(id: string) {
  return id === 'rulesProfile' ? 'Starting Preset' : id.replace(/([A-Z])/g, ' $1').replace(/^./, c => c.toUpperCase());
}

function SettingControl({ row, disabled, model }: { row: LobbyRow; disabled: boolean; model: LobbySettingsModel }) {
  const ariaDisabled = disabled ? true : undefined;
  if (row.kind === 'toggle') {
    const label = fieldLabel(row.id);
    return <button className={row.value ? 'tog is-on' : 'tog'} data-setting={row.id} aria-label={label} aria-pressed={row.value} title={label} disabled={disabled} aria-disabled={ariaDisabled} onClick={() => model.onToggle(row.id)} />;
  }
  if (row.kind === 'stepper') {
    // At bounds the legacy UI still clamps the action; preserve the visible
    // affordance in parity mode. A later UX change can disable these explicitly.
    return <div className="stepper">
      <button className="stepper-btn" data-step={row.id} data-dir="-1" disabled={disabled} aria-disabled={ariaDisabled} onClick={() => model.onStep(row.id, -1)}>−</button>
      <div className="stepper-val">{row.value}</div>
      <button className="stepper-btn" data-step={row.id} data-dir="1" disabled={disabled} aria-disabled={ariaDisabled} onClick={() => model.onStep(row.id, 1)}>+</button>
    </div>;
  }
  if (row.kind === 'brain') {
    const { exhausted } = row;
    return <span className="setting-control-stack">
      <select className={exhausted ? 'setting-select is-error' : 'setting-select'} data-setting="botBrain" aria-describedby="bot-brain-help" value={row.value} disabled={disabled} aria-disabled={ariaDisabled} onChange={event => model.onSelect(row.id, event.currentTarget.value)}>
        <option value="ai" disabled={exhausted}>{exhausted ? 'AI COMPUTER · CREDITS EXHAUSTED' : 'AI COMPUTER'}</option>
        <option value="no-ai">NO-AI COMPUTER</option>
      </select>
      <span id="bot-brain-help" className="sr-only">{exhausted ? 'AI COMPUTER is unavailable. Select NO-AI COMPUTER to use the offline house brain.' : 'AI COMPUTER uses the provider and falls back automatically when unavailable.'}</span>
      {exhausted && <span className="setting-status setting-status-error" data-bot-provider-copy="">AI CREDITS EXHAUSTED</span>}
    </span>;
  }
  return <select className="setting-select" data-setting={row.id} aria-label={fieldLabel(row.id)} value={row.value} disabled={disabled} aria-disabled={ariaDisabled} onChange={event => model.onSelect(row.id, event.currentTarget.value)}>
    {row.options.map(([value, name]) => <option value={value} key={value}>{name}</option>)}
  </select>;
}

function SettingsRows({ rows, locked, model }: { rows: readonly LobbyRow[]; locked: boolean; model: LobbySettingsModel }) {
  return rows.map(row => <div className={row.numeric ? 'setting-row-num' : 'setting-row'} key={row.id}>
    <div className="setting-label"><span className="t-label f12 g100">{row.label}</span><span className="setting-desc">{row.description}</span></div>
    <SettingControl row={row} disabled={locked} model={model} />
  </div>);
}

export function LobbySettings(model: LobbySettingsModel) {
  const locked = model.setupLocked || model.hostLocked;
  return <>
    {locked && <div className="settings-rule lobby-lock-note">
      <strong style={{ color: 'var(--gold-300)' }}>{model.setupLocked ? 'FINISH SETUP TO CONTINUE' : 'HOST CONTROLS THIS TABLE'}</strong><br />
      {model.setupLocked
        ? 'Your active design is ready. Press "Enter Parlor" on the left to seat the table, or change it there for this table only.'
        : 'The room host owns settings and starts the round. You can review the rules while you wait.'}
    </div>}
    {model.sections.map(section => <div className="lobby-section" key={section.title}>
        <div className="lobby-section-head"><span className="t-label">{section.title}</span></div>
        <SettingsRows rows={section.rows} locked={locked} model={model} />
      </div>)}
  </>;
}
