// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { OrderAcceptedAnimation } from './OrderAcceptedAnimation';
afterEach(()=>{cleanup();vi.useRealTimers()});
describe('order acceptance celebration',()=>{
 it('shows confirmation, celebrates and then returns to tracking',()=>{vi.useFakeTimers();const done=vi.fn();render(<OrderAcceptedAnimation onDone={done}/>);expect(screen.getByText('The shop has confirmed your order.')).toBeTruthy();act(()=>vi.advanceTimersByTime(2600));expect(screen.getByText('Order accepted!')).toBeTruthy();expect(done).not.toHaveBeenCalled();act(()=>vi.advanceTimersByTime(1600));expect(done).toHaveBeenCalledOnce();});
 it('allows immediate tracking and cancels timers when unmounted',()=>{vi.useFakeTimers();const done=vi.fn();const {unmount}=render(<OrderAcceptedAnimation onDone={done}/>);fireEvent.click(screen.getByRole('button',{name:/View tracking now/}));expect(done).toHaveBeenCalledOnce();unmount();act(()=>vi.advanceTimersByTime(5000));expect(done).toHaveBeenCalledOnce();});
 it('falls back to a generic document if the private photo is unavailable',()=>{const {container}=render(<OrderAcceptedAnimation imageUrl="/private-photo" onDone={()=>{}}/>);const img=container.querySelector('img')!;expect(img.getAttribute('referrerpolicy')).toBe('no-referrer');fireEvent.error(img);expect(container.querySelector('img')).toBeNull();});
 it('respects reduced motion',()=>{vi.useFakeTimers();vi.stubGlobal('matchMedia',()=>({matches:true}));const done=vi.fn();render(<OrderAcceptedAnimation onDone={done}/>);act(()=>vi.advanceTimersByTime(1600));expect(done).toHaveBeenCalledOnce();vi.unstubAllGlobals();});
});
