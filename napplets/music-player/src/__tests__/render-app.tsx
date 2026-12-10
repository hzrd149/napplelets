import { cleanup, render } from '@testing-library/preact';
import { afterEach, vi } from 'vitest';
import { App } from '../App';
import { createServices } from '../services';

afterEach(() => {
  cleanup();
  document.body.innerHTML = '';
  vi.unstubAllGlobals();
});

/** Mount the player with the given runtime domains injected, as main.tsx does. */
export function renderApp(domains: Record<string, object>) {
  vi.stubGlobal('napplet', domains);
  const services = createServices();
  const restored = services.start();
  const container = document.createElement('div');
  container.id = 'app';
  document.body.append(container);
  const view = render(<App services={services} restored={restored} />, { container });
  return { services, restored, ...view };
}

export const $ = <T extends HTMLElement = HTMLButtonElement>(selector: string) =>
  document.querySelector<T>(selector)!;
export const $$ = (selector: string) => document.querySelectorAll(selector);
