import bcrypt from "bcryptjs";
import "../src/config.js";
import { prisma } from "../src/lib/prisma.js";
import { validateSeedAdminCredentials } from "./seed-credentials.js";

async function main() {
  const rawEmail = process.env.SEED_ADMIN_EMAIL;
  const rawPassword = process.env.SEED_ADMIN_PASSWORD;

  if (!rawEmail || !rawPassword) {
    console.log("SEED_ADMIN_EMAIL e SEED_ADMIN_PASSWORD não definidos no .env. Nada a fazer.");
    return;
  }

  const { email, password } = validateSeedAdminCredentials(rawEmail, rawPassword);

  await prisma.user.upsert({
    where: { email },
    update: {},
    create: {
      name: "Administrador",
      email,
      passwordHash: await bcrypt.hash(password, 12),
      role: "ADMIN",
    },
  });

  console.log(`Administrador pronto: ${email}`);
}

main()
  .catch((err) => {
    console.error(err);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
