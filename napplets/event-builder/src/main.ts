import '@napplelets/theme-dsui/styles.css';
import './styles.css';
import { installThemeClient } from '@napplelets/theme-dsui';
import { mount } from 'svelte';
import App from './App.svelte';

installThemeClient();

export default mount(App, { target: document.getElementById('app')! });
