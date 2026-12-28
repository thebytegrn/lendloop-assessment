"use client";
import { ClerkProvider, useAuth } from "@clerk/nextjs";
import { ConvexReactClient } from "convex/react";
import { ConvexProviderWithClerk } from "convex/react-clerk";
import { ReactNode, useState } from "react";
export function Providers({
  children,
  convexUrl,
  clerkKey,
}: {
  children: ReactNode;
  convexUrl: string;
  clerkKey: string;
}) {
  const [client] = useState(() => new ConvexReactClient(convexUrl));
  return (
    <ClerkProvider publishableKey={clerkKey}>
      <ConvexProviderWithClerk client={client} useAuth={useAuth}>
        {children}
      </ConvexProviderWithClerk>
    </ClerkProvider>
  );
}
