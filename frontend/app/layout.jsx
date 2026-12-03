import './globals.css';

export const metadata = {
  title: 'NOVA — Cyberpunk AI Chat',
  description: 'Neon Gemini AI chat interface',
};

export const viewport = {
  width: 'device-width',
  initialScale: 1,
  maximumScale: 1,
  userScalable: false,
  viewportFit: 'cover',
};

export default function RootLayout({ children }) {
  return <html lang="ru"><body>{children}</body></html>;
}
