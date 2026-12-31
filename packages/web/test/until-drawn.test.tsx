// @vitest-environment jsdom
/**
 * ONE WAKA WHILE HOME COMES BACK (`components/UntilDrawn`): one stands in until home's own is drawn, and none where it is there.
 *
 * WHAT THIS MOCKS, AND WHY (gate G6): the canvas (`helpers/canvas-stub`), which jsdom has not. The layer is the app's own (`canvas/creature-layer`).
 */
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeAll, beforeEach, expect, it } from 'vitest';
import { creatureLayer } from '../src/canvas/creature-layer';
import { UntilDrawn } from '../src/components/UntilDrawn';
import { installCanvasStub } from './helpers/canvas-stub';

let home: HTMLElement, layer: ReturnType<typeof creatureLayer>, root: Root;
const standsIn = () => home.querySelectorAll('.waka-until-drawn').length, show = (is: boolean) => act(async () => root.render(<><canvas />{is ? <UntilDrawn /> : null}</>)), draws = () => act(async () => { layer.begin(100, 100, 100, 0, 0); });
beforeAll(() => { installCanvasStub(); (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true; });
beforeEach(async () => { document.body.innerHTML = '<div class="jar"></div>'; home = document.querySelector('.jar')!; root = createRoot(home); await show(false); layer = creatureLayer(home.querySelector('canvas')!); });
afterEach(async () => { await act(async () => root.unmount()); });

it('stands until home draws its own', async () => { await show(true); expect(standsIn()).toBe(1); await draws(); expect(standsIn()).toBe(0); });
it('is not there where home’s own never went', async () => { await draws(); await show(true); expect(standsIn()).toBe(0); });
it('stands again where it went', async () => { await draws(); layer.idle(); await show(true); expect(standsIn()).toBe(1); await draws(); expect(standsIn()).toBe(0); });
