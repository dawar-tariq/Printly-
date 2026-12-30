// @vitest-environment jsdom
import React from 'react';
import {afterEach,expect,it,vi} from 'vitest';
import {cleanup,fireEvent,render,screen} from '@testing-library/react';
import {SeasonalSnow} from './SeasonalSnow';
afterEach(()=>{cleanup();localStorage.clear();vi.restoreAllMocks()});
it('shows decorative snowfall without an on/off button',()=>{
 render(<SeasonalSnow/>);
 expect(screen.getByTestId('seasonal-snow').getAttribute('aria-hidden')).toBe('true');
 expect(screen.getByTestId('seasonal-snow').children).toHaveLength(56);
 expect(screen.queryByRole('button')).toBeNull();
});
it('does not leave snowfall inaccessible because of the removed toggle preference',()=>{
 localStorage.setItem('printly:snow-hidden','1');render(<SeasonalSnow/>);
 expect(screen.getByTestId('seasonal-snow')).toBeTruthy();
 expect(screen.queryByRole('button')).toBeNull();
});
it('responds to touch-down and pointer movement without capturing page input',()=>{
 let nextFrame: FrameRequestCallback | undefined;
 vi.spyOn(window,'requestAnimationFrame').mockImplementation(callback=>{nextFrame=callback;return 1});
 vi.spyOn(window,'cancelAnimationFrame').mockImplementation(()=>{});
 const {unmount}=render(<SeasonalSnow/>);
 fireEvent(window,new MouseEvent('pointerdown',{clientX:window.innerWidth,clientY:window.innerHeight}));
 nextFrame?.(0);
 const snow=screen.getByTestId('seasonal-snow');
 expect(snow.style.getPropertyValue('--wind-x')).toBe('95px');
 expect(snow.style.getPropertyValue('--wind-y')).toBe('25px');
 fireEvent(window,new MouseEvent('pointermove',{clientX:0,clientY:0}));
 nextFrame?.(0);
 expect(snow.style.getPropertyValue('--wind-x')).toBe('-95px');
 unmount();
 expect(window.cancelAnimationFrame).toHaveBeenCalled();
});
it('does not attach motion listeners when reduced motion is requested',()=>{
 vi.stubGlobal('matchMedia',vi.fn(()=>({matches:true})));
 const listen=vi.spyOn(window,'addEventListener');render(<SeasonalSnow/>);
 expect(listen.mock.calls.some(([name])=>name==='pointermove'||name==='pointerdown')).toBe(false);
 vi.unstubAllGlobals();
});
