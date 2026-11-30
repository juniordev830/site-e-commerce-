import { prisma } from "../lib/prisma.js";
import { HttpError } from "../middleware/errors.js";

export async function cancelPendingOrder(id:string,userId:string,kind="ORDER_CANCELED",expiredBefore?:Date) {
  return prisma.$transaction(async tx=>{
    const order=await tx.order.findFirst({where:{id,userId},include:{items:true}});
    if(!order)throw new HttpError(404,"Pedido não encontrado");
    if(order.status==="CANCELED")return {order,replayed:true};
    if(order.status!=="PENDING")throw new HttpError(409,"Somente pedidos pendentes podem ser cancelados por esta rota");
    const changed=await tx.order.updateMany({where:{id,userId,status:"PENDING",...(expiredBefore?{expiresAt:{lte:expiredBefore}}:{})},data:{status:"CANCELED"}});
    if(changed.count!==1)throw new HttpError(409,"Pedido alterado durante o cancelamento");
    for(const item of order.items)await tx.product.update({where:{id:item.productId},data:{stock:{increment:item.quantity}}});
    await tx.orderEvent.create({data:{orderId:id,kind}});
    return {order:{...order,status:"CANCELED"},replayed:false};
  });
}
export async function expirePendingOrders(now=new Date()) {
  const pending=await prisma.order.findMany({where:{status:"PENDING",expiresAt:{lte:now}},select:{id:true,userId:true},take:100,orderBy:{expiresAt:"asc"}});
  let expired=0;
  for(const order of pending){
    try{const result=await cancelPendingOrder(order.id,order.userId,"PENDING_EXPIRED",now);if(!result.replayed)expired++;}
    catch(error){if(!(error instanceof HttpError && error.status===409))throw error;}
  }
  return expired;
}
