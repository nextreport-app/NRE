import { matchingRoutineSchedules } from "../reporting-desk/workflow";
export const routineKey = (clientId: string, routineId?: string) =>
  routineId ? `routine:${routineId}` : `main:${clientId}`;
export function automationMatches(
  clientId: string,
  routine: { reportPlatform: string; reportType: string; cadence?: string },
  schedule: {
    clientId: string;
    enabled: boolean;
    cadence: string;
    settingsJson: string;
  },
) {
  return (
    matchingRoutineSchedules(clientId, routine, [
      { ...schedule, enabled: true },
    ]).length === 1
  );
}
