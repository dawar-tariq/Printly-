export type RecentOrder = { order_id: string; saved_at: number };
const KEY='printly-recent-orders-v1';
const UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const RETENTION=30*24*60*60*1000;
/** Tracking references only. No contact details, files or payment credentials. */
export function recentOrders(now=Date.now()):RecentOrder[]{
 try{const raw=localStorage.getItem(KEY);if(!raw||raw.length>12000)return [];const values:unknown=JSON.parse(raw);if(!Array.isArray(values))return [];const seen=new Set<string>();return values.filter((v):v is RecentOrder=>!!v&&typeof v==='object'&&typeof v.order_id==='string'&&UUID.test(v.order_id)&&typeof v.saved_at==='number'&&Number.isFinite(v.saved_at)&&v.saved_at<=now&&v.saved_at>now-RETENTION).filter(v=>{if(seen.has(v.order_id))return false;seen.add(v.order_id);return true}).slice(0,20).map(v=>({order_id:v.order_id,saved_at:v.saved_at}));}catch{return []}
}
export function rememberCustomerOrder(id:string):boolean{
 if(!UUID.test(id))return false;
 try{localStorage.setItem(KEY,JSON.stringify([{order_id:id,saved_at:Date.now()},...recentOrders().filter(o=>o.order_id!==id)].slice(0,20)));return true}catch{return false}
}
export function clearCustomerOrders(){try{localStorage.removeItem(KEY)}catch{/* Browser may block storage. */}}
