import { createRoot } from 'react-dom/client';
import { decodeCourse } from '../adapters/decode-course';
import { openIndexedLibrary } from '../adapters/persistence/indexed-library';
import { createRouteLibrary } from '../application/library/route-library';
import { RouteLibraryPage } from '../ui/RouteLibraryPage';

export async function startLibrary(container: HTMLElement): Promise<void> {
  const root = createRoot(container);
  const db = await openIndexedLibrary();
  root.render(db.ok ? <RouteLibraryPage library={createRouteLibrary(db.value, decodeCourse)} />
    : <main><h1>Route library</h1><p role="alert">Local storage is unavailable. Enable site storage and reload.</p></main>);
}
