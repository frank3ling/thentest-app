CREATE TABLE "protocol_labels" (
	"protocol_id" text NOT NULL,
	"key" text NOT NULL,
	"value" text NOT NULL,
	CONSTRAINT "protocol_labels_protocol_id_protocol_entries_id_fk" FOREIGN KEY ("protocol_id") REFERENCES "protocol_entries"("id") ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX "idx_protocol_labels_key_value" ON "protocol_labels" ("key","value");
--> statement-breakpoint
CREATE INDEX "idx_protocol_labels_protocol_id" ON "protocol_labels" ("protocol_id");
--> statement-breakpoint
CREATE UNIQUE INDEX "idx_protocol_labels_unique" ON "protocol_labels" ("protocol_id","key");
