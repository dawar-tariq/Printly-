// @vitest-environment jsdom
import React from 'react';
import {afterEach,expect,it,vi} from 'vitest';
import {act,cleanup,fireEvent,render,screen} from '@testing-library/react';
import {SnowyCard} from './SnowyCard';
afterEach(()=>{cleanup();localStorage.clear();vi.useRealTimers()});
it('leaves ordinary cards unchanged when disabled',()=>{render(<SnowyCard><button>Sign in</button></SnowyCard>);expect(screen.queryByTestId('snow-rim')).toBeNull();expect(screen.getByRole('button')).toBeTruthy()});
it('brushes snow away and lets it settle again without hiding controls',()=>{
 vi.useFakeTimers();render(<SnowyCard enabled><button>Sign in</button></SnowyCard>);
 const rim=screen.getByTestId('snow-rim');vi.spyOn(rim,'getBoundingClientRect').mockReturnValue({left:0,width:240} as DOMRect);
 fireEvent.pointerMove(rim,{clientX:120});
 // jsdom has no native PointerEvent; use a mouse event with pointer event name.
 fireEvent(rim,new MouseEvent('pointermove',{bubbles:true,clientX:120}));
 expect(rim.querySelectorAll('[data-cleared="true"]').length).toBeGreaterThan(0);
 expect(screen.getByRole('button',{name:'Sign in'})).toBeTruthy();
 act(()=>vi.advanceTimersByTime(5000));expect(rim.querySelectorAll('[data-cleared="true"]')).toHaveLength(0);
});
it('hides accumulation with the global snow preference',()=>{
 render(<SnowyCard enabled>Content</SnowyCard>);expect(screen.getByTestId('snow-rim')).toBeTruthy();
 localStorage.setItem('printly:snow-hidden','1');act(()=>window.dispatchEvent(new Event('printly:snow-change')));expect(screen.queryByTestId('snow-rim')).toBeNull();
});
