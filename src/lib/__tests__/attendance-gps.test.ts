import assert from "node:assert/strict";
import test from "node:test";
import {
  attendanceGpsClockSchema,
  calculateDistanceMeters,
  evaluateImpossibleTravel,
  formatWorkDurationLabel,
  matchActiveAttendanceLocation,
  parseGoogleMapsCoordinates,
  saveAttendanceLocationSchema,
  validateLocationIntegrityReason,
  type AttendanceLocationCandidate,
} from "../attendance-gps.ts";
import {
  canOwnerAccessWithoutOutlet,
  canRoleAccessPathname,
  ROLE_DEFAULT_PERMISSIONS,
} from "../auth.ts";
import { buildMobileModulePermissions } from "../mobile-permissions.ts";

test("calculateDistanceMeters computes realistic distance", () => {
  assert.equal(calculateDistanceMeters(-6.2088, 106.8456, -6.2088, 106.8456), 0);
  const meters = calculateDistanceMeters(-6.2088, 106.8456, -6.2097, 106.8456);
  assert.ok(meters >= 95 && meters <= 105, `Expected ~100m, got ${meters}`);
});

test("validateLocationIntegrityReason blocks fake GPS, mock flag, zero coords, bad accuracy, and drift", () => {
  assert.ok(
    validateLocationIntegrityReason({
      latitude: -6.2088,
      longitude: 106.8456,
      isMockLocation: true,
      locationAccuracy: 12,
    })?.includes("Fake GPS")
  );

  assert.ok(
    validateLocationIntegrityReason({
      latitude: 0,
      longitude: 0,
      isMockLocation: false,
      locationAccuracy: 12,
    })
  );

  assert.ok(
    validateLocationIntegrityReason({
      latitude: -6.2088,
      longitude: 106.8456,
      isMockLocation: false,
      locationAccuracy: 0,
    })
  );

  assert.ok(
    validateLocationIntegrityReason({
      latitude: -6.2088,
      longitude: 106.8456,
      isMockLocation: false,
      locationAccuracy: 6000,
    })
  );

  assert.ok(
    validateLocationIntegrityReason({
      latitude: -6.2088,
      longitude: 106.8456,
      isMockLocation: false,
      locationAccuracy: 14,
      gpsNetworkDriftMeters: 6200,
    })?.includes("Fake GPS")
  );

  assert.equal(
    validateLocationIntegrityReason({
      latitude: -6.2088,
      longitude: 106.8456,
      isMockLocation: false,
      locationAccuracy: 14,
      gpsNetworkDriftMeters: 42,
    }),
    null
  );
});

test("evaluateImpossibleTravel flags >200km/h jumps >=5km inside 2h window", () => {
  const t0 = new Date("2026-12-30T08:00:00.000Z");
  const t10m = new Date("2026-12-30T08:10:00.000Z");
  // Jakarta to Bandung (~120km) in 10 minutes
  const spoofed = evaluateImpossibleTravel({
    prevLat: -6.2088,
    prevLng: 106.8456,
    prevTime: t0,
    nextLat: -6.9175,
    nextLng: 107.6191,
    nextTime: t10m,
  });
  assert.equal(spoofed.suspicious, true);
  assert.ok(spoofed.speedKmh > 200);

  // Realistic 10km drive in 30 minutes (~20 km/h)
  const normal = evaluateImpossibleTravel({
    prevLat: -6.2088,
    prevLng: 106.8456,
    prevTime: t0,
    nextLat: -6.2988,
    nextLng: 106.8456,
    nextTime: new Date("2026-12-30T08:30:00.000Z"),
  });
  assert.equal(normal.suspicious, false);
});

test("matchActiveAttendanceLocation enforces branch scope, active flag, and radius", () => {
  const locations: AttendanceLocationCandidate[] = [
    {
      id: "loc-inactive",
      outletId: "outlet-latte",
      name: "Gudang Lama",
      address: null,
      latitude: -6.2088,
      longitude: 106.8456,
      radiusMeters: 200,
      isActive: false,
    },
    {
      id: "loc-other-branch",
      outletId: "outlet-seiko",
      name: "Seiko",
      address: null,
      latitude: -6.2088,
      longitude: 106.8456,
      radiusMeters: 200,
      isActive: true,
    },
    {
      id: "loc-latte",
      outletId: "outlet-latte",
      name: "Latte Space",
      address: "Jl. Contoh",
      latitude: -6.2090,
      longitude: 106.8456,
      radiusMeters: 80,
      isActive: true,
    },
  ];

  const inside = matchActiveAttendanceLocation({
    latitude: -6.2088,
    longitude: 106.8456,
    locations,
    staffOutletId: "outlet-latte",
  });
  assert.equal(inside.isValid, true);
  assert.equal(inside.matchedLocation?.id, "loc-latte");

  const outside = matchActiveAttendanceLocation({
    latitude: -6.215,
    longitude: 106.8456,
    locations,
    staffOutletId: "outlet-latte",
  });
  assert.equal(outside.isValid, false);
  assert.ok(outside.errorMsg?.includes("Latte Space"));
});

test("parseGoogleMapsCoordinates & formatWorkDurationLabel & Zod schemas validate correctly", () => {
  const fromAt = parseGoogleMapsCoordinates(
    "https://www.google.com/maps/place/Latte/@-6.214620,106.845130,17z"
  );
  assert.deepEqual(fromAt, { latitude: -6.21462, longitude: 106.84513 });

  const fromQuery = parseGoogleMapsCoordinates("https://maps.google.com/?q=-6.917464,107.619123");
  assert.deepEqual(fromQuery, { latitude: -6.917464, longitude: 107.619123 });

  const fromPlain = parseGoogleMapsCoordinates("-6.2088, 106.8456");
  assert.deepEqual(fromPlain, { latitude: -6.2088, longitude: 106.8456 });

  assert.equal(parseGoogleMapsCoordinates("bukan link koordinat"), null);

  assert.equal(
    formatWorkDurationLabel("2026-12-30T01:00:00.000Z", "2026-12-30T09:35:00.000Z"),
    "8j 35m"
  );

  assert.equal(
    saveAttendanceLocationSchema.safeParse({
      name: "Latte Space",
      latitude: -6.2088,
      longitude: 106.8456,
      radiusMeters: 5,
    }).success,
    false
  );

  assert.equal(
    saveAttendanceLocationSchema.safeParse({
      name: "Latte Space",
      latitude: -6.2088,
      longitude: 106.8456,
      radiusMeters: 100,
    }).success,
    true
  );

  assert.equal(
    attendanceGpsClockSchema.safeParse({
      latitude: -6.2088,
      longitude: 106.8456,
      sourceChannel: "mobile",
    }).success,
    true
  );
});

test("attendance RBAC grants /absensi to all staff roles and location management to owner", () => {
  const roles = ["owner", "cashier", "warehouse", "kitchen", "waiter"] as const;
  for (const role of roles) {
    assert.equal(canRoleAccessPathname(role, "/absensi"), true, `Web /absensi denied for ${role}`);
    const webPerms = ROLE_DEFAULT_PERMISSIONS[role];
    assert.equal(webPerms.absensi, true);
    assert.equal(webPerms.absensi_lokasi, role === "owner");

    const mobilePerms = buildMobileModulePermissions({ role, customPermissions: null });
    assert.equal(mobilePerms.canAttendance, true);
    assert.equal(mobilePerms.canManageAttendanceLocations, role === "owner");
  }
  assert.equal(canOwnerAccessWithoutOutlet("/absensi"), true);
});
