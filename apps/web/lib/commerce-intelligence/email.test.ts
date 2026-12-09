import assert from 'node:assert/strict';
import { test } from 'node:test';
import { deliverWeeklyCommerceReport } from './email.ts';
import { buildWeeklyCommerceReport } from './reports.ts';

const emailEnvironment = [
  'COMMERCE_EMAIL_SMTP_HOST',
  'COMMERCE_EMAIL_SMTP_PORT',
  'COMMERCE_EMAIL_SMTP_SECURE',
  'COMMERCE_EMAIL_SMTP_USER',
  'COMMERCE_EMAIL_SMTP_PASSWORD',
  'COMMERCE_EMAIL_FROM',
  'COMMERCE_REPORT_EMAIL_TO',
] as const;

test('weekly report email is recorded as not configured without Commerce SMTP settings', async () => {
  const previous = emailEnvironment.map((name) => process.env[name]);
  for (const name of emailEnvironment) delete process.env[name];
  const report = buildWeeklyCommerceReport({
    generatedAt: '2026-12-10T06:00:00.000Z',
    researchQuestion: 'Review commerce opportunities',
    geography: 'South Africa',
    executiveSummary: 'No public findings were retained.',
    limitations: [],
    failedAgents: [],
    agents: [],
    sources: [],
  });

  try {
    assert.equal(await deliverWeeklyCommerceReport(report), 'not_configured');
  } finally {
    emailEnvironment.forEach((name, index) => {
      const value = previous[index];
      if (value === undefined) delete process.env[name];
      else process.env[name] = value;
    });
  }
});
