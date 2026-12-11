/** Toast shown only when a Mermaid import was recognised as a flowchart. */
import { restoreArchitecturePlates } from '../core/layout';
import { renderAll } from './render';
import { app, pushHistory } from './state';
import { notify } from './toast';

export function notifyOpenedAsFlowchart(): void {
  notify('Opened as a Flowchart.', {
    duration: 8000,
    action: {
      label: 'Switch to Architecture Map',
      onClick: () => {
        pushHistory();
        restoreArchitecturePlates(app.doc);
        renderAll(true);
      },
    },
  });
}
