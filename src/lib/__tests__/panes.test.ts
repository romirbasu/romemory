import { describe, expect, it } from 'vitest';
import { flattenPanes, layoutWithoutWidgetPanes, type PaneRem } from '../panes';

const pane = (remId: string, paneId = remId): PaneRem => ({ remId, paneId });
const W = '(widget~HwGSqwg28dayTsZvH)';

describe('window layout repair', () => {
  it('leaves a layout without plugin panes alone', () => {
    expect(layoutWithoutWidgetPanes(pane('abc'))).toBeNull();
    expect(layoutWithoutWidgetPanes({ direction: 'row', first: pane('a'), second: pane('b') })).toBeNull();
  });

  it('removes plugin panes, including nested ones like the crash left behind', () => {
    const broken = {
      direction: 'row' as const,
      first: { direction: 'column' as const, first: pane('notes'), second: pane(W, 'p2'), splitPercentage: 50 },
      second: { direction: 'row' as const, first: pane('docs'), second: pane(W, 'p4'), splitPercentage: 50 },
      splitPercentage: 50,
    };
    expect(layoutWithoutWidgetPanes(broken)).toEqual({ direction: 'row', first: 'notes', second: 'docs', splitPercentage: 50 });
    expect(flattenPanes(broken)).toHaveLength(4);
  });

  it('never empties the window', () => {
    expect(layoutWithoutWidgetPanes(pane(W))).toBeNull();
  });
});
