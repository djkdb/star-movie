import { act, render } from '@testing-library/react';
import { useState } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { useBackToClose } from './useBackToClose';

let layers: { panel(open: boolean): void; card(open: boolean): void };

function Layers() {
  const [panel, setPanel] = useState(false);
  const [card, setCard] = useState(false);
  useBackToClose(panel, () => setPanel(false));
  useBackToClose(card, () => setCard(false));
  layers = { panel: setPanel, card: setCard };
  return <output>{[panel && 'panel', card && 'card'].filter(Boolean).join(' ')}</output>;
}

const settle = () => act(() => new Promise((resolve) => { window.setTimeout(resolve, 420); }));
const pressBack = async () => {
  await act(async () => {
    const landed = new Promise((resolve) => { window.addEventListener('popstate', resolve, { once: true }); });
    window.history.back();
    await landed;
    await new Promise((resolve) => { window.setTimeout(resolve, 10); });
  });
};

afterEach(() => vi.restoreAllMocks());

describe('the back gesture', () => {
  it('closes one surface at a time, topmost first, then lets go of the page', async () => {
    const { container } = render(<Layers />);
    const outside = window.history.state;
    act(() => layers.panel(true));
    act(() => layers.card(true));
    expect(container.textContent).toBe('panel card');

    await pressBack();
    expect(container.textContent).toBe('panel');
    await pressBack();
    expect(container.textContent).toBe('');
    await settle();
    // Nothing of ours is left to press back through.
    expect(window.history.state).toEqual(outside);
  });

  it('takes its entry out when things are closed from the screen', async () => {
    const { container } = render(<Layers />);
    const outside = window.history.state;
    act(() => layers.panel(true));
    expect(window.history.state).not.toEqual(outside);
    act(() => layers.panel(false));
    await settle();
    expect(window.history.state).toEqual(outside);

    // One surface handing over to another is not a reason to touch history.
    const back = vi.spyOn(window.history, 'back');
    act(() => layers.panel(true));
    act(() => layers.panel(false));
    act(() => layers.card(true));
    await settle();
    expect(back).not.toHaveBeenCalled();
    await pressBack();
    expect(container.textContent).toBe('');
    await settle();
  });
});
