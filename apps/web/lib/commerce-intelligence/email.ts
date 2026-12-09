import nodemailer from 'nodemailer';
import { formatWeeklyCommerceReport, type WeeklyCommerceReport } from './reports.ts';

export type ReportDeliveryStatus = 'not_configured' | 'sent';

function getSmtpConfiguration() {
  const names = [
    'COMMERCE_EMAIL_SMTP_HOST',
    'COMMERCE_EMAIL_SMTP_PORT',
    'COMMERCE_EMAIL_SMTP_USER',
    'COMMERCE_EMAIL_SMTP_PASSWORD',
    'COMMERCE_EMAIL_FROM',
    'COMMERCE_REPORT_EMAIL_TO',
  ] as const;
  const values = names.map((name) => process.env[name]?.trim() || '');
  if ([values[0], values[2], values[3], values[4], values[5]].every((value) => value === '')) {
    return null;
  }
  if (values[0] === '' || values[1] === '' || values[4] === '' || values[5] === '') {
    throw new Error(
      'Commerce report email is partially configured; SMTP host, port, from, and recipient are required.',
    );
  }
  const port = Number(values[1]);
  if (!Number.isInteger(port) || port < 1 || port > 65535) {
    throw new Error('COMMERCE_EMAIL_SMTP_PORT must be a valid TCP port.');
  }
  const emailPattern = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
  if (!emailPattern.test(values[4]) || !emailPattern.test(values[5])) {
    throw new Error('Commerce report email sender and recipient must be valid email addresses.');
  }
  if ((values[2] === '') !== (values[3] === '')) {
    throw new Error(
      'Configure both COMMERCE_EMAIL_SMTP_USER and COMMERCE_EMAIL_SMTP_PASSWORD, or neither.',
    );
  }
  const secureValue = process.env.COMMERCE_EMAIL_SMTP_SECURE?.trim();
  if (secureValue && secureValue !== 'true' && secureValue !== 'false') {
    throw new Error('COMMERCE_EMAIL_SMTP_SECURE must be "true" or "false".');
  }
  return {
    host: values[0],
    port,
    secure: secureValue ? secureValue === 'true' : port === 465,
    user: values[2],
    password: values[3],
    from: values[4],
    to: values[5],
  };
}

export async function deliverWeeklyCommerceReport(
  report: WeeklyCommerceReport,
): Promise<ReportDeliveryStatus> {
  const configuration = getSmtpConfiguration();
  if (!configuration) return 'not_configured';

  const transporter = nodemailer.createTransport({
    host: configuration.host,
    port: configuration.port,
    secure: configuration.secure,
    connectionTimeout: 10_000,
    greetingTimeout: 10_000,
    socketTimeout: 30_000,
    ...(configuration.user
      ? { auth: { user: configuration.user, pass: configuration.password } }
      : {}),
  });
  await transporter.sendMail({
    from: configuration.from,
    to: configuration.to,
    subject: `Zar Horizon weekly commerce intelligence · ${report.geography}`,
    text: formatWeeklyCommerceReport(report).slice(0, 50_000),
  });
  return 'sent';
}
