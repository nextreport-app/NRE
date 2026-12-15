# Automatic GitHub → Hostinger deployment

The owner requested automatic deployment of GitHub `main`. The workflow `.github/workflows/hostinger-deploy.yml` runs the standalone deployment/backup checks, then connects to `82.25.105.109` as `nextreport-deploy`. It strictly pins the previously verified ED25519 host fingerprint. Private SSH key material is stored only in GitHub Actions secrets and on the root-private VPS setup path; no production application environment variables are copied to GitHub.

One-time setup:
1. Checksum-verify and run `hostinger-prepare-autodeploy.py --commit <source SHA>` from the Hostinger root console. It installs root-owned staging/activation/readiness commands, a forced-command SSH account and a narrow sudo target. It does not modify/restart sshd, permit root SSH, deploy the app or restart the current service.
2. Transfer the two files in `/home/nextreport-transfer/github-deployment/` privately to the owner's computer. Save the deploy private key securely outside the VPS. Do not paste it into chat or commit it.
3. Create repository Actions secrets `NEXTREPORT_HOSTINGER_DEPLOY_KEY` (complete private-key file) and `NEXTREPORT_HOSTINGER_KNOWN_HOSTS` (complete known-hosts file).
4. Remove the temporary transfer files after the secrets and independent private copy are saved. Keep `/opt/nextreport/control/github-deploy-key` root-private for controlled recovery/rotation.
5. Merge the reviewed application/migration source, including the workflow, into `main`. The push runs the first deployment. Confirm the workflow succeeds and the VPS live WorkingDirectory/revision match. Future merges to `main` deploy without Vercel.

The deployment SSH key cannot request a shell, SCP, tunneling, arbitrary root commands or a non-main revision. A forced command validates `deploy <full SHA>` before sudo. The root helper verifies the current main SHA using GitHub HTTPS, stages under the unprivileged application account, then checks main again before activation. A superseded build does not activate. Workflows serialize deployments; an additional VPS lock prevents overlapping automatic requests.

Staging uses production settings only for read-only Prisma migration-status checking and the direct Next build. It never invokes `prisma migrate deploy` or restores a database. Pending migrations therefore require operator review/backup and a separate controlled schema change before an automatic deployment can proceed. Failed staging leaves the running app unchanged and preserves private diagnostics. Existing incomplete release directories are refused rather than deleted automatically.

Activation preserves the service override, switches only to the built commit, waits for local homepage/login readiness and automatically restores the prior service configuration if startup fails. Readiness is also an ExecStartPost dependency so timer jobs do not race an unready web listener after restarts. Startup checks do not replace functional tests for reports, integrations, emails or payments.

Manual operator commands remain available:

```bash
python3 /opt/nextreport/ops/stage-release.py --commit FULL_COMMIT_SHA
python3 /opt/nextreport/ops/activate-release.py --commit FULL_COMMIT_SHA
python3 /opt/nextreport/ops/activate-release.py --rollback
```

Rollback switches application code/configuration only. It does not undo database changes or external deliveries. Incomplete/superseded releases can be reviewed later; never remove the currently active directory or the prior working release. Operational helpers are root-owned and are not overwritten merely by deploying application code. Review and install their updates separately.
