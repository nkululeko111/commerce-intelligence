import type { Metadata } from 'next';
import './globals.css';

export const metadata: Metadata = {
  title: 'ZAR HORIZON | Commerce Intelligence',
  description: 'Zar Horizon Commerce Intelligence workspace.',
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en-ZA">
      <body>{children}</body>
    </html>
  );
}
