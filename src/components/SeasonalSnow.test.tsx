// @vitest-environment jsdom
import React from 'react';
import {afterEach,expect,it,vi} from 'vitest';
import {cleanup,fireEvent,render,screen} from '@testing-library/react';
import {SeasonalSnow} from './SeasonalSnow';
afterEach(()=>{cleanup();localStorage.clear();vi.restoreAllMocks()});
it('shows decorative snow and persists an accessible off switch',()=>{
 render(<SeasonalSnow preview/>);
 expect(screen.getByTestId('seasonal-snow').getAttribute('aria-hidden')).toBe('true');
 expect(screen.getByTestId('seasonal-snow').children).toHaveLength(56);
 fireEvent.click(screen.getByRole('button',{name:/Snow off/}));
 expect(screen.queryByTestId('seasonal-snow')).toBeNull();expect(localStorage.getItem('printly:snow-hidden')).toBe('1');
});
it('honors a saved preference and can turn snow back on',()=>{
 localStorage.setItem('printly:snow-hidden','1');render(<SeasonalSnow/>);
 expect(screen.queryByTestId('seasonal-snow')).toBeNull();fireEvent.click(screen.getByRole('button',{name:/Snow on/}));expect(screen.getByTestId('seasonal-snow')).toBeTruthy();
});
it('works when browser storage is unavailable',()=>{
 vi.spyOn(Storage.prototype,'getItem').mockImplementation(()=>{throw Error('blocked')});vi.spyOn(Storage.prototype,'setItem').mockImplementation(()=>{throw Error('blocked')});
 render(<SeasonalSnow/>);fireEvent.click(screen.getByRole('button',{name:/Snow off/}));expect(screen.queryByTestId('seasonal-snow')).toBeNull();
});

it('responds to touch-down and pointer movement without capturing page input',()=>{
 let nextFrame: FrameRequestCallback | undefined;
 vi.spyOn(window,'requestAnimationFrame').mockImplementation(callback=>{nextFrame=callback;return 1});
 vi.spyOn(window,'cancelAnimationFrame').mockImplementation(()=>{});
 render(<SeasonalSnow/>);
 fireEvent(window,new MouseEvent('pointerdown',{clientX:window.innerWidth,clientY:window.innerHeight}));
 nextFrame?.(0);
 const snow=screen.getByTestId('seasonal-snow');
 expect(snow.style.getPropertyValue('--wind-x')).toBe('95px');
 expect(snow.style.getPropertyValue('--wind-y')).toBe('25px');
 fireEvent(window,new MouseEvent('pointermove',{clientX:0,clientY:0}));
 nextFrame?.(0);
 expect(snow.style.getPropertyValue('--wind-x')).toBe('-95px');
 fireEvent.click(screen.getByRole('button',{name:/Snow off/}));
 expect(window.cancelAnimationFrame).toHaveBeenCalled();
});
it('does not attach motion listeners when reduced motion is requested',()=>{
 vi.stubGlobal('matchMedia',vi.fn(()=>({matches:true})));
 const listen=vi.spyOn(window,'addEventListener');render(<SeasonalSnow/>);
 expect(listen.mock.calls.some(([name])=>name==='pointermove'||name==='pointerdown')).toBe(false);
 vi.unstubAllGlobals();
});
