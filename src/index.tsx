import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { toast } from 'react-toastify';

import App from './App';
import { isEmbedUrl } from './state/remoteProject';

import 'reseter.css';
import 'react-toastify/dist/ReactToastify.css';

import * as serviceWorkerRegistration from './serviceWorkerRegistration';

const container = document.getElementById('root');
const root = createRoot(container!);

root.render(
	<StrictMode>
		<App />
	</StrictMode>,
);

// Embeds skip offline install and update reloads: the host page owns that frame.
const embed = isEmbedUrl();

let reloadingForUpdate = false;
if (!embed && 'serviceWorker' in navigator && navigator.serviceWorker.controller) {
	navigator.serviceWorker.addEventListener('controllerchange', () => {
		if (reloadingForUpdate) return;
		reloadingForUpdate = true;
		window.location.reload();
	});
}

if (!embed) serviceWorkerRegistration.register({
	onSuccess: () =>
		toast.dark(
			<div className='workbench-toast-content'>
				<svg viewBox='0 0 24 24' aria-hidden='true'>
					<path
						fill='#4CAF50'
						d='M12 0c-6.627 0-12 5.373-12 12s5.373 12 12 12 12-5.373 12-12-5.373-12-12-12zm-1.959 17l-4.5-4.319 1.395-1.435 3.08 2.937 7.021-7.183 1.422 1.409-8.418 8.591z'
					/>
				</svg>
				<span>Workbench is available offline.</span>
			</div>,
		),
	onUpdate: (registration) => {
		const waitingWorker = registration.waiting;
		if (!waitingWorker) return;
		waitingWorker.postMessage({ type: 'SKIP_WAITING' });
	},
});
