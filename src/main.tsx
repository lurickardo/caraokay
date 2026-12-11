import '@fontsource-variable/bricolage-grotesque/wdth.css';
import './index.css';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter } from 'react-router-dom';
import { App } from './App';
import { GamePrefs } from './GamePrefs';

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <BrowserRouter>
      <GamePrefs>
        <App />
      </GamePrefs>
    </BrowserRouter>
  </StrictMode>,
);
