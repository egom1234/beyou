import "server-only";
import NextAuth, { type DefaultSession } from "next-auth";
import Credentials from "next-auth/providers/credentials";
import { getDb, getEnv } from "@/db/client";
import { checkCredentials } from "./credentials";

declare module "next-auth" {
  interface User { sessionVersion?: number }
  interface Session { userId: string; sessionVersion: number; user: DefaultSession["user"] }
}

export const { handlers, auth, signIn, signOut } = NextAuth(async () => ({
  secret: (await getEnv()).AUTH_SECRET,
  trustHost: true,
  session: { strategy: "jwt", maxAge: 12 * 60 * 60 },
  pages: { signIn: "/admin/login" },
  providers: [
    Credentials({
      credentials: { email: {}, password: {} },
      async authorize(input, request) {
        const ip = request.headers.get("cf-connecting-ip") ?? "local";
        const user = await checkCredentials(await getDb(), input, ip);
        return user && { id: user.id, name: user.name, email: user.email, sessionVersion: user.sessionVersion };
      },
    }),
  ],
  callbacks: {
    jwt({ token, user }) {
      if (user) {
        token.sub = user.id;
        token.sessionVersion = user.sessionVersion;
      }
      return token;
    },
    session({ session, token }) {
      return Object.assign(session, { userId: token.sub ?? "", sessionVersion: Number(token.sessionVersion ?? 0) });
    },
  },
}));
