// @vitest-environment jsdom
import React from 'react';
import {afterEach,expect,it,vi} from 'vitest';
import {cleanup,fireEvent,render,screen} from '@testing-library/react';
import {SeasonalSnow} from './SeasonalSnow';
afterEach(()=>{cleanup();localStorage.clear();vi.restoreAllMocks()});
it('shows decorative snow and persists an accessible off switch',()=>{
 render(<SeasonalSnow preview/>);
 expect(screen.getByTestId('seasonal-snow').getAttribute('aria-hidden')).toBe('true');
 expect(screen.getByTestId('seasonal-snow').children).toHaveLength(32);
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
