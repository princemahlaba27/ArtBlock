export const PROD_ID_WEEKLY = 'artblock_weekly_499';
export const PROD_ID_ANNUAL = 'artblock_annual_2999';
export const PROD_ID_LIFETIME = 'artblock_lifetime_3999';

export const PACKAGE_ANNUAL = '$rc_annual';
export const PACKAGE_WEEKLY = '$rc_weekly';
export const PACKAGE_LIFETIME = '$rc_lifetime';

type EntitlementInfoLike = {
  entitlements?: {
    active?: Record<string, unknown>;
  };
} | null | undefined;

export function hasProEntitlement(info: EntitlementInfoLike): boolean {
  const active = info?.entitlements?.active;
  if (!active) return false;
  return Boolean(active.pro || active.Pro || Object.keys(active).length > 0);
}
