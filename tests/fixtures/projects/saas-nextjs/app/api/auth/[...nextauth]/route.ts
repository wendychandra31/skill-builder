import NextAuth from "next-auth";
import GitHub from "next-auth/providers/github";

const { handlers } = NextAuth({ providers: [GitHub] });
export const { GET, POST } = handlers;
