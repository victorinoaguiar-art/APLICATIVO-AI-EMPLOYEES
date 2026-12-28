import type { Metadata, Viewport } from 'next';
import './globals.css';
import { ToastProvider } from '../components/ui/ToastContext';

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1
};

export const metadata: Metadata = {
  title: 'Plataforma de Funcionários de IA — Sistema Operacional de Força de Trabalho Digital',
  description: 'Plataforma empresarial B2B de gestão de 500 Funcionários de IA em 44 Departamentos com controlo humano, segurança e persistência PostgreSQL/SQLite.',
  manifest: '/manifest.webmanifest',
  other: {
    google: 'notranslate'
  }
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="pt-AO" className="notranslate" suppressHydrationWarning>
      <body suppressHydrationWarning>
        <ToastProvider>{children}</ToastProvider>
      </body>
    </html>
  );
}
