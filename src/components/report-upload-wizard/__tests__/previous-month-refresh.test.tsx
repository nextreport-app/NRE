import {beforeEach,expect,it,vi} from 'vitest';
import {renderToStaticMarkup} from 'react-dom/server';
import type {ComponentProps} from 'react';
import type {PreviousMonthDataWizardPanel} from '@/components/previous-month-data-wizard-panel';
import {WizardOptionalComparisons} from '../ui/wizard-optional-comparisons';
type PanelProps=ComponentProps<typeof PreviousMonthDataWizardPanel>;
const test=vi.hoisted(()=>({panel:null as PanelProps|null,state:{reportType:'WEEKLY',dataSourceMode:'csv',previousMonthHasFile:false,includePreviousMonthComparison:false,previousMonthCampaigns:[] as string[],previousMonthSelectedCampaigns:[] as string[]|null,onPreviousMonthSettingsChanged:vi.fn(),setPreviousMonthHasFile:vi.fn(),setPreviousMonthSelectedCampaigns:vi.fn(),setPreviousMonthCampaigns:vi.fn(),setIncludePreviousMonthComparison:vi.fn()}}));
vi.mock('../wizard-context',()=>({useWizardContext:()=>test.state}));
vi.mock('@/components/previous-month-data-wizard-panel',()=>({PreviousMonthDataWizardPanel:(props:PanelProps)=>{test.panel=props;return null;}}));
beforeEach(()=>{vi.clearAllMocks();test.state.previousMonthHasFile=false;test.state.previousMonthCampaigns=[];test.state.previousMonthSelectedCampaigns=[];renderToStaticMarkup(<WizardOptionalComparisons/>);});
it('keeps a ready preview usable when a late availability check repeats no previous-month file',()=>{
 test.panel!.onAvailabilityChange!(false);
 expect(test.state.onPreviousMonthSettingsChanged).not.toHaveBeenCalled();
 expect(test.state.setPreviousMonthHasFile).not.toHaveBeenCalled();
});
it('invalidates when availability actually changes',()=>{
 test.panel!.onAvailabilityChange!(true);
 expect(test.state.onPreviousMonthSettingsChanged).toHaveBeenCalledOnce();
 expect(test.state.setPreviousMonthHasFile).toHaveBeenCalledWith(true);
});
it('does not leave a spinner waiting for an unchanged campaign selection or include flag',()=>{
 test.panel!.onCampaignsChange!({campaigns:[],selectedCampaigns:[]});
 test.panel!.onIncludeInReportChange(false);
 expect(test.state.onPreviousMonthSettingsChanged).not.toHaveBeenCalled();
});
it('invalidates a changed previous-month campaign selection',()=>{
 test.panel!.onCampaignsChange!({campaigns:['Example'],selectedCampaigns:['Example']});
 expect(test.state.onPreviousMonthSettingsChanged).toHaveBeenCalledOnce();
 expect(test.state.setPreviousMonthSelectedCampaigns).toHaveBeenCalledWith(['Example']);
});

it('distinguishes the default all-campaigns selection from explicitly selecting none',()=>{
 test.state.previousMonthSelectedCampaigns=null;
 renderToStaticMarkup(<WizardOptionalComparisons/>);
 test.panel!.onCampaignsChange!({campaigns:[],selectedCampaigns:[]});
 expect(test.state.onPreviousMonthSettingsChanged).toHaveBeenCalledOnce();
 expect(test.state.setPreviousMonthSelectedCampaigns).toHaveBeenCalledWith([]);
});
