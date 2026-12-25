import { createApp } from 'vue';
import '@fontsource/geist-sans/400.css';
import '@fontsource/geist-sans/500.css';
import '@fontsource/geist-sans/700.css';
import '@fontsource/geist-sans/900.css';
import '@fontsource/geist-mono/400.css';
import '@fontsource/geist-mono/700.css';
import './styles/tokens.css';
import './styles/game.css';
import './lib/theme';
import App from './App.vue';

createApp(App).mount('#app');
