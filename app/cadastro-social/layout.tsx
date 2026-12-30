import type { Metadata } from "next";
import { AuthImageProvider } from "../auth-shell";
import { readAuthImage } from "../../db/auth-image";
export const metadata: Metadata = { robots: { index: false, follow: false, noarchive: true } };
export const dynamic = "force-dynamic";
export default async function SocialCompletionLayout({ children }: { children: React.ReactNode }) {
  const image = await readAuthImage("registration");
  return <AuthImageProvider image={image}>{children}</AuthImageProvider>;
}
