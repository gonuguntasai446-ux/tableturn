
import { describe, it, expect } from "vitest";
import request from "supertest";
import app from "../src/index";

describe("TableTurn API Tests", () => {

  it("should return the welcome message", async () => {
    const response = await request(app).get("/");

    expect(response.status).toBe(200);
    expect(response.body.status).toBe("running");
  });

  it("should confirm database connection", async () => {
    const response = await request(app).get("/health");

    expect(response.status).toBe(200);
    expect(response.body.database).toBe("connected");
  });

  it("should block access to another tenant's outlet", async () => {
    const response = await request(app).get(
      "/api/tenants/cmy8vag640001bkfsjsh4eyg6/outlets/cmy8v0s7f0000bkfsh3gpwkit"
    );

    expect(response.status).toBe(404);
  });

  it("should block access to another tenant's stations", async () => {
    const response = await request(app).get(
      "/api/tenants/cmy8vag640001bkfsjsh4eyg6/outlets/cmy8v0s7f0000bkfsh3gpwkit/stations"
    );

    expect(response.status).toBe(404);
  });

  it("should block access to another tenant's staff", async () => {
    const response = await request(app).get(
      "/api/tenants/cmy8vag640001bkfsjsh4eyg6/outlets/cmy8v0s7f0000bkfsh3gpwkit/staff"
    );

    expect(response.status).toBe(404);
  });

  it("should return no roles for another tenant", async () => {
    const response = await request(app).get(
      "/api/tenants/cmy8vag640001bkfsjsh4eyg6/roles"
    );

    expect(response.status).toBe(200);
    expect(response.body).toEqual([]);
  });

  it("should block access to another tenant's role permissions", async () => {
    const response = await request(app).get(
      "/api/tenants/cmy8vag640001bkfsjsh4eyg6/roles/cmyadrfl8000164fs3e7vw8l9/permissions"
    );

    expect(response.status).toBe(404);
  });

});
