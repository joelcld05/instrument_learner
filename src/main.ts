import './style.css';
import { startApp } from './ui/app.ts';

startApp();

// Uso sin conexión. Si falla (p. ej. con un certificado autofirmado), la app funciona igual.
if (import.meta.env.PROD && 'serviceWorker' in navigator) {
  navigator.serviceWorker.register('./sw.js').catch(console.warn);
}
