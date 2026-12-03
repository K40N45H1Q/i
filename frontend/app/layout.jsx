export const metadata = {
  title: "GitHub Pages + Temp Tunnel Backend",
};

export default function RootLayout({ children }) {
  return (
    <html lang="ru">
      <body style={{ fontFamily: "sans-serif", padding: "2rem", maxWidth: 720 }}>
        {children}
      </body>
    </html>
  );
}
