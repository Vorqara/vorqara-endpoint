BEGIN;

DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1
        FROM "public"."Organization"
        WHERE "id" = '00000000-0000-0000-0000-000000000001'
          AND "slug" = 'beta-default'
    ) THEN
        RAISE EXCEPTION
            'Expected beta-default organization with the migration 9 ID is missing; resolve the migration 9 slug collision before continuing.';
    END IF;

    IF EXISTS (
        SELECT 1
        FROM "public"."Endpoint"
        WHERE "organizationId" IS NULL
    ) THEN
        RAISE EXCEPTION
            'Endpoint rows with null organizationId must be assigned to their verified tenant before continuing.';
    END IF;

    IF EXISTS (
        SELECT 1
        FROM "public"."Endpoint"
        WHERE "macAddress" IS NOT NULL
          AND BTRIM("macAddress") <> ''
          AND REGEXP_REPLACE(BTRIM("macAddress"), '[:-]', '', 'g') !~* '^[0-9a-f]{12}$'
    ) THEN
        RAISE EXCEPTION
            'Endpoint MAC addresses must be valid 48-bit hexadecimal addresses before normalization.';
    END IF;

    IF EXISTS (
        SELECT 1
        FROM "public"."Endpoint"
        WHERE "serialNumber" IS NOT NULL
          AND BTRIM("serialNumber") <> ''
        GROUP BY "organizationId", UPPER(BTRIM("serialNumber"))
        HAVING COUNT(*) > 1
    ) THEN
        RAISE EXCEPTION
            'Duplicate normalized serial numbers exist within an organization; resolve them before continuing.';
    END IF;

    IF EXISTS (
        SELECT 1
        FROM "public"."Endpoint"
        WHERE "macAddress" IS NOT NULL
          AND BTRIM("macAddress") <> ''
        GROUP BY
            "organizationId",
            LOWER(REGEXP_REPLACE(BTRIM("macAddress"), '[:-]', '', 'g'))
        HAVING COUNT(*) > 1
    ) THEN
        RAISE EXCEPTION
            'Duplicate normalized MAC addresses exist within an organization; resolve them before continuing.';
    END IF;
END $$;

UPDATE "public"."Endpoint"
SET "serialNumber" = NULLIF(UPPER(BTRIM("serialNumber")), '');

UPDATE "public"."Endpoint" AS endpoint
SET "macAddress" = CASE
    WHEN endpoint."macAddress" IS NULL OR BTRIM(endpoint."macAddress") = '' THEN NULL
    ELSE LOWER(
        REGEXP_REPLACE(
            REGEXP_REPLACE(BTRIM(endpoint."macAddress"), '[:-]', '', 'g'),
            '^(.{2})(.{2})(.{2})(.{2})(.{2})(.{2})$',
            '\1:\2:\3:\4:\5:\6'
        )
    )
END;

CREATE UNIQUE INDEX "Endpoint_organizationId_serialNumber_key"
    ON "public"."Endpoint"("organizationId", "serialNumber");

CREATE UNIQUE INDEX "Endpoint_organizationId_macAddress_key"
    ON "public"."Endpoint"("organizationId", "macAddress");

COMMIT;
