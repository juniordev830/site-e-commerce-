"""Build a source-only distribution; no local databases, credentials or dependencies."""
import hashlib
from pathlib import Path
import sys
import zipfile

ROOT = Path(__file__).resolve().parents[1]
FILES = (
    '.github/workflows/ci.yml',
    '.github/workflows/security.yml',
    '.gitignore',
    '.nvmrc',
    'LICENSE',
    'README.md',
    'VSCODE_SETUP.md',
    'backend/.env.example',
    'backend/package.json',
    'backend/prisma/migration_lock.toml',
    'backend/prisma/migrations/0001_init/migration.sql',
    'backend/prisma/migrations/20261127140000_add_user_token_version/migration.sql',
    'backend/prisma/migrations/20261130153000_order_lifecycle/migration.sql',
    'backend/prisma/schema.prisma',
    'backend/prisma/seed-credentials.ts',
    'backend/prisma/seed.ts',
    'backend/src/app.ts',
    'backend/src/config.ts',
    'backend/src/lib/prisma.ts',
    'backend/src/middleware/auth.ts',
    'backend/src/middleware/errors.ts',
    'backend/src/routes/auth.ts',
    'backend/src/routes/orders.ts',
    'backend/src/routes/products.ts',
    'backend/src/server.ts',
    'backend/src/services/order-lifecycle.ts',
    'backend/src/types/express.d.ts',
    'backend/tests/checkout.test.ts',
    'backend/tests/errors.test.ts',
    'backend/tests/seed-credentials.test.ts',
    'backend/tsconfig.build.json',
    'backend/tsconfig.json',
    'docs/BANCO_DE_DADOS.md',
    'docs/CHECKOUT_OPERACAO.md',
    'docs/ENGENHARIA_REVERSA.md',
    'docs/GUIA_DE_VALIDACAO.md',
    'docs/PAGINACAO-DA-VITRINE.md',
    'docs/specs/aviso-carrinho-nao-salvo.md',
    'frontend/.env.example',
    'frontend/index.html',
    'frontend/package.json',
    'frontend/src/App.tsx',
    'frontend/src/auth/AuthContext.tsx',
    'frontend/src/components/AuthShell.tsx',
    'frontend/src/components/ErrorBoundary.tsx',
    'frontend/src/components/Field.tsx',
    'frontend/src/components/Layout.tsx',
    'frontend/src/lib/api.ts',
    'frontend/src/lib/cart.ts',
    'frontend/src/lib/checkout-attempt.ts',
    'frontend/src/main.tsx',
    'frontend/src/pages/Cart.tsx',
    'frontend/src/pages/Home.tsx',
    'frontend/src/pages/Login.tsx',
    'frontend/src/pages/NotFound.tsx',
    'frontend/src/pages/Orders.tsx',
    'frontend/src/pages/Register.tsx',
    'frontend/src/styles.css',
    'frontend/src/vite-env.d.ts',
    'frontend/tests/browser/catalog.mjs',
    'frontend/tests/browser/checkout.mjs',
    'frontend/tests/cart.test.mjs',
    'frontend/tests/checkout-attempt.test.mjs',
    'frontend/tsconfig.json',
    'frontend/vite.config.ts',
    'package-lock.json',
    'package.json',
    'scripts/package.py',
    'scripts/test_package.py',
)

def checked(path):
    path = path.absolute()
    if any(p.is_symlink() for p in (path, *path.parents)):
        raise ValueError("Links simbólicos não são permitidos")
    return path.resolve()

def pack(output):
    output = checked(output)
    if output.is_relative_to(ROOT) or not output.parent.is_dir():
        raise ValueError("Escolha uma saída nova fora do repositório")
    payloads = []
    for name in FILES:
        path = checked(ROOT / name)
        if not path.is_file() or not path.is_relative_to(ROOT):
            raise ValueError("Fonte inválida")
        payloads.append((name, path.read_bytes()))
    with zipfile.ZipFile(output, "x", zipfile.ZIP_DEFLATED, compresslevel=9) as archive:
        for name, data in payloads:
            info = zipfile.ZipInfo(name, (2026, 1, 1, 0, 0, 0))
            info.create_system = 3
            info.external_attr = 0o100644 << 16
            archive.writestr(info, data, compress_type=zipfile.ZIP_DEFLATED, compresslevel=9)
    with zipfile.ZipFile(output) as archive:
        assert archive.testzip() is None
    print("ZIP", output.stat().st_size, "bytes SHA256", hashlib.sha256(output.read_bytes()).hexdigest())

if __name__ == "__main__":
    pack(Path(sys.argv[1]))
