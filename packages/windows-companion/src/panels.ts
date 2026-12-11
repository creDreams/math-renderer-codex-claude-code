import type {HistoryResolution} from '../../adapter-codex/src/history-index.js';

export interface PanelRange {startRow: number; endRow: number; width: number}
export interface PanelResolution extends PanelRange {resolution: HistoryResolution}
export interface PanelHistoryResolution extends HistoryResolution {panels?: PanelResolution[]}

export function validatePanels(text: string, value: unknown): PanelRange[] | undefined {
  if (value == null) return;
  if (!Array.isArray(value) || value.length !== 2) throw Error('Invalid application panels');
  const count = text.split(/\r?\n/).length;
  let next = 0;
  for (const panel of value) {
    if (!panel || !Number.isSafeInteger(panel.startRow) || !Number.isSafeInteger(panel.endRow) ||
      panel.startRow !== next || panel.endRow < panel.startRow || panel.endRow >= count ||
      !Number.isFinite(panel.width) || panel.width < 40 || panel.width > 16384) throw Error('Invalid application panel bounds');
    next = panel.endRow + 1;
  }
  if (next !== count) throw Error('Application panels must cover the captured rows');
  return value;
}

/** Session uniqueness is local to each verified application column. A genuine
 * child transcript must not make its unrelated parent transcript ambiguous. */
export async function resolvePanels(text: string, panels: PanelRange[],
  resolve: (text: string) => Promise<HistoryResolution>): Promise<PanelHistoryResolution> {
  const lines = text.split(/\r?\n/), resolutions: PanelResolution[] = [];
  for (const panel of panels) resolutions.push({...panel, resolution: await resolve(lines.slice(panel.startRow, panel.endRow + 1).join('\r\n'))});
  const last = resolutions.at(-1)!.resolution;
  return {...last, pending: resolutions.some(panel => panel.resolution.pending),
    match: {state:'waiting', regions:[], sourceRanges:[]}, panels: resolutions};
}
