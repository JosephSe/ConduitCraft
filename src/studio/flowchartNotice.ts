/** Toast shown only when a Mermaid import was recognised as a flowchart. */
import { renderAll } from './render';
import { app, mutateWithHistory } from './state';
import { notify } from './toast';

export function notifyOpenedAsFlowchart(): void {
  notify('Opened as a Flowchart.', {
    duration: 8000,
    action: {
      label: 'Switch to Architecture Map',
      onClick: () => {
        void import('../core/mermaidLayout').then(({ smartAutoLayout }) => {
          mutateWithHistory(() => {
            delete app.doc.diagramKind;
            smartAutoLayout(app.doc);
            return true;
          });
          renderAll(true);
        });
      },
    },
  });
}
