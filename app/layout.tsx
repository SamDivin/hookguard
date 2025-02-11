import "./globals.css";
export const metadata = {
  title: "HookGuard | Sam Divin",
  description:
    "Authenticate the bytes. Preserve the intent. Replay with evidence.",
};
export default function Layout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
