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
 expect(snow.style.getPropertyValue('--wind-x')).toBe('35px');
 expect(snow.style.getPropertyValue('--wind-y')).toBe('6px');
 fireEvent(window,new MouseEvent('pointermove',{clientX:0,clientY:0}));
 nextFrame?.(0);
 expect(snow.style.getPropertyValue('--wind-x')).toBe('-35px');
 unmount();
 expect(window.cancelAnimationFrame).toHaveBeenCalled();
});
it('does not attach motion listeners when reduced motion is requested',()=>{
 vi.stubGlobal('matchMedia',vi.fn(()=>({matches:true})));
 const listen=vi.spyOn(window,'addEventListener');render(<SeasonalSnow/>);
 expect(listen.mock.calls.some(([name])=>name==='pointermove'||name==='pointerdown')).toBe(false);
 vi.unstubAllGlobals();
});

it('uses varied depth, speed and flutter instead of uniform flakes',()=>{
 render(<SeasonalSnow/>);
 const particles=Array.from(screen.getByTestId('seasonal-snow').children) as HTMLElement[];
 expect(new Set(particles.map(node=>node.style.getPropertyValue('--depth'))).size).toBeGreaterThan(20);
 expect(new Set(particles.map(node=>node.style.getPropertyValue('--duration'))).size).toBeGreaterThan(20);
 expect(particles.every(node=>parseFloat(node.style.getPropertyValue('--size'))>2 && parseFloat(node.style.getPropertyValue('--size'))<8)).toBe(true);
 expect(particles.every(node=>node.style.getPropertyValue('--sway-duration').endsWith('s'))).toBe(true);
});
