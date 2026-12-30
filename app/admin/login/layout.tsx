import { AuthImageProvider } from "../../auth-shell";
import { readAuthImage } from "../../../db/auth-image";
export const dynamic = "force-dynamic";
export default async function AdminLoginLayout({ children }: { children: React.ReactNode }) {
  const image = await readAuthImage("admin");
  return <AuthImageProvider image={image}>{children}</AuthImageProvider>;
}
