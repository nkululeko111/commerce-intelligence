import type { Metadata } from 'next';
import './globals.css';

export const metadata: Metadata = {
  title: 'ZAR HORIZON COMMERCE INTELLIGENCE ENGINE',
  description:
    'Commerce research, product intelligence, and commercial operations by Zar Horizon (Pty) Ltd.',
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en-ZA">
      <body>{children}</body>
    </html>
  );
}
