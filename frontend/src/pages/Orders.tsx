import { useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { useAuth } from "../auth/AuthContext";
import { api, ApiError } from "../lib/api";

type Order = { id: string; status: string; totalCents: number; createdAt: string };
type OrdersPage = { orders: Order[]; pagination: { page: number; pages: number } };

const money = new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" });
const dateTime = new Intl.DateTimeFormat("pt-BR", { dateStyle: "short", timeStyle: "short" });
const PAGE_SIZE = 20;
const ORDER_STATUSES = new Set(["PENDING", "PAID", "SHIPPED", "DELIVERED", "CANCELED"]);

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

// The generic HTTP client only parses JSON; it cannot guarantee the API shape.
function parseOrdersPage(value: unknown, page: number): OrdersPage {
  if (!isRecord(value) || !Array.isArray(value.orders) || value.orders.length > PAGE_SIZE
      || !isRecord(value.pagination) || value.pagination.page !== page
      || typeof value.pagination.pages !== "number"
      || !Number.isSafeInteger(value.pagination.pages) || value.pagination.pages < 0) {
    throw new Error("Resposta de pedidos inválida");
  }
  const ids = new Set<string>();
  const orders = value.orders.map((order: unknown): Order => {
    if (!isRecord(order) || typeof order.id !== "string" || !order.id || ids.has(order.id)
        || typeof order.status !== "string" || !ORDER_STATUSES.has(order.status)
        || typeof order.totalCents !== "number" || !Number.isSafeInteger(order.totalCents)
        || order.totalCents < 0 || typeof order.createdAt !== "string"
        || !Number.isFinite(Date.parse(order.createdAt))) {
      throw new Error("Resposta de pedido inválida");
    }
    ids.add(order.id);
    return { id: order.id, status: order.status, totalCents: order.totalCents, createdAt: order.createdAt };
  });
  return { orders, pagination: { page, pages: value.pagination.pages } };
}

function statusLabel(status: string) {
  if (status === "PENDING") return "Pendente";
  if (status === "CANCELED") return "Cancelado";
  if (status === "PAID") return "Pago";
  if (status === "SHIPPED") return "Enviado";
  if (status === "DELIVERED") return "Entregue";
  return status;
}

function OrderCard({ order, refresh, acquire, release, mutationBusy }: {
  order: Order; refresh: () => void; acquire: () => boolean;
  release: () => void; mutationBusy: boolean;
}) {
  const [status, setStatus] = useState(order.status);
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const pending = useRef(false);
  const [conflict, setConflict] = useState(false);

  async function cancel() {
    if (pending.current || conflict || !acquire()) return;
    pending.current = true;
    setBusy(true);
    setError("");
    try {
      const result = await api<{ order: Order }>(`/orders/${encodeURIComponent(order.id)}/cancel`, { method: "POST" });
      // Only a confirmed server response may change the local order state.
      if (result?.order?.id !== order.id || result.order.status !== "CANCELED") {
        throw new Error("Resposta inesperada");
      }
      setStatus(result.order.status);
      setConfirming(false);
    } catch (cause) {
      setConflict(cause instanceof ApiError && cause.status === 409);
      setError(cause instanceof ApiError && cause.status === 401
        ? "Sua sessão expirou. Entre novamente para cancelar."
        : cause instanceof ApiError && cause.status === 409
          ? "O pedido não está mais pendente. Atualize o histórico para consultar seu estado."
          : "Não foi possível confirmar o cancelamento. Tente novamente para conferir o resultado.");
    } finally {
      pending.current = false;
      release();
      setBusy(false);
    }
  }

  return (
    <article>
      <h2>Pedido {order.id}</h2>
      <p aria-live="polite">Status: {statusLabel(status)}</p>
      <p>Total: {money.format(order.totalCents / 100)}</p>
      <p>Registrado em <time dateTime={order.createdAt}>{dateTime.format(new Date(order.createdAt))}</time></p>
      {status === "PENDING" && (confirming ? (
        <>
          <p>Cancelar libera o estoque reservado. Nenhum pagamento será processado.</p>
          {error && <p role="alert" className="error-message">{error}</p>}
          {!conflict && <button type="button" className="btn btn-ghost" disabled={busy}
            onClick={() => { setConfirming(false); setError(""); }}>Manter pedido</button>}
          {" "}
          {conflict ? (
            <button type="button" className="btn btn-primary" disabled={mutationBusy} onClick={refresh}>Atualizar histórico</button>
          ) : (
            <button type="button" className="btn btn-primary" disabled={mutationBusy || busy}
              onClick={() => void cancel()}>{busy ? "Cancelando..." : "Confirmar cancelamento"}</button>
          )}
        </>
      ) : (
        <button type="button" className="btn btn-ghost"
          onClick={() => setConfirming(true)}>Cancelar pedido</button>
      ))}
    </article>
  );
}

function OrderList({ page, changePage, refresh }: { page: number; changePage: (page: number) => void; refresh: () => void }) {
  const [result, setResult] = useState<OrdersPage | null>(null);
  const [error, setError] = useState("");
  const [attempt, setAttempt] = useState(0);
  const mutationLock = useRef(false);
  const [mutationBusy, setMutationBusy] = useState(false);
  function acquire() {
    if (mutationLock.current) return false;
    mutationLock.current = true;
    setMutationBusy(true);
    return true;
  }
  function release() {
    mutationLock.current = false;
    setMutationBusy(false);
  }
  function refreshWhenIdle() {
    if (!mutationLock.current) refresh();
  }

  useEffect(() => {
    let active = true;
    api<unknown>(`/orders?page=${page}&limit=${PAGE_SIZE}`)
      .then((data) => {
        if (active) setResult(parseOrdersPage(data, page));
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
              <OrderCard order={order} refresh={refreshWhenIdle} acquire={acquire} release={release} mutationBusy={mutationBusy} />
            </li>
          ))}
        </ul>
      )}
      {(page > 1 || result.pagination.pages > 1) && (
        <nav aria-label="Páginas do histórico">
          <button className="btn btn-ghost" type="button" disabled={mutationBusy || page <= 1} onClick={() => { if (!mutationLock.current) changePage(page - 1); }}>
            Anterior
          </button>
          <span> Página {page} </span>
          <button className="btn btn-ghost" type="button" disabled={mutationBusy || page >= result.pagination.pages} onClick={() => { if (!mutationLock.current) changePage(page + 1); }}>
            Próxima
          </button>
        </nav>
      )}
    </>
  );
}

function AccountOrders() {
  const [page, setPage] = useState(1);
  const [revision, setRevision] = useState(0);
  return <OrderList key={`${page}:${revision}`} page={page} changePage={setPage} refresh={() => setRevision((value) => value + 1)} />;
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
