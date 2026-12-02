export interface SeedAdminCredentials {
  email: string;
  password: string;
}

const PLACEHOLDER_PASSWORD = /^(?:troque|change(?:[-_ ]?me)?|password|admin|123456)(?:[-_!@#$% ]|$)/i;

export function validateSeedAdminCredentials(
  emailInput: string | undefined,
  passwordInput: string | undefined,
): SeedAdminCredentials {
  const email = typeof emailInput === "string" ? emailInput.trim().toLowerCase() : "";
  const password = typeof passwordInput === "string" ? passwordInput : "";

  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    throw new Error("SEED_ADMIN_EMAIL deve conter um endereço de e-mail válido.");
  }

  const uniqueCharacters = new Set(password);
  const repeatedCharacter = /^(.)\1{19,}$/su.test(password);
  if (
    password.length < 20 ||
    password.length > 256 ||
    password.trim() !== password ||
    PLACEHOLDER_PASSWORD.test(password) ||
    repeatedCharacter ||
    uniqueCharacters.size < 8
  ) {
    throw new Error(
      "SEED_ADMIN_PASSWORD precisa ter pelo menos 20 caracteres, ser exclusiva e não pode ser um valor de exemplo ou repetitivo.",
    );
  }

  return { email, password };
}
