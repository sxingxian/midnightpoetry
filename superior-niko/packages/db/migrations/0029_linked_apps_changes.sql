-- Superior Niko: whether this person also lets Niko prepare changes in a linked app (a separate choice, with its own
-- key). Off for every key linked so far. Only adds a column.
alter table linked_apps add column if not exists changes boolean not null default false;
