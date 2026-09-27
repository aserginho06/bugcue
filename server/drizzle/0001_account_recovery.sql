ALTER TABLE `users` ADD `email_verified_at` integer;
--> statement-breakpoint
CREATE TABLE `account_codes` (
  `id` text PRIMARY KEY NOT NULL,
  `user_id` text NOT NULL REFERENCES `users`(`id`) ON DELETE cascade,
  `purpose` text NOT NULL,
  `code_hash` text NOT NULL,
  `expires_at` integer NOT NULL,
  `attempts` integer DEFAULT 0 NOT NULL,
  `used_at` integer,
  `created_at` integer NOT NULL
);
--> statement-breakpoint
CREATE INDEX `account_codes_user_purpose_idx` ON `account_codes` (`user_id`,`purpose`);
