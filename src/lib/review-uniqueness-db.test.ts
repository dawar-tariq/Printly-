import { readFileSync } from 'node:fs';
import { PGlite } from '@electric-sql/pglite';
import { expect, it } from 'vitest';
it('the actual schema rejects duplicate ratings for one order',async()=>{
 const db=new PGlite();try{
 await db.exec('create table shops(id uuid primary key);create table orders(id uuid primary key);');
 const schema=readFileSync('supabase/migrations/0001_printly_schema.sql','utf8');
 await db.exec(schema.slice(schema.indexOf('create table reviews ('),schema.indexOf('create table disputes (')));
 const id='11111111-1111-4111-8111-111111111111';
 await db.query('insert into shops values($1);',[id]);await db.query('insert into orders values($1);',[id]);
 await db.query('insert into reviews(order_id,shop_id,rating) values($1,$1,5)',[id]);
 await expect(db.query('insert into reviews(order_id,shop_id,rating) values($1,$1,5)',[id])).rejects.toMatchObject({code:'23505'});
 expect((await db.query('select count(*)::int total from reviews')).rows).toEqual([{total:1}]);
 }finally{await db.close()}
});
