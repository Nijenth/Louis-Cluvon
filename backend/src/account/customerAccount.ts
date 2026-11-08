/**
 * FILE: src/account/customerAccount.ts
 * PURPOSE: A signed-in customer's address book and profile.
 *
 * Every query filters by the userId from the verified session, so a
 * customer can never read or change another customer's records, even
 * if they know an address ID. Missing and foreign addresses look the
 * same (404), so IDs can't be probed.
 *
 * Input arrives as untrusted JSON; the parse functions return either
 * clean, trimmed values or the error message to send (400).
 */

import { prisma } from "../db/prisma.js";

// Fields the storefront may see. Never userId.
const ADDRESS_SELECT = {
  id: true,
  label: true,
  recipientName: true,
  phone: true,
  line1: true,
  line2: true,
  city: true,
  region: true,
  postalCode: true,
  countryCode: true,
  createdAt: true,
  updatedAt: true,
} as const;

// Required text: non-empty after trimming, within the limit.
const REQUIRED_FIELDS = { recipientName: 120, line1: 200, city: 100, postalCode: 32 } as const;
// Optional text: absent, null, or within the limit ("" becomes null).
const OPTIONAL_FIELDS = { label: 60, phone: 40, line2: 200, region: 100 } as const;

type RequiredField = keyof typeof REQUIRED_FIELDS;
type OptionalField = keyof typeof OPTIONAL_FIELDS;

export type AddressValues = { [K in RequiredField]: string } & { [K in OptionalField]: string | null } & {
  countryCode: string;
};

type Parsed<T> = { ok: true; value: T } | { ok: false; error: string };

function isRequiredText(value: unknown, maxLength: number): value is string {
  return typeof value === "string" && value.trim().length > 0 && value.trim().length <= maxLength;
}

function isOptionalText(value: unknown, maxLength: number): value is string | null | undefined {
  return value === undefined || value === null || (typeof value === "string" && value.trim().length <= maxLength);
}

// ISO 3166 alpha-2 shape: two letters, e.g. IN, GB, US.
function isCountryCode(value: unknown): value is string {
  return typeof value === "string" && /^[A-Za-z]{2}$/.test(value.trim());
}

function optionalValue(value: unknown): string | null {
  return typeof value === "string" ? value.trim() || null : null;
}

function has(data: Record<string, unknown>, field: string): boolean {
  return Object.prototype.hasOwnProperty.call(data, field);
}

// ------------------------------------------------------------
// Parsing
// ------------------------------------------------------------

export function parseNewAddress(data: Record<string, unknown>): Parsed<AddressValues> {
  const { recipientName, line1, city, postalCode, countryCode } = data;
  if (
    !isRequiredText(recipientName, REQUIRED_FIELDS.recipientName) ||
    !isRequiredText(line1, REQUIRED_FIELDS.line1) ||
    !isRequiredText(city, REQUIRED_FIELDS.city) ||
    !isRequiredText(postalCode, REQUIRED_FIELDS.postalCode)
  ) {
    return { ok: false, error: "Missing or invalid required address fields." };
  }
  if (!isCountryCode(countryCode)) {
    return { ok: false, error: "A valid two-letter country code is required." };
  }
  for (const [field, maxLength] of Object.entries(OPTIONAL_FIELDS)) {
    if (!isOptionalText(data[field], maxLength)) {
      return { ok: false, error: "Invalid optional address fields." };
    }
  }

  return {
    ok: true,
    value: {
      recipientName: recipientName.trim(),
      line1: line1.trim(),
      city: city.trim(),
      postalCode: postalCode.trim(),
      countryCode: countryCode.trim().toUpperCase(),
      label: optionalValue(data.label),
      phone: optionalValue(data.phone),
      line2: optionalValue(data.line2),
      region: optionalValue(data.region),
    },
  };
}

// PATCH: only the fields sent are checked and changed.
export function parseAddressUpdate(data: Record<string, unknown>): Parsed<Partial<AddressValues>> {
  const allowed = new Set<string>([...Object.keys(REQUIRED_FIELDS), ...Object.keys(OPTIONAL_FIELDS), "countryCode"]);
  const supplied = Object.keys(data);
  if (supplied.length === 0 || supplied.some((field) => !allowed.has(field))) {
    return { ok: false, error: "No valid address updates supplied." };
  }

  for (const [field, maxLength] of Object.entries(REQUIRED_FIELDS)) {
    if (has(data, field) && !isRequiredText(data[field], maxLength)) {
      return { ok: false, error: `Invalid field: ${field}.` };
    }
  }
  for (const [field, maxLength] of Object.entries(OPTIONAL_FIELDS)) {
    if (has(data, field) && !isOptionalText(data[field], maxLength)) {
      return { ok: false, error: `Invalid field: ${field}.` };
    }
  }
  if (has(data, "countryCode") && !isCountryCode(data.countryCode)) {
    return { ok: false, error: "Invalid country code." };
  }

  const updates: Partial<AddressValues> = {};
  for (const field of Object.keys(REQUIRED_FIELDS) as RequiredField[]) {
    if (has(data, field)) updates[field] = (data[field] as string).trim();
  }
  for (const field of Object.keys(OPTIONAL_FIELDS) as OptionalField[]) {
    if (has(data, field)) updates[field] = optionalValue(data[field]);
  }
  if (has(data, "countryCode")) {
    updates.countryCode = (data.countryCode as string).trim().toUpperCase();
  }
  return { ok: true, value: updates };
}

export function parseDisplayName(data: Record<string, unknown>): Parsed<string> {
  // Only the display name can be changed here.
  if (Object.keys(data).length !== 1 || !has(data, "displayName")) {
    return { ok: false, error: "Only displayName can be updated." };
  }
  if (typeof data.displayName !== "string") {
    return { ok: false, error: "A valid display name is required." };
  }
  const name = data.displayName.trim();
  if (name.length < 1 || name.length > 80) {
    return { ok: false, error: "Display name must contain 1 to 80 characters." };
  }
  return { ok: true, value: name };
}

// ------------------------------------------------------------
// Database
// ------------------------------------------------------------

export function listAddresses(userId: string) {
  return prisma.customerAddress.findMany({
    where: { userId },
    orderBy: { createdAt: "desc" },
    select: ADDRESS_SELECT,
  });
}

export function createAddress(userId: string, values: AddressValues) {
  return prisma.customerAddress.create({ data: { userId, ...values }, select: ADDRESS_SELECT });
}

// Returns null when the address is missing or belongs to someone else.
export async function updateAddress(userId: string, addressId: string, updates: Partial<AddressValues>) {
  const result = await prisma.customerAddress.updateMany({ where: { id: addressId, userId }, data: updates });
  if (result.count === 0) {
    return null;
  }
  return prisma.customerAddress.findFirst({ where: { id: addressId, userId }, select: ADDRESS_SELECT });
}

// Returns false when the address is missing or belongs to someone else.
export async function deleteAddress(userId: string, addressId: string): Promise<boolean> {
  const result = await prisma.customerAddress.deleteMany({ where: { id: addressId, userId } });
  return result.count > 0;
}

export function updateDisplayName(userId: string, displayName: string) {
  return prisma.user.update({
    where: { id: userId },
    data: { displayName },
    // Never the password hash or session data.
    select: { id: true, email: true, displayName: true },
  });
}
