import { useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { useAuth } from "../auth/AuthContext";
import { api, ApiError } from "../lib/api";
import { addToCart } from "../lib/cart";

type Product = { id: string; name: string; slug: string; description: string; priceCents: number; stock: number; imageUrl: string | null; category: { name: string; slug: string } | null };
type ProductResponse = { items: Product[]; pagination: { page: number; limit: number; total: number; pages: number } };
const money = new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" });

export default function Home() {
  const { user, loading } = useAuth();
  const [catalog, setCatalog] = useState<ProductResponse | null>(null);
  const [catalogLoading, setCatalogLoading] = useState(true);
  const [catalogRequest, setCatalogRequest] = useState({ page: 1 });
  const catalogHeading = useRef<HTMLHeadingElement>(null);
  const focusCatalogOnLoad = useRef(false);
  const [catalogError, setCatalogError] = useState("");
  const [cartNotice, setCartNotice] = useState("");

  useEffect(() => {
    let active = true;
    api<ProductResponse>(`/products?limit=12&page=${catalogRequest.page}`).then((data) => {
      if (!active) return;
      const lastPage = Math.max(1, data.pagination.pages);
      if (catalogRequest.page > lastPage) {
        setCatalogRequest({ page: lastPage });
        return;
      }
      setCatalog(data);
      setCatalogLoading(false);
    }).catch((error: unknown) => {
      if (!active) return;
      setCatalogError(error instanceof ApiError ? error.message : "Não foi possível carregar os produtos.");
      setCatalogLoading(false);
    });
    return () => { active = false; };
  }, [catalogRequest]);

  useEffect(() => {
    if (!catalog || !focusCatalogOnLoad.current) return;
    focusCatalogOnLoad.current = false;
    catalogHeading.current?.focus();
  }, [catalog]);

  function goToPage(page: number) {
    if (catalogLoading || !catalog || page < 1 || page > catalog.pagination.pages) return;
    requestPage(page);
  }

  function requestPage(page: number) {
    focusCatalogOnLoad.current = true;
    setCatalogError("");
    setCatalogLoading(true);
    setCatalogRequest({ page });
  }

  return (
    <section className="hero">
      <h1>Sua loja começa aqui.</h1>
      <p className="lead">Encontre os produtos disponíveis no catálogo da loja.</p>
      {loading && <div className="loading-state" role="status" aria-live="polite"><span className="loading-dot" aria-hidden="true" />Preparando sua experiência...</div>}
      {!loading && !user && <div className="actions"><Link to="/cadastro" className="btn btn-primary">Criar conta</Link><Link to="/entrar" className="btn btn-ghost">Já tenho conta</Link></div>}
      {cartNotice && <p className="cart-notice" role="status">{cartNotice}</p>}
      <div className="catalog-heading"><h2 ref={catalogHeading} tabIndex={-1}>Vitrine de produtos</h2>{catalog && <span>{catalog.pagination.total} produto(s)</span>}</div>
      {catalogError && (
        <div>
          <p className="error-message" role="alert">{catalogError}</p>
          <button type="button" className="btn btn-ghost" onClick={() => requestPage(catalogRequest.page)}>Tentar novamente</button>
        </div>
      )}
      {catalogLoading && <p className="loading-state" role="status">Carregando catálogo...</p>}
      {catalog && catalog.pagination.pages > 1 && (
        <nav className="actions" aria-label="Paginação da vitrine">
          <button type="button" className="btn btn-ghost" disabled={catalog.pagination.page <= 1}
            aria-disabled={catalogLoading || catalog.pagination.page <= 1}
            onClick={() => goToPage(catalog.pagination.page - 1)}>Anterior</button>
          <span role="status">Página {catalog.pagination.page} de {catalog.pagination.pages}</span>
          <button type="button" className="btn btn-ghost" disabled={catalog.pagination.page >= catalog.pagination.pages}
            aria-disabled={catalogLoading || catalog.pagination.page >= catalog.pagination.pages}
            onClick={() => goToPage(catalog.pagination.page + 1)}>Próxima</button>
        </nav>
      )}
      {catalog && catalog.items.length === 0 && <div className="empty"><h2>Catálogo em preparação</h2><p>Ainda não há produtos ativos. Um administrador pode cadastrá-los pela API.</p></div>}
      {catalog && catalog.items.length > 0 && <div className="product-grid">{catalog.items.map((product) => (
        <article className="product-card" key={product.id}>
          {product.imageUrl ? <img className="product-image" src={product.imageUrl} alt={product.name} loading="lazy" /> : <div className="product-image product-image-placeholder" aria-hidden="true">Sem imagem</div>}
          {product.category && <span className="product-category">{product.category.name}</span>}
          <h3>{product.name}</h3><p>{product.description}</p><strong className="product-price">{money.format(product.priceCents / 100)}</strong>
          <span className={product.stock > 0 ? "stock-available" : "stock-unavailable"}>{product.stock > 0 ? "Em estoque" : "Indisponível"}</span>
          <button type="button" className="btn btn-primary" disabled={product.stock <= 0} onClick={() => { addToCart(product); setCartNotice(`${product.name} adicionado ao carrinho.`); }}>Adicionar ao carrinho</button>
        </article>
      ))}</div>}
      <div className="hero-showcase" aria-label="Informações da loja"><article className="showcase-card"><span className="showcase-label">Compra segura</span><strong>Conta e sessão protegidas por autenticação.</strong></article><article className="showcase-card accent"><span className="showcase-label">Próxima etapa</span><strong>Monte seu carrinho e registre pedidos com validação de estoque.</strong></article></div>
    </section>
  );
}
