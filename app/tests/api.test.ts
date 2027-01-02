
import { describe, it, expect, vi } from "vitest";
import request from "supertest";
import jwt from "jsonwebtoken";
import app, { prisma } from "../src/index";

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

  it("should require authentication to access outlet details", async () => {
    const response = await request(app).get(
      "/api/tenants/cmy8vag640001bkfsjsh4eyg6/outlets/cmy8v0s7f0000bkfsh3gpwkit"
    );
    expect(response.status).toBe(401);
  });
it("should block authenticated staff from accessing another tenant's outlet", async () => {
  const token = jwt.sign(
    {
      staffId: "cmyadf6nl0000u8fsg0mwl07u",
      tenantId: "cmy8ugy2200008ofsv2020t5o",
      outletId: "cmy8v0s7f0000bkfsh3gpwkit",
    },
    process.env.JWT_SECRET!,
    { expiresIn: "1h" }
  );

  const response = await request(app)
    .get("/api/tenants/cmy8vag640001bkfsjsh4eyg6/outlets/cmy8v0s7f0000bkfsh3gpwkit")
    .set("Authorization", `Bearer ${token}`);

  expect(response.status).toBe(404);
});

  it("should require authentication to access stations", async () => {
  const response = await request(app).get(
    "/api/tenants/cmy8vag640001bkfsjsh4eyg6/outlets/cmy8v0s7f0000bkfsh3gpwkit/stations"
  );

  expect(response.status).toBe(401);
});

it("should block authenticated staff from accessing another tenant's stations", async () => {
  const token = jwt.sign(
    {
      staffId: "cmyadf6nl0000u8fsg0mwl07u",
      tenantId: "cmy8ugy2200008ofsv2020t5o",
      outletId: "cmy8v0s7f0000bkfsh3gpwkit",
    },
    process.env.JWT_SECRET!,
    { expiresIn: "1h" }
  );

  const response = await request(app)
    .get("/api/tenants/cmy8vag640001bkfsjsh4eyg6/outlets/cmy8v0s7f0000bkfsh3gpwkit/stations")
    .set("Authorization", `Bearer ${token}`);

  expect(response.status).toBe(404);
});

  it("should require authentication to access staff", async () => {
    const response = await request(app).get(
      "/api/tenants/cmy8vag640001bkfsjsh4eyg6/outlets/cmy8v0s7f0000bkfsh3gpwkit/staff"
    );
    expect(response.status).toBe(401);
  });

  it("should block authenticated staff from accessing another tenant's staff", async () => {
    const token = jwt.sign(
      {
        staffId: "cmyadf6nl0000u8fsg0mwl07u",
        tenantId: "cmy8ugy2200008ofsv2020t5o",
        outletId: "cmy8v0s7f0000bkfsh3gpwkit",
      },
      process.env.JWT_SECRET!,
      { expiresIn: "1h" }
    );

    const response = await request(app)
      .get("/api/tenants/cmy8vag640001bkfsjsh4eyg6/outlets/cmy8v0s7f0000bkfsh3gpwkit/staff")
      .set("Authorization", `Bearer ${token}`);

    expect(response.status).toBe(404);
  });

  it("should block access to another tenant's roles", async () => {
    const token = jwt.sign(
      {
        staffId: "cmyadf6nl0000u8fsg0mwl07u",
        tenantId: "cmy8ugy2200008ofsv2020t5o",
        outletId: "cmy8v0s7f0000bkfsh3gpwkit",
      },
      process.env.JWT_SECRET!,
      { expiresIn: "1h" }
    );

    const response = await request(app)
      .get("/api/tenants/cmy8vag640001bkfsjsh4eyg6/roles")
      .set("Authorization", `Bearer ${token}`);

    expect(response.status).toBe(404);
  });

  it("should block access to another tenant's role permissions", async () => {
    const token = jwt.sign(
      {
        staffId: "cmyadf6nl0000u8fsg0mwl07u",
        tenantId: "cmy8ugy2200008ofsv2020t5o",
        outletId: "cmy8v0s7f0000bkfsh3gpwkit",
      },
      process.env.JWT_SECRET!,
      { expiresIn: "1h" }
    );

    const response = await request(app)
      .get("/api/tenants/cmy8vag640001bkfsjsh4eyg6/roles/cmyadrfl8000164fs3e7vw8l9/permissions")
      .set("Authorization", `Bearer ${token}`);

    expect(response.status).toBe(404);
  });
  it("should require authentication to view permissions", async () => {
    const response = await request(app).get("/api/permissions");

    expect(response.status).toBe(401);
  });

  it("should require authentication to create permissions", async () => {
    const response = await request(app)
      .post("/api/permissions")
      .send({
        key: "test.permission",
        description: "Test permission",
      });

    expect(response.status).toBe(401);
  });
  it("should allow staff with staff.view permission to view staff members", async () => {
    const token = jwt.sign(
      {
        staffId: "cmyadf6nl0000u8fsg0mwl07u",
        tenantId: "cmy8ugy2200008ofsv2020t5o",
        outletId: "cmy8v0s7f0000bkfsh3gpwkit",
      },
      process.env.JWT_SECRET!,
      { expiresIn: "1h" }
    );

    const response = await request(app)
      .get(
        "/api/tenants/cmy8ugy2200008ofsv2020t5o/outlets/cmy8v0s7f0000bkfsh3gpwkit/staff"
      )
      .set("Authorization", `Bearer ${token}`);

    expect(response.status).toBe(200);
    expect(Array.isArray(response.body)).toBe(true);
  });
  it("should deny staff without staff.view permission", async () => {
    const findFirstSpy = vi
      .spyOn(prisma.staff, "findFirst")
      .mockResolvedValue({
        staffRoles: [],
      } as any);

    try {
      const token = jwt.sign(
        {
          staffId: "cmyadf6nl0000u8fsg0mwl07u",
          tenantId: "cmy8ugy2200008ofsv2020t5o",
          outletId: "cmy8v0s7f0000bkfsh3gpwkit",
        },
        process.env.JWT_SECRET!,
        { expiresIn: "1h" }
      );

      const response = await request(app)
        .get("/api/tenants/cmy8ugy2200008ofsv2020t5o/outlets/cmy8v0s7f0000bkfsh3gpwkit/staff")
        .set("Authorization", `Bearer ${token}`);

      expect(response.status).toBe(403);
    } finally {
      findFirstSpy.mockRestore();
    }
  });
});


