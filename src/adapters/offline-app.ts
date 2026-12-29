export async function prepareOfflineApp(): Promise<boolean> {
  if (!('serviceWorker' in navigator)) return false;
  const serviceWorker = navigator.serviceWorker;
  const url = new URL(import.meta.env.BASE_URL + 'service-worker.js', location.href);
  try {
    const registration = await serviceWorker.getRegistration(url) ?? await serviceWorker.register(url);
    if (registration.active?.state === 'activated') return true;
    const worker = registration.installing ?? registration.waiting ?? registration.active;
    if (!worker) return false;
    return await new Promise<boolean>(resolve => {
      const check = (): void => {
        if (worker.state !== 'activated' && worker.state !== 'redundant') return;
        worker.removeEventListener('statechange', check);
        resolve(worker.state === 'activated');
      };
      worker.addEventListener('statechange', check);
      check();
    });
  } catch {
    return false;
  }
}
