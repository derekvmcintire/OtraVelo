import { startLibrary } from './bootstrap/library';
import { start } from './bootstrap/start';

const container = document.getElementById('root');
if (!container) throw new Error('Missing application root');
if (new URLSearchParams(location.search).has('view')) start(container);
else void startLibrary(container);
