CREATE TABLE `users` (
  `id` text PRIMARY KEY NOT NULL,
  `name` text NOT NULL,
  `email` text NOT NULL,
  `password_hash` text NOT NULL,
  `created_at` integer NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `users_email_unique` ON `users` (`email`);
--> statement-breakpoint
CREATE TABLE `sessions` (
  `id` text PRIMARY KEY NOT NULL,
  `user_id` text NOT NULL REFERENCES `users`(`id`) ON DELETE cascade,
  `token_hash` text NOT NULL,
  `expires_at` integer NOT NULL,
  `created_at` integer NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `sessions_token_hash_unique` ON `sessions` (`token_hash`);
--> statement-breakpoint
CREATE INDEX `sessions_user_id_idx` ON `sessions` (`user_id`);
--> statement-breakpoint
CREATE TABLE `projects` (
  `id` text PRIMARY KEY NOT NULL,
  `owner_id` text NOT NULL REFERENCES `users`(`id`) ON DELETE cascade,
  `name` text NOT NULL,
  `url` text NOT NULL,
  `public_key` text NOT NULL,
  `language` text NOT NULL,
  `position` text NOT NULL,
  `color` text NOT NULL,
  `collect_console` integer NOT NULL,
  `collect_network` integer NOT NULL,
  `active` integer NOT NULL,
  `created_at` integer NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `projects_public_key_unique` ON `projects` (`public_key`);
--> statement-breakpoint
CREATE INDEX `projects_owner_id_idx` ON `projects` (`owner_id`);
--> statement-breakpoint
CREATE TABLE `reports` (
  `id` text PRIMARY KEY NOT NULL,
  `project_id` text NOT NULL REFERENCES `projects`(`id`) ON DELETE cascade,
  `title` text NOT NULL,
  `description` text NOT NULL,
  `page` text NOT NULL,
  `browser` text NOT NULL,
  `os` text NOT NULL,
  `resolution` text NOT NULL,
  `created_at` integer NOT NULL,
  `priority` text NOT NULL,
  `status` text NOT NULL,
  `console_errors` text NOT NULL,
  `failed_requests` text NOT NULL
);
--> statement-breakpoint
CREATE INDEX `reports_project_id_idx` ON `reports` (`project_id`);
--> statement-breakpoint
CREATE TABLE `comments` (
  `id` text PRIMARY KEY NOT NULL,
  `report_id` text NOT NULL REFERENCES `reports`(`id`) ON DELETE cascade,
  `user_id` text NOT NULL REFERENCES `users`(`id`) ON DELETE cascade,
  `text` text NOT NULL,
  `created_at` integer NOT NULL
);
--> statement-breakpoint
CREATE INDEX `comments_report_id_idx` ON `comments` (`report_id`);
--> statement-breakpoint
CREATE INDEX `comments_user_id_idx` ON `comments` (`user_id`);
--> statement-breakpoint
CREATE TABLE `screenshots` (
  `id` text PRIMARY KEY NOT NULL,
  `report_id` text NOT NULL REFERENCES `reports`(`id`) ON DELETE cascade,
  `path` text NOT NULL,
  `mime_type` text NOT NULL,
  `size` integer NOT NULL,
  `created_at` integer NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `screenshots_report_id_unique` ON `screenshots` (`report_id`);
