-- User codes (sqids) mix upper and lower case, so "UkKLWZg9" and "UKkLWZg9" are different
-- users. The default collation compared them case-insensitively: the unique key rejected a
-- new user whose code differed from an existing one only in case (sign-up failed), and a
-- lookup by code could match the wrong user. Compare them exactly.
ALTER TABLE users MODIFY user_sqid VARCHAR(32) CHARACTER SET utf8mb4 COLLATE utf8mb4_bin NULL;
