/** What the profile forms receive from the server: current values as strings, and the options. */
import { graduationYears, LOCATION_OPTIONS, MAX_TARGET_ROLES, ROLE_OPTIONS, type ProfileState } from "./rules";

export type ProfileFormValues = {
  status: "student" | "professional" | null;
  college: string;
  degree: string;
  graduationYear: string;
  currentTitle: string;
  yearsExperience: string;
  targetRoles: string[];
  preferredLocations: string[];
};

export type ProfileOptions = { roles: string[]; locations: string[]; graduationYears: number[]; maxRoles: number };

export function toFormValues(p: ProfileState | null): ProfileFormValues {
  return {
    status: p?.status ?? null,
    college: p?.college ?? "",
    degree: p?.degree ?? "",
    graduationYear: p?.graduationYear?.toString() ?? "",
    currentTitle: p?.currentTitle ?? "",
    yearsExperience: p?.yearsExperience?.toString() ?? "",
    // Values no longer on the list (copied from the old free-text field) are dropped.
    targetRoles: (p?.targetRoles ?? []).filter((r) => ROLE_OPTIONS.includes(r)),
    preferredLocations: (p?.preferredLocations ?? []).filter((l) => (LOCATION_OPTIONS as readonly string[]).includes(l)),
  };
}

export function profileOptions(now = new Date()): ProfileOptions {
  return { roles: [...ROLE_OPTIONS], locations: [...LOCATION_OPTIONS], graduationYears: graduationYears(now), maxRoles: MAX_TARGET_ROLES };
}
