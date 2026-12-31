-- „Clasă de probă": a class a new teacher can look around in, with made-up students and their papers (demo/). The
-- students are ordinary accounts nobody can sign in to; the flag keeps them, and the class, out of every email, agreement
-- and number about real students.
ALTER TABLE users ADD COLUMN demo BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE school_classes ADD COLUMN demo BOOLEAN NOT NULL DEFAULT false;
