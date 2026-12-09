import { Link, Outlet } from "react-router-dom";
import { useEffect, useState } from "react";
import { useAuth } from "../auth/AuthContext";
import { cartHasUnsavedChanges, readCart, subscribeToCart } from "../lib/cart";
import { STORE_NAME } from "../lib/api";

function cartStatus() {
  return { count: readCart().reduce((sum, item) => sum + item.quantity, 0), unsaved: cartHasUnsavedChanges() };
}

export function Layout() {
  const { user, loading, logout } = useAuth();
  const [cart, setCart] = useState(cartStatus);

  useEffect(() => {
    const syncCart = () => setCart(cartStatus());
    return subscribeToCart(syncCart);
  }, []);

  return (
    <>
      <header className="site-header">
        <div className="container header-inner">
          <Link to="/" className="wordmark">
            {STORE_NAME}
          </Link>
          <nav className="nav" aria-label="Conta">
            <Link to="/carrinho" className="nav-link">Carrinho ({cart.count})</Link>
            {loading ? null : user ? (
              <>
                <Link to="/pedidos" className="nav-link">Meus pedidos</Link>
                <span className="nav-user">Olá, {user.name.split(" ")[0]}</span>
                <button type="button" className="btn btn-ghost" onClick={() => void logout()}>
                  Sair
                </button>
              </>
            ) : (
              <>
                <Link to="/entrar" className="nav-link">
                  Entrar
                </Link>
                <Link to="/cadastro" className="btn btn-primary">
                  Criar conta
                </Link>
              </>
            )}
          </nav>
        </div>
      </header>
      <main className="container main">
        <div aria-live="polite" aria-atomic="true">
          {cart.unsaved && <p className="cart-save-warning">
            O navegador não conseguiu salvar as últimas alterações do carrinho.
            Elas podem ser perdidas se você recarregar ou fechar esta aba.
          </p>}
        </div>
        <Outlet />
      </main>
      <footer className="site-footer">
        <div className="container footer-inner">
          <span>{STORE_NAME}</span>
          <span>Uma experiência de compra simples e segura.</span>
        </div>
      </footer>
    </>
  );
}
