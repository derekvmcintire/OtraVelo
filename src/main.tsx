import { start } from './bootstrap/start';

const container = document.getElementById('root');
if (!container) throw new Error('Missing application root');
start(container);
