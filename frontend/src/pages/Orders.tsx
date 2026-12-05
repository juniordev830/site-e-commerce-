import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { useAuth } from "../auth/AuthContext";
import { api, ApiError } from "../lib/api";

type Order = { id: string; status: string; totalCents: number; createdAt: string };
type OrdersPage = { orders: Order[]; pagination: { page: number; pages: number } };

const money = new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" });
const dateTime = new Intl.DateTimeFormat("pt-BR", { dateStyle: "short", timeStyle: "short" });
const PAGE_SIZE = 20;

function statusLabel(status: string) {
  if (status === "PENDING") return "Pendente";
  if (status === "CANCELED") return "Cancelado";
  if (status === "PAID") return "Pago";
  return status;
}

function OrderList({ page, changePage }: { page: number; changePage: (page: number) => void }) {
  const [result, setResult] = useState<OrdersPage | null>(null);
  const [error, setError] = useState("");
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let active = true;
    api<OrdersPage>(`/orders?page=${page}&limit=${PAGE_SIZE}`)
      .then((data) => {
        if (active) setResult(data);
      })
      .catch((cause: unknown) => {
        if (active) setError(cause instanceof ApiError && cause.status === 401
          ? "Sua sessão expirou. Entre novamente para consultar seus pedidos."
          : "Não foi possível consultar seus pedidos.");
      });
    return () => { active = false; };
  }, [page, attempt]);

  if (error) return (
    <>
      <p className="error-message" role="alert">{error}</p>
      <button className="btn btn-ghost" type="button" onClick={() => {
        setError("");
        setAttempt((value) => value + 1);
      }}>Tentar novamente</button>
    </>
  );
  if (!result) return <p role="status">Carregando pedidos...</p>;

  return (
    <>
      {result.orders.length === 0 ? <p>Nenhum pedido nesta página.</p> : (
        <ul aria-label="Histórico de pedidos">
          {result.orders.map((order) => (
            <li key={order.id}>
              <article>
                <h2>Pedido {order.id}</h2>
                <p>Status: {statusLabel(order.status)}</p>
                <p>Total: {money.format(order.totalCents / 100)}</p>
                <p>Registrado em <time dateTime={order.createdAt}>{dateTime.format(new Date(order.createdAt))}</time></p>
              </article>
            </li>
          ))}
        </ul>
      )}
      {(page > 1 || result.pagination.pages > 1) && (
        <nav aria-label="Páginas do histórico">
          <button className="btn btn-ghost" type="button" disabled={page <= 1} onClick={() => changePage(page - 1)}>
            Anterior
          </button>
          <span> Página {page} </span>
          <button className="btn btn-ghost" type="button" disabled={page >= result.pagination.pages} onClick={() => changePage(page + 1)}>
            Próxima
          </button>
        </nav>
      )}
    </>
  );
}

function AccountOrders() {
  const [page, setPage] = useState(1);
  return <OrderList key={page} page={page} changePage={setPage} />;
}

export default function Orders() {
  const { user, loading } = useAuth();
  return (
    <section>
      <h1>Meus pedidos</h1>
      {loading ? <p role="status">Verificando sua sessão...</p> : user ? (
        <AccountOrders key={user.id} />
      ) : (
        <p><Link to="/entrar">Entre para consultar seus pedidos</Link>.</p>
      )}
    </section>
  );
}
