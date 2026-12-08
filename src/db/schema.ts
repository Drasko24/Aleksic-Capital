// Ugovor: docs/plans/backend-admin.md §4. Novac je bigint u centima; null = „cijena na upit“.
// Šta drizzle ne zna da izrazi (DEFERRABLE, REVOKE nad audit_log, purge funkcija) je u custom migraciji.
import { relations, sql } from "drizzle-orm";
import {
  bigint,
  boolean,
  check,
  date,
  index,
  integer,
  jsonb,
  numeric,
  pgEnum,
  pgTable,
  smallint,
  text,
  timestamp,
  unique,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";
import { user } from "./auth-schema";

export * from "./auth-schema";

const ts = (name: string) => timestamp(name, { withTimezone: true });

export const publicationEnum = pgEnum("publication", [
  "draft",
  "published",
  "archived",
]);
export const availabilityEnum = pgEnum("availability", [
  "available",
  "reserved",
  "sold",
  "rented",
]);
export const transactionEnum = pgEnum("transaction_type", ["sale", "rent"]);
export const kindEnum = pgEnum("property_kind", [
  "apartment",
  "studio",
  "penthouse",
  "duplex",
  "house",
  "commercial",
  "land",
]);
export const structureEnum = pgEnum("structure", [
  "studio",
  "one-bedroom",
  "two-bedroom",
  "three-bedroom",
  "four-plus",
]);
export const furnishingEnum = pgEnum("furnishing", [
  "furnished",
  "semi-furnished",
  "unfurnished",
]);

/** Mora ostati u skladu sa `AmenityId` u src/lib/properties/types.ts. */
export const AMENITY_IDS = [
  "terrace",
  "balcony",
  "sea-view",
  "elevator",
  "parking",
  "garage",
  "air-conditioning",
  "central-heating",
  "underfloor-heating",
  "storage",
  "new-build",
  "pets-allowed",
  "near-beach",
  "video-surveillance",
] as const;

export const property = pgTable(
  "property",
  {
    id: text("id").primaryKey(),
    slug: text("slug").notNull().unique(),
    reference: text("reference").unique(),
    isDemo: boolean("is_demo").notNull().default(false),
    publication: publicationEnum("publication").notNull().default("draft"),
    availability: availabilityEnum("availability")
      .notNull()
      .default("available"),
    featured: boolean("featured").notNull().default(false),
    publishedAt: ts("published_at"),
    slugLocked: boolean("slug_locked").notNull().default(false),

    transaction: transactionEnum("transaction").notNull(),
    kind: kindEnum("kind").notNull(),
    structure: structureEnum("structure").notNull(),

    title: text("title").notNull(),
    summary: text("summary").notNull(),
    description: text("description")
      .array()
      .notNull()
      .default(sql`'{}'::text[]`),

    priceCents: bigint("price_cents", { mode: "number" }),
    priceNegotiable: boolean("price_negotiable").notNull().default(false),
    depositCents: bigint("deposit_cents", { mode: "number" }),

    city: text("city").notNull(),
    district: text("district"),
    locationNote: text("location_note"),
    distanceToCenterM: integer("distance_to_center_m"),
    nearby: jsonb("nearby")
      .notNull()
      .default(sql`'[]'::jsonb`),

    area: numeric("area", { precision: 8, scale: 2, mode: "number" }).notNull(),
    terraceArea: numeric("terrace_area", {
      precision: 8,
      scale: 2,
      mode: "number",
    }),
    bedrooms: smallint("bedrooms"),
    bathrooms: smallint("bathrooms"),
    floor: smallint("floor"),
    totalFloors: smallint("total_floors"),
    yearBuilt: smallint("year_built"),
    furnishing: furnishingEnum("furnishing"),
    heating: text("heating"),
    orientation: text("orientation"),
    joinery: text("joinery"),
    energyClass: text("energy_class"),
    parkingSpaces: smallint("parking_spaces"),

    availableFrom: date("available_from", { mode: "string" }),
    minimumLeaseMonths: smallint("minimum_lease_months"),

    amenities: text("amenities")
      .array()
      .notNull()
      .default(sql`'{}'::text[]`),
    agentSlug: text("agent_slug"),

    createdAt: ts("created_at").notNull().defaultNow(),
    updatedAt: ts("updated_at").notNull().defaultNow(),
  },
  (t) => [
    check(
      "property_slug_format_check",
      sql`${t.slug} ~ '^[a-z0-9]+(-[a-z0-9]+)*$'`,
    ),
    check(
      "property_price_check",
      sql`${t.priceCents} IS NULL OR ${t.priceCents} >= 0`,
    ),
    check(
      "property_deposit_check",
      sql`${t.depositCents} IS NULL OR ${t.depositCents} >= 0`,
    ),
    check("property_area_check", sql`${t.area} > 0`),
    check(
      "property_terrace_area_check",
      sql`${t.terraceArea} IS NULL OR ${t.terraceArea} >= 0`,
    ),
    check(
      "property_counts_check",
      sql`COALESCE(${t.bedrooms}, 0) >= 0 AND COALESCE(${t.bathrooms}, 0) >= 0 AND COALESCE(${t.parkingSpaces}, 0) >= 0 AND COALESCE(${t.distanceToCenterM}, 0) >= 0 AND COALESCE(${t.minimumLeaseMonths}, 1) >= 1`,
    ),
    check(
      "property_floor_check",
      sql`${t.floor} IS NULL OR ${t.totalFloors} IS NULL OR ${t.floor} <= ${t.totalFloors}`,
    ),
    check(
      "property_year_built_check",
      sql`${t.yearBuilt} IS NULL OR ${t.yearBuilt} BETWEEN 1800 AND 2100`,
    ),
    check(
      "property_rent_fields_check",
      sql`${t.transaction} = 'rent' OR (${t.depositCents} IS NULL AND ${t.availableFrom} IS NULL AND ${t.minimumLeaseMonths} IS NULL)`,
    ),
    check(
      "property_published_at_check",
      sql`${t.publication} <> 'published' OR ${t.publishedAt} IS NOT NULL`,
    ),
    check(
      "property_featured_check",
      sql`NOT ${t.featured} OR ${t.publication} = 'published'`,
    ),
    check(
      "property_amenities_check",
      sql`${t.amenities} <@ ARRAY[${sql.raw(AMENITY_IDS.map((a) => `'${a}'`).join(", "))}]::text[]`,
    ),
    check("property_nearby_check", sql`jsonb_typeof(${t.nearby}) = 'array'`),
    // Javni upiti: samo objavljeno. Filteri po transakciji/gradu i "najnovije".
    index("property_published_filter_idx")
      .on(t.transaction, t.city)
      .where(sql`${t.publication} = 'published'`),
    index("property_published_at_idx")
      .on(t.publishedAt.desc())
      .where(sql`${t.publication} = 'published'`),
    index("property_featured_idx")
      .on(t.publishedAt.desc())
      .where(sql`${t.featured}`),
    index("property_amenities_gin_idx").using("gin", t.amenities),
    uniqueIndex("property_reference_lower_idx")
      .on(sql`lower(${t.reference})`)
      .where(sql`${t.reference} IS NOT NULL`),
  ],
);

export const propertyImage = pgTable(
  "property_image",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    propertyId: text("property_id")
      .notNull()
      .references(() => property.id, { onDelete: "cascade" }),
    storageKey: text("storage_key").notNull().unique(),
    width: integer("width").notNull(),
    height: integer("height").notNull(),
    alt: text("alt").notNull(),
    position: integer("position").notNull(),
    credit: text("credit"),
    illustrative: boolean("illustrative").notNull().default(false),
    createdAt: ts("created_at").notNull().defaultNow(),
  },
  (t) => [
    // DEFERRABLE se dodaje u custom migraciji (drizzle ga ne izražava).
    unique("property_image_position_unique").on(t.propertyId, t.position),
    check("property_image_size_check", sql`${t.width} > 0 AND ${t.height} > 0`),
    check("property_image_position_check", sql`${t.position} >= 0`),
    check("property_image_alt_check", sql`length(btrim(${t.alt})) > 0`),
  ],
);

export const adminInvitation = pgTable(
  "admin_invitation",
  {
    id: text("id").primaryKey(),
    email: text("email").notNull(),
    role: text("role").notNull().default("admin"),
    tokenHash: text("token_hash").notNull().unique(),
    invitedBy: text("invited_by").references(() => user.id, {
      onDelete: "set null",
    }),
    expiresAt: ts("expires_at").notNull(),
    acceptedAt: ts("accepted_at"),
    createdAt: ts("created_at").notNull().defaultNow(),
  },
  (t) => [
    check("admin_invitation_role_check", sql`${t.role} = 'admin'`),
    check(
      "admin_invitation_email_lower_check",
      sql`${t.email} = lower(${t.email})`,
    ),
    index("admin_invitation_email_idx").on(t.email),
  ],
);

// ac_app: samo SELECT i INSERT (REVOKE u custom migraciji). Čišćenje samo kroz purge_audit_log().
export const auditLog = pgTable(
  "audit_log",
  {
    id: bigint("id", { mode: "number" })
      .primaryKey()
      .generatedAlwaysAsIdentity(),
    at: ts("at").notNull().defaultNow(),
    actorId: text("actor_id"),
    action: text("action").notNull(),
    entity: text("entity"),
    entityId: text("entity_id"),
    details: jsonb("details")
      .notNull()
      .default(sql`'{}'::jsonb`),
  },
  (t) => [
    index("audit_log_at_idx").on(t.at.desc()),
    index("audit_log_entity_idx").on(t.entity, t.entityId),
  ],
);

// Faza 7: pozivnice i reset lozinke. U bazi je samo SHA-256 (hex) tokena; sirovi token (256 bita) postoji samo u mejlu.
// Jednokratnost: token se troši jednim UPDATE ... WHERE accepted_at/used_at IS NULL ... RETURNING (atomično, i pod konkurencijom).
export const invitation = pgTable(
  "invitation",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    email: text("email").notNull(),
    role: text("role").notNull().default("admin"),
    tokenHash: text("token_hash").notNull().unique(),
    invitedBy: text("invited_by").references(() => user.id, { onDelete: "set null" }),
    createdAt: ts("created_at").notNull().defaultNow(),
    expiresAt: ts("expires_at").notNull(),
    /** Vrijeme zadnjeg uspješnog slanja mejla; null = mejl nije isporučen (moguće je ponovno slanje). */
    sentAt: ts("sent_at"),
    acceptedAt: ts("accepted_at"),
    revokedAt: ts("revoked_at"),
  },
  (t) => [
    check("invitation_role_check", sql`${t.role} IN ('owner', 'admin')`),
    check("invitation_email_lower_check", sql`${t.email} = lower(${t.email})`),
    // najviše jedna aktivna pozivnica po emailu: ponovno slanje rotira token, ne pravi drugu pozivnicu
    uniqueIndex("invitation_pending_email_idx").on(t.email).where(sql`${t.acceptedAt} IS NULL AND ${t.revokedAt} IS NULL`),
  ],
);

export const passwordReset = pgTable(
  "password_reset",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    tokenHash: text("token_hash").notNull().unique(),
    createdAt: ts("created_at").notNull().defaultNow(),
    expiresAt: ts("expires_at").notNull(),
    usedAt: ts("used_at"),
  },
  (t) => [index("password_reset_user_idx").on(t.userId)],
);

export const propertyRelations = relations(property, ({ many }) => ({
  images: many(propertyImage),
}));
export const propertyImageRelations = relations(propertyImage, ({ one }) => ({
  property: one(property, {
    fields: [propertyImage.propertyId],
    references: [property.id],
  }),
}));
