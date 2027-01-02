import "dotenv/config";
import express from "express";
import bcrypt from "bcryptjs";
import jwt from "jsonwebtoken";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "./generated/prisma/client";

const app = express();

const PORT = process.env.PORT || 3000;

const adapter = new PrismaPg({
  connectionString: process.env.DATABASE_URL!,
});

const prisma = new PrismaClient({ adapter });
app.use(express.json());

// Staff login
app.post("/api/auth/login", async (req, res) => {
  try {
    const { tenantId, email, password } = req.body;

    if (!tenantId || !email || !password) {
      return res.status(400).json({
        message: "Tenant ID, email and password are required",
      });
    }

    const staff = await prisma.staff.findFirst({
      where: {
        tenantId,
        email,
        isActive: true,
      },
    });

    if (!staff) {
      return res.status(401).json({
        message: "Invalid email or password",
      });
    }

    const passwordValid = await bcrypt.compare(
      password,
      staff.passwordHash
    );

    if (!passwordValid) {
      return res.status(401).json({
        message: "Invalid email or password",
      });
    }

    const secret = process.env.JWT_SECRET;

    if (!secret) {
      return res.status(500).json({
        message: "Authentication configuration error",
      });
    }

    const token = jwt.sign(
      {
        staffId: staff.id,
        tenantId: staff.tenantId,
        outletId: staff.outletId,
      },
      secret,
      { expiresIn: "1h" }
    );

    return res.status(200).json({
      message: "Login successful",
      token,
      staff: {
        id: staff.id,
        name: staff.name,
        email: staff.email,
        tenantId: staff.tenantId,
        outletId: staff.outletId,
      },
    });
    } catch {
    return res.status(500).json({
      message: "Unable to login",
    });
  }
});

// Verify staff authentication
const authenticateStaff = (
  req: express.Request,
  res: express.Response,
  next: express.NextFunction
) => {
  const authHeader = req.headers.authorization;

  if (!authHeader || !authHeader.startsWith("Bearer ")) {
    return res.status(401).json({
      message: "Authentication required",
    });
  }

  const token = authHeader.split(" ")[1];
  const secret = process.env.JWT_SECRET;

  if (!secret) {
    return res.status(500).json({
      message: "Authentication configuration error",
    });
  }

  try {
    const decoded = jwt.verify(token, secret);

    if (
      typeof decoded === "string" ||
      typeof decoded.staffId !== "string" ||
      typeof decoded.tenantId !== "string" ||
      typeof decoded.outletId !== "string"
    ) {
      return res.status(401).json({
        message: "Invalid token",
      });
    }

    if (
      req.params.tenantId &&
      req.params.tenantId !== decoded.tenantId
    ) {
      return res.status(404).json({
        message: "Resource not found",
      });
    }

    (req as any).staff = decoded;
    next();
  } catch {
    return res.status(401).json({
      message: "Invalid or expired token",
    });
  }
};

// Welcome endpoint
// Check whether staff has the required permission
const requirePermission = (permissionKey: string) => {
  return async (
    req: express.Request,
    res: express.Response,
    next: express.NextFunction
  ) => {
    try {
      const staffToken = (req as any).staff;

      const staff = await prisma.staff.findFirst({
        where: {
          id: staffToken.staffId,
          tenantId: staffToken.tenantId,
          isActive: true,
        },
        include: {
          staffRoles: {
            include: {
              role: {
                include: {
                  rolePermissions: {
                    include: {
                      permission: true,
                    },
                  },
                },
              },
            },
          },
        },
      });

      if (!staff) {
        return res.status(401).json({
          message: "Staff account not found or inactive",
        });
      }

      const hasPermission = staff.staffRoles.some((staffRole) =>
        staffRole.role.rolePermissions.some(
          (rolePermission) =>
            rolePermission.permission.key === permissionKey
        )
      );

      if (!hasPermission) {
        return res.status(403).json({
          message: "You do not have permission to perform this action",
        });
      }

      next();
    } catch {
      return res.status(500).json({
        message: "Unable to verify staff permission",
      });
    }
  };
};
app.get("/", (_req, res) => {
  res.status(200).json({
    message: "Welcome to TableTurn API",
    status: "running",
  });
});

// Health check endpoint
app.get("/health", async (_req, res) => {
  try {
    await prisma.$queryRaw`SELECT 1`;

    res.status(200).json({
      status: "ok",
      service: "tableturn",
      database: "connected",
    });
  } catch {
    res.status(500).json({
      status: "error",
      service: "tableturn",
      database: "disconnected",
    });
  }
});

// Get all tenants
app.get("/api/tenants", async (_req, res) => {
  try {
    const tenants = await prisma.tenant.findMany();

    res.status(200).json(tenants);
  } catch {
    res.status(500).json({
      message: "Unable to fetch tenants",
    });
  }
});

// Create a new tenant
app.post("/api/tenants", async (req, res) => {
  try {
    const { name, slug } = req.body;

    if (!name || !slug) {
      return res.status(400).json({
        message: "Tenant name and slug are required",
      });
    }

    const tenant = await prisma.tenant.create({
      data: {
        name,
        slug,
      },
    });

    return res.status(201).json(tenant);
  } catch {
    return res.status(500).json({
      message: "Unable to create tenant",
    });
  }
});

// Create a new outlet
app.post(
  "/api/tenants/:tenantId/outlets",
  authenticateStaff,
  requirePermission("outlet.manage"),
  async (req, res) => {
  try {
    const { tenantId } = req.params;
    const { name, code } = req.body;

    if (!name || !code) {
      return res.status(400).json({
        message: "Outlet name and code are required",
      });
    }

    const tenant = await prisma.tenant.findUnique({
      where: { id: tenantId },
    });

    if (!tenant) {
      return res.status(404).json({
        message: "Tenant not found",
      });
    }

    const outlet = await prisma.outlet.create({
      data: {
        name,
        code,
        tenantId,
      },
    });

    return res.status(201).json(outlet);
  } catch {
    return res.status(500).json({
      message: "Unable to create outlet",
    });
  }
});
// Create a station for an outlet
app.post(
  "/api/tenants/:tenantId/outlets/:outletId/stations",
  authenticateStaff,
  requirePermission("station.manage"),
  async (req, res) => {
  try {
    const { tenantId, outletId } = req.params;
    const { name, code } = req.body;

    if (!name || !code) {
      return res.status(400).json({
        message: "Station name and code are required",
      });
    }

    const outlet = await prisma.outlet.findFirst({
      where: {
        id: outletId,
        tenantId: tenantId,
      },
    });

    if (!outlet) {
      return res.status(404).json({
        message: "Outlet not found",
      });
    }

    const station = await prisma.station.create({
      data: {
        name,
        code,
        tenantId,
        outletId,
      },
    });

    return res.status(201).json(station);
  } catch {
    return res.status(500).json({
      message: "Unable to create station",
    });
  }
});
// Get all stations of an outlet
app.get(
  "/api/tenants/:tenantId/outlets/:outletId/stations",
  authenticateStaff,
  requirePermission("station.manage"),
  async (req, res) => {
  try {
    const { tenantId, outletId } = req.params;

    const outlet = await prisma.outlet.findFirst({
      where: {
        id: outletId,
        tenantId: tenantId,
      },
    });

    if (!outlet) {
      return res.status(404).json({
        message: "Outlet not found",
      });
    }

    const stations = await prisma.station.findMany({
      where: {
        tenantId: tenantId,
        outletId: outletId,
      },
    });

    return res.status(200).json(stations);
  } catch {
    return res.status(500).json({
      message: "Unable to fetch stations",
    });
  }
});
// Create a new staff member
// Get all staff members of an outlet
// Create a new role
// Get all roles of a tenant
app.get(
  "/api/tenants/:tenantId/roles",
  authenticateStaff,
  requirePermission("role.manage"),
  async (req, res) => {
  try {
    const { tenantId } = req.params;

    const tenant = await prisma.tenant.findUnique({
      where: { id: tenantId },
    });

    if (!tenant) {
      return res.status(404).json({
        message: "Tenant not found",
      });
    }

    const roles = await prisma.role.findMany({
      where: {
        tenantId: tenantId,
      },
    });

    return res.status(200).json(roles);
  } catch {
    return res.status(500).json({
      message: "Unable to fetch roles",
    });
  }
});
// Assign a role to a staff member
// Get roles assigned to a staff member
app.get(
  "/api/tenants/:tenantId/staff/:staffId/roles",
  authenticateStaff,
  requirePermission("role.manage"),
  async (req, res) => {
  try {
    const { tenantId, staffId } = req.params;

    const staff = await prisma.staff.findFirst({
      where: {
        id: staffId,
        tenantId: tenantId,
      },
    });

    if (!staff) {
      return res.status(404).json({
        message: "Staff member not found",
      });
    }

    const staffRoles = await prisma.staffRole.findMany({
      where: {
        tenantId: tenantId,
        staffId: staffId,
      },
      include: {
        role: true,
      },
    });

    return res.status(200).json(staffRoles);
  } catch {
    return res.status(500).json({
      message: "Unable to fetch staff roles",
    });
  }
});
// Create a new permission
app.post(
  "/api/permissions",
  authenticateStaff,
  requirePermission("role.manage"),
  async (req, res) => {
  try {
    const { key, description } = req.body;

    if (!key) {
      return res.status(400).json({
        message: "Permission key is required",
      });
    }

    const permission = await prisma.permission.create({
      data: {
        key,
        description,
      },
    });

    return res.status(201).json(permission);
  } catch {
    return res.status(500).json({
      message: "Unable to create permission",
    });
  }
});
// Assign permission to a role
app.post(
  "/api/tenants/:tenantId/roles/:roleId/permissions/:permissionId",
  authenticateStaff,
  requirePermission("role.manage"),
  async (req, res) => {
  try {
    const { tenantId, roleId, permissionId } = req.params;

    const role = await prisma.role.findFirst({
      where: {
        id: roleId,
        tenantId: tenantId,
      },
    });

    if (!role) {
      return res.status(404).json({
        message: "Role not found",
      });
    }

    const permission = await prisma.permission.findUnique({
      where: {
        id: permissionId,
      },
    });

    if (!permission) {
      return res.status(404).json({
        message: "Permission not found",
      });
    }

    const rolePermission = await prisma.rolePermission.create({
      data: {
        tenantId,
        roleId,
        permissionId,
      },
    });

    return res.status(201).json(rolePermission);
  } catch {
    return res.status(500).json({
      message: "Unable to assign permission",
    });
  }
});
// Get permissions assigned to a role
app.get(
  "/api/tenants/:tenantId/roles/:roleId/permissions",
  authenticateStaff,
  requirePermission("role.manage"),
  async (req, res) => {
  try {
    const { tenantId, roleId } = req.params;

    const role = await prisma.role.findFirst({
      where: {
        id: roleId,
        tenantId: tenantId,
      },
    });

    if (!role) {
      return res.status(404).json({
        message: "Role not found",
      });
    }

    const permissions = await prisma.rolePermission.findMany({
      where: {
        tenantId: tenantId,
        roleId: roleId,
      },
      include: {
        permission: true,
      },
    });

    return res.status(200).json(permissions);
  } catch {
    return res.status(500).json({
      message: "Unable to fetch permissions",
    });
  }
});
// Get all permissions
app.get(
  "/api/permissions",
  authenticateStaff,
  requirePermission("role.manage"),
  async (_req, res) => {
  try {
    const permissions = await prisma.permission.findMany();

    return res.status(200).json(permissions);
  } catch {
    return res.status(500).json({
      message: "Unable to fetch permissions",
    });
  }
});
app.post(
  "/api/tenants/:tenantId/staff/:staffId/roles/:roleId",
  authenticateStaff,
  requirePermission("role.manage"),
  async (req, res) => {
  try {
    const { tenantId, staffId, roleId } = req.params;

    const staff = await prisma.staff.findFirst({
      where: {
        id: staffId,
        tenantId: tenantId,
      },
    });

    if (!staff) {
      return res.status(404).json({
        message: "Staff member not found",
      });
    }

    const role = await prisma.role.findFirst({
      where: {
        id: roleId,
        tenantId: tenantId,
      },
    });

    if (!role) {
      return res.status(404).json({
        message: "Role not found",
      });
    }

    const staffRole = await prisma.staffRole.create({
      data: {
        tenantId,
        staffId,
        roleId,
      },
    });

    return res.status(201).json(staffRole);
  } catch {
    return res.status(500).json({
      message: "Unable to assign role",
    });
  }
});
app.post(
  "/api/tenants/:tenantId/roles",
  authenticateStaff,
  requirePermission("role.manage"),
  async (req, res) => {
  try {
    const { tenantId } = req.params;
    const { name, description } = req.body;

    if (!name) {
      return res.status(400).json({
        message: "Role name is required",
      });
    }

    const tenant = await prisma.tenant.findUnique({
      where: { id: tenantId },
    });

    if (!tenant) {
      return res.status(404).json({
        message: "Tenant not found",
      });
    }

    const role = await prisma.role.create({
      data: {
        name,
        description,
        tenantId,
      },
    });

    return res.status(201).json(role);
  } catch {
    return res.status(500).json({
      message: "Unable to create role",
    });
  }
});
app.get(
  "/api/tenants/:tenantId/outlets/:outletId/staff",
  authenticateStaff,
  requirePermission("staff.view"),
  async (req, res) => {
  try {
    const tenantId = req.params.tenantId;
const outletId = req.params.outletId;

if (typeof tenantId !== "string" || typeof outletId !== "string") {
  return res.status(400).json({
    message: "Invalid tenant or outlet ID",
  });
}

    const outlet = await prisma.outlet.findFirst({
      where: {
        id: outletId,
        tenantId: tenantId,
      },
    });

    if (!outlet) {
      return res.status(404).json({
        message: "Outlet not found",
      });
    }

    const staff = await prisma.staff.findMany({
      where: {
        tenantId: tenantId,
        outletId: outletId,
      },
      select: {
        id: true,
        name: true,
        email: true,
        tenantId: true,
        outletId: true,
        isActive: true,
      },
    });

    return res.status(200).json(staff);
  } catch {
    return res.status(500).json({
      message: "Unable to fetch staff members",
    });
  }
});
app.post(
  "/api/tenants/:tenantId/outlets/:outletId/staff",
  authenticateStaff,
  requirePermission("staff.create"),
  async (req, res) => {
  try {
    const { tenantId, outletId } = req.params;
    const { name, email, passwordHash } = req.body;

    if (!name || !email || !passwordHash) {
      return res.status(400).json({
        message: "Name, email and passwordHash are required",
      });
    }

    const outlet = await prisma.outlet.findFirst({
      where: {
        id: outletId,
        tenantId: tenantId,
      },
    });

    if (!outlet) {
      return res.status(404).json({
        message: "Outlet not found",
      });
    }

    const staff = await prisma.staff.create({
      data: {
        name,
        email,
        passwordHash,
        tenantId,
        outletId,
      },
    });

    return res.status(201).json({
      id: staff.id,
      name: staff.name,
      email: staff.email,
      tenantId: staff.tenantId,
      outletId: staff.outletId,
      isActive: staff.isActive,
    });
  } catch {
    return res.status(500).json({
      message: "Unable to create staff member",
    });
  }
});
// Get an outlet belonging to a specific tenant
app.get(
  "/api/tenants/:tenantId/outlets/:outletId",
  authenticateStaff,
  requirePermission("outlet.manage"),
  async (req, res) => {
  try {
    const { tenantId, outletId } = req.params;

    const outlet = await prisma.outlet.findFirst({
      where: {
        id: outletId,
        tenantId: tenantId,
      },
    });

    if (!outlet) {
      return res.status(404).json({
        message: "Outlet not found",
      });
    }

    return res.status(200).json(outlet);
  } catch {
    return res.status(500).json({
      message: "Unable to fetch outlet",
    });
  }
});

// Start the server only outside test mode
if (process.env.NODE_ENV !== "test") {
  app.listen(PORT, () => {
    console.log(`TableTurn server running on port ${PORT}`);
  });
}

export default app;
export { prisma };
