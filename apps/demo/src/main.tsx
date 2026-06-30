import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';

import '@winbit32/desktop/desktop.css';
import './styles.css';
import { App } from './App.js';

const container = document.getElementById('root');
if (!container) throw new Error('Demo bootstrap failed: #root element not found');

createRoot(container).render(
	<StrictMode>
		<App />
	</StrictMode>,
);
