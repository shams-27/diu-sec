import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { PrismaClient } from "@prisma/client";
import { encode } from "next-auth/jwt";

const envPath = resolve(process.cwd(), ".env");
const envText = existsSync(envPath) ? readFileSync(envPath, "utf8") : "";
const fromEnv = (name) =>
  process.env[name] ?? envText.match(new RegExp(`^${name}="?([^"\\n]+)"?$`, "m"))?.[1];

const secret = fromEnv("AUTH_SECRET");
if (!secret) {
  console.error("AUTH_SECRET is required in .env or the environment");
  process.exit(1);
}

const db = new PrismaClient();
try {
  const admin = await db.user.findFirst({ where: { role: "SUPER_ADMIN" }, select: { email: true } });
  if (!admin) {
    console.error("No SUPER_ADMIN in the database; run pnpm prisma db seed");
    process.exit(1);
  }
  process.stdout.write(
    await encode({
      secret,
      salt: "authjs.session-token",
      token: { sub: admin.email, name: "DIU SEC President", email: admin.email, id: admin.email, role: "SUPER_ADMIN", wingId: null },
    }),
  );
} finally {
  await db.$disconnect();
}
