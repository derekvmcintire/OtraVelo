import type { ReactElement, ReactNode } from 'react';
import './route-library.css';

export function LibraryHeader({ settingsHref = '?view=settings', current, riding, saving, onNavigate, children }: {
  settingsHref?: string; current?: 'routes' | 'workouts' | 'history' | 'settings'; riding?: boolean; saving?: boolean;
  onNavigate?: () => void; children: ReactNode;
}): ReactElement {
  function link(label: string, href: string, active = false, className?: string): ReactElement {
    return <a className={className} href={saving ? undefined : href} aria-disabled={saving || undefined}
      aria-current={active ? 'page' : undefined} onClick={event => {
        if (!saving && !event.metaKey && !event.ctrlKey && !event.shiftKey && !event.altKey) onNavigate?.();
      }}>{label}</a>;
  }
  return <header>{riding ? <span className="brand">OtraVelo</span> : link('OtraVelo', './#routes', false, 'brand')}
    {!riding && <nav aria-label="Library navigation">
      {link('Routes', './#routes', current === 'routes')}
      {link('Workouts', './#workouts', current === 'workouts')}
      {link('History', './#history', current === 'history')}
      {link('Rider Settings', settingsHref, current === 'settings')}
      {link('Bluetooth diagnostics', '?view=devices')}
    </nav>}
    {children}
  </header>;
}
