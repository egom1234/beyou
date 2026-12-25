import { describe, expect, it } from "vitest";
import { can, canAccessAgenda, PERMISSIONS } from "@/lib/auth/permissions";

describe("permissions", () => {
  it("gives each role exactly what it needs", () => {
    const granted = (role: "admin" | "reception" | "stylist") => PERMISSIONS.filter((p) => can(role, p));
    expect(granted("admin")).toEqual([...PERMISSIONS]);
    expect(granted("reception")).toEqual(["agenda:all", "agenda:own", "customers:manage"]);
    expect(granted("stylist")).toEqual(["agenda:own"]);
  });
  it("limits stylists to their own agenda", () => {
    expect(canAccessAgenda({ role: "stylist", staffId: "a" }, "a")).toBe(true);
    expect(canAccessAgenda({ role: "stylist", staffId: "a" }, "b")).toBe(false);
    expect(canAccessAgenda({ role: "stylist", staffId: null }, "a")).toBe(false);
    expect(canAccessAgenda({ role: "reception", staffId: null }, "b")).toBe(true);
  });
});
