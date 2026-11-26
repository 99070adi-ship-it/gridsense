import { Landing } from "@/components/marketing/Landing";
import { authOptions } from "@/lib/auth/config";

// Which sign-in buttons exist depends on the deployment's environment.
export const dynamic = "force-dynamic";

export default function Home() {
  return <Landing options={authOptions()} />;
}
