import { ServiceError } from "../service-error";
import { META_LEAD_SCOPES } from "./config";

export class MissingLeadPermissionsError extends ServiceError {
  readonly code = "META_LEAD_PERMISSIONS_MISSING";
  readonly missingPermissions: string[];
  constructor(missing: readonly string[]) {
    const permissions = META_LEAD_SCOPES.filter((scope) =>
      missing.includes(scope),
    );
    super(
      `This Meta connection is missing: ${permissions.join(", ")}. Select “Connect or renew lead access” and approve the requested permissions. If Meta does not offer them, the NextReport app administrator must enable or obtain access to these permissions.`,
      403,
    );
    this.missingPermissions = permissions;
  }
}
