-- How often each page is opened and how many tests are started and handed in: numbers per day and role, nothing about
-- who. page = the address with its ids replaced (/capitole/:id); empty when the app did not say.
CREATE TABLE usage_daily (
    day   DATE         NOT NULL,
    role  VARCHAR(16)  NOT NULL,
    name  VARCHAR(40)  NOT NULL,
    page  VARCHAR(120) NOT NULL,
    count INT          NOT NULL,
    PRIMARY KEY (day, role, name, page)
);
