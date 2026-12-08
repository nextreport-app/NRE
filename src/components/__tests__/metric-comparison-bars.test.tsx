import {expect,it} from 'vitest';
import {renderToStaticMarkup} from 'react-dom/server';
import {MetricComparisonBars} from '../metric-comparison-bars';
const render=(current:number|null,previous:number|null,comparable=true)=>renderToStaticMarkup(<MetricComparisonBars current={current} previous={previous} currentLabel={String(current)} previousLabel={String(previous)} comparable={comparable}/>);
it('uses a shared scale for both periods, including a genuine zero',()=>{
 expect(render(50,100)).toContain('width:50%');expect(render(50,100)).toContain('width:100%');
 expect(render(0,100)).toContain('width:0%');expect(render(0,0)).not.toContain('NaN');
});
it('does not draw a comparison for missing, stale or invalid values',()=>{
 for(const values of [[null,10],[10,null],[NaN,10],[-1,10],[Infinity,10]] as const)expect(render(values[0],values[1])).toBe('');
 expect(render(10,20,false)).toBe('');
});
