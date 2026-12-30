import { useEffect, useRef, useState } from 'react';
import type { ReactElement } from 'react';
import { connectedSource } from '../application/devices/device-roles';
import { roles } from '../application/ports/device-pairing';
import type { PairingSession } from '../application/devices/pairing-session';
import './devices.css';

const roleNames = { power: 'Power source', trainer: 'Trainer control', heartRate: 'Heart rate', cadence: 'Cadence' };
export function DevicesPage({ session, embedded = false }: { session: PairingSession; embedded?: boolean }): ReactElement {
  const [state, update] = useState(session.snapshot);
  const refresh = () => update(session.snapshot());
  const Container = embedded ? 'div' : 'main';
  return <Container className="devices">{!embedded && <nav><a href="./">Route library</a><a href="?view=devices">Bluetooth diagnostics</a></nav>}
    <h1>Devices</h1>
    {state.setupSaveFailed && <p role="alert">Device setup could not be saved or restored. Check site storage.</p>}
    {embedded && <p role="status">Connected devices: {Object.values(state.connections).filter(status => status === 'connected').length}</p>}
    <div className="device-columns"><section><h2>Simulated devices</h2>
      {session.devices.map(device => {
        const status = state.connections[device.id];
        const connected = status === 'connected';
        return <article key={device.id}><div><strong>{device.name}</strong><small data-connected={connected}>{status ?? 'Unpaired'}</small></div>
          <button aria-label={(connected ? 'Disconnect ' : status ? 'Reconnect ' : 'Pair ') + device.name}
            onClick={() => { session.connect(device, !connected); refresh(); }}>
            {connected ? 'Disconnect' : status ? 'Reconnect' : 'Pair'}</button></article>;
      })}</section>
      <section><h2>Active device roles</h2>{roles.map(role => <label key={role}>{roleNames[role]}
        <select value={state.selected[role] ?? ''} onChange={e => {
          session.assign(role, session.devices.find(device => device.id === e.target.value) ?? null); refresh();
        }}><option value="">Unassigned</option>
          {state.selected[role] && !session.devices.some(device => device.id === state.selected[role] && device.roles.includes(role))
            && <option value={state.selected[role]} disabled>{state.selected[role]} (unavailable)</option>}
          {session.devices.filter(device => device.roles.includes(role) && (state.connections[device.id] === 'connected'
            || state.selected[role] === device.id)).map(device => <option key={device.id} value={device.id}
              disabled={state.connections[device.id] !== 'connected'}>{device.name}
              {state.connections[device.id] === 'disconnected' ? ' (disconnected)' : ''}</option>)}
        </select></label>)}
        <h3>Available control modes</h3><p>{['Uncontrolled', state.limits.powerW && 'ERG', state.limits.gradeRatio && 'Terrain',
          state.limits.resistancePct && 'Manual'].filter(Boolean).join(' · ')}</p>
      </section></div>
    {!embedded && <section aria-label="Simulated ride"><h2>Simulated ride</h2>
      <p role="status">{state.active ? 'Ride active' : state.ready ? 'Ready to start' : 'Select a connected power source to start.'}
        {' · Power '}{state.readings.selectedPowerW ?? '—'} W · HR {state.readings.heartRateBpm ?? '—'} bpm · Cadence {state.readings.cadenceRpm ?? '—'} rpm</p>
      <button disabled={!state.active && !state.ready} onClick={() => { if (state.active) session.end(); else session.start(); refresh(); }}>
        {state.active ? 'End simulated ride' : 'Start simulated ride'}</button>
    </section>}</Container>;
}

export function DeviceControl({ session, open, onOpenChange }: {
  session: PairingSession; open?: boolean; onOpenChange?: (value: boolean) => void;
}): ReactElement {
  const panel = useRef<HTMLDialogElement>(null);
  const [localOpen, setLocalOpen] = useState(false);
  const [status, setStatus] = useState(session.snapshot);
  useEffect(() => session.subscribe(() => setStatus(session.snapshot())), [session]);
  const expanded = open ?? localOpen;
  const setExpanded = onOpenChange ?? setLocalOpen;
  useEffect(() => {
    if (expanded) panel.current?.showModal();
    else panel.current?.close();
  }, [expanded]);
  const warnings = roles.flatMap(role => {
    if (status.selected[role] === null) return role === 'power' ? ['Select a power source'] : [];
    return connectedSource(status, role, session.devices) ? [] : [roleNames[role] + ' disconnected'];
  });
  return <>
    <button className="device-toggle" data-attention={warnings.length > 0} aria-haspopup="dialog" aria-expanded={expanded}
      onClick={() => setExpanded(true)}>Devices
      {warnings.length > 0 && <b aria-hidden="true"> !</b>}
      <span>{warnings.length ? warnings.join(' · ') : 'Power connected'}</span></button>
    <dialog className="device-panel" aria-label="Devices" ref={panel} onClose={() => setExpanded(false)}>
      <button className="close-devices" onClick={() => panel.current?.close()}>Close devices</button>
      {expanded && <DevicesPage session={session} embedded />}
    </dialog>
  </>;
}
