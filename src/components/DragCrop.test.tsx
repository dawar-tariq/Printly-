// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { DragCrop } from './DragCrop';
afterEach(cleanup);
const margins={left:10,top:10,right:10,bottom:10};
describe('direct crop controls',()=>{
 it('offers keyboard resizing without sliders',()=>{const changed=vi.fn();render(<DragCrop margins={margins} onChange={changed}/>);fireEvent.keyDown(screen.getByRole('button',{name:'Resize crop top left'}),{key:'ArrowRight'});expect(changed).toHaveBeenCalledWith({left:11,top:10,right:10,bottom:10});expect(screen.queryByRole('slider')).toBeNull();});
 it('moves the selected area using arrow keys',()=>{const changed=vi.fn();render(<DragCrop margins={margins} onChange={changed}/>);fireEvent.keyDown(screen.getByRole('button',{name:'Move crop area'}),{key:'ArrowDown'});expect(changed).toHaveBeenCalledWith({left:10,top:11,right:10,bottom:9});});
 it('disables editing while saving',()=>{render(<DragCrop margins={margins} onChange={vi.fn()} disabled/>);for(const button of screen.getAllByRole('button'))expect((button as HTMLButtonElement).disabled).toBe(true);});
});
