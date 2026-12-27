import type { Express } from "express";
import request from "supertest";

export const PRODUCT_INPUT = {
  sku: "COF-1",
  name: "Coffee beans",
  unit: "kg",
};

export function createProduct(
  app: Express,
  cookie: string,
  body: object = PRODUCT_INPUT,
) {
  return request(app).post("/products").set("Cookie", cookie).send(body);
}

export function listProducts(
  app: Express,
  cookie: string,
  query: object | string = {},
) {
  return request(app).get("/products").set("Cookie", cookie).query(query);
}

export function recordMovement(
  app: Express,
  cookie: string,
  productId: number | string,
  body: object,
) {
  return request(app)
    .post(`/products/${productId}/movements`)
    .set("Cookie", cookie)
    .send(body);
}

export function listMovements(
  app: Express,
  cookie: string,
  productId: number | string,
  query: object = {},
) {
  return request(app)
    .get(`/products/${productId}/movements`)
    .set("Cookie", cookie)
    .query(query);
}

/** The stock of a product as the product list shows it. */
export async function stockOf(app: Express, cookie: string, productId: number) {
  const res = await listProducts(app, cookie);
  const product = (res.body as { id: number; stock: number }[]).find(
    ({ id }) => id === productId,
  );
  return product?.stock;
}

export function updateProduct(
  app: Express,
  cookie: string,
  productId: number | string,
  body: object,
) {
  return request(app)
    .patch(`/products/${productId}`)
    .set("Cookie", cookie)
    .send(body);
}

export function archiveProduct(
  app: Express,
  cookie: string,
  productId: number | string,
) {
  return request(app)
    .post(`/products/${productId}/archive`)
    .set("Cookie", cookie);
}

export function restoreProduct(
  app: Express,
  cookie: string,
  productId: number | string,
) {
  return request(app)
    .post(`/products/${productId}/restore`)
    .set("Cookie", cookie);
}
