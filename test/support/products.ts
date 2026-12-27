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

export function listProducts(app: Express, cookie: string) {
  return request(app).get("/products").set("Cookie", cookie);
}
