import { DomainRoleSpec } from './types.js';
import { BATCH01_SPECS } from './batch01_financeAccountingTaxAudit.js';
import { BATCH02_SPECS } from './batch02_hrLegalAdminStrategy.js';
import { BATCH03_SPECS } from './batch03_commercialSalesMarketingCs.js';
import { BATCH04_SPECS } from './batch04_procurementLogisticsInventoryOps.js';
import { BATCH05_SPECS } from './batch05_engineeringConstructionEnergyMiningOil.js';
import { BATCH06_SPECS } from './batch06_techDataSecurityProductResearch.js';
import { BATCH07_SPECS } from './batch07_healthPharmaAgriEduEsgPublic.js';

export * from './types.js';

export const ALL_DOMAIN_SPECIALIZATION_SPECS: DomainRoleSpec[] = [
  ...BATCH01_SPECS,
  ...BATCH02_SPECS,
  ...BATCH03_SPECS,
  ...BATCH04_SPECS,
  ...BATCH05_SPECS,
  ...BATCH06_SPECS,
  ...BATCH07_SPECS
];

export const DOMAIN_SPECIALIZATION_BY_KEY: Record<string, DomainRoleSpec> = Object.fromEntries(
  ALL_DOMAIN_SPECIALIZATION_SPECS.map(s => [s.roleKey, s])
);
