/** The signed-in user inside server components and server actions. */
import { cache } from "react";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { SESSION_COOKIE, userForToken, type User } from "./accounts";

export const getCurrentUser = cache(async (): Promise<User | null> => userForToken((await cookies()).get(SESSION_COOKIE)?.value));

export async function requireUser(): Promise<User> {
  return (await getCurrentUser()) ?? redirect("/login");
}
