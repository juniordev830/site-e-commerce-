import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import { randomBytes } from "node:crypto";
import { once } from "node:events";

test("checkout enforces sessions, ownership, stock and monetary bounds", async () => {
  const dir = mkdtempSync(path.join(tmpdir(), "checkout-"));
  const db = path.join(dir, "test.db");
  process.env.DATABASE_URL = "file:" + db;
  process.env.NODE_ENV = "test";
  process.env.JWT_SECRET = randomBytes(32).toString("hex");
  const migration = readFileSync(new URL("../prisma/migrations/0001_init/migration.sql", import.meta.url), "utf8");
  const tokenVersionMigration = readFileSync(
    new URL("../prisma/migrations/20261127140000_add_user_token_version/migration.sql", import.meta.url), "utf8"
  );
  const setup = new DatabaseSync(db);
  setup.exec(migration);
  setup.exec(tokenVersionMigration);
  setup.exec(readFileSync(new URL("../prisma/migrations/20261130153000_order_lifecycle/migration.sql",import.meta.url),"utf8"));
  setup.close();
  const {createApp} = await import("../src/app.js");
  const {prisma} = await import("../src/lib/prisma.js");
  const server = createApp().listen(0, "127.0.0.1");
  await once(server, "listening");
  const address = server.address();
  assert(address && typeof address !== "string");
  const base = "http://127.0.0.1:" + address.port + "/api";
  const request = (route: string, body?: unknown, cookie = "") => fetch(base + route, {
    method: body === undefined ? "GET" : "POST",
    headers: {"Content-Type": "application/json", Cookie: cookie, ...(route === "/orders" && body !== undefined ? {"Idempotency-Key": randomBytes(16).toString("hex")} : {})},
    ...(body === undefined ? {} : {body: JSON.stringify(body)})
  });
  try {
    const live = await request("/health/live");
    assert.equal(live.status, 200);
    assert.deepEqual(await live.json(), {status: "ok"});
    // Reject oversized JSON without parsing or returning an internal failure.
    const oversize = await fetch(base + "/auth/register", {
      method: "POST", headers: {"Content-Type": "application/json"},
      body: JSON.stringify({name: "x".repeat(110_000)})
    });
    assert.equal(oversize.status, 413);
    assert.deepEqual(await oversize.json(), {error: "Corpo da requisição excede o limite permitido"});
    // Reject malformed public catalog pagination without hitting the database.
    for (const query of [
      "page=0", "page=100001", "page=-1", "page=1e1", "page=0x10",
      "page=", "page=2&page=3", "limit=51", "limit=1e1", "limit=1&limit=2"
    ]) {
      const response = await request("/products?" + query);
      assert.equal(response.status, 400, query);
    }
    const catalog = await request("/products?page=1&limit=1");
    assert.equal(catalog.status, 200);
    assert.deepEqual((await catalog.json()).pagination, {page: 1, limit: 1, total: 0, pages: 0});
    assert.equal((await request("/orders")).status, 401);
    const signup = await request("/auth/register", {name: "Alice", email: "alice@example.com", password: "safe-password-123"});
    assert.equal(signup.status, 201);
    const cookie = signup.headers.get("set-cookie")!.split(";")[0];
    assert.equal((await request("/auth/me", undefined, cookie)).status, 200);

    // Passwords that share bcrypt's former 72-byte prefix must remain distinct.
    const unicodePassword = "á".repeat(40);
    const unicodeSignup = await request("/auth/register", {
      name: "Unicode User", email: "unicode@example.com", password: unicodePassword
    });
    assert.equal(unicodeSignup.status, 201);
    const wrongUnicodeSuffix = await request("/auth/login", {
      email: "unicode@example.com", password: "á".repeat(39) + "b"
    });
    assert.equal(wrongUnicodeSuffix.status, 401);
    const correctUnicodePassword = await request("/auth/login", {
      email: "unicode@example.com", password: unicodePassword
    });
    assert.equal(correctUnicodePassword.status, 200);

    const other = await request("/auth/register", {name: "Bob", email: "bob@example.com", password: "safe-password-123"});
    const otherCookie = other.headers.get("set-cookie")!.split(";")[0];
    const product = await prisma.product.create({data: {name: "Produto", slug: "produto", description: "Teste", stock: 2, priceCents: 1000}});
    const payload = {items: [{productId: product.id, quantity: 1}]};
    const withoutKey = await fetch(base + "/orders", {method:"POST", headers:{"Content-Type":"application/json",Cookie:cookie},body:JSON.stringify(payload)});
    assert.equal(withoutKey.status,400);
    const checkout = await request("/orders", payload, cookie);
    assert.equal(checkout.status, 201);
    const {order} = await checkout.json();
    assert.equal(order.totalCents, 1000);
    assert.equal((await prisma.product.findUniqueOrThrow({where: {id: product.id}})).stock, 1);
    assert.equal((await request("/orders/" + order.id, undefined, otherCookie)).status, 404);

    // Listings must be bounded, stable, and isolated between customers.
    const firstPage = await request("/orders?page=1&limit=1", undefined, cookie);
    assert.equal(firstPage.status, 200);
    const firstPageBody = await firstPage.json();
    assert.equal(firstPageBody.orders.length, 1);
    assert.equal(firstPageBody.orders[0].id, order.id);
    assert.deepEqual(firstPageBody.pagination, {page: 1, limit: 1, total: 1, pages: 1});
    const emptyPage = await request("/orders?page=2&limit=1", undefined, cookie);
    assert.equal(emptyPage.status, 200);
    assert.deepEqual((await emptyPage.json()).orders, []);
    const otherOrders = await request("/orders", undefined, otherCookie);
    assert.equal(otherOrders.status, 200);
    assert.equal((await otherOrders.json()).pagination.total, 0);
    for (const query of ["page=0", "page=100001", "limit=51", "limit=0", "page=NaN"]) {
      assert.equal((await request("/orders?" + query, undefined, cookie)).status, 400, query);
    }
    // Order query numbers must also be canonical decimal strings, not coercible floats.
    for (const query of ["page=1e1", "page=0x10", "page=1.0", "limit=2e1",
                         "limit=", "page=2&page=3", "limit=1&limit=2"]) {
      assert.equal((await request("/orders?" + query, undefined, cookie)).status, 400, query);
    }
    assert.equal((await request("/orders", {items: [{productId: product.id, quantity: 2}]}, cookie)).status, 409);
    await prisma.product.update({where: {id: product.id}, data: {priceCents: 100000000, stock: 99}});
    assert.equal((await request("/orders", {items: [{productId: product.id, quantity: 99}]}, cookie)).status, 400);
    assert.equal((await prisma.product.findUniqueOrThrow({where: {id: product.id}})).stock, 99);
    assert.equal((await prisma.order.count()).valueOf(), 1);

    const reserved = await prisma.product.create({data:{name:"Reserva",slug:"reserva",description:"Teste",stock:5,priceCents:500}});
    const withKey=(key:string,quantity=1)=>fetch(base+"/orders",{method:"POST",headers:{"Content-Type":"application/json",Cookie:cookie,"Idempotency-Key":key},body:JSON.stringify({items:[{productId:reserved.id,quantity}]})});
    const first=await withKey("checkout-test-key-0001");assert.equal(first.status,201);
    const firstOrder=(await first.json()).order;
    const repeated=await withKey("checkout-test-key-0001");assert.equal(repeated.status,200);
    const repeatedOrder = (await repeated.json()).order;
    assert.deepEqual(repeatedOrder, firstOrder);
    assert.equal(firstOrder.items[0].product.name, "Reserva");
    assert.equal(repeated.headers.get("Idempotency-Replayed"),"true");
    assert.equal((await withKey("checkout-test-key-0001",2)).status,409);
    assert.equal((await prisma.product.findUniqueOrThrow({where:{id:reserved.id}})).stock,4);
    const concurrent=await Promise.all([withKey("checkout-test-key-0002"),withKey("checkout-test-key-0002")]);
    assert.deepEqual(concurrent.map(r=>r.status).sort(),[200,201]);
    const concurrentBodies=await Promise.all(concurrent.map(r=>r.json()));
    assert.equal(concurrentBodies[0].order.id,concurrentBodies[1].order.id);
    assert.equal((await prisma.product.findUniqueOrThrow({where:{id:reserved.id}})).stock,3);
    assert.equal((await request("/orders/"+firstOrder.id+"/cancel",{},otherCookie)).status,404);
    assert.equal((await request("/orders/"+firstOrder.id+"/cancel",{},cookie)).status,200);
    assert.equal((await request("/orders/"+firstOrder.id+"/cancel",{},cookie)).status,200);
    assert.equal((await prisma.product.findUniqueOrThrow({where:{id:reserved.id}})).stock,4);
    assert.equal(await prisma.orderEvent.count({where:{orderId:firstOrder.id}}),2);
    await prisma.order.update({where:{id:concurrentBodies[0].order.id},data:{status:"PAID"}});
    assert.equal((await request("/orders/"+concurrentBodies[0].order.id+"/cancel",{},cookie)).status,409);
    const expiring=await withKey("checkout-test-key-0003");assert.equal(expiring.status,201);
    const expiringOrder=(await expiring.json()).order;
    await prisma.order.update({where:{id:expiringOrder.id},data:{expiresAt:new Date(0)}});
    const {expirePendingOrders}=await import("../src/services/order-lifecycle.js");
    assert.equal(await expirePendingOrders(),1);assert.equal(await expirePendingOrders(),0);
    assert.equal((await prisma.product.findUniqueOrThrow({where:{id:reserved.id}})).stock,4);
    assert.equal(await prisma.orderEvent.count({where:{orderId:expiringOrder.id,kind:"PENDING_EXPIRED"}}),1);
    const canceledReplay=await withKey("checkout-test-key-0003");assert.equal(canceledReplay.status,200);
    assert.equal((await canceledReplay.json()).order.status,"CANCELED");
    assert.equal((await prisma.product.findUniqueOrThrow({where:{id:reserved.id}})).stock,4);

    // A single account cannot reserve the entire catalogue with unlimited pending orders.
    const limitedProduct = await prisma.product.create({data:{name:"Limite",slug:"limite-pedidos",description:"Teste",stock:10,priceCents:700}});
    const limitedPayload = {items:[{productId:limitedProduct.id,quantity:1}]};
    const limitedOrders = [];
    for (let i=0;i<3;i++) {
      const response = await request("/orders",limitedPayload,otherCookie);
      assert.equal(response.status,201);
      limitedOrders.push((await response.json()).order);
    }
    const overLimit = await request("/orders",limitedPayload,otherCookie);
    assert.equal(overLimit.status,429);
    assert.equal((await prisma.product.findUniqueOrThrow({where:{id:limitedProduct.id}})).stock,7);
    assert.equal((await request("/orders/"+limitedOrders[0].id+"/cancel",{},otherCookie)).status,200);
    const afterCancel = await request("/orders",limitedPayload,otherCookie);
    assert.equal(afterCancel.status,201);
    assert.equal((await prisma.product.findUniqueOrThrow({where:{id:limitedProduct.id}})).stock,7);
    const forged=await fetch(base+"/orders/"+firstOrder.id+"/cancel",{method:"POST",headers:{Cookie:cookie,Origin:"https://attacker.invalid"}});
    assert.equal(forged.status,403);

    const logout = await request("/auth/logout", {}, cookie);
    assert.equal(logout.status, 204);
    assert.equal((await request("/auth/me", undefined, cookie)).status, 401);
    assert.equal((await request("/orders", undefined, cookie)).status, 401);
  } finally {
    await new Promise<void>((resolve, reject) => server.close(err => err ? reject(err) : resolve()));
    await prisma.$disconnect();
    rmSync(dir, {recursive: true, force: true});
  }
});
