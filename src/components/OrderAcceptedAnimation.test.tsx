// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { beforeEach, afterEach, describe, expect, it, vi } from 'vitest';
import { OrderAcceptedAnimation } from './OrderAcceptedAnimation';
beforeEach(()=>{vi.spyOn(HTMLMediaElement.prototype,'play').mockResolvedValue();vi.spyOn(HTMLMediaElement.prototype,'pause').mockImplementation(()=>{});});
afterEach(()=>{cleanup();vi.useRealTimers();vi.restoreAllMocks();vi.unstubAllGlobals()});
describe('order acceptance celebration',()=>{
 it('shows confirmation, celebrates and then returns to tracking',()=>{vi.useFakeTimers();const done=vi.fn();render(<OrderAcceptedAnimation onDone={done}/>);expect(screen.getByText('The shop has confirmed your order.')).toBeTruthy();act(()=>vi.advanceTimersByTime(2600));expect(screen.getByText('Order accepted!')).toBeTruthy();expect(done).not.toHaveBeenCalled();act(()=>vi.advanceTimersByTime(1600));expect(done).toHaveBeenCalledOnce();});
 it('allows immediate tracking and cancels timers when unmounted',()=>{vi.useFakeTimers();const done=vi.fn();const {unmount}=render(<OrderAcceptedAnimation onDone={done}/>);fireEvent.click(screen.getByRole('button',{name:/View tracking now/}));expect(done).toHaveBeenCalledOnce();unmount();act(()=>vi.advanceTimersByTime(5000));expect(done).toHaveBeenCalledOnce();});
 it('falls back to a generic document if the private photo is unavailable',()=>{const {container}=render(<OrderAcceptedAnimation imageUrl="/private-photo" onDone={()=>{}}/>);const img=container.querySelector('img')!;expect(img.getAttribute('referrerpolicy')).toBe('no-referrer');fireEvent.error(img);expect(container.querySelector('img')).toBeNull();});
 it('respects reduced motion',()=>{vi.useFakeTimers();vi.stubGlobal('matchMedia',()=>({matches:true}));const done=vi.fn();render(<OrderAcceptedAnimation onDone={done}/>);act(()=>vi.advanceTimersByTime(1600));expect(done).toHaveBeenCalledOnce();vi.unstubAllGlobals();});
});

it('plays softly on start and stops immediately when skipping',async()=>{render(<OrderAcceptedAnimation onDone={()=>{}}/>);expect(HTMLMediaElement.prototype.play).toHaveBeenCalledOnce();await act(async()=>{});fireEvent.click(screen.getByRole('button',{name:'Mute printer sound'}));expect(screen.getByRole('button',{name:'Play printer sound'})).toBeTruthy();fireEvent.click(screen.getByRole('button',{name:/View tracking now/}));expect(HTMLMediaElement.prototype.pause).toHaveBeenCalled();});
it('handles blocked autoplay without breaking tracking',async()=>{vi.mocked(HTMLMediaElement.prototype.play).mockRejectedValue(new Error('NotAllowedError'));render(<OrderAcceptedAnimation onDone={()=>{}}/>);await act(async()=>{});expect(screen.getByRole('button',{name:'Play printer sound'})).toBeTruthy();expect(screen.getByRole('button',{name:/View tracking now/})).toBeTruthy();});
it('does not autoplay sound for reduced motion',()=>{vi.stubGlobal('matchMedia',()=>({matches:true}));render(<OrderAcceptedAnimation onDone={()=>{}}/>);expect(HTMLMediaElement.prototype.play).not.toHaveBeenCalled();});
