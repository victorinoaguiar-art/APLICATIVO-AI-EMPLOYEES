import type { Metadata } from 'next';
import './globals.css';
import { ToastProvider } from '../components/ui/ToastContext';

export const metadata: Metadata = {
  title: 'Plataforma de Funcionários de IA — Sistema Operacional de Força de Trabalho Digital',
  description: 'Plataforma empresarial B2B de gestão de 500 Funcionários de IA em 44 Departamentos com controlo humano, segurança e persistência PostgreSQL/SQLite.',
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="pt-AO" className="notranslate" suppressHydrationWarning>
      <head>
        <meta name="viewport" content="width=device-width, initial-scale=1" />
        <meta name="google" content="notranslate" />
      </head>
      <body suppressHydrationWarning>
        <ToastProvider>{children}</ToastProvider>
      </body>
    </html>
  );
}
