export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="sr-Latn-ME">
      <body>{children}</body>
    </html>
  );
}
