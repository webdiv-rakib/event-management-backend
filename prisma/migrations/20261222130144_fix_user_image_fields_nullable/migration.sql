ALTER TABLE "users"
    ALTER COLUMN "image_url" DROP NOT NULL,
    ALTER COLUMN "image_public_id" DROP NOT NULL,
    ALTER COLUMN "image_public_id" TYPE VARCHAR(255);
