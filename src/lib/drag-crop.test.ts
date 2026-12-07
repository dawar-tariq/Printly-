import { describe, expect, it } from 'vitest';
import { dragCrop } from './drag-crop';
const start={left:10,top:20,right:30,bottom:10};
describe('direct crop gestures',()=>{
 it('resizes corners from the starting selection',()=>{expect(dragCrop(start,'nw',5,10)).toEqual({left:15,top:30,right:30,bottom:10});expect(dragCrop(start,'se',10,-10)).toEqual({left:10,top:20,right:20,bottom:20});});
 it('keeps a five percent selection and never inverts',()=>{expect(dragCrop(start,'nw',200,200)).toEqual({left:65,top:85,right:30,bottom:10});});
 it('moves without changing size and stops at boundaries',()=>{expect(dragCrop(start,'move',200,-200)).toEqual({left:40,top:0,right:0,bottom:30});});
 it('draws a rectangle in either direction',()=>{expect(dragCrop({left:80,top:80,right:20,bottom:20},'draw',-60,-50)).toEqual({left:20,top:30,right:20,bottom:20});});
 it('rejects invalid deltas',()=>{expect(dragCrop(start,'nw',NaN,1)).toEqual(start);});
 it('remains within bounds for every handle',()=>{for(const handle of ['nw','ne','sw','se','move','draw'] as const)for(const x of [-200,-25,0,30,200])for(const y of [-200,0,200]){const m=dragCrop(start,handle,x,y);expect(m.left).toBeGreaterThanOrEqual(0);expect(m.right).toBeGreaterThanOrEqual(0);expect(m.top).toBeGreaterThanOrEqual(0);expect(m.bottom).toBeGreaterThanOrEqual(0);expect(m.left+m.right).toBeLessThanOrEqual(95);expect(m.top+m.bottom).toBeLessThanOrEqual(95);}});
});
