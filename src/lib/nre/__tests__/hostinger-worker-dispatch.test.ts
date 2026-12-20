import { afterEach, beforeEach, expect, it, vi } from 'vitest';
vi.mock('next/server', () => ({ after: vi.fn() }));
vi.mock('@/lib/nre/report-generation-job', () => ({processReportGeneration: vi.fn().mockResolvedValue(undefined)}));
import {dispatchReportGenerationJob} from '../dispatch-report-generation-job';
import {processReportGeneration} from '../report-generation-job';
beforeEach(() => {
  vi.stubEnv('CRON_SECRET','private-test-secret');
  vi.stubEnv('NEXTREPORT_INTERNAL_URL','http://127.0.0.1:3001');
  vi.stubEnv('NEXTAUTH_URL','https://nextreport.net');
  vi.stubGlobal('fetch',vi.fn().mockResolvedValue(new Response('{}')));
});
afterEach(() => { vi.unstubAllEnvs();vi.unstubAllGlobals();vi.clearAllMocks(); });
it('dispatches authenticated worker requests locally and rejects redirects',async () => {
  await dispatchReportGenerationJob('report-one');
  expect(fetch).toHaveBeenCalledWith('http://127.0.0.1:3001/api/jobs/generate-report',expect.objectContaining({redirect:'error',method:'POST',headers:expect.objectContaining({Authorization:'Bearer private-test-secret'})}));
  expect(processReportGeneration).not.toHaveBeenCalled();
});
it.each(['https://external.example','http://127.0.0.1:3001/path','http://user:pass@127.0.0.1:3001','http://127.0.0.1:3001?x=y'])('rejects an unsafe internal origin %s',async (value) => {
  vi.stubEnv('NEXTREPORT_INTERNAL_URL',value);
  await expect(dispatchReportGenerationJob('report-one')).rejects.toThrow('HTTP loopback');
  expect(fetch).not.toHaveBeenCalled();
});
it('falls back to generation in this process after a failed internal request',async () => {
  vi.mocked(fetch).mockResolvedValue(new Response('private-error-body',{status:502}));
  const log=vi.spyOn(console,'error').mockImplementation(()=>{});
  await dispatchReportGenerationJob('report-one');
  expect(processReportGeneration).toHaveBeenCalledWith('report-one');
  expect(JSON.stringify(log.mock.calls)).not.toContain('private-error-body');log.mockRestore();
});

it('prefers the current canonical origin over a retired Vercel URL when loopback is unset',async()=>{
 vi.stubEnv('NEXTREPORT_INTERNAL_URL',undefined);vi.stubEnv('VERCEL_URL','retired.vercel.app');
 await dispatchReportGenerationJob('report-one');
 expect(fetch).toHaveBeenCalledWith('https://nextreport.net/api/jobs/generate-report',expect.anything());
});
