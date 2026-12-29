import { useState } from 'react';
import type { ReactElement } from 'react';
import { roles } from '../application/ports/device-pairing';
import type { PairingSession } from '../application/devices/pairing-session';
import './devices.css';

const roleNames = { power: 'Power source', trainer: 'Trainer control', heartRate: 'Heart rate', cadence: 'Cadence' };
export function DevicesPage({ session, embedded = false }: { session: PairingSession; embedded?: boolean }): ReactElement {
  const [state, update] = useState(session.snapshot);
  const refresh = () => update(session.snapshot());
  return <main className="devices">{!embedded && <nav><a href="./">Route library</a><a href="?view=devices">Bluetooth diagnostics</a></nav>}
    <h1>Devices</h1><div className="device-columns"><section><h2>Simulated devices</h2>
      {session.devices.map(device => {
        const status = state.connections[device.id];
        const connected = status === 'connected';
        return <article key={device.id}><div><strong>{device.name}</strong><small>{status ?? 'Unpaired'}</small></div>
          <button aria-label={(connected ? 'Disconnect ' : status ? 'Reconnect ' : 'Pair ') + device.name}
            onClick={() => { session.connect(device, !connected); refresh(); }}>
            {connected ? 'Disconnect' : status ? 'Reconnect' : 'Pair'}</button></article>;
      })}</section>
      <section><h2>Ride sources</h2>{roles.map(role => <label key={role}>{roleNames[role]}
        <select value={state.selected[role] ?? ''} onChange={e => {
          session.assign(role, session.devices.find(device => device.id === e.target.value) ?? null); refresh();
        }}><option value="">Unassigned</option>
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
    </section>}</main>;
}
