// @vitest-environment jsdom
import React from 'react';
import {afterEach,expect,it,vi} from 'vitest';
import {act,cleanup,render,screen} from '@testing-library/react';
import {PhotoRemovalProgress} from './PhotoRemovalProgress';
afterEach(()=>{cleanup();vi.useRealTimers()});
it('announces indeterminate stages and clears timers on completion',()=>{vi.useFakeTimers();const view=render(<PhotoRemovalProgress/>);expect(screen.getByRole('status').textContent).toContain('Removing background');act(()=>vi.advanceTimersByTime(2500));expect(screen.getByRole('status').textContent).toContain('magic is happening');act(()=>vi.advanceTimersByTime(9500));expect(screen.getByRole('status').textContent).toContain('Still working');view.unmount();expect(vi.getTimerCount()).toBe(0)});
it('cleans up immediately when the request fails or completes early',()=>{vi.useFakeTimers();const view=render(<PhotoRemovalProgress/>);view.unmount();expect(vi.getTimerCount()).toBe(0)});
