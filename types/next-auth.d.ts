import "next-auth";

declare module "next-auth" {
  interface Session {
    user?: {
      /** "<provider>:<provider account id>", stable across name or email changes. */
      id?: string;
      name?: string | null;
      email?: string | null;
      image?: string | null;
    };
  }
}

declare module "next-auth/jwt" {
  interface JWT {
    uid?: string;
  }
}
