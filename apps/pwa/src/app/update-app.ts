/** How long a new version may take to install before the page is simply loaded again. */
const INSTALL_WAIT_MS = 20_000;

type Workers = Pick<ServiceWorkerContainer, 'getRegistration' | 'addEventListener'>;

const settled = (worker: ServiceWorker) =>
  new Promise<void>((resolve) => {
    const check = () => {
      if (worker.state !== 'installing') resolve();
    };
    worker.addEventListener('statechange', check);
    check();
  });

/**
 * Takes the newest version now, without waiting for the browser to offer it: a reload alone would
 * bring the same old app back out of the service worker's cache.
 */
export async function updateApp(
  workers: Workers | undefined = navigator.serviceWorker as ServiceWorkerContainer | undefined,
  reload: () => void = () => window.location.reload(),
): Promise<void> {
  const install = async () => {
    const registration = await workers?.getRegistration();
    if (workers === undefined || registration === undefined) return;
    await registration.update();
    const worker = registration.waiting ?? registration.installing;
    if (worker === null) return;
    await settled(worker);
    if (worker.state !== 'installed') return;
    const inCharge = new Promise<void>((resolve) => {
      workers.addEventListener('controllerchange', () => resolve(), { once: true });
    });
    worker.postMessage({ type: 'SKIP_WAITING' });
    await inCharge;
  };
  let timer: ReturnType<typeof setTimeout> | undefined;
  const tooLong = new Promise<void>((resolve) => {
    timer = setTimeout(resolve, INSTALL_WAIT_MS);
  });
  // Whatever goes wrong, loading again is the best that is left.
  await Promise.race([install().catch(() => undefined), tooLong]);
  clearTimeout(timer);
  reload();
}
