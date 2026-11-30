import { createApp } from "./app.js";
import { config } from "./config.js";
import { prisma } from "./lib/prisma.js";

import { expirePendingOrders } from "./services/order-lifecycle.js";

const app = createApp();
let cleanupRunning=false;
const cleanup=setInterval(async()=>{
  if(cleanupRunning)return;
  cleanupRunning=true;
  try{const count=await expirePendingOrders();if(count)console.log(JSON.stringify({event:"pending_orders_expired",count}));}
  catch{console.error(JSON.stringify({event:"pending_order_cleanup_failed"}));}
  finally{cleanupRunning=false;}
},60_000);
cleanup.unref();

const server = app.listen(config.PORT, () => {
  console.log(`API rodando em http://localhost:${config.PORT}`);
});

async function shutdown() {
  clearInterval(cleanup);
  await new Promise<void>((resolve) => server.close(() => resolve()));
  await prisma.$disconnect();
  process.exit(0);
}

process.on("SIGINT", shutdown);
process.on("SIGTERM", shutdown);
