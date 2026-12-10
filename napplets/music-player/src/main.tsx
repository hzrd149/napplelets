import '@napplelets/theme-dsui/styles.css';
import './styles.css';
import { installThemeClient } from '@napplelets/theme-dsui';
import { render } from 'preact';
import { App } from './App';
import { createServices } from './services';

const theme = installThemeClient();
const services = createServices();
const restored = services.start();
const root = document.getElementById('app')!;
render(<App services={services} restored={restored} />, root);

window.addEventListener('pagehide', () => {
  services.dispose();
  theme.close();
  render(null, root);
});
