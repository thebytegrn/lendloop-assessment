import { Providers } from "./providers";
import { LendLoop } from "@/components/LendLoop";
import { Wrench } from "lucide-react";
export default function Page() {
  const url = process.env.NEXT_PUBLIC_CONVEX_URL,
    key = process.env.NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY;
  if (!url || !key)
    return (
      <main className="setup">
        <Wrench size={36} />
        <h1>LendLoop</h1>
        <p>Configure Clerk and Convex to start your neighbourhood tool share.</p>
        <p>See the README for the quickstart.</p>
      </main>
    );
  return (
    <Providers convexUrl={url} clerkKey={key}>
      <LendLoop />
    </Providers>
  );
}
