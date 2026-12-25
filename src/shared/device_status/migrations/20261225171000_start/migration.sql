CREATE TABLE `device_status` (
	`device` text NOT NULL,
	`plugin` text NOT NULL,
	`key` text NOT NULL,
	`scope` text DEFAULT '' NOT NULL,
	`value` text NOT NULL,
	`changed_at` integer NOT NULL,
	CONSTRAINT `device_status_pk` PRIMARY KEY(`device`, `plugin`, `key`)
);
