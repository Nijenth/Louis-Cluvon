-- Protect inventory bounds at the database boundary (AGENTS.md).
-- Application updates already guard these; the constraints make any
-- future bug or manual edit fail instead of corrupting stock.
--
-- Before applying to an existing database, this must return no rows:
--   SELECT "variantId", "onHand", "reserved" FROM "Inventory"
--   WHERE "onHand" < 0 OR "reserved" < 0 OR "reserved" > "onHand";

-- AddCheckConstraint
ALTER TABLE "Inventory"
ADD CONSTRAINT "Inventory_bounds_check"
CHECK (
    "onHand" >= 0
    AND "reserved" >= 0
    AND "reserved" <= "onHand"
);
