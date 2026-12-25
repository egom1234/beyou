import { sql } from "drizzle-orm";
import { check, index, integer, primaryKey, sqliteTable, text, uniqueIndex } from "drizzle-orm/sqlite-core";

// Conventions: instants are UTC epoch milliseconds; salon-local times are minutes
// from midnight (Europe/Madrid); local dates are YYYY-MM-DD; money is euro cents.
const id = () => text("id").primaryKey().$defaultFn(() => crypto.randomUUID());
const instant = (name: string) => integer(name, { mode: "timestamp_ms" });
const createdAt = () => instant("created_at").notNull().default(sql`(unixepoch() * 1000)`);
const bool = (name: string) => integer(name, { mode: "boolean" });

export const ROLES = ["admin", "reception", "stylist"] as const;
export type Role = (typeof ROLES)[number];
export const APPOINTMENT_STATUSES = [
  "pending", "confirmed", "in_progress", "completed", "cancelled", "no_show",
] as const;

// --- Team -------------------------------------------------------------------
export const staff = sqliteTable("staff", {
  id: id(),
  name: text("name").notNull(),
  bio: text("bio").notNull().default(""),
  color: text("color").notNull().default("#8a7566"),
  imageId: text("image_id"),
  active: bool("active").notNull().default(true),
  onlineBookable: bool("online_bookable").notNull().default(true),
  provisional: bool("provisional").notNull().default(false),
  sortOrder: integer("sort_order").notNull().default(0),
  createdAt: createdAt(),
});

const weeklyRange = () => ({
  id: id(),
  weekday: integer("weekday").notNull(), // ISO: 1 Monday .. 7 Sunday
  startMin: integer("start_min").notNull(),
  endMin: integer("end_min").notNull(),
});
const validRange = (t: { weekday: unknown; startMin: unknown; endMin: unknown }) =>
  sql`${t.weekday} BETWEEN 1 AND 7 AND ${t.startMin} >= 0 AND ${t.endMin} <= 1440 AND ${t.startMin} < ${t.endMin}`;

export const staffShifts = sqliteTable("staff_shifts", {
  ...weeklyRange(),
  staffId: text("staff_id").notNull().references(() => staff.id, { onDelete: "cascade" }),
}, (t) => [index("staff_shifts_staff").on(t.staffId), check("staff_shifts_range", validRange(t))]);

export const staffBreaks = sqliteTable("staff_breaks", {
  ...weeklyRange(),
  staffId: text("staff_id").notNull().references(() => staff.id, { onDelete: "cascade" }),
}, (t) => [index("staff_breaks_staff").on(t.staffId), check("staff_breaks_range", validRange(t))]);

export const staffAbsences = sqliteTable("staff_absences", {
  id: id(),
  staffId: text("staff_id").notNull().references(() => staff.id, { onDelete: "cascade" }),
  startAt: instant("start_at").notNull(),
  endAt: instant("end_at").notNull(),
  reason: text("reason").notNull().default(""),
}, (t) => [index("staff_absences_range_idx").on(t.staffId, t.startAt), check("staff_absences_range", sql`${t.startAt} < ${t.endAt}`)]);

// --- Access -----------------------------------------------------------------
export const users = sqliteTable("users", {
  id: id(),
  email: text("email").notNull().unique(), // always lowercase
  name: text("name").notNull(),
  passwordHash: text("password_hash").notNull(),
  role: text("role", { enum: ROLES }).notNull(),
  staffId: text("staff_id").references(() => staff.id, { onDelete: "set null" }),
  active: bool("active").notNull().default(true),
  sessionVersion: integer("session_version").notNull().default(1), // bump to sign out everywhere
  createdAt: createdAt(),
}, (t) => [check("users_role", sql`${t.role} IN ('admin','reception','stylist')`)]);

export const loginAttempts = sqliteTable("login_attempts", {
  id: id(),
  key: text("key").notNull(), // "email:<address>" or "ip:<address>"
  at: instant("at").notNull(),
}, (t) => [index("login_attempts_key").on(t.key, t.at)]);

// --- Services ---------------------------------------------------------------
export const serviceCategories = sqliteTable("service_categories", {
  id: id(),
  name: text("name").notNull(),
  sortOrder: integer("sort_order").notNull().default(0),
});

export const services = sqliteTable("services", {
  id: id(),
  categoryId: text("category_id").notNull().references(() => serviceCategories.id, { onDelete: "restrict" }),
  name: text("name").notNull(),
  description: text("description").notNull().default(""),
  priceCents: integer("price_cents").notNull(),
  priceType: text("price_type", { enum: ["fixed", "from"] }).notNull().default("fixed"),
  cleanupMin: integer("cleanup_min").notNull().default(0),
  releaseDuringWait: bool("release_during_wait").notNull().default(false),
  allergyNotice: bool("allergy_notice").notNull().default(false),
  active: bool("active").notNull().default(true),
  provisional: bool("provisional").notNull().default(false),
  sortOrder: integer("sort_order").notNull().default(0),
}, (t) => [check("services_values", sql`${t.priceCents} >= 0 AND ${t.cleanupMin} >= 0`)]);

export const servicePhases = sqliteTable("service_phases", {
  id: id(),
  serviceId: text("service_id").notNull().references(() => services.id, { onDelete: "cascade" }),
  position: integer("position").notNull(),
  kind: text("kind", { enum: ["active", "wait"] }).notNull(),
  durationMin: integer("duration_min").notNull(),
}, (t) => [uniqueIndex("service_phases_order").on(t.serviceId, t.position), check("service_phases_duration", sql`${t.durationMin} > 0`)]);

export const serviceExtras = sqliteTable("service_extras", {
  id: id(),
  serviceId: text("service_id").notNull().references(() => services.id, { onDelete: "cascade" }),
  name: text("name").notNull(),
  priceCents: integer("price_cents").notNull().default(0),
  extraMin: integer("extra_min").notNull().default(0),
  active: bool("active").notNull().default(true),
}, (t) => [index("service_extras_service").on(t.serviceId)]);

export const staffServices = sqliteTable("staff_services", {
  staffId: text("staff_id").notNull().references(() => staff.id, { onDelete: "cascade" }),
  serviceId: text("service_id").notNull().references(() => services.id, { onDelete: "cascade" }),
}, (t) => [primaryKey({ columns: [t.staffId, t.serviceId] })]);

// --- Opening hours ----------------------------------------------------------
export const salonHours = sqliteTable("salon_hours", weeklyRange(), (t) => [check("salon_hours_range", validRange(t))]);

/** "closed" always wins over "open"; staffId null means the whole salon. */
export const scheduleExceptions = sqliteTable("schedule_exceptions", {
  id: id(),
  kind: text("kind", { enum: ["closed", "open"] }).notNull(),
  staffId: text("staff_id").references(() => staff.id, { onDelete: "cascade" }),
  startAt: instant("start_at").notNull(),
  endAt: instant("end_at").notNull(),
  reason: text("reason").notNull().default(""),
  createdAt: createdAt(),
}, (t) => [index("schedule_exceptions_range_idx").on(t.startAt, t.endAt), check("schedule_exceptions_range", sql`${t.startAt} < ${t.endAt}`)]);

export const holidays = sqliteTable("holidays", {
  date: text("date").primaryKey(),
  name: text("name").notNull(),
  scope: text("scope", { enum: ["national", "catalonia", "local"] }).notNull(),
  closed: bool("closed").notNull().default(true),
});

// --- Customers --------------------------------------------------------------
export const customers = sqliteTable("customers", {
  id: id(),
  name: text("name").notNull(),
  phone: text("phone"), // E.164
  email: text("email"),
  notes: text("notes").notNull().default(""),
  anonymizedAt: instant("anonymized_at"),
  createdAt: createdAt(),
}, (t) => [index("customers_phone").on(t.phone), index("customers_email").on(t.email)]);

export const consents = sqliteTable("consents", {
  id: id(),
  customerId: text("customer_id").notNull().references(() => customers.id, { onDelete: "cascade" }),
  kind: text("kind", { enum: ["privacy", "marketing"] }).notNull(),
  granted: bool("granted").notNull(),
  textVersion: text("text_version").notNull(),
  at: instant("at").notNull(),
}, (t) => [index("consents_customer").on(t.customerId, t.kind, t.at)]);

export const colorFormulas = sqliteTable("color_formulas", {
  id: id(),
  customerId: text("customer_id").notNull().references(() => customers.id, { onDelete: "cascade" }),
  formula: text("formula").notNull(),
  createdBy: text("created_by").references(() => users.id, { onDelete: "set null" }),
  createdAt: createdAt(),
}, (t) => [index("color_formulas_customer").on(t.customerId)]);

// --- Agenda -----------------------------------------------------------------
export const appointments = sqliteTable("appointments", {
  id: id(),
  customerId: text("customer_id").notNull().references(() => customers.id, { onDelete: "restrict" }),
  staffId: text("staff_id").notNull().references(() => staff.id, { onDelete: "restrict" }),
  startAt: instant("start_at").notNull(),
  endAt: instant("end_at").notNull(),
  status: text("status", { enum: APPOINTMENT_STATUSES }).notNull(),
  // Who made the last scheduling change. Triggers enforce closures for "online".
  scheduledBy: text("scheduled_by", { enum: ["online", "panel"] }).notNull(),
  source: text("source", { enum: ["online", "panel"] }).notNull(),
  priceCents: integer("price_cents").notNull(), // frozen at booking time
  priceIsFrom: bool("price_is_from").notNull().default(false),
  durationMin: integer("duration_min").notNull(), // frozen at booking time
  notes: text("notes").notNull().default(""),
  internalNotes: text("internal_notes").notNull().default(""),
  manageTokenHash: text("manage_token_hash").unique(),
  cancelledAt: instant("cancelled_at"),
  cancelledBy: text("cancelled_by", { enum: ["customer", "salon"] }),
  createdAt: createdAt(),
}, (t) => [
  index("appointments_staff_start").on(t.staffId, t.startAt),
  index("appointments_start").on(t.startAt),
  index("appointments_customer").on(t.customerId),
  check("appointments_range", sql`${t.startAt} < ${t.endAt}`),
  check("appointments_status", sql`${t.status} IN ('pending','confirmed','in_progress','completed','cancelled','no_show')`),
]);

export type FrozenPhase = { kind: "active" | "wait"; durationMin: number };
export type FrozenExtra = { name: string; priceCents: number; extraMin: number };

export const appointmentItems = sqliteTable("appointment_items", {
  id: id(),
  appointmentId: text("appointment_id").notNull().references(() => appointments.id, { onDelete: "cascade" }),
  serviceId: text("service_id").references(() => services.id, { onDelete: "set null" }),
  position: integer("position").notNull(),
  name: text("name").notNull(),
  priceCents: integer("price_cents").notNull(),
  priceType: text("price_type", { enum: ["fixed", "from"] }).notNull(),
  cleanupMin: integer("cleanup_min").notNull(),
  releaseDuringWait: bool("release_during_wait").notNull(),
  phases: text("phases", { mode: "json" }).$type<FrozenPhase[]>().notNull(),
  extras: text("extras", { mode: "json" }).$type<FrozenExtra[]>().notNull(),
}, (t) => [uniqueIndex("appointment_items_order").on(t.appointmentId, t.position)]);

/** Time a stylist is really busy. Triggers reject any overlap per stylist. */
export const busyRanges = sqliteTable("busy_ranges", {
  id: id(),
  appointmentId: text("appointment_id").notNull().references(() => appointments.id, { onDelete: "cascade" }),
  staffId: text("staff_id").notNull().references(() => staff.id, { onDelete: "restrict" }),
  startAt: instant("start_at").notNull(),
  endAt: instant("end_at").notNull(),
}, (t) => [
  index("busy_ranges_staff").on(t.staffId, t.startAt, t.endAt),
  index("busy_ranges_appointment").on(t.appointmentId),
  check("busy_ranges_range", sql`${t.startAt} < ${t.endAt}`),
]);

export const waitlist = sqliteTable("waitlist", {
  id: id(),
  customerId: text("customer_id").notNull().references(() => customers.id, { onDelete: "cascade" }),
  staffId: text("staff_id").references(() => staff.id, { onDelete: "set null" }),
  serviceIds: text("service_ids", { mode: "json" }).$type<string[]>().notNull(),
  fromDate: text("from_date").notNull(),
  toDate: text("to_date").notNull(),
  notes: text("notes").notNull().default(""),
  status: text("status", { enum: ["waiting", "contacted", "booked", "closed"] }).notNull().default("waiting"),
  createdAt: createdAt(),
}, (t) => [index("waitlist_status").on(t.status, t.fromDate)]);

export const EVENT_KINDS = ["wedding", "ceremony", "communion", "other"] as const;
export const EVENT_STATUSES = ["new", "contacted", "booked", "closed"] as const;

/** Weddings and other events: a request to be called back, not an appointment. */
export const eventRequests = sqliteTable("event_requests", {
  id: id(),
  customerId: text("customer_id").notNull().references(() => customers.id, { onDelete: "cascade" }),
  kind: text("kind", { enum: EVENT_KINDS }).notNull(),
  eventDate: text("event_date"), // null: not decided yet
  place: text("place").notNull().default(""),
  people: integer("people"),
  message: text("message").notNull().default(""),
  status: text("status", { enum: EVENT_STATUSES }).notNull().default("new"),
  createdAt: createdAt(),
}, (t) => [index("event_requests_status").on(t.status, t.createdAt), index("event_requests_customer").on(t.customerId)]);

// --- System -----------------------------------------------------------------
export const settings = sqliteTable("settings", {
  key: text("key").primaryKey(),
  value: text("value", { mode: "json" }).$type<unknown>().notNull(),
  updatedAt: instant("updated_at").notNull().default(sql`(unixepoch() * 1000)`),
});

export const emailTemplates = sqliteTable("email_templates", {
  key: text("key").primaryKey(),
  subject: text("subject").notNull(),
  body: text("body").notNull(),
});

export const emailLog = sqliteTable("email_log", {
  id: id(),
  dedupeKey: text("dedupe_key").notNull().unique(), // stops duplicate reminders
  appointmentId: text("appointment_id").references(() => appointments.id, { onDelete: "set null" }),
  eventRequestId: text("event_request_id").references(() => eventRequests.id, { onDelete: "set null" }),
  template: text("template").notNull(),
  status: text("status", { enum: ["queued", "sending", "sent", "stored", "failed", "skipped"] }).notNull(),
  attempts: integer("attempts").notNull().default(0),
  nextAttemptAt: instant("next_attempt_at"), // null: nothing left to do
  error: text("error"),
  createdAt: createdAt(),
}, (t) => [index("email_log_next").on(t.nextAttemptAt), index("email_log_created").on(t.createdAt)]);

export const images = sqliteTable("images", {
  id: id(),
  key: text("key").notNull().unique(), // R2 object key
  alt: text("alt").notNull(),
  width: integer("width").notNull(),
  height: integer("height").notNull(),
  inGallery: bool("in_gallery").notNull().default(false),
  sortOrder: integer("sort_order").notNull().default(0),
  createdAt: createdAt(),
});

export const auditLog = sqliteTable("audit_log", {
  id: id(),
  userId: text("user_id").references(() => users.id, { onDelete: "set null" }),
  actor: text("actor", { enum: ["user", "customer", "system"] }).notNull(),
  entity: text("entity").notNull(),
  entityId: text("entity_id").notNull(),
  action: text("action").notNull(),
  changes: text("changes", { mode: "json" }).$type<Record<string, unknown>>().notNull(),
  at: instant("at").notNull().default(sql`(unixepoch() * 1000)`),
}, (t) => [index("audit_log_entity").on(t.entity, t.entityId, t.at)]);
