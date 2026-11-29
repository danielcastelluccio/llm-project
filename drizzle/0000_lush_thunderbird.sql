CREATE TABLE `threads` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`user_id` text NOT NULL,
	`title` text DEFAULT 'New problem' NOT NULL,
	`problem` text DEFAULT '' NOT NULL,
	`active_problem` text DEFAULT '' NOT NULL,
	`results` text DEFAULT '[]' NOT NULL,
	`turns` text DEFAULT '[]' NOT NULL,
	`photo_key` text,
	`draft_photo_key` text,
	`updated_at` text DEFAULT CURRENT_TIMESTAMP NOT NULL
);
