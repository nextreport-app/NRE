import { expect, it } from 'vitest';
import { readReportDesignSelection } from '../report-design-selection';
it('leaves legacy generation without an override unchanged',()=>{expect(readReportDesignSelection(new FormData())).toBeUndefined();});
it.each([{kind:'builtin',variant:'DARK'},{kind:'builtin',variant:'LIGHT'},{kind:'agency',id:'owned-design'}])('parses an explicit selection %j',selection=>{const form=new FormData();form.set('reportDesign',JSON.stringify(selection));expect(readReportDesignSelection(form)).toEqual(selection);});
it.each(['null','bad json','{}','{"kind":"builtin","variant":"WRONG"}','{"kind":"agency","id":""}','{"kind":"agency","id":"x","variant":"LIGHT"}'])('rejects malformed selections rather than silently using a default: %s',raw=>{const form=new FormData();form.set('reportDesign',raw);expect(()=>readReportDesignSelection(form)).toThrow('Choose a valid report template');});
