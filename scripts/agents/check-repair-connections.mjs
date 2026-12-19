/** Read-only operational check. Never creates issues, reserves quota or invokes a model. */
class CheckFailure extends Error {}
async function check() {
  const repo = process.env.GITHUB_REPOSITORY;
  if (!/^[\w.-]+\/[\w.-]+$/.test(repo ?? '')) throw new CheckFailure('Invalid repository context.');
  const githubToken = process.env.GH_TOKEN;
  if (!githubToken) throw new CheckFailure('Missing repository-scoped GitHub token.');
  const readToken = process.env.QUALITY_AGENT_READ_TOKEN?.trim();
  const workerToken = process.env.QUALITY_AGENT_WORKER_TOKEN?.trim();
  if (!readToken || readToken.length < 32) throw new CheckFailure('QUALITY_AGENT_READ_TOKEN is missing or shorter than 32 characters in GitHub Actions.');
  if (!workerToken || workerToken.length < 32) throw new CheckFailure('QUALITY_AGENT_WORKER_TOKEN is missing or shorter than 32 characters in GitHub Actions.');
  let origin;
  try { origin = new URL(process.env.NEXTREPORT_APP_ORIGIN || 'https://nextreport.net'); } catch { throw new CheckFailure('NEXTREPORT_APP_ORIGIN must be a valid HTTPS origin.'); }
  if (origin.protocol !== 'https:' || origin.pathname !== '/' || origin.search || origin.hash || origin.username || origin.password) throw new CheckFailure('NEXTREPORT_APP_ORIGIN must be an HTTPS origin without a path, credentials or query.');
  async function get(url, token, label) {
    let response;
    try { response = await fetch(url, {headers:{Authorization:`Bearer ${token}`,Accept:'application/json'},redirect:'error',signal:AbortSignal.timeout(30000)}); }
    catch (error) {
      const allowedCodes = new Set(['ECONNRESET','ECONNREFUSED','ETIMEDOUT','ENOTFOUND','EAI_AGAIN','UND_ERR_CONNECT_TIMEOUT','UND_ERR_SOCKET','UND_ERR_INVALID_ARG']);
      const code = allowedCodes.has(error?.cause?.code) ? error.cause.code : allowedCodes.has(error?.code) ? error.code : /redirect/i.test(error?.cause?.message ?? '') ? 'REDIRECT_BLOCKED' : /header|ByteString|character/i.test(error?.message ?? '') ? 'INVALID_HEADER_FORMAT' : 'NETWORK_ERROR';
      throw new CheckFailure(`${label} (${new URL(url).host}): ${code}. Check NEXTREPORT_APP_ORIGIN and connectivity. No credential was forwarded to a redirect.`);
    }
    if (!response.ok) {
      const hint = response.status === 401 ? (label === 'GitHub issue access' ? 'Check the repository-scoped GitHub token and job permissions.' : 'The GitHub Actions token must match the corresponding Hostinger production token.') : response.status === 403 ? 'Check access restrictions and GitHub job permissions.' : response.status === 503 ? 'Check that the corresponding credential and service are configured in Hostinger.' : 'Inspect the private application logs for this endpoint.';
      throw new CheckFailure(`${label}: HTTP ${response.status}. ${hint}`);
    }
    try { return await response.json(); } catch { throw new CheckFailure(`${label}: expected JSON; response content was not logged.`); }
  }
  const issues = await get(`https://api.github.com/repos/${repo}/issues?state=open&labels=agent%3Aquality&per_page=1`,githubToken,'GitHub issue access');
  if (!Array.isArray(issues)) throw new CheckFailure('GitHub issue access: unexpected response shape.');
  console.log('GitHub issue read access: OK.');
  const feed = await get(new URL('/api/internal/quality-incidents',origin),readToken,'Incident feed');
  if (!Array.isArray(feed?.incidents)) throw new CheckFailure('Incident feed: unexpected response shape; no incident content was logged.');
  console.log('Incident feed authentication: OK.');
  const recovery = await get(new URL('/api/internal/quality-recovery',origin),workerToken,'Recovery endpoint');
  if (typeof recovery?.production !== 'boolean') throw new CheckFailure('Recovery endpoint: unexpected response shape.');
  console.log(`Recovery authentication: OK. Production revision ${recovery.production && /^[a-f\d]{40}$/.test(recovery.revision ?? '') ? 'available' : 'not verified'}.`);
  console.log('Read-only check complete. No issues, labels, quota reservations, model calls or emails were created.');
}
try { await check(); } catch (error) {
  const message = error instanceof CheckFailure ? error.message : 'Read-only check failed unexpectedly; response content and credentials were not logged.';
  console.error(`::error title=Repair connection check::${message.replaceAll('%','%25').replaceAll('\r','%0D').replaceAll('\n','%0A')}`);
  process.exitCode = 1;
}
