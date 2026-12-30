import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { expect, it } from 'vitest';
import { createManualClock } from '../../../src/adapters/manual-clock';
import { sampleSimulatedDevices, simulatedDevices } from '../../../src/adapters/simulated-pairing';
import { createPairingSession } from '../../../src/application/devices/pairing-session';
import { DeviceControl } from '../../../src/ui/DevicesPage';

it('names missing power and disconnected assigned roles through reconnect', () => {
  const session = createPairingSession(simulatedDevices, createManualClock(), sampleSimulatedDevices);
  const [, meter, strap] = simulatedDevices;
  const render = () => renderToStaticMarkup(createElement(DeviceControl, { session }));
  expect(render()).toContain('Select a power source');
  session.connect(meter, true);
  expect(render()).toContain('Power connected');
  session.connect(strap, true);
  session.connect(strap, false);
  expect(render()).toContain('Heart rate disconnected');
  expect(session.start()).toBe(true);
  session.end();
  session.connect(meter, false);
  expect(render()).toContain('Power source disconnected');
  expect(render()).toContain('Cadence disconnected');
  expect(render()).toContain('Heart rate disconnected');
  session.connect(meter, true);
  session.connect(strap, true);
  expect(render()).toContain('Power connected');
  expect(render()).not.toContain(' disconnected');
});
