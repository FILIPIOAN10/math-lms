-- A figure cut from an imported page keeps the part of the page around it (figure_source_key, a file next to the
-- question pictures) and where the cut sits inside that part (figure_source_box, "ymin,xmin,ymax,xmax" on 0-1000),
-- so the teacher can cut it again in the test editor after the page photos are gone. Both null = nothing kept.
ALTER TABLE quiz_items ADD COLUMN figure_source_key VARCHAR(200);
ALTER TABLE quiz_items ADD COLUMN figure_source_box VARCHAR(40);
