/** Only styled diagrams need this sheet. Picture exports wait for the same load as the editor. */
let styles: Promise<unknown> | undefined;

export function loadDiagramStyles(): Promise<unknown> {
  return styles ??= import('../styles/studio/diagramStyles.css').catch((error: unknown) => {
    styles = undefined;
    throw error;
  });
}
