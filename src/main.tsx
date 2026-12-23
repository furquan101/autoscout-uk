import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter, Route, Routes } from 'react-router-dom';
import { CarPage } from './CarPage.tsx';
import { HomePage } from './HomePage.tsx';
import './styles.css';

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <BrowserRouter>
      <Routes>
        <Route path="/cars/:slug" element={<CarPage />} />
        <Route path="*" element={<HomePage />} />
      </Routes>
    </BrowserRouter>
    <footer>
      Sample data, not live prices. MOT and recall data from DVSA, under the{' '}
      <a href="https://www.nationalarchives.gov.uk/doc/open-government-licence/version/3/">Open Government Licence v3.0</a>.
    </footer>
  </StrictMode>,
);
